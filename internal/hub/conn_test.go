package hub

import (
	"context"
	"slices"
	"testing"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/security"
	"drctouch/internal/state"
)

// Même appareil sur deux connexions, sans WebSocket : les messages sont donnés
// à receive, les réponses lues dans out.

func newReceiver(t *testing.T) (*client, *slowKB) {
	t.Helper()
	kb := &slowKB{delay: 5 * time.Millisecond}
	eng, err := actions.NewEngine(map[string]*actions.Button{
		"boost": {Keys: "LShift", Mode: actions.ModeHold},
		"fire":  {Keys: "A", Mode: actions.ModeHold},
		"eject": {Keys: "Y", Protect: actions.ProtectHold, HoldMs: 3600000},
	}, &okGame{}, kb, actions.Options{Debounce: time.Nanosecond, MaxKeyHold: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	h := New(state.NewStore(), eng, fakeAuth{}, Options{})
	return newConn(h, "tab"), kb
}

// newConn est une connexion de plus : le même appareil après une coupure ou
// dans un deuxième onglet, ou un autre appareil.
func newConn(h *Hub, device string) *client {
	dev := security.Device{ID: device, Role: security.RoleControl}
	return &client{h: h, dev: dev, act: h.engine.Connect(dev.ID), out: make(chan any, 64), cancel: func() {}}
}

func (c *client) say(kind, button string) {
	time.Sleep(time.Millisecond) // au-delà de l'anti-rebond de ces tests
	c.receive(context.Background(), inMsg{T: kind, Button: button})
}

func (c *client) wantStatus(t *testing.T, want string) {
	t.Helper()
	select {
	case m := <-c.out:
		if r := m.(map[string]any); r["status"] != want {
			t.Fatalf("réponse %v, attendu %s", r, want)
		}
	case <-time.After(5 * time.Second):
		t.Fatalf("aucune réponse, attendu %s", want)
	}
}

// L'ancienne connexion est vue morte après la reconnexion : elle ne rend que ce
// qu'elle tient, pas l'appui commencé sur la nouvelle.
func TestOldConnectionEndsAfterReconnect(t *testing.T) {
	old, kb := newReceiver(t)
	old.say("press", "boost")
	old.wantStatus(t, actions.StatusHolding)
	old.say("press", "eject")
	old.wantStatus(t, actions.StatusHolding)

	now := newConn(old.h, "tab")
	now.say("release", "eject") // renvoyé par la page à la reconnexion
	now.wantStatus(t, actions.StatusCancelled)
	now.say("press", "eject")
	now.wantStatus(t, actions.StatusHolding)
	now.say("press", "fire")
	now.wantStatus(t, actions.StatusHolding)

	old.release()
	if got := kb.events(); !slices.Equal(got, []string{"down LShift", "down A", "up LShift"}) {
		t.Fatalf("frappes : %v", got)
	}
	now.say("release", "eject")
	now.wantStatus(t, actions.StatusCancelled) // il était donc toujours en cours
	now.say("release", "fire")
	now.wantStatus(t, actions.StatusReleased)
	if got := kb.events(); len(got) != 4 || got[3] != "up A" {
		t.Fatalf("frappes : %v", got)
	}
}

// Révocation ou changement de rôle : tout ce que l'appareil tient est rendu,
// sur toutes ses connexions, et rien chez les autres.
func TestDisconnectReleasesEveryConnection(t *testing.T) {
	one, kb := newReceiver(t)
	two, phone := newConn(one.h, "tab"), newConn(one.h, "phone")
	cut := 0
	for _, c := range []*client{one, two, phone} {
		c.cancel = func() { cut++ }
		one.h.clients[c] = struct{}{}
	}
	one.say("press", "boost")
	one.wantStatus(t, actions.StatusHolding)
	two.say("press", "fire")
	two.wantStatus(t, actions.StatusHolding)
	phone.say("press", "eject")
	phone.wantStatus(t, actions.StatusHolding)

	if n := one.h.Disconnect("tab"); n != 2 || cut != 2 {
		t.Fatalf("%d connexions comptées, %d coupées, 2 attendues", n, cut)
	}
	got := kb.events()
	if len(got) != 4 || !slices.Contains(got, "up LShift") || !slices.Contains(got, "up A") {
		t.Fatalf("frappes : %v", got)
	}
	one.release() // la fermeture qui suit ne rend rien deux fois
	two.release()
	if n := len(kb.events()); n != 4 {
		t.Fatalf("%d frappes après la fermeture", n)
	}
	phone.say("release", "eject")
	phone.wantStatus(t, actions.StatusCancelled) // toujours en cours jusque-là
}
