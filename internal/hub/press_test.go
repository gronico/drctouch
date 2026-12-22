package hub

import (
	"slices"
	"sync"
	"testing"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/state"
)

// slowKB est un clavier dont chaque frappe prend un peu de temps : un
// relâchement traité trop tôt passerait devant l'appui.
type slowKB struct {
	mu    sync.Mutex
	log   []string
	delay time.Duration
}

func (k *slowKB) add(what string, keys []actions.Key) {
	k.mu.Lock()
	defer k.mu.Unlock()
	for _, x := range keys {
		k.log = append(k.log, what+" "+x.Name)
	}
}

func (k *slowKB) Down(keys []actions.Key) error {
	time.Sleep(k.delay)
	k.add("down", keys)
	return nil
}

func (k *slowKB) Up(keys []actions.Key) error { k.add("up", keys); return nil }

func (k *slowKB) GameForeground() (bool, error) { return true, nil }

func (k *slowKB) events() []string {
	k.mu.Lock()
	defer k.mu.Unlock()
	return slices.Clone(k.log)
}

// newHoldEnv remplace le moteur de newEnv par un bouton maintenu au clavier.
func newHoldEnv(t *testing.T) (*env, *slowKB) {
	t.Helper()
	e := newEnv(t)
	kb := &slowKB{delay: 10 * time.Millisecond}
	eng, err := actions.NewEngine(map[string]*actions.Button{"boost": {Keys: "LShift", Mode: actions.ModeHold}}, e.game, kb,
		actions.Options{Debounce: time.Nanosecond, MaxKeyHold: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	e.hub.engine = eng
	return e, kb
}

func TestQuickTapOverWebSocket(t *testing.T) {
	e, kb := newHoldEnv(t)
	tab := e.dial(t, "tab")
	tab.next("hello")
	for i := range 10 {
		tab.send(map[string]any{"t": "press", "button": "boost", "id": i + 1})
		tab.send(map[string]any{"t": "release", "button": "boost"})
		if r := tab.next("result"); r["status"] != actions.StatusHolding || r["id"] != float64(i+1) {
			t.Fatalf("tape %d, appui : %v", i, r)
		}
		if r := tab.next("result"); r["status"] != actions.StatusReleased {
			t.Fatalf("tape %d, relâchement : %v", i, r)
		}
		if got := kb.events(); len(got) != 2*(i+1) || got[2*i] != "down LShift" || got[2*i+1] != "up LShift" {
			t.Fatalf("tape %d, frappes : %v", i, got)
		}
	}
}

func TestDisconnectReleasesKeys(t *testing.T) {
	e, kb := newHoldEnv(t)
	e.store.Publish(state.Values{"a": 1.0}, 1)
	tab := e.dial(t, "tab")
	tab.next("hello")
	tab.send(map[string]any{"t": "press", "button": "boost", "id": 1})
	tab.next("result")
	e.hub.Disconnect("tab")
	deadline := time.Now().Add(5 * time.Second)
	for !slices.Equal(kb.events(), []string{"down LShift", "up LShift"}) {
		if time.Now().After(deadline) {
			t.Fatalf("la touche n'est pas levée : %v", kb.events())
		}
		time.Sleep(5 * time.Millisecond)
	}
}
