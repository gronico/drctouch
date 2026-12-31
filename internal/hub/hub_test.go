package hub

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/game"
	"drctouch/internal/security"
	"drctouch/internal/state"
	"drctouch/internal/testnet"

	"github.com/coder/websocket"
)

type fakeAuth map[string]security.Device

func (f fakeAuth) Authenticate(tok string) (security.Device, error) {
	d, ok := f[tok]
	if !ok {
		return security.Device{}, security.ErrBadToken
	}
	return d, nil
}

type okGame struct {
	mu    sync.Mutex
	calls []string
}

func (g *okGame) Trigger(_ context.Context, a string, _ uint32) (game.TriggerResult, error) {
	g.mu.Lock()
	g.calls = append(g.calls, a)
	g.mu.Unlock()
	return game.TriggerResult{Status: "OK"}, nil
}

type env struct {
	srv    *httptest.Server
	store  *state.Store
	game   *okGame
	hub    *Hub
	client *http.Client
}

func newEnv(t *testing.T) *env {
	t.Helper()
	store := state.NewStore()
	g := &okGame{}
	eng, err := actions.NewEngine(map[string]*actions.Button{"lights": {Native: "v_lights"}}, g, nil, actions.Options{})
	if err != nil {
		t.Fatal(err)
	}
	eng.SetGameActions(true, []game.Action{{Name: "v_lights"}})
	auth := fakeAuth{
		"tab":   {ID: "tab", Name: "Tablette"},
		"phone": {ID: "phone", Name: "Téléphone"},
	}
	h := New(store, eng, auth, Options{Interval: 20 * time.Millisecond, SkipRequestCheck: true,
		Hello: func(security.Device) map[string]any { return map[string]any{"version": "test"} },
		Link:  func() (string, string) { return "connected", "" }})
	// Socket locale plutôt que TCP : l'analyse web d'un antivirus (AVG)
	// gardait ouvertes des connexions que le serveur avait coupées.
	srv := httptest.NewUnstartedServer(h)
	ln, err := testnet.Server(srv)
	if err != nil {
		t.Fatal(err)
	}
	srv.Start()
	t.Cleanup(srv.Close)
	return &env{srv: srv, store: store, game: g, hub: h, client: &http.Client{Transport: testnet.Transport(nil, ln)}}
}

type wsClient struct {
	t    *testing.T
	conn *websocket.Conn
}

func (e *env) dial(t *testing.T, token string) *wsClient {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(e.srv.URL, "http"), &websocket.DialOptions{HTTPClient: e.client})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.CloseNow() })
	c := &wsClient{t: t, conn: conn}
	c.send(map[string]any{"t": "auth", "token": token})
	return c
}

func (c *wsClient) send(v any) {
	b, _ := json.Marshal(v)
	if err := c.conn.Write(context.Background(), websocket.MessageText, b); err != nil {
		c.t.Fatal(err)
	}
}

// next lit jusqu'à un message du type demandé.
func (c *wsClient) next(typ string) map[string]any {
	c.t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	for {
		_, b, err := c.conn.Read(ctx)
		if err != nil {
			c.t.Fatalf("attente de %s : %v", typ, err)
		}
		var m map[string]any
		json.Unmarshal(b, &m)
		if m["t"] == typ {
			return m
		}
	}
}

func TestBadTokenRejected(t *testing.T) {
	e := newEnv(t)
	c := e.dial(t, "inconnu")
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_, _, err := c.conn.Read(ctx)
	if websocket.CloseStatus(err) != 4001 {
		t.Fatalf("fermeture 4001 attendue, obtenu %v", err)
	}
}

