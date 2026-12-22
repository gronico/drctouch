package hub

import (
	"context"
	"testing"
	"time"
)

// Un automatisme allumé puis éteint aussitôt finit éteint, même si l'allumage prend du temps et si
// un autre appareil s'en mêle. La lecture des messages, elle, n'attend pas.
func TestModeOrder(t *testing.T) {
	started, finish := make(chan bool), make(chan struct{})
	tab, _ := newReceiver(t)
	tab.h.opt.Modes = map[string]Mode{"keepalive": {
		Status: func() any { return nil },
		Set:    func(on bool) { started <- on; <-finish },
	}}
	phone := newConn(tab.h, "phone")
	ask := func(c *client, on bool) {
		c.receive(context.Background(), inMsg{T: "mode", Name: "keepalive", On: on})
	}
	want := func(on bool) {
		t.Helper()
		select {
		case got := <-started:
			if got != on {
				t.Fatalf("réglage %v, attendu %v", got, on)
			}
		case <-time.After(5 * time.Second):
			t.Fatalf("réglage %v jamais appliqué", on)
		}
	}
	ask(tab, true)
	want(true) // en cours : les demandes suivantes attendent
	ask(tab, false)
	ask(phone, true)
	ask(tab, false)
	finish <- struct{}{}
	want(false)
	finish <- struct{}{}
	select {
	case on := <-started:
		t.Fatalf("réglage de trop : %v", on)
	case <-time.After(50 * time.Millisecond):
	}
	ask(phone, true) // la suite repart normalement
	want(true)
	finish <- struct{}{}
}
