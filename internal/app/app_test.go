package app

import (
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"grotouch/internal/actions"
	"grotouch/internal/secret"
	"grotouch/internal/testnet"

	"github.com/coder/websocket"
)

type recKB struct {
	mu  sync.Mutex
	log []string
}

func (k *recKB) Down(keys []actions.Key) error {
	k.mu.Lock()
	defer k.mu.Unlock()
	for _, x := range keys {
		k.log = append(k.log, "down "+x.Name)
	}
	return nil
}
func (k *recKB) Up(keys []actions.Key) error {
	k.mu.Lock()
	defer k.mu.Unlock()
	for _, x := range keys {
		k.log = append(k.log, "up "+x.Name)
	}
	return nil
}
func (k *recKB) GameForeground() (bool, error) { return true, nil }
func (k *recKB) events() []string {
	k.mu.Lock()
	defer k.mu.Unlock()
	return append([]string(nil), k.log...)
}

type harness struct {
	t      *testing.T
	app    *App
	kb     *recKB
	client *http.Client
	https  string
	setup  string
}

func start(t *testing.T) *harness {
	t.Helper()
	return startIn(t, t.TempDir())
}

// startIn démarre GroTouch sur un dossier de données préparé à l'avance.
func startIn(t *testing.T, dir string) *harness {
	t.Helper()
	// Sockets locales plutôt que TCP : l'analyse web d'un antivirus (AVG)
	// s'interposait et présentait son propre certificat.
	httpsLn, err := testnet.Listen()
	if err != nil {
		t.Fatal(err)
	}
	setupLn, err := testnet.Listen()
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	ready := make(chan *App, 1)
	kb := &recKB{}
	done := make(chan error, 1)
	go func() {
		done <- Run(ctx, Options{
			DataDir: dir, Fake: true, HTTPSListener: httpsLn, SetupListener: setupLn,
			Box: secret.Plain{}, Keyboard: kb, Ready: func(a *App) { ready <- a },
		})
	}()
	var a *App
	select {
	case a = <-ready:
	case err := <-done:
		t.Fatalf("démarrage : %v", err)
	case <-time.After(10 * time.Second):
		t.Fatal("démarrage trop long")
	}
	t.Cleanup(func() {
		cancel()
		select {
		case err := <-done:
			if err != nil {
				t.Errorf("arrêt : %v", err)
			}
		case <-time.After(5 * time.Second):
			t.Error("arrêt trop long")
		}
	})
	roots := x509.NewCertPool()
	roots.AppendCertsFromPEM(a.Certs.CAPEM())
	_, hp, _ := net.SplitHostPort(a.HTTPSAddr.String())
	_, sp, _ := net.SplitHostPort(a.SetupAddr.String())
	return &harness{
		t: t, app: a, kb: kb,
		client: &http.Client{Timeout: 5 * time.Second, Transport: testnet.Transport(&tls.Config{RootCAs: roots}, httpsLn, setupLn)},
		https:  "https://127.0.0.1:" + hp,
		setup:  "http://localhost:" + sp,
	}
}

func (h *harness) do(method, url string, body any, key string) (int, map[string]any) {
	h.t.Helper()
	var r io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		r = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, url, r)
	req.Header.Set("Content-Type", "application/json")
	if key != "" {
		req.Header.Set("X-Admin-Key", key)
	}
	resp, err := h.client.Do(req)
	if err != nil {
		h.t.Fatal(err)
	}
	defer resp.Body.Close()
	var out map[string]any
	json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out
}

func (h *harness) pairDevice(role, name string) string {
	h.t.Helper()
	code, p := h.do("POST", h.setup+"/admin/api/pairing", map[string]string{"role": role}, h.app.AdminKey)
	if code != 200 || p["code"] == nil || p["pair_qr"] == "" {
		h.t.Fatalf("création du code : %d %v", code, p)
	}
	code, r := h.do("POST", h.https+"/api/pair", map[string]string{"code": p["code"].(string), "name": name}, "")
	if code != 200 {
		h.t.Fatalf("appairage : %d %v", code, r)
	}
	return r["token"].(string)
}

type ws struct {
	t    *testing.T
	conn *websocket.Conn
}