func TestHelloStateAndDelta(t *testing.T) {
	e := newEnv(t)
	e.store.Publish(state.Values{"vehicle.speed": 10.0, "actor.health": 100.0}, 1)
	c := e.dial(t, "tab")
	c.send(map[string]any{"t": "subscribe", "page": "tout"})
	h := c.next("hello")
	if h["version"] != "test" || h["device"].(map[string]any)["name"] != "Tablette" {
		t.Fatalf("hello = %#v", h)
	}
	if l := c.next("link"); l["game"] != "connected" {
		t.Fatalf("link = %#v", l)
	}
	s := c.next("state")
	if s["values"].(map[string]any)["vehicle.speed"] != 10.0 {
		t.Fatalf("state = %#v", s)
	}
	e.store.Publish(state.Values{"vehicle.speed": 20.0, "actor.health": 100.0}, 2)
	d := c.next("delta")
	vals := d["values"].(map[string]any)
	if len(vals) != 1 || vals["vehicle.speed"] != 20.0 {
		t.Fatalf("delta = %#v", d)
	}
	e.store.Publish(state.Values{"actor.health": 100.0}, 3)
	d = c.next("delta")
	if v, ok := d["values"].(map[string]any)["vehicle.speed"]; !ok || v != nil {
		t.Fatalf("un chemin disparu doit arriver à null : %#v", d)
	}
}

func TestTwoDevicesTwoPages(t *testing.T) {
	e := newEnv(t)
	e.store.Publish(state.Values{"vehicle.speed": 10.0, "actor.state.operator_mode": "MINING"}, 1)
	vol := e.dial(t, "tab")
	mine := e.dial(t, "phone")
	vol.next("hello")
	mine.next("hello")
	vol.send(map[string]any{"t": "subscribe", "page": "vol", "paths": []string{"vehicle"}})
	mine.send(map[string]any{"t": "subscribe", "page": "minage", "paths": []string{"actor.state.operator_mode"}})
	sv := vol.next("state")["values"].(map[string]any)
	sm := mine.next("state")["values"].(map[string]any)
	if len(sv) != 1 || sv["vehicle.speed"] != 10.0 {
		t.Fatalf("page vol : %#v", sv)
	}
	if len(sm) != 1 || sm["actor.state.operator_mode"] != "MINING" {
		t.Fatalf("page minage : %#v", sm)
	}
	e.store.Publish(state.Values{"vehicle.speed": 30.0, "actor.state.operator_mode": "MINING"}, 2)
	if d := vol.next("delta")["values"].(map[string]any); d["vehicle.speed"] != 30.0 {
		t.Fatalf("delta vol : %#v", d)
	}
	// Pages suivies : vérifiées avant la lecture avec délai ci-dessous, qui
	// ferme la connexion du téléphone quand le délai expire.
	pages := map[string]string{}
	for _, ci := range e.hub.Clients() {
		pages[ci.Name] = ci.Page
	}
	if pages["Tablette"] != "vol" || pages["Téléphone"] != "minage" {
		t.Errorf("pages suivies = %v", pages)
	}
	// La page minage ne reçoit rien pour un changement de vitesse.
	ctx, cancel := context.WithTimeout(context.Background(), 150*time.Millisecond)
	defer cancel()
	for {
		_, b, err := mine.conn.Read(ctx)
		if err != nil {
			break
		}
		if strings.Contains(string(b), `"delta"`) {
			t.Fatalf("la page minage ne doit pas recevoir la vitesse : %s", b)
		}
	}
}

func TestPressFromTwoDevices(t *testing.T) {
	e := newEnv(t)
	tab := e.dial(t, "tab")
	tab.next("hello")
	tab.send(map[string]any{"t": "press", "button": "lights", "id": 7})
	r := tab.next("result")
	if r["status"] != "OK" || r["id"] != 7.0 || r["via"] != "native" {
		t.Fatalf("résultat = %#v", r)
	}
	phone := e.dial(t, "phone")
	phone.next("hello")
	time.Sleep(250 * time.Millisecond) // au-delà de l'anti-rebond, commun à tous les appareils
	phone.send(map[string]any{"t": "press", "button": "lights", "id": 8})
	if r := phone.next("result"); r["status"] != "OK" || r["id"] != 8.0 {
		t.Fatalf("deuxième appareil : %#v", r)
	}
	if len(e.game.calls) != 2 {
		t.Errorf("appels au jeu : %v", e.game.calls)
	}
}

