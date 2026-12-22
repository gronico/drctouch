package actions

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"sync"
	"testing"
	"time"

	"drctouch/internal/game"
)

// gateKB est un clavier dont l'appui peut être retenu : Down (via le contrôle
// du premier plan) attend l'ouverture de gate. Le test décide ainsi de l'ordre
// des choses, sans compter sur des délais.
type gateKB struct {
	fakeKB
	entered chan struct{} // un message à chaque appui arrivé à la porte
	gate    chan struct{}
}

func newGateKB() *gateKB {
	return &gateKB{fakeKB: fakeKB{foreground: true}, entered: make(chan struct{}, 100), gate: make(chan struct{})}
}

func (k *gateKB) GameForeground() (bool, error) {
	k.entered <- struct{}{}
	<-k.gate
	return k.fakeKB.GameForeground()
}

// gateGame retient les appels au jeu de la même façon.
type gateGame struct {
	fakeGame
	entered chan struct{}
	gate    chan struct{}
}

func newGateGame() *gateGame {
	return &gateGame{entered: make(chan struct{}, 100), gate: make(chan struct{})}
}

func (g *gateGame) Trigger(ctx context.Context, a string, h uint32) (game.TriggerResult, error) {
	g.entered <- struct{}{}
	<-g.gate
	return g.fakeGame.Trigger(ctx, a, h)
}

func newEngineWith(t testing.TB, g Game, kb Keyboard, opt Options, buttons map[string]*Button) *Engine {
	t.Helper()
	if opt.Debounce == 0 {
		opt.Debounce = time.Nanosecond // l'anti-rebond a ses propres tests
	}
	e, err := NewEngine(buttons, g, kb, opt)
	if err != nil {
		t.Fatal(err)
	}
	e.SetGameActions(true, []game.Action{{Name: "v_lights"}, {Name: "v_eject"}, {Name: "v_invoke_ping", Holdable: true}})
	return e
}

func statusChan() (func(Result), chan Result) {
	c := make(chan Result, 100)
	return func(r Result) { c <- r }, c
}

func wait[T any](t *testing.T, c <-chan T, what string) T {
	t.Helper()
	select {
	case v := <-c:
		return v
	case <-time.After(5 * time.Second):
		t.Fatalf("attendu : %s", what)
		panic("inatteignable")
	}
}

func wantEvents(t *testing.T, kb interface{ events() []string }, want ...string) {
	t.Helper()
	if got := kb.events(); !slices.Equal(got, want) {
		t.Fatalf("frappes = %v, attendu %v", got, want)
	}
}

// Une tape rapide sur un bouton maintenu : le relâchement arrive alors que
// l'appui n'a pas encore enfoncé la touche. Il ne doit pas être perdu, sinon
// la touche reste enfoncée jusqu'à MaxKeyHold.
func TestQuickTapReleaseIsNotLost(t *testing.T) {
	kb := newGateKB()
	e := newEngineWith(t, &fakeGame{}, kb, Options{RequireForeground: true, MaxKeyHold: time.Hour},
		map[string]*Button{"boost": {Keys: "LShift", Mode: ModeHold}})
	out, results := statusChan()
	e.PressAsync(context.Background(), "tab", "boost", true, out, out)
	wait(t, kb.entered, "appui en cours")
	e.ReleaseAsync("tab", "boost", out) // la touche n'est pas encore enfoncée
	wantEvents(t, kb)
	close(kb.gate)
	if r := wait(t, results, "réponse à l'appui"); r.Status != StatusHolding {
		t.Fatalf("première réponse = %+v", r)
	}
	if r := wait(t, results, "relâchement"); r.Status != StatusReleased {
		t.Fatalf("deuxième réponse = %+v", r)
	}
	wantEvents(t, kb, "down LShift", "up LShift")
}

