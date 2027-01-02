package perfhist

import (
	"encoding/json"
	"math"
	"testing"
	"time"

	"drctouch/internal/state"
)

// bench : un historique dont l'heure avance à la main.
func bench() (*History, *state.Store, *time.Time) {
	store, now := state.NewStore(), time.Now()
	h := New(store)
	h.now = func() time.Time { return now }
	return h, store, &now
}

func wantPoints(t *testing.T, step string, got []Point, want string) {
	t.Helper()
	b, err := json.Marshal(got)
	if err != nil || string(b) != want {
		t.Fatalf("%s : %s (%v), attendu %s", step, b, err, want)
	}
}

func TestReadFollowsPerfCore(t *testing.T) {
	for name, c := range map[string]struct {
		values state.Values
		want   string
	}{
		"tout":                       {state.Values{"game.debug.fps": 72.4, "game.debug.server.fps": 28.6, "game.debug.server.max_frame_time_ms": 48.9, "game.debug.network.ping_ms": int64(38)}, `[[28.6,72.4,38,48.9]]`},
		"rien":                       {state.Values{"game.state": "MENU"}, `[[null,null,null,null]]`},
		"zéros omis par le jeu":      {state.Values{"game.debug.server.hitch_count": int64(2), "game.debug.network.bits_per_second_in": 5.0}, `[[0,null,0,null]]`},
		"durées et cadences nulles":  {state.Values{"game.debug.fps": 0.0, "game.debug.server.max_frame_time_ms": 0.0}, `[[0,null,null,null]]`},
		"nombres impossibles à lire": {state.Values{"game.debug.fps": math.Inf(1), "game.debug.server.fps": math.NaN(), "game.debug.network.ping_ms": "?"}, `[[null,null,null,null]]`},
	} {
		wantPoints(t, name, []Point{read(c.values)}, c.want)
	}
}

func TestSinceGivesOnlyNewPoints(t *testing.T) {
	h, store, now := bench()
	publish := func(fps float64) {
		store.Publish(state.Values{"game.debug.fps": fps}, 1)
		store.Current().Received = *now
	}
	if p, n := h.Since(0); p != nil || n != 0 {
		t.Fatalf("vide : %v, %d", p, n)
	}
	publish(60)
	h.sample()
	*now = now.Add(Every)
	publish(61)
	h.sample()
	p, n := h.Since(0)
	wantPoints(t, "tout", p, `[[null,60,null,null],[null,61,null,null]]`)
	if p, _ := h.Since(n); p != nil {
		t.Fatalf("rien de nouveau : %v", p)
	}
	*now = now.Add(Every)
	publish(62)
	h.sample()
	p, n = h.Since(n)
	wantPoints(t, "un de plus", p, `[[null,62,null,null]]`)
	// Jeu figé : le dernier état ne compte plus.
	for range 3 {
		*now = now.Add(Every)
		h.sample()
	}
	p, _ = h.Since(n)
	wantPoints(t, "jeu figé", p, `[[null,62,null,null],[null,62,null,null],[null,null,null,null]]`)
}

func TestSleepLeavesAHole(t *testing.T) {
	h, _, now := bench()
	h.sample()
	*now = now.Add(5 * Every)
	h.sample()
	if p, n := h.Since(0); len(p) != 6 || n != 6 {
		t.Fatalf("5 pas plus tard : %d points, total %d", len(p), n)
	}
	*now = now.Add(24 * time.Hour)
	h.sample()
	if p, _ := h.Since(0); len(p) != Kept {
		t.Fatalf("une nuit de veille : %d points, attendu %d", len(p), Kept)
	}
	// Horloge du PC reculée : un point de plus, sans trou.
	_, n := h.Since(0)
	*now = now.Add(-time.Hour)
	h.sample()
	if p, _ := h.Since(n); len(p) != 1 {
		t.Fatalf("horloge reculée : %d points", len(p))
	}
}

func TestKeepsTenMinutes(t *testing.T) {
	if Kept*Every != 10*time.Minute {
		t.Fatalf("%v gardées", Kept*Every)
	}
	h, _, now := bench()
	for range Kept + 20 {
		*now = now.Add(Every)
		h.sample()
	}
	if p, n := h.Since(0); len(p) != Kept || n != Kept+20 {
		t.Fatalf("%d points, total %d", len(p), n)
	}
	// Appareil en retard de plus de dix minutes : tout ce qui reste.
	if p, _ := h.Since(5); len(p) != Kept {
		t.Fatalf("appareil en retard : %d points", len(p))
	}
}

func TestDemoIsFull(t *testing.T) {
	p, _ := New(state.NewStore()).Demo().Since(0)
	if len(p) != Kept {
		t.Fatalf("%d points", len(p))
	}
	for i, x := range p {
		for j, v := range x {
			if v == nil || *v <= 0 {
				t.Fatalf("point %d, mesure %d : %v", i, j, v)
			}
		}
	}
}
