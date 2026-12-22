package actions

import (
	"context"
	"testing"
	"time"
)

// Appuis par connexion : même appareil (« tab ») après une coupure, ou ouvert
// dans deux onglets.

func newConnEngine(t *testing.T, kb Keyboard) (*Engine, *fakeGame) {
	g := &fakeGame{}
	return newEngineWith(t, g, kb, Options{MaxKeyHold: time.Hour, ConfirmWindow: time.Hour}, map[string]*Button{
		"boost": {Keys: "LShift", Mode: ModeHold},
		"fire":  {Keys: "A", Mode: ModeHold},
		"ping":  {Native: "v_invoke_ping", Mode: ModeHold},
		"eject": {Native: "v_eject", Protect: ProtectHold, HoldMs: 3600000},
		"short": {Native: "v_eject", Protect: ProtectHold, HoldMs: 30},
		"sd":    {Native: "v_eject", Protect: ProtectConfirm, HoldMs: 1},
	}), g
}

// tabConn est une connexion et ce qu'elle a reçu.
type tabConn struct {
	*Conn
	out func(Result)
	got chan Result
}

func connect(e *Engine, device string) *tabConn {
	out, got := statusChan()
	return &tabConn{Conn: e.Connect(device), out: out, got: got}
}

func (c *tabConn) want(t *testing.T, status string) Result {
	t.Helper()
	r := wait(t, c.got, status)
	if r.Status != status {
		t.Fatalf("réponse %+v, attendu %s", r, status)
	}
	return r
}

func (c *tabConn) press(t *testing.T, button string) {
	t.Helper()
	time.Sleep(time.Millisecond) // au-delà de l'anti-rebond de ces tests
	c.PressAsync(context.Background(), button, true, c.out, c.out)
	c.want(t, StatusHolding)
}

func (c *tabConn) release(button string) { c.ReleaseAsync(button, c.out) }

// holder est la connexion qui tient un bouton de « tab » ; nil si aucune.
func holder(e *Engine, button string) *Conn {
	e.mu.Lock()
	defer e.mu.Unlock()
	if p := e.pending[key("tab", button)]; p != nil {
		return p.conn
	}
	return nil
}

func TestCloseReleasesOnlyItsOwn(t *testing.T) {
	kb := &fakeKB{foreground: true}
	e, _ := newConnEngine(t, kb)
	a, b := connect(e, "tab"), connect(e, "tab")
	a.press(t, "boost")
	b.press(t, "fire")
	b.press(t, "eject")
	a.Close()
	wantEvents(t, kb, "down LShift", "down A", "up LShift")
	if holder(e, "eject") != b.Conn {
		t.Fatal("fermer un onglet ne doit pas annuler l'appui de l'autre")
	}
	b.Close()
	wantEvents(t, kb, "down LShift", "down A", "up LShift", "up A")
	if len(e.pending) != 0 || len(e.lanes) != 0 {
		t.Fatal("appuis encore en mémoire")
	}
}

// L'action d'un appui fait après la reconnexion part, même si l'ancienne
// connexion se ferme pendant ce temps.
func TestPressAfterReconnectStillFires(t *testing.T) {
	e, g := newConnEngine(t, &fakeKB{})
	old, now := connect(e, "tab"), connect(e, "tab")
	now.press(t, "short")
	old.Close()
	now.want(t, "OK")
	if len(g.calls) != 1 {
		t.Fatalf("appels au jeu : %v", g.calls)
	}
}

// Le relâchement renvoyé par la page arrive sur une autre connexion que celle
// de l'appui : il l'annule quand même.
func TestResentReleaseCancelsOldPress(t *testing.T) {
	e, g := newConnEngine(t, &fakeKB{})
	old, now := connect(e, "tab"), connect(e, "tab")
	old.press(t, "eject")
	now.release("eject")
	now.want(t, StatusCancelled)
	if holder(e, "eject") != nil {
		t.Fatal("l'ancien appui doit être annulé")
	}
	now.press(t, "eject")
	old.Close()
	if holder(e, "eject") != now.Conn {
		t.Fatal("le nouvel appui doit rester en cours")
	}
	now.release("eject")
	now.want(t, StatusCancelled)
	if len(g.calls) != 0 {
		t.Fatalf("appels au jeu : %v", g.calls)
	}
}

