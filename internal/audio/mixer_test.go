package audio

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image/png"
	"testing"
	"time"
)

func startMixer(t *testing.T, b Backend) *Mixer {
	t.Helper()
	m := NewMixer(b, Options{Refresh: 20 * time.Millisecond, LevelsEvery: 10 * time.Millisecond})
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { m.Run(ctx); close(done) }()
	t.Cleanup(func() { cancel(); <-done })
	return m
}

func state(t *testing.T, m *Mixer) (uint64, State) {
	t.Helper()
	v, raw := m.Snapshot()
	var st State
	if err := json.Unmarshal(raw, &st); err != nil {
		t.Fatal(err)
	}
	return v, st
}

func waitUntil(t *testing.T, what string, f func() bool) {
	t.Helper()
	end := time.Now().Add(3 * time.Second)
	for time.Now().Before(end) {
		if f() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("délai dépassé : " + what)
}

func TestMixerPublishesState(t *testing.T) {
	m := startMixer(t, NewFake())
	waitUntil(t, "état lu", func() bool { _, st := state(t, m); return st.Available })
	v1, st := state(t, m)
	var ids []string
	for _, a := range st.Apps {
		ids = append(ids, a.ID)
	}
	if got, _ := json.Marshal(ids); string(got) != `["starcitizen","discord","chrome","spotify","systeme"]` {
		t.Errorf("applications : %s", got)
	}
	if st.Output == nil || st.Output.Name != "Casque (USB Audio)" || st.Input == nil || len(st.Outputs) != 2 {
		t.Errorf("périphériques : %+v", st)
	}
	// Rien ne change : la version reste la même.
	time.Sleep(60 * time.Millisecond)
	if v2, _ := state(t, m); v2 != v1 {
		t.Errorf("version changée sans changement : %d → %d", v1, v2)
	}
}

func TestMixerAppliesCommands(t *testing.T) {
	f := NewFake()
	m := startMixer(t, f)
	waitUntil(t, "état lu", func() bool { _, st := state(t, m); return st.Available })
	v1, _ := state(t, m)
	for _, c := range []string{
		`{"op":"volume","target":"app","app":"discord","value":0.25}`,
		`{"op":"mute","target":"app","app":"chrome","on":true}`,
		`{"op":"volume","target":"output","value":0.3}`,
		`{"op":"mute","target":"input","on":true}`,
	} {
		if err := m.Apply([]byte(c)); err != nil {
			t.Fatal(c, err)
		}
	}
	waitUntil(t, "réglages appliqués", func() bool {
		v, st := state(t, m)
		return v > v1 && st.Apps[1].Volume == 0.25 && st.Apps[2].Muted && st.Output.Volume == 0.3 && st.Input.Muted
	})
	// Les deux sessions de Discord ont suivi.
	raw, _ := f.Read()
	for _, s := range raw.Sessions {
		if AppID(s) == "discord" && s.Volume != 0.25 {
			t.Errorf("session %s de Discord à %v", s.Key, s.Volume)
		}
	}
	// Changement de sortie par défaut.
	if err := m.Apply([]byte(`{"op":"device","device":"{0.0.0.00000000}.{enceintes}"}`)); err != nil {
		t.Fatal(err)
	}
	waitUntil(t, "sortie changée", func() bool { _, st := state(t, m); return st.Output.Name == "Haut-parleurs (Realtek Audio)" })
	if err := m.Apply([]byte(`{"op":"supprimer"}`)); err == nil {
		t.Error("commande inconnue acceptée")
	}
}

// En faisant glisser un curseur, seule la dernière valeur est appliquée.
func TestMixerCoalescesCommands(t *testing.T) {
	f := NewFake()
	m := NewMixer(f, Options{})
	m.refresh()
	for _, v := range []string{"0.1", "0.2", "0.3", "0.4"} {
		if err := m.Apply([]byte(`{"op":"volume","target":"app","app":"spotify","value":` + v + `}`)); err != nil {
			t.Fatal(err)
		}
	}
	if err := m.Apply([]byte(`{"op":"mute","target":"app","app":"spotify","on":true}`)); err != nil {
		t.Fatal(err)
	}
	m.applyPending()
	if f.Calls != 2 {
		t.Errorf("%d réglages envoyés, 2 attendus (dernier volume puis muet)", f.Calls)
	}
	raw, _ := f.Read()
	for _, s := range raw.Sessions {
		if s.Key == "spotify" && (s.Volume != 0.4 || !s.Muted) {
			t.Errorf("Spotify : %+v", s)
		}
	}
	// Application fermée entre-temps : refusé sans planter.
	m.Apply([]byte(`{"op":"volume","target":"app","app":"fermee","value":0.5}`))
	m.applyPending()
}

func TestMixerLevelsOnlyWhileWatched(t *testing.T) {
	m := startMixer(t, NewFake())
	waitUntil(t, "état lu", func() bool { _, st := state(t, m); return st.Available })
	time.Sleep(40 * time.Millisecond)
	if m.Levels() != nil {
		t.Error("niveaux lus sans page Son ouverte")
	}
	stop := m.Watch()
	waitUntil(t, "niveaux", func() bool { return m.Levels() != nil })
	var lv Levels
	if err := json.Unmarshal(m.Levels(), &lv); err != nil {
		t.Fatal(err)
	}
	if _, ok := lv.Apps["discord"]; !ok || lv.Apps["starcitizen"] == 0 || lv.Apps["chrome"] != 0 {
		t.Errorf("niveaux : %+v", lv)
	}
	stop()
	stop() // sans effet la deuxième fois
	if n := m.watchers.Load(); n != 0 {
		t.Errorf("%d pages encore suivies", n)
	}
	waitUntil(t, "niveaux arrêtés", func() bool { return m.Levels() == nil })
}

func TestMixerUnavailable(t *testing.T) {
	m := NewMixer(nil, Options{})
	_, st := state(t, m)
	if st.Available || st.Error != ErrUnavailable.Error() || st.Apps == nil {
		t.Errorf("état sans son : %+v", st)
	}
	if err := m.Apply([]byte(`{"op":"volume","target":"output","value":1}`)); !errors.Is(err, ErrUnavailable) {
		t.Errorf("commande sans son : %v", err)
	}
	if _, err := m.Icon("discord"); err == nil {
		t.Error("icône sans son")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	m.Run(ctx) // revient tout de suite
}

func TestMixerReadError(t *testing.T) {
	f := NewFake()
	f.Fail = errors.New("service audio arrêté")
	m := NewMixer(f, Options{})
	m.refresh()
	_, st := state(t, m)
	if st.Available || st.Error != "service audio arrêté" {
		t.Errorf("état : %+v", st)
	}
	f.Fail = nil
	m.refresh()
	if _, st = state(t, m); !st.Available {
		t.Error("le son doit revenir")
	}
}

func TestMixerIcons(t *testing.T) {
	m := NewMixer(NewFake(), Options{})
	m.refresh()
	b, err := m.Icon("discord")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := png.Decode(bytes.NewReader(b)); err != nil {
		t.Fatal(err)
	}
	again, _ := m.Icon("discord")
	if !bytes.Equal(b, again) {
		t.Error("icône différente la deuxième fois")
	}
	for _, id := range []string{SystemID, "inconnue"} {
		if _, err := m.Icon(id); err == nil {
			t.Errorf("icône pour %s", id)
		}
	}
}