func TestEventsAndPing(t *testing.T) {
	e := newEnv(t)
	c := e.dial(t, "tab")
	c.next("hello")
	e.store.Emit(state.Event{Type: "TAKEOFF"})
	if ev := c.next("event")["event"].(map[string]any); ev["type"] != "TAKEOFF" {
		t.Fatalf("événement = %#v", ev)
	}
	c.send(map[string]any{"t": "ping", "ts": 123})
	if p := c.next("pong"); p["ts"] != 123.0 {
		t.Fatalf("pong = %#v", p)
	}
}

// Un appareil qui ne lit plus rien ne doit pas retarder les autres.
func TestFrozenDeviceDoesNotBlockOthers(t *testing.T) {
	e := newEnv(t)
	frozen := e.dial(t, "phone") // abonné à tout, mais ne lira jamais
	frozen.send(map[string]any{"t": "subscribe"})
	live := e.dial(t, "tab")
	live.send(map[string]any{"t": "subscribe", "paths": []string{"vehicle"}})
	live.next("state")
	for i := 0; i < 200; i++ {
		e.store.Publish(state.Values{"vehicle.speed": float64(i), "big": strings.Repeat("x", 4096)}, int64(i))
		time.Sleep(2 * time.Millisecond)
	}
	// On mesure le délai du dernier état seulement : les 200 envois précédents
	// prennent un temps variable selon la charge de la machine de CI.
	start := time.Now()
	e.store.Publish(state.Values{"vehicle.speed": 9999.0}, 999)
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		d := live.next("delta")
		if d["values"].(map[string]any)["vehicle.speed"] == 9999.0 {
			if el := time.Since(start); el > time.Second {
				t.Fatalf("trop lent : %v", el)
			}
			return
		}
	}
	t.Fatal("l'appareil actif n'a pas reçu le dernier état")
}

func BenchmarkTenDevices(b *testing.B) {
	store := state.NewStore()
	auth := fakeAuth{}
	for i := 0; i < 10; i++ {
		auth[string(rune('a'+i))] = security.Device{ID: string(rune('a' + i))}
	}
	h := New(store, nil, auth, Options{Interval: 5 * time.Millisecond, SkipRequestCheck: true})
	srv := httptest.NewServer(h)
	defer srv.Close()
	var conns []*websocket.Conn
	for tok := range auth {
		conn, _, err := websocket.Dial(context.Background(), "ws"+strings.TrimPrefix(srv.URL, "http"), nil)
		if err != nil {
			b.Fatal(err)
		}
		b0, _ := json.Marshal(map[string]any{"t": "auth", "token": tok})
		conn.Write(context.Background(), websocket.MessageText, b0)
		b1, _ := json.Marshal(map[string]any{"t": "subscribe"})
		conn.Write(context.Background(), websocket.MessageText, b1)
		go func() {
			for {
				if _, _, err := conn.Read(context.Background()); err != nil {
					return
				}
			}
		}()
		conns = append(conns, conn)
	}
	vals := state.Values{}
	for i := 0; i < 200; i++ {
		vals[strings.Repeat("k", i%20)+string(rune('a'+i%26))+"."+string(rune(i))] = float64(i)
	}
	b.ResetTimer()
	for i := 0; b.Loop(); i++ {
		v := make(state.Values, len(vals))
		for k, x := range vals {
			v[k] = x
		}
		v["vehicle.speed"] = float64(i)
		store.Publish(v, int64(i))
	}
	b.StopTimer()
	for _, c := range conns {
		c.CloseNow()
	}
}

