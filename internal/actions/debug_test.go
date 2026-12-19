package actions

import (
	"context"
	"testing"
)

func TestWithDebugButtons(t *testing.T) {
	base := map[string]*Button{
		"eject":   {Native: "v_eject", Protect: ProtectHold, HoldMs: 2000},
		"lights":  {Native: "v_lights", Keys: "L"},
		"decoy":   {Keys: "H"},
		"destroy": {Native: "v_self_destruct"}, // mal protégé dans actions.json
	}
	acts := []NativeAction{
		{Name: "v_eject"}, {Name: "v_lights"}, {Name: "v_invoke_ping", Holdable: true},
		{Name: "v_self_destruct"}, {Name: "v_lights"}, {Name: ""},
	}
	got := WithDebugButtons(base, acts)
	if len(got) != len(base)+4 {
		t.Fatalf("%d boutons, attendu %d (doublons et noms vides ignorés)", len(got), len(base)+4)
	}
	for id, b := range base {
		if got[id] != b {
			t.Errorf("bouton %q d'actions.json modifié", id)
		}
	}
	if len(base) != 4 {
		t.Error("la table d'origine a été modifiée")
	}
	e := got["sdk:v_eject"]
	if e.Protect != ProtectHold || e.HoldMs != 2000 || e.Native != "v_eject" || e.Keys != "" {
		t.Errorf("éjection : %+v (protection d'actions.json attendue, pas de touches)", e)
	}
	if l := got["sdk:v_lights"]; l.Keys != "" || l.Protect != "" || l.Mode != ModePress || l.Label != "v_lights" {
		t.Errorf("feux : %+v (action native seule attendue)", l)
	}
	if p := got["sdk:v_invoke_ping"]; p.Mode != ModeHold {
		t.Errorf("ping maintenable : mode %q, attendu hold", p.Mode)
	}
	if d := got["sdk:v_self_destruct"]; d.Protect != ProtectConfirm {
		t.Errorf("autodestruction : protection %q, attendu confirm même si actions.json l'oublie", d.Protect)
	}
	if !IsDebugButton("sdk:v_lights") || IsDebugButton("lights") {
		t.Error("IsDebugButton")
	}
}

// Les boutons ajoutés passent par le moteur comme les autres : action native
// seule, protections et refus en lecture seule compris.
func TestDebugButtonsThroughEngine(t *testing.T) {
	btns := WithDebugButtons(map[string]*Button{}, []NativeAction{{Name: "v_lights"}, {Name: "v_self_destruct"}, {Name: "v_absente"}})
	e, g, kb := newEngine(t, btns)
	ctx := context.Background()
	if r := e.Press(ctx, "tab", "sdk:v_lights", true, nil); r.Status != "OK" || r.Via != "native" {
		t.Fatalf("appui : %+v", r)
	}
	if r := e.Press(ctx, "tel", "sdk:v_lights", false, nil); r.Status != StatusNotAllowed {
		t.Fatalf("lecture seule : %+v", r)
	}
	// Action que le jeu ne propose pas : pas de touches de secours.
	if r := e.Press(ctx, "tab", "sdk:v_absente", true, nil); r.Status != StatusUnavailable {
		t.Fatalf("action absente du jeu : %+v, attendu UNAVAILABLE", r)
	}
	notify, results := collect()
	if r := e.Press(ctx, "tab", "sdk:v_self_destruct", true, notify); r.Status != StatusHolding {
		t.Fatalf("autodestruction : %+v, attendu un appui long", r)
	}
	e.Release("tab", "sdk:v_self_destruct", notify)
	if rs := results(); len(rs) != 1 || rs[0].Status != StatusCancelled {
		t.Fatalf("relâché trop tôt : %+v", rs)
	}
	g.mu.Lock()
	calls := append([]string(nil), g.calls...)
	g.mu.Unlock()
	if len(calls) != 1 || calls[0] != "v_lights" {
		t.Fatalf("actions envoyées au jeu : %v", calls)
	}
	if ev := kb.events(); len(ev) != 0 {
		t.Fatalf("touches envoyées : %v", ev)
	}
}

// 200 actions ajoutées à chaque démarrage : coût négligeable.
func BenchmarkWithDebugButtons(b *testing.B) {
	acts := make([]NativeAction, 200)
	for i := range acts {
		acts[i] = NativeAction{Name: "v_action_" + string(rune('a'+i%26)) + string(rune('a'+i/26))}
	}
	base := map[string]*Button{"x": {Native: "v_action_aa", Protect: ProtectHold}}
	for i := 0; i < b.N; i++ {
		WithDebugButtons(base, acts)
	}
}