// Même chose sans porte : l'ordre des appels suffit, quel que soit l'ordre
// dans lequel les tâches s'exécutent.
func TestQuickTapsAlwaysEndReleased(t *testing.T) {
	kb := &fakeKB{foreground: true}
	e := newEngineWith(t, &fakeGame{}, kb, Options{MaxKeyHold: time.Hour},
		map[string]*Button{"boost": {Keys: "LShift", Mode: ModeHold}})
	out, results := statusChan()
	const n = 200
	for i := range n {
		dev := fmt.Sprint("tab", i%7)
		e.lastPress = map[string]time.Time{}
		e.PressAsync(context.Background(), dev, "boost", true, out, out)
		e.ReleaseAsync(dev, "boost", out)
		for _, want := range []string{StatusHolding, StatusReleased} {
			if r := wait(t, results, want); r.Status != want {
				t.Fatalf("tape %d : %+v, attendu %s", i, r, want)
			}
		}
	}
	if got := kb.events(); len(got) != 2*n {
		t.Fatalf("%d frappes, attendu %d", len(got), 2*n)
	}
	if len(e.pending) != 0 || len(e.lanes) != 0 {
		t.Fatalf("appuis encore en mémoire : %d, %d", len(e.pending), len(e.lanes))
	}
}

// Deux appuis simultanés du même bouton n'enfoncent la touche qu'une fois.
func TestConcurrentPressesSendOneDown(t *testing.T) {
	kb := newGateKB()
	e := newEngineWith(t, &fakeGame{}, kb, Options{RequireForeground: true, MaxKeyHold: time.Hour},
		map[string]*Button{"boost": {Keys: "LShift", Mode: ModeHold}})
	out, results := statusChan()
	e.PressAsync(context.Background(), "tab", "boost", true, out, out)
	wait(t, kb.entered, "premier appui en cours")
	time.Sleep(time.Millisecond) // dépasse l'anti-rebond d'une nanoseconde
	if r := e.Press(context.Background(), "tab", "boost", true, out); r.Status != StatusHolding || r.Via != "" {
		t.Fatalf("deuxième appui = %+v", r)
	}
	close(kb.gate)
	wait(t, results, "réponse au premier appui")
	wantEvents(t, kb, "down LShift")
	e.Release("tab", "boost", out)
	wantEvents(t, kb, "down LShift", "up LShift")
}

// Un nouvel appui arrivé avant que l'ancien ait levé ses touches attend son
// tour : jamais deux « down » de suite.
func TestPressWaitsForPreviousKeysUp(t *testing.T) {
	kb := newGateKB()
	e := newEngineWith(t, &fakeGame{}, kb, Options{RequireForeground: true, MaxKeyHold: time.Hour},
		map[string]*Button{"boost": {Keys: "LShift", Mode: ModeHold}})
	out, results := statusChan()
	e.PressAsync(context.Background(), "tab", "boost", true, out, out)
	wait(t, kb.entered, "premier appui en cours")
	e.ReleaseAsync("tab", "boost", out)
	time.Sleep(time.Millisecond)
	e.PressAsync(context.Background(), "tab", "boost", true, out, out)
	e.ReleaseAsync("tab", "boost", out)
	close(kb.gate)
	for range 4 {
		wait(t, results, "deux appuis et deux relâchements")
	}
	wantEvents(t, kb, "down LShift", "up LShift", "down LShift", "up LShift")
}

// Un bouton lent ne bloque ni l'appelant ni les autres boutons.
func TestSlowGameDoesNotBlockOtherButtons(t *testing.T) {
	g := newGateGame()
	kb := &fakeKB{foreground: true}
	e := newEngineWith(t, g, kb, Options{MaxKeyHold: time.Hour}, map[string]*Button{
		"lights": {Native: "v_lights"},
		"boost":  {Keys: "LShift", Mode: ModeHold},
	})
	slow, slowResults := statusChan()
	out, results := statusChan()
	e.PressAsync(context.Background(), "tab", "lights", true, slow, slow)
	wait(t, g.entered, "appel au jeu en cours")
	e.PressAsync(context.Background(), "tab", "boost", true, out, out)
	e.ReleaseAsync("tab", "boost", out)
	wait(t, results, "appui de l'autre bouton")
	wait(t, results, "relâchement de l'autre bouton")
	wantEvents(t, kb, "down LShift", "up LShift")
	if len(slowResults) != 0 {
		t.Fatal("le jeu n'a pas encore répondu")
	}
	close(g.gate)
	if r := wait(t, slowResults, "réponse du jeu"); r.Status != "OK" {
		t.Fatalf("résultat = %+v", r)
	}
}

