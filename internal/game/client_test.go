package game

import (
	"context"
	"sync"
	"testing"
	"time"

	"drctouch/internal/fakegame"
	"drctouch/internal/schema"
	"drctouch/internal/state"
)

func startClient(t *testing.T, addr, pass string) (*Client, *state.Store, context.CancelFunc) {
	return startClientOpt(t, Options{Address: addr, Passphrase: func() string { return pass }})
}

func startClientOpt(t *testing.T, opt Options) (*Client, *state.Store, context.CancelFunc) {
	t.Helper()
	store := state.NewStore()
	opt.Mapping = state.DefaultMapping
	opt.MinBackoff = 50 * time.Millisecond
	opt.MaxBackoff = 100 * time.Millisecond
	if opt.SecretPoll == 0 {
		opt.SecretPoll = 20 * time.Millisecond
	}
	c, err := New(opt, schema.MustEmbedded(), store)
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
		{"v_fire_weapon_group_1", 0, "UNKNOWN_ACTION"},
		{"v_lights", 500, "HOLD_NOT_ALLOWED"},
		{"v_invoke_ping", 800, "OK"},
		// Appui long encore en cours sur la même action : refusé.
		{"v_invoke_ping", 0, "RATE_LIMITED"},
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

func TestRateLimit200ms(t *testing.T) {
	fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{})
	if err != nil {
		t.Fatal(err)
	}
	defer fg.Stop()
	c, _, _ := startClient(t, fg.Addr(), "")
	ctx := context.Background()
	if r, _ := c.Trigger(ctx, "v_lights", 0); r.Status != "OK" {
		t.Fatalf("premier appui : %s", r.Status)
	}
	time.Sleep(120 * time.Millisecond)
	if r, _ := c.Trigger(ctx, "v_lights", 0); r.Status != "RATE_LIMITED" {
		t.Fatalf("à 120 ms : %s, attendu RATE_LIMITED", r.Status)
	}
	time.Sleep(fakegame.RateLimit)
	if r, _ := c.Trigger(ctx, "v_lights", 0); r.Status != "OK" {
		t.Fatalf("après 200 ms : %s", r.Status)
	}
}

func TestContractDetailsKept(t *testing.T) {
	fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{Interval: 5 * time.Millisecond})
	if err != nil {
		t.Fatal(err)
	}
	defer fg.Stop()
	_, store, _ := startClient(t, fg.Addr(), "")
	// details n'arrive que dans la première trame : il doit rester affiché ensuite.
	waitFor(t, "plusieurs trames", func() bool { return store.Current().Seq > 20 })
	v := store.Current().Values
	if v["actor.state.tracked_contract.details.title"] != "Livraison vers Area18" {
		t.Fatalf("titre du contrat perdu : %#v", v["actor.state.tracked_contract.details.title"])
	}
	if v["actor.state.tracked_contract.details.current_objective.text"] == nil {
		t.Fatal("objectif du contrat perdu")
	}
}

func TestContractKeeper(t *testing.T) {
	var k contractKeeper
	f1 := state.Values{contractRevision: int64(1), contractDetails + ".title": "A"}
	k.apply(f1)
	f2 := state.Values{contractRevision: int64(1)}
	k.apply(f2)
	if f2[contractDetails+".title"] != "A" {
		t.Fatalf("même révision : détails non repris : %v", f2)
	}
	// Nouvelle révision sans détails encore : on n'affiche pas les anciens.
	f3 := state.Values{contractRevision: int64(2)}
	k.apply(f3)
	if _, ok := f3[contractDetails+".title"]; ok {
		t.Fatalf("révision changée : anciens détails affichés : %v", f3)
	}
	// Plus de contrat suivi : tout est oublié.
	k.apply(state.Values{})
	f4 := state.Values{contractRevision: int64(1)}
	k.apply(f4)
	if _, ok := f4[contractDetails+".title"]; ok {
		t.Fatal("contrat abandonné : détails gardés à tort")
	}
}

func TestNoSecretYet(t *testing.T) {
	fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{NoPassphrase: true})
	if err != nil {
		t.Fatal(err)
	}
	defer fg.Stop()
	c, _, _ := startClient(t, fg.Addr(), "x")
	waitFor(t, "état « pas de phrase secrète »", func() bool { l, _ := c.Link(); return l == LinkNoSecret })
}

func TestRegeneratedPassphrase(t *testing.T) {
	fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{Passphrase: "ancienne", Interval: 5 * time.Millisecond})
	if err != nil {
		t.Fatal(err)
	}
	defer fg.Stop()
	var mu sync.Mutex
	pass := "ancienne"
	get := func() string { mu.Lock(); defer mu.Unlock(); return pass }
	c, store, _ := startClientOpt(t, Options{Address: fg.Addr(), Passphrase: get, SecretRetry: time.Minute})
	waitFor(t, "connexion", func() bool { l, _ := c.Link(); return l == LinkConnected })

	// « Regenerate » dans le jeu : le flux se ferme, on n'insiste pas avec l'ancienne phrase.
	fg.SetPassphrase("nouvelle")
	waitFor(t, "phrase refusée", func() bool { l, _ := c.Link(); return l == LinkBadSecret })
	time.Sleep(200 * time.Millisecond)
	if l, _ := c.Link(); l != LinkBadSecret {
		t.Fatalf("le client a réessayé l'ancienne phrase : %s", l)
	}

	// La nouvelle phrase apparaît (profil relu) : reconnexion tout de suite.
	mu.Lock()
	pass = "nouvelle"
	mu.Unlock()
	seq := store.Current().Seq
	waitFor(t, "reconnexion avec la nouvelle phrase", func() bool { l, _ := c.Link(); return l == LinkConnected && store.Current().Seq > seq+2 })
}

func TestTooManyWrongPassphrases(t *testing.T) {
	fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{Passphrase: "bonne"})
	if err != nil {
		t.Fatal(err)
	}
	defer fg.Stop()
	// Plusieurs appels rapides avec une mauvaise phrase : le jeu bloque tout, même la bonne.
	bad, _, _ := startClient(t, fg.Addr(), "mauvaise")
	ctx := context.Background()
	for range 6 {
		bad.ListActions(ctx)
	}
	_, err = bad.ListActions(ctx)
	if l, _ := classify(err); l != LinkTooMany {
		t.Fatalf("après une rafale : %v (%s)", err, l)
	}
}

func TestStalledStreamReconnects(t *testing.T) {
	var mu sync.Mutex
	frozen := false
	fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{Interval: 5 * time.Millisecond, Frames: func(i int) string {
		mu.Lock()
		f := frozen
		mu.Unlock()
		if f && i > 0 {
			time.Sleep(time.Second) // le jeu ne répond plus
		}
		return fakegame.Scenario(i, true, false, true)
	}})
	if err != nil {
		t.Fatal(err)
	}
	defer fg.Stop()
	var links []Link
	var lmu sync.Mutex
	c, _, _ := startClientOpt(t, Options{Address: fg.Addr(), StallTimeout: 150 * time.Millisecond})
	c.OnLink(func(l Link, _ string) { lmu.Lock(); links = append(links, l); lmu.Unlock() })
	waitFor(t, "connexion", func() bool { l, _ := c.Link(); return l == LinkConnected })
	mu.Lock()
	frozen = true
	mu.Unlock()
	waitFor(t, "flux figé détecté", func() bool {
		lmu.Lock()
		defer lmu.Unlock()
		for _, l := range links {
			if l == LinkStalled {
				return true
			}
		}
		return false
	})
}