func (h *harness) dial(token string) *ws {
	h.t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, strings.Replace(h.https, "https", "wss", 1)+"/ws", &websocket.DialOptions{HTTPClient: h.client})
	if err != nil {
		h.t.Fatal(err)
	}
	h.t.Cleanup(func() { conn.CloseNow() })
	// Le hello (boutons, pages, partie debug) dépasse la limite de 32 Ko de
	// la bibliothèque ; un navigateur n'en a pas.
	conn.SetReadLimit(1 << 20)
	c := &ws{t: h.t, conn: conn}
	c.send(map[string]any{"t": "auth", "token": token})
	return c
}

func (c *ws) send(v any) {
	b, _ := json.Marshal(v)
	if err := c.conn.Write(context.Background(), websocket.MessageText, b); err != nil {
		c.t.Fatal(err)
	}
}

func (c *ws) until(desc string, f func(map[string]any) bool) map[string]any {
	c.t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	for {
		_, b, err := c.conn.Read(ctx)
		if err != nil {
			c.t.Fatalf("%s : %v", desc, err)
		}
		var m map[string]any
		json.Unmarshal(b, &m)
		if f(m) {
			return m
		}
	}
}

func isType(t string) func(map[string]any) bool {
	return func(m map[string]any) bool { return m["t"] == t }
}