// Action native maintenue : la durée est celle du doigt, même si la suite
// s'exécute plus tard.
func TestNativeHoldQuickTap(t *testing.T) {
	g := &fakeGame{}
	e := newEngineWith(t, g, &fakeKB{}, Options{}, map[string]*Button{"ping": {Native: "v_invoke_ping", Mode: ModeHold}})
	out, results := statusChan()
	e.PressAsync(context.Background(), "tab", "ping", true, out, out)
	finish := e.end("tab", "ping", out)
	if finish == nil {
		t.Fatal("le relâchement doit trouver l'appui")
	}
	time.Sleep(120 * time.Millisecond) // tâche retardée : ne compte pas
	finish()
	if r := wait(t, results, "appui"); r.Status != StatusHolding || r.Via != "native" {
		t.Fatalf("appui = %+v", r)
	}
	if r := wait(t, results, "réponse du jeu"); r.Status != "OK" {
		t.Fatalf("relâchement = %+v", r)
	}
	if len(g.holds) != 1 || g.holds[0] != 50 {
		t.Fatalf("durée = %v, attendu le minimum de 50 ms", g.holds)
	}
}

// Bouton protégé relâché aussitôt : annulé, rien ne part, et HOLDING arrive
// avant CANCELLED.
func TestProtectedQuickTapIsCancelled(t *testing.T) {
	g := &fakeGame{}
	e := newEngineWith(t, g, &fakeKB{}, Options{}, map[string]*Button{"eject": {Native: "v_eject", Protect: ProtectHold, HoldMs: 300}})
	out, results := statusChan()
	run := e.begin("tab", "eject", true, out)
	e.ReleaseAsync("tab", "eject", out) // avant même que l'appui ait répondu
	time.Sleep(350 * time.Millisecond)  // la durée de l'appui long est passée
	if len(results) != 0 {
		t.Fatal("rien ne doit partir avant la réponse à l'appui")
	}
	run(context.Background(), out)
	if r := wait(t, results, "HOLDING"); r.Status != StatusHolding {
		t.Fatalf("première réponse = %+v", r)
	}
	if r := wait(t, results, "CANCELLED"); r.Status != StatusCancelled {
		t.Fatalf("deuxième réponse = %+v", r)
	}
	if len(g.calls) != 0 {
		t.Fatalf("appels au jeu = %v", g.calls)
	}
}

// Touche refusée (jeu en arrière-plan, erreur) : rien à relâcher, une seule
// réponse, et le bouton reste utilisable ensuite.
func TestFailedHoldLeavesNothingPending(t *testing.T) {
	cases := map[string]struct {
		set    func(*fakeKB)
		status string
	}{
		"arrière-plan": {func(k *fakeKB) { k.foreground = false }, StatusNotForeground},
		"erreur":       {func(k *fakeKB) { k.err = errors.New("refusé") }, StatusError},
		"indisponible": {func(k *fakeKB) { k.err = ErrUnsupported }, StatusUnavailable},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			kb := newGateKB()
			c.set(&kb.fakeKB)
			e := newEngineWith(t, &fakeGame{}, kb, Options{RequireForeground: true}, map[string]*Button{"boost": {Keys: "LShift", Mode: ModeHold}})
			out, results := statusChan()
			// Relâché pendant que l'appui démarre, puis l'appui échoue.
			e.PressAsync(context.Background(), "tab", "boost", true, out, out)
			wait(t, kb.entered, "appui en cours")
			finish := e.end("tab", "boost", out)
			close(kb.gate)
			finish()
			if r := wait(t, results, "refus"); r.Status != c.status {
				t.Fatalf("réponse = %+v, attendu %s", r, c.status)
			}
			if len(results) != 0 {
				t.Fatalf("réponse en trop : %+v", <-results)
			}
			wantEvents(t, kb)
			// Appui refusé sans relâchement : rien ne reste non plus.
			time.Sleep(time.Millisecond)
			if r := e.Press(context.Background(), "tab", "boost", true, out); r.Status != c.status {
				t.Fatalf("deuxième appui = %+v", r)
			}
			if len(e.pending) != 0 || len(e.lanes) != 0 {
				t.Fatal("appui refusé encore en mémoire")
			}
			kb.foreground, kb.err = true, nil
			time.Sleep(time.Millisecond)
			if r := e.Press(context.Background(), "tab", "boost", true, out); r.Status != StatusHolding {
				t.Fatalf("appui suivant = %+v", r)
			}
			e.ReleaseAll("tab")
		})
	}
}