func TestDisconnectDevice(t *testing.T) {
	e := newEnv(t)
	tab := e.dial(t, "tab")
	tab.next("hello")
	phone := e.dial(t, "phone")
	phone.next("hello")
	if n := e.hub.Disconnect("tab"); n != 1 {
		t.Fatalf("1 connexion coupée attendue, obtenu %d", n)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	for {
		if _, _, err := tab.conn.Read(ctx); err != nil {
			if ctx.Err() != nil {
				t.Fatal("la tablette n'a pas été déconnectée")
			}
			break
		}
	}
	// L'autre appareil n'est pas touché.
	phone.send(map[string]any{"t": "ping", "ts": 7})
	if m := phone.next("pong"); m["ts"].(float64) != 7 {
		t.Fatalf("pong inattendu : %v", m)
	}
	if n := e.hub.Disconnect("inconnu"); n != 0 {
		t.Fatalf("aucune connexion attendue, obtenu %d", n)
	}
}

// Keep Alive : n'importe quel appareil l'allume ou l'éteint, tous voient l'état.
func TestKeepAlive(t *testing.T) {
	e := newEnv(t)
	var on atomic.Bool
	var sets atomic.Int32
	e.hub.opt.Modes = map[string]Mode{"keepalive": {
		Status: func() any { return map[string]bool{"on": on.Load()} },
		Set:    func(v bool) { sets.Add(1); on.Store(v) },
	}}
	tab := e.dial(t, "tab")
	tab.next("hello")
	if m := tab.next("mode"); m["name"] != "keepalive" || m["state"].(map[string]any)["on"] != false {
		t.Fatalf("état initial = %v", m)
	}
	phone := e.dial(t, "phone")
	phone.next("hello")
	phone.next("mode")
	tab.send(map[string]any{"t": "mode", "name": "inconnu", "on": true}) // ignoré
	tab.send(map[string]any{"t": "mode", "name": "keepalive", "on": true})
	for _, c := range []*wsClient{tab, phone} {
		if st := c.next("mode")["state"].(map[string]any); st["on"] != true {
			t.Fatalf("état diffusé = %v", st)
		}
	}
	phone.send(map[string]any{"t": "mode", "name": "keepalive", "on": false})
	for _, c := range []*wsClient{tab, phone} {
		if st := c.next("mode")["state"].(map[string]any); st["on"] != false {
			t.Fatalf("éteint par le téléphone : état diffusé = %v", st)
		}
	}
	if n := sets.Load(); n != 2 {
		t.Fatalf("%d réglages, 2 attendus", n)
	}
}

// Le thème d'un appareil : reçu dans le hello, enregistré à son nom seulement,
// refusé avec un message s'il est inconnu.
func TestThemePerDevice(t *testing.T) {
	reg, err := security.OpenRegistry(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	tokens := map[string]string{}
	for _, name := range []string{"Tablette", "Téléphone"} {
		if _, tokens[name], err = reg.Pair(reg.NewPairing().Code, name); err != nil {
			t.Fatal(err)
		}
	}
	e := newEnv(t)
	e.hub.auth, e.hub.opt.SetTheme = reg, reg.SetTheme
	set := func(name, choice string) {
		c := e.dial(t, tokens[name])
		c.next("hello")
		c.send(map[string]any{"t": "theme", "theme": map[string]any{"choice": choice, "fallback": "argo", "at": 7}})
		c.send(map[string]any{"t": "ping", "ts": 1})
		c.next("pong") // les messages sont traités dans l'ordre
	}
	set("Tablette", "drake")
	set("Téléphone", "auto")
	for name, want := range map[string]string{"Tablette": "drake", "Téléphone": "auto"} {
		c := e.dial(t, tokens[name])
		th, _ := c.next("hello")["device"].(map[string]any)["theme"].(map[string]any)
		if th["choice"] != want || th["fallback"] != "argo" || th["at"] != 7.0 {
			t.Errorf("%s : thème = %v", name, th)
		}
	}
	c := e.dial(t, tokens["Tablette"])
	c.next("hello")
	c.send(map[string]any{"t": "theme", "theme": map[string]any{"choice": "zzz", "fallback": "argo", "at": 8}})
	if r := c.next("result"); r["status"] != "ERROR" || r["button"] != "theme" {
		t.Errorf("thème inconnu : %v", r)
	}
	if d, _ := reg.Authenticate(tokens["Tablette"]); d.Theme == nil || d.Theme.Choice != "drake" {
		t.Errorf("thème après un refus : %+v", d.Theme)
	}
}