func TestEndToEnd(t *testing.T) {
	h := start(t)

	// Page d'installation en HTTP : certificat et instructions, rien de sensible.
	resp, err := h.client.Get(h.setup + "/")
	if err != nil || resp.StatusCode != 200 {
		t.Fatalf("page d'installation : %v", err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if !bytes.Contains(body, []byte("Télécharger le certificat")) {
		t.Error("page d'installation incomplète")
	}
	resp, _ = h.client.Get(h.setup + "/ca.crt")
	der, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if _, err := x509.ParseCertificate(der); err != nil {
		t.Errorf("certificat téléchargé invalide : %v", err)
	}

	// Administration : clé obligatoire.
	if code, _ := h.do("GET", h.setup+"/admin/api/status", nil, ""); code != http.StatusUnauthorized {
		t.Errorf("administration sans clé : %d", code)
	}
	if code, _ := h.do("GET", h.setup+"/admin/api/status", nil, "mauvaise"); code != http.StatusUnauthorized {
		t.Errorf("administration avec une mauvaise clé : %d", code)
	}

	tok := h.pairDevice("control", "Tablette test")
	c := h.dial(tok)
	hello := c.until("hello", isType("hello"))
	if hello["layout"] == nil || hello["buttons"].(map[string]any)["gear"] == nil {
		t.Fatalf("hello incomplet : %v", hello)
	}
	c.until("jeu connecté", func(m map[string]any) bool { return m["t"] == "link" && m["game"] == "connected" })
	c.send(map[string]any{"t": "subscribe", "page": "vol", "paths": []string{"vehicle"}})
	c.until("vitesse", func(m map[string]any) bool {
		v, _ := m["values"].(map[string]any)
		_, ok := v["vehicle.flight.instruments.speed"]
		return ok
	})

	// Attendre que la liste des actions natives soit chargée.
	deadline := time.Now().Add(5 * time.Second)
	for {
		_, st := h.do("GET", h.setup+"/admin/api/status", nil, h.app.AdminKey)
		if n, _ := st["status"].(map[string]any)["game_actions"].(float64); n > 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("actions natives jamais chargées")
		}
		time.Sleep(50 * time.Millisecond)
	}

	// Action native : le train rentre, l'état et l'événement suivent.
	c.send(map[string]any{"t": "press", "button": "gear", "id": 1})
	r := c.until("résultat train", func(m map[string]any) bool { return m["t"] == "result" && m["id"] == 1.0 })
	if r["status"] != "OK" || r["via"] != "native" {
		t.Fatalf("train : %v", r)
	}
	c.until("train rentré", func(m map[string]any) bool {
		v, _ := m["values"].(map[string]any)
		return v["vehicle.flight.state.gear"] == "RETRACTED"
	})

	// Touches simulées : bouton sans action native.
	c.send(map[string]any{"t": "press", "button": "decoy", "id": 2})
	r = c.until("résultat leurres", func(m map[string]any) bool { return m["t"] == "result" && m["id"] == 2.0 })
	if r["status"] != "KEYS_SENT" {
		t.Fatalf("leurres : %v", r)
	}
	if ev := h.kb.events(); len(ev) != 2 || ev[0] != "down H" {
		t.Errorf("frappes : %v", ev)
	}

	// Un nom d'action libre ne passe jamais.
	c.send(map[string]any{"t": "press", "button": "v_self_destruct", "id": 3})
	r = c.until("bouton inconnu", func(m map[string]any) bool { return m["t"] == "result" && m["id"] == 3.0 })
	if r["status"] != "UNKNOWN_BUTTON" {
		t.Fatalf("action libre : %v", r)
	}

	// Révocation : l'appareil est refusé à la connexion suivante.
	_, st := h.do("GET", h.setup+"/admin/api/status", nil, h.app.AdminKey)
	devs := st["status"].(map[string]any)["devices"].([]any)
	id := devs[0].(map[string]any)["id"].(string)
	if code, _ := h.do("POST", fmt.Sprintf("%s/admin/api/devices/%s/revoke", h.setup, id), map[string]any{}, h.app.AdminKey); code != 200 {
		t.Fatal("révocation refusée")
	}
	// La connexion déjà ouverte est coupée tout de suite.
	rctx, rcancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer rcancel()
	for {
		if _, _, err := c.conn.Read(rctx); err != nil {
			if rctx.Err() != nil {
				t.Fatal("la connexion de l'appareil révoqué est restée ouverte")
			}
			break
		}
	}
	c2 := h.dial(tok)
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_, _, err = c2.conn.Read(ctx)
	if websocket.CloseStatus(err) != 4001 {
		t.Fatalf("appareil révoqué : %v", err)
	}
}

func TestTwoDevicesIndependentPages(t *testing.T) {
	h := start(t)
	tab := h.dial(h.pairDevice("control", "Tablette"))
	phone := h.dial(h.pairDevice("read", "Téléphone"))
	tab.until("hello", isType("hello"))
	phone.until("hello", isType("hello"))
	tab.send(map[string]any{"t": "subscribe", "page": "vol", "paths": []string{"vehicle.flight"}})
	phone.send(map[string]any{"t": "subscribe", "page": "perso", "paths": []string{"actor.vitals"}})

	onlyPrefix := func(c *ws, prefix string) {
		t.Helper()
		got := 0
		end := time.Now().Add(600 * time.Millisecond)
		for time.Now().Before(end) && got < 3 {
			m := c.until("données", func(m map[string]any) bool { return m["t"] == "delta" || m["t"] == "state" })
			for k := range m["values"].(map[string]any) {
				if !strings.HasPrefix(k, prefix) {
					t.Errorf("%s reçu par une page abonnée à %s", k, prefix)
				}
			}
			got++
		}
	}
	onlyPrefix(tab, "vehicle.flight")
	onlyPrefix(phone, "actor.vitals")

	// Le téléphone en lecture seule ne peut rien déclencher.
	phone.send(map[string]any{"t": "press", "button": "lights", "id": 9})
	if r := phone.until("refus", isType("result")); r["status"] != "NOT_ALLOWED" {
		t.Fatalf("lecture seule : %v", r)
	}
}

// Latence de bout en bout : de la trame produite par le jeu à sa réception
// par la page, à travers gRPC, l'état, le hub et le WebSocket TLS.
func TestLatency(t *testing.T) {
	if testing.Short() {
		t.Skip("test de performance")
	}
	h := start(t)
	c := h.dial(h.pairDevice("control", "Mesure"))
	c.until("hello", isType("hello"))
	c.send(map[string]any{"t": "subscribe", "page": "vol", "paths": []string{"vehicle.flight.instruments"}})
	var worst, total time.Duration
	n := 0
	for n < 30 {
		m := c.until("delta", isType("delta"))
		ts, ok := m["time_ms"].(float64)
		if !ok || ts == 0 {
			continue
		}
		d := time.Since(time.UnixMilli(int64(ts)))
		total += d
		worst = max(worst, d)
		n++
	}
	avg := total / time.Duration(n)
	t.Logf("latence jeu → page : moyenne %v, pire %v (sur %d envois)", avg, worst, n)
	// Intervalle d'envoi 100 ms + trames à 20/s : la moyenne doit rester sous 150 ms.
	if avg > 150*time.Millisecond || worst > 400*time.Millisecond {
		t.Errorf("latence trop élevée : moyenne %v, pire %v", avg, worst)
	}
}