// Déconnexion pendant que l'appui démarre : la touche est quand même levée.
func TestReleaseAllWaitsForStartingPress(t *testing.T) {
	kb := newGateKB()
	e := newEngineWith(t, &fakeGame{}, kb, Options{RequireForeground: true, MaxKeyHold: time.Hour},
		map[string]*Button{"boost": {Keys: "LShift", Mode: ModeHold}})
	out, _ := statusChan()
	e.PressAsync(context.Background(), "tab", "boost", true, out, out)
	wait(t, kb.entered, "appui en cours")
	done := make(chan struct{})
	go func() { e.ReleaseAll("tab"); close(done) }()
	close(kb.gate)
	wait(t, done, "fin de ReleaseAll")
	wantEvents(t, kb, "down LShift", "up LShift")
}

// ReleaseAll n'envoie rien pour une action native et ne touche pas aux autres
// appareils.
func TestReleaseAllOnlyThisDevice(t *testing.T) {
	g := &fakeGame{}
	kb := &fakeKB{foreground: true}
	e := newEngineWith(t, g, kb, Options{MaxKeyHold: time.Hour}, map[string]*Button{
		"ping":  {Native: "v_invoke_ping", Mode: ModeHold},
		"boost": {Keys: "LShift", Mode: ModeHold},
	})
	out, results := statusChan()
	e.Press(context.Background(), "tab", "ping", true, out)
	e.Press(context.Background(), "phone", "boost", true, out)
	e.ReleaseAll("tab")
	if len(g.calls) != 0 || len(results) != 0 {
		t.Fatalf("jeu %v, réponses %d : rien n'était attendu", g.calls, len(results))
	}
	wantEvents(t, kb, "down LShift")
	e.Release("phone", "boost", out)
	wantEvents(t, kb, "down LShift", "up LShift")
}

// La minuterie de sécurité d'un ancien appui ne coupe jamais le suivant.
func TestOldSafetyTimerDoesNotReleaseNewPress(t *testing.T) {
	kb := &fakeKB{foreground: true}
	e := newEngineWith(t, &fakeGame{}, kb, Options{MaxKeyHold: time.Hour}, map[string]*Button{"boost": {Keys: "LShift", Mode: ModeHold}})
	out, _ := statusChan()
	e.Press(context.Background(), "tab", "boost", true, out)
	old := e.pending[key("tab", "boost")]
	e.Release("tab", "boost", out)
	time.Sleep(time.Millisecond)
	e.Press(context.Background(), "tab", "boost", true, out)
	if e.claim(old) {
		t.Fatal("un appui terminé ne peut pas être repris")
	}
	if e.pending[key("tab", "boost")] == nil {
		t.Fatal("le nouvel appui doit rester en cours")
	}
	wantEvents(t, kb, "down LShift", "up LShift", "down LShift")
	e.ReleaseAll("tab")
}

// Beaucoup d'appareils et de boutons à la fois : chaque touche enfoncée est
// levée (à lancer aussi avec -race sur la CI).
func TestManyDevicesInParallel(t *testing.T) {
	kb := &fakeKB{foreground: true}
	buttons := map[string]*Button{}
	names := []string{"A", "B", "C", "D", "E", "F", "G", "H"}
	for _, n := range names {
		buttons[n] = &Button{Keys: n, Mode: ModeHold}
	}
	e := newEngineWith(t, &fakeGame{}, kb, Options{MaxKeyHold: time.Hour}, buttons)
	var wg sync.WaitGroup
	for i, n := range names {
		wg.Go(func() {
			dev := fmt.Sprint("dev", i)
			for range 50 {
				e.PressAsync(context.Background(), dev, n, true, func(Result) {}, func(Result) {})
				e.ReleaseAsync(dev, n, func(Result) {})
			}
			e.ReleaseAll(dev)
		})
	}
	wg.Wait()
	deadline := time.Now().Add(5 * time.Second)
	for {
		e.mu.Lock()
		left := len(e.pending) + len(e.lanes)
		e.mu.Unlock()
		if left == 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("%d appuis jamais terminés", left)
		}
		time.Sleep(time.Millisecond)
	}
	down := map[string]bool{}
	for _, ev := range kb.events() {
		var what, name string
		fmt.Sscan(ev, &what, &name)
		if down[name] == (what == "down") {
			t.Fatalf("frappes mal alternées pour %s", name)
		}
		down[name] = what == "down"
	}
	for n, d := range down {
		if d {
			t.Errorf("%s reste enfoncée", n)
		}
	}
}