// Un doigt levé dans un onglet ne termine pas l'appui d'un autre, ni celui d'un
// autre appareil.
func TestReleaseFromOtherTabIgnored(t *testing.T) {
	kb := &fakeKB{foreground: true}
	e, _ := newConnEngine(t, kb)
	a, b, phone := connect(e, "tab"), connect(e, "tab"), connect(e, "phone")
	b.press(t, "eject")
	b.release("eject")
	b.want(t, StatusCancelled)

	a.press(t, "eject")
	a.press(t, "boost")
	for _, other := range []*tabConn{b, phone} {
		if other.end("eject", other.out) != nil || other.end("boost", other.out) != nil {
			t.Fatal("ce relâchement ne doit rien terminer")
		}
	}
	if holder(e, "eject") != a.Conn || holder(e, "boost") != a.Conn {
		t.Fatal("les appuis doivent rester en cours")
	}
	a.Close()
	wantEvents(t, kb, "down LShift", "up LShift")
}

// Même bouton protégé touché depuis une autre connexion : l'ancien appui est
// annulé, le nouveau repart de zéro.
func TestProtectedPressTakenOver(t *testing.T) {
	e, g := newConnEngine(t, &fakeKB{})
	old, now := connect(e, "tab"), connect(e, "tab")
	old.press(t, "eject")
	e.mu.Lock()
	first := e.pending[key("tab", "eject")]
	e.mu.Unlock()
	now.press(t, "eject")
	old.want(t, StatusCancelled)
	e.mu.Lock()
	p := e.pending[key("tab", "eject")]
	fresh := p != nil && p.conn == now.Conn && p.start.After(first.start)
	e.mu.Unlock()
	if !fresh || e.claim(first) {
		t.Fatal("seul le nouvel appui doit être en cours, compté depuis zéro")
	}
	now.Close()
	if len(g.calls) != 0 {
		t.Fatalf("appels au jeu : %v", g.calls)
	}
}

// Touche encore enfoncée par l'ancienne connexion : elle passe au nouvel appui
// sans être levée, et se lève une seule fois, avec lui.
func TestHeldKeyTakenOver(t *testing.T) {
	kb := &fakeKB{foreground: true}
	e, _ := newConnEngine(t, kb)
	old, now := connect(e, "tab"), connect(e, "tab")
	old.press(t, "boost")
	now.press(t, "boost")
	if old.end("boost", old.out) != nil {
		t.Fatal("l'ancienne connexion ne tient plus la touche")
	}
	old.Close()
	wantEvents(t, kb, "down LShift")
	now.release("boost")
	now.want(t, StatusReleased)
	wantEvents(t, kb, "down LShift", "up LShift")
	if len(e.pending) != 0 || len(e.lanes) != 0 {
		t.Fatal("appuis encore en mémoire")
	}
}

// Même chose quand l'ancien appui n'a pas fini d'enfoncer la touche, et que le
// nouveau est déjà relâché.
func TestHeldKeyTakenOverWhileStarting(t *testing.T) {
	kb := newGateKB()
	g := &fakeGame{}
	e := newEngineWith(t, g, kb, Options{RequireForeground: true, MaxKeyHold: time.Hour},
		map[string]*Button{"boost": {Keys: "LShift", Mode: ModeHold}})
	old, now := connect(e, "tab"), connect(e, "tab")
	old.PressAsync(context.Background(), "boost", true, old.out, old.out)
	wait(t, kb.entered, "appui en cours")
	time.Sleep(time.Millisecond)
	now.PressAsync(context.Background(), "boost", true, now.out, now.out)
	now.release("boost")
	wantEvents(t, kb)
	close(kb.gate)
	now.want(t, StatusHolding)
	now.want(t, StatusReleased)
	wantEvents(t, kb, "down LShift", "up LShift")
}

// La sécurité (MaxKeyHold) protège aussi une touche reprise.
func TestTakenOverKeyKeepsSafetyTimer(t *testing.T) {
	kb := &fakeKB{foreground: true}
	e, _ := newConnEngine(t, kb)
	old, now := connect(e, "tab"), connect(e, "tab")
	old.press(t, "boost")
	now.press(t, "boost")
	e.mu.Lock()
	timer := e.pending[key("tab", "boost")].timer
	e.mu.Unlock()
	if timer == nil {
		t.Fatal("aucune sécurité sur la touche reprise")
	}
	timer.Reset(0) // le délai est écoulé
	now.want(t, StatusReleased)
	wantEvents(t, kb, "down LShift", "up LShift")
}

// Action native maintenue : le jeu ne reçoit que le nouvel appui.
func TestNativeHoldTakenOver(t *testing.T) {
	e, g := newConnEngine(t, &fakeKB{})
	old, now := connect(e, "tab"), connect(e, "tab")
	old.press(t, "ping")
	now.press(t, "ping")
	old.Close()
	now.release("ping")
	now.want(t, "OK")
	if len(g.calls) != 1 || len(old.got) != 0 {
		t.Fatalf("appels au jeu : %v, %d réponses à l'ancienne connexion", g.calls, len(old.got))
	}
}

