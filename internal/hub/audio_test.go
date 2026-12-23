package hub

import (
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"drctouch/internal/actions"
)

// fakeAudio remplace le mélangeur de volume.
type fakeAudio struct {
	mu       sync.Mutex
	version  uint64
	state    string
	levels   string
	applied  []string
	watchers atomic.Int32
}

func (f *fakeAudio) Snapshot() (uint64, json.RawMessage) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.version, json.RawMessage(f.state)
}

func (f *fakeAudio) Levels() json.RawMessage {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.levels == "" {
		return nil
	}
	return json.RawMessage(f.levels)
}

func (f *fakeAudio) Watch() func() {
	f.watchers.Add(1)
	var once sync.Once
	return func() { once.Do(func() { f.watchers.Add(-1) }) }
}

func (f *fakeAudio) Apply(raw []byte) error {
	if !strings.Contains(string(raw), `"op"`) {
		return errors.New("commande de son illisible")
	}
	f.mu.Lock()
	f.applied = append(f.applied, string(raw))
	f.mu.Unlock()
	return nil
}

func (f *fakeAudio) set(version uint64, state, levels string) {
	f.mu.Lock()
	f.version, f.state, f.levels = version, state, levels
	f.mu.Unlock()
}

func TestAudioPage(t *testing.T) {
	e := newEnv(t)
	fa := &fakeAudio{}
	fa.set(1, `{"available":true,"apps":[]}`, `{"output":40}`)
	e.hub.opt.Audio = fa

	tab := e.dial(t, "tab")
	tab.next("hello")
	// Sur une autre page : rien du son.
	tab.send(map[string]any{"t": "subscribe", "page": "diag", "paths": []string{"x"}})
	tab.next("state")
	time.Sleep(60 * time.Millisecond)
	if fa.watchers.Load() != 0 {
		t.Fatal("niveaux suivis hors de la page Son")
	}
	tab.send(map[string]any{"t": "subscribe", "page": AudioPage, "paths": []string{"audio"}})
	if a := tab.next("audio"); a["state"].(map[string]any)["available"] != true {
		t.Fatalf("état du son : %v", a)
	}
	if l := tab.next("levels"); l["levels"].(map[string]any)["output"] != 40.0 {
		t.Fatalf("niveaux : %v", l)
	}
	if fa.watchers.Load() != 1 {
		t.Fatalf("%d pages Son suivies", fa.watchers.Load())
	}
	// Nouvel état et nouveaux niveaux : envoyés.
	fa.set(2, `{"available":true,"apps":[{"id":"discord"}]}`, `{"output":55}`)
	if a := tab.next("audio"); len(a["state"].(map[string]any)["apps"].([]any)) != 1 {
		t.Fatalf("nouvel état : %v", a)
	}
	if l := tab.next("levels"); l["levels"].(map[string]any)["output"] != 55.0 {
		t.Fatalf("nouveaux niveaux : %v", l)
	}

	// Commandes : appliquées dans l'ordre.
	for _, v := range []string{"0.1", "0.2", "0.3"} {
		tab.send(map[string]any{"t": "audio", "id": 1, "audio": json.RawMessage(`{"op":"volume","target":"output","value":` + v + `}`)})
	}
	tab.send(map[string]any{"t": "audio", "id": 7, "audio": json.RawMessage(`{"x":1}`)})
	if r := tab.next("result"); r["status"] != actions.StatusError || r["id"] != 7.0 {
		t.Fatalf("commande invalide : %v", r)
	}
	fa.mu.Lock()
	got := strings.Join(fa.applied, " ")
	fa.mu.Unlock()
	if !strings.HasSuffix(got, `"value":0.3}`) || len(fa.applied) != 3 {
		t.Fatalf("commandes appliquées : %s", got)
	}

	// Un deuxième appareil règle le son aussi.
	phone := e.dial(t, "phone")
	phone.next("hello")
	phone.send(map[string]any{"t": "subscribe", "page": AudioPage, "paths": []string{"audio"}})
	phone.next("audio")
	phone.send(map[string]any{"t": "audio", "id": 3, "audio": json.RawMessage(`{"op":"mute","target":"output","on":true}`)})
	phone.send(map[string]any{"t": "ping", "ts": 1})
	phone.next("pong") // la commande, envoyée avant, est traitée
	fa.mu.Lock()
	last := fa.applied[len(fa.applied)-1]
	fa.mu.Unlock()
	if !strings.Contains(last, `"op":"mute"`) {
		t.Fatalf("commande du téléphone : %s", last)
	}
	if n := fa.watchers.Load(); n != 2 {
		t.Fatalf("%d pages Son suivies, 2 attendues", n)
	}

	// Quitter la page Son puis y revenir : l'état est renvoyé.
	tab.send(map[string]any{"t": "subscribe", "page": "diag", "paths": []string{"x"}})
	tab.next("state")
	tab.send(map[string]any{"t": "subscribe", "page": AudioPage, "paths": []string{"audio"}})
	tab.next("audio")
	// Déconnexion : plus suivie.
	phone.conn.CloseNow()
	deadline := time.Now().Add(3 * time.Second)
	for fa.watchers.Load() != 1 && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if n := fa.watchers.Load(); n != 1 {
		t.Fatalf("%d pages Son suivies après la déconnexion du téléphone", n)
	}
}
