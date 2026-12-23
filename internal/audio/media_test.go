package audio

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"testing"
	"time"
)

func TestMatchPlayer(t *testing.T) {
	ids := []string{"starcitizen", "discord", "brave", "chrome", "msedge", "firefox", "opera", "opera_gx", "spotify", "deezer", "applemusic", "microsoft.media.player", "app", SystemID}
	for _, c := range []struct{ source, want string }{
		{"Spotify.exe", "spotify"},
		{"SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "spotify"},
		{"com.deezer.deezer-desktop", "deezer"},
		{"Deezer.62021768415AF_q7m17pa7q8kj0!Deezer.Music", "deezer"},
		{"Chrome", "chrome"},
		{"Chrome.UserData.Profil", "chrome"},
		{"Brave", "brave"},
		{"MSEdge", "msedge"},
		{"308046B0AF4A39CB", "firefox"},
		{"OperaStable", "opera"},
		{"OperaGXStable", "opera_gx"},
		{"AppleInc.AppleMusicWin_nzyj5cx40ttqa!App", "applemusic"},
		{"Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic", "microsoft.media.player"},
		{"Inconnu.Lecteur!App", ""},
		{"", ""},
	} {
		if got := matchPlayer(c.source, ids); got != c.want {
			t.Errorf("%q : %q, attendu %q", c.source, got, c.want)
		}
	}
}

// Deux lecteurs pour une application : celui qui joue l'emporte.
func TestAssignPlayers(t *testing.T) {
	got := assignPlayers([]Player{
		{Key: "a", Source: "Chrome"},
		{Key: "b", Source: "Chrome", Playing: true},
		{Key: "c", Source: "Chrome", Playing: true},
		{Key: "d", Source: "Inconnu"},
	}, []string{"chrome", "spotify"})
	if len(got) != 1 || got["chrome"].Key != "b" {
		t.Errorf("lecteurs : %+v", got)
	}
}

func startMediaMixer(t *testing.T, f *FakeMedia) *Mixer {
	t.Helper()
	m := NewMixer(NewFake(), Options{Refresh: 20 * time.Millisecond, LevelsEvery: 10 * time.Millisecond, Media: f})
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { m.Run(ctx); close(done) }()
	t.Cleanup(func() { cancel(); <-done })
	return m
}

// appMedia renvoie le lecteur affiché sur la ligne d'une application.
func appMedia(t *testing.T, m *Mixer, id string) *Media {
	t.Helper()
	_, st := state(t, m)
	for _, a := range st.Apps {
		if a.ID == id {
			return a.Media
		}
	}
	return nil
}

func TestMixerPlayers(t *testing.T) {
	f := NewFakeMedia()
	m := startMediaMixer(t, f)
	time.Sleep(60 * time.Millisecond)
	f.mu.Lock()
	reads := f.Reads
	f.mu.Unlock()
	if reads != 0 {
		t.Errorf("lecteurs lus %d fois sans page Son ouverte", reads)
	}
	stop := m.Watch()
	waitUntil(t, "lecteurs affichés", func() bool { p := appMedia(t, m, "spotify"); return p != nil && p.Cover != "" })
	p := appMedia(t, m, "spotify")
	if p.Title != fakeTracks[0][0] || p.Artist != fakeTracks[0][1] || !p.Playing || !p.Next {
		t.Errorf("Spotify : %+v", p)
	}
	if c := appMedia(t, m, "chrome"); c == nil || c.Playing || c.Cover != "" {
		t.Errorf("Chrome : %+v", c)
	}
	if d := appMedia(t, m, "discord"); d != nil {
		t.Errorf("Discord n'a pas de lecteur : %+v", d)
	}
	first, err := m.Cover("spotify")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := m.Cover("chrome"); err == nil {
		t.Error("pochette pour Chrome")
	}
	// Deux appuis rapprochés sur « suivant » passent deux morceaux, puis pause.
	for _, a := range []string{"next", "next", "pause"} {
		if err := m.Apply([]byte(`{"op":"media","app":"spotify","action":"` + a + `"}`)); err != nil {
			t.Fatal(err)
		}
	}
	waitUntil(t, "morceau changé", func() bool {
		q := appMedia(t, m, "spotify")
		return q != nil && q.Title == fakeTracks[2][0] && !q.Playing && q.Cover != p.Cover
	})
	f.mu.Lock()
	calls := slices.Clone(f.Calls)
	f.mu.Unlock()
	if want := []string{"Spotify.exe next", "Spotify.exe next", "Spotify.exe pause"}; !slices.Equal(calls, want) {
		t.Errorf("actions : %v", calls)
	}
	if second, _ := m.Cover("spotify"); bytes.Equal(first, second) {
		t.Error("pochette gardée d'un morceau à l'autre")
	}
	stop()
	waitUntil(t, "lecteurs oubliés, page fermée", func() bool { return appMedia(t, m, "spotify") == nil })
}

// Des lecteurs illisibles ne gênent pas les volumes, et reviennent ensuite.
func TestMixerPlayersError(t *testing.T) {
	f := NewFakeMedia()
	f.Fail = errors.New("refusé")
	m := NewMixer(NewFake(), Options{Media: f})
	defer m.Watch()()
	m.refreshMedia()
	m.refresh()
	if _, st := state(t, m); !st.Available || appMedia(t, m, "spotify") != nil {
		t.Errorf("état : %+v", st)
	}
	f.Fail = nil
	m.refreshMedia()
	m.refresh()
	if appMedia(t, m, "spotify") == nil {
		t.Error("le lecteur doit revenir")
	}
	// Application sans lecteur : refusé sans planter.
	if err := m.Apply([]byte(`{"op":"media","app":"discord","action":"play"}`)); err != nil {
		t.Fatal(err)
	}
	m.applyMedia()
	if len(f.Calls) != 0 {
		t.Errorf("actions : %v", f.Calls)
	}
	// Lecteur qui ne répond plus : la file est bornée.
	var err error
	for i := 0; i <= maxMediaQueue; i++ {
		err = m.Apply([]byte(`{"op":"media","app":"spotify","action":"next"}`))
	}
	if err == nil {
		t.Error("file sans limite")
	}
}

func TestMixerWithoutPlayers(t *testing.T) {
	m := NewMixer(NewFake(), Options{})
	if err := m.Apply([]byte(`{"op":"media","app":"spotify","action":"play"}`)); !errors.Is(err, ErrNoMedia) {
		t.Errorf("commande sans lecteurs : %v", err)
	}
}

func TestCoverKeepsOnlyImages(t *testing.T) {
	var c cover
	img, _ := NewFakeMedia().Cover("Spotify.exe")
	c.set(img)
	if c.hash == "" || !bytes.Equal(c.data, img) {
		t.Error("pochette PNG refusée")
	}
	big := append(slices.Clone(img), make([]byte, maxCover)...)
	for name, data := range map[string][]byte{"vide": nil, "page": []byte("<html><script>"), "trop grande": big} {
		if c.set(data); c.hash != "" || c.data != nil {
			t.Errorf("%s : gardée", name)
		}
	}
}