// Une demande de confirmation appartient à la connexion qui l'a faite ; son
// jeton ne vaut que pour l'appareil.
func TestConfirmBelongsToConnection(t *testing.T) {
	e, g := newConnEngine(t, &fakeKB{})
	ask := func(c *tabConn) string {
		c.press(t, "sd")
		return c.want(t, StatusConfirmRequired).Token
	}
	a, b := connect(e, "tab"), connect(e, "tab")
	fromA, fromB, stolen := ask(a), ask(b), ask(b)
	a.Close()
	if r := e.Confirm(context.Background(), "tab", fromA); r.Status != StatusConfirmExpired {
		t.Fatalf("connexion fermée : %+v", r)
	}
	if r := e.Confirm(context.Background(), "phone", stolen); r.Status != StatusConfirmExpired {
		t.Fatalf("autre appareil : %+v", r)
	}
	if r := e.Confirm(context.Background(), "tab", fromB); r.Status != "OK" {
		t.Fatalf("connexion ouverte : %+v", r)
	}
	if len(g.calls) != 1 {
		t.Fatalf("appels au jeu : %v", g.calls)
	}
}

// Le doigt se lève après la demande de confirmation : ce relâchement en retard ne répond rien, et la
// demande reste valable.
func TestLateReleaseKeepsConfirm(t *testing.T) {
	e, g := newConnEngine(t, &fakeKB{})
	c := connect(e, "tab")
	c.press(t, "sd")
	tok := c.want(t, StatusConfirmRequired).Token
	if finish := c.end("sd", c.out); finish != nil {
		t.Fatal("l'appui est déjà terminé : rien à relâcher")
	}
	if r := e.Confirm(context.Background(), "tab", tok); r.Status != "OK" || len(g.calls) != 1 {
		t.Fatalf("confirmation : %+v, appels au jeu : %v", r, g.calls)
	}
}

// Demandes de confirmation laissées sans réponse : les anciennes sont oubliées à la demande suivante,
// même venue d'une autre connexion. Tout juste expirée, une demande répond encore avec son bouton.
func TestOldConfirmsForgotten(t *testing.T) {
	e, g := newConnEngine(t, &fakeKB{})
	a, b := e.Connect("tab"), e.Connect("phone")
	expired := func(tok string, ago time.Duration) {
		e.mu.Lock()
		defer e.mu.Unlock()
		c := e.confirms[tok]
		c.expires = time.Now().Add(-ago)
		e.confirms[tok] = c
	}
	old, late := a.newConfirm("sd"), a.newConfirm("sd")
	expired(old, confirmKept+time.Second)
	expired(late, time.Second)
	live := b.newConfirm("sd")
	e.mu.Lock()
	_, hasOld := e.confirms[old]
	n := len(e.confirms)
	e.mu.Unlock()
	if hasOld || n != 2 {
		t.Fatalf("ancienne demande gardée : %v, %d demandes", hasOld, n)
	}
	if r := e.Confirm(context.Background(), "tab", late); r.Status != StatusConfirmExpired || r.Button != "sd" {
		t.Fatalf("demande tout juste expirée : %+v", r)
	}
	if r := e.Confirm(context.Background(), "tab", old); r.Status != StatusConfirmExpired || r.Button != "" {
		t.Fatalf("demande oubliée : %+v", r)
	}
	if r := e.Confirm(context.Background(), "phone", live); r.Status != "OK" || len(g.calls) != 1 {
		t.Fatalf("demande en cours : %+v, appels au jeu : %v", r, g.calls)
	}
}

// Révocation ou changement de rôle : tout est rendu, sur toutes les connexions.
func TestReleaseAllEveryConnection(t *testing.T) {
	kb := &fakeKB{foreground: true}
	e, _ := newConnEngine(t, kb)
	a, b := connect(e, "tab"), connect(e, "tab")
	b.press(t, "sd")
	tok := b.want(t, StatusConfirmRequired).Token
	a.press(t, "boost")
	b.press(t, "eject")
	e.ReleaseAll("tab")
	wantEvents(t, kb, "down LShift", "up LShift")
	if len(e.pending) != 0 {
		t.Fatal("appuis encore en cours")
	}
	if r := e.Confirm(context.Background(), "tab", tok); r.Status != StatusConfirmExpired {
		t.Fatalf("demande gardée : %+v", r)
	}
}
