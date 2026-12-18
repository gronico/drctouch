package game

import (
	"context"
	"testing"
	"time"

	"grotouch/internal/fakegame"
	"grotouch/internal/schema"
	"grotouch/internal/state"
)

func startClient(t *testing.T, addr, pass string) (*Client, *state.Store, context.CancelFunc) {
	t.Helper()
	store := state.NewStore()
	c, err := New(Options{
		Address:    addr,
		Passphrase: func() string { return pass },
		Mapping:    state.DefaultMapping,
		MinBackoff: 50 * time.Millisecond,
		MaxBackoff: 100 * time.Millisecond,
	}, schema.MustEmbedded(), store)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	go c.Run(ctx)
	t.Cleanup(func() { cancel(); c.Close() })
	return c, store, cancel
}

func waitFor(t *testing.T, what string, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("délai dépassé : %s", what)
}

func TestStreamWithPassphrase(t *testing.T) {
	fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{Passphrase: "pilot-vanguard-missile", Interval: 10 * time.Millisecond})
	if err != nil {
		t.Fatal(err)
	}
	defer fg.Stop()
	c, store, _ := startClient(t, fg.Addr(), "pilot-vanguard-missile")
	waitFor(t, "réception d'un état", func() bool { return store.Current().Seq > 2 })
	if l, _ := c.Link(); l != LinkConnected {
		t.Errorf("liaison = %s", l)
	}
	v := store.Current().Values
	if v["vehicle.class_name"] != "RSI_Aurora_MR" {
		t.Errorf("class_name = %#v", v["vehicle.class_name"])
	}
	if _, ok := v["vehicle.flight.instruments.speed"].(float64); !ok {
		t.Error("vitesse absente")
	}
	if store.Current().TimeMs == 0 {
		t.Error("l'heure du jeu doit venir de header.game_time_unix_ms")
	}
}

func TestWrongPassphrase(t *testing.T) {
	fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{Passphrase: "bonne-phrase"})
	if err != nil {
		t.Fatal(err)
	}
	defer fg.Stop()
	c, store, _ := startClient(t, fg.Addr(), "mauvaise")
	waitFor(t, "refus de la phrase secrète", func() bool { l, _ := c.Link(); return l == LinkBadSecret })
	if store.Current().Seq > 0 && len(store.Current().Values) > 0 {
		t.Error("aucune donnée ne doit arriver avec une mauvaise phrase")
	}
}

func TestNoGameThenReconnect(t *testing.T) {
	// Réserve un port, le libère : le client démarre sans jeu.
	fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{})
	if err != nil {
		t.Fatal(err)
	}
	addr := fg.Addr()
	fg.Stop()
	c, store, _ := startClient(t, addr, "")
	waitFor(t, "jeu absent", func() bool { l, _ := c.Link(); return l == LinkNoGame })

	fg2, err := fakegame.Start(addr, fakegame.Options{Interval: 10 * time.Millisecond})
	if err != nil {
		t.Skipf("port %s déjà repris : %v", addr, err)
	}
	waitFor(t, "reconnexion", func() bool { l, _ := c.Link(); return l == LinkConnected })
	fg2.Stop()
	waitFor(t, "état vidé après coupure", func() bool { return len(store.Current().Values) == 0 })
}

func TestListAndTrigger(t *testing.T) {
	fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{Passphrase: "p"})
	if err != nil {
		t.Fatal(err)
	}
	defer fg.Stop()
	c, _, _ := startClient(t, fg.Addr(), "p")
	ctx := context.Background()

	acts, err := c.ListActions(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(acts) != len(fakegame.DefaultActions) {
		t.Fatalf("%d actions, attendu %d", len(acts), len(fakegame.DefaultActions))
	}
	var ping Action
	for _, a := range acts {
		if a.Name == "v_invoke_ping" {
			ping = a
		}
	}
	if !ping.Holdable || ping.Category != "spaceship_radar" {
		t.Errorf("ping = %#v", ping)
	}

	cases := []struct {
		action string
		hold   uint32
		want   string
	}{
		{"v_lights", 0, "OK"},
		{"v_lights", 0, "RATE_LIMITED"},
		{"v_fire_weapon_group_1", 0, "FILTERED"},
		{"v_lights", 500, "HOLD_NOT_ALLOWED"},
		{"v_invoke_ping", 800, "OK"},
	}
	for _, tc := range cases {
		res, err := c.Trigger(ctx, tc.action, tc.hold)
		if err != nil {
			t.Fatalf("%s : %v", tc.action, err)
		}
		if res.Status != tc.want {
			t.Errorf("%s (maintien %d) = %s, attendu %s", tc.action, tc.hold, res.Status, tc.want)
		}
	}
	calls := fg.Calls()
	if len(calls) != 2 || calls[1].Action != "v_invoke_ping" || calls[1].HoldMs != 800 {
		t.Errorf("appels reçus par le jeu : %#v", calls)
	}
}

func TestDerivedEventsReachStore(t *testing.T) {
	fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{Interval: 10 * time.Millisecond})
	if err != nil {
		t.Fatal(err)
	}
	defer fg.Stop()
	c, store, _ := startClient(t, fg.Addr(), "")
	events, cancel := store.Subscribe(16)
	defer cancel()
	waitFor(t, "connexion", func() bool { l, _ := c.Link(); return l == LinkConnected })
	if _, err := c.Trigger(context.Background(), "v_retract_landing_system", 0); err != nil {
		t.Fatal(err)
	}
	timeout := time.After(3 * time.Second)
	for {
		select {
		case ev := <-events:
			if ev.Type == "GEAR_RETRACTED" {
				return
			}
		case <-timeout:
			t.Fatal("événement GEAR_RETRACTED non reçu")
		}
	}
}
