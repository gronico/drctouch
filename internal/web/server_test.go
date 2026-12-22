package web

import (
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"drctouch/internal/security"
	"drctouch/internal/ships"
)

func newServer(t *testing.T) (*Server, *[]string) {
	t.Helper()
	reg, err := security.OpenRegistry(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	var cut []string
	s := New(Deps{
		Registry:   reg,
		WS:         http.NotFoundHandler(),
		CADER:      func() []byte { return []byte{0x30, 0x00} },
		Status:     func() Status { return Status{Version: "test"} },
		HTTPSURLs:  func() []string { return []string{"https://192.168.1.10:8443"} },
		SetupURLs:  func() []string { return []string{"http://192.168.1.10:8080"} },
		Disconnect: func(id string) { cut = append(cut, id) },
		AdminKey:   "cle",
	})
	return s, &cut
}

func req(h http.Handler, method, target, remote, host, key, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, target, strings.NewReader(body))
	r.RemoteAddr = remote
	r.Host = host
	if key != "" {
		r.Header.Set("X-Admin-Key", key)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestSecurityHeaders(t *testing.T) {
	s, _ := newServer(t)
	w := req(s.HTTPSHandler(), "GET", "/", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
	if w.Code != 200 {
		t.Fatalf("page : %d", w.Code)
	}
	csp := w.Header().Get("Content-Security-Policy")
	if !strings.Contains(csp, "default-src 'self'") || !strings.Contains(csp, "frame-ancestors 'none'") {
		t.Fatalf("CSP : %q", csp)
	}
	if w.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatal("nosniff absent")
	}
}

func TestRequestChecks(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	// Adresse publique refusée.
	if w := req(h, "GET", "/", "8.8.8.8:5000", "192.168.1.10:8443", "", ""); w.Code != http.StatusForbidden {
		t.Fatalf("adresse publique : %d", w.Code)
	}
	// Nom d'hôte étranger (rebinding DNS) refusé.
	if w := req(h, "GET", "/", "192.168.1.20:5000", "evil.example.com", "", ""); w.Code != http.StatusForbidden {
		t.Fatalf("hôte étranger : %d", w.Code)
	}
}

func TestAdminOnlyFromPC(t *testing.T) {
	s, _ := newServer(t)
	h := s.SetupHandler()
	if w := req(h, "GET", "/admin/api/status", "192.168.1.20:5000", "192.168.1.10:8080", "cle", ""); w.Code != http.StatusForbidden {
		t.Fatalf("administration depuis la tablette : %d", w.Code)
	}
	if w := req(h, "GET", "/admin/api/status", "127.0.0.1:5000", "localhost:8080", "", ""); w.Code != http.StatusUnauthorized {
		t.Fatalf("sans clé : %d", w.Code)
	}
	if w := req(h, "GET", "/admin/api/status", "127.0.0.1:5000", "localhost:8080", "cle", ""); w.Code != 200 {
		t.Fatalf("avec clé : %d", w.Code)
	}
	// La page d'installation ne sert ni la page de jeu ni le WebSocket.
	if w := req(h, "GET", "/ws", "192.168.1.20:5000", "192.168.1.10:8080", "", ""); w.Code == 200 {
		t.Fatal("le WebSocket ne doit pas être servi en HTTP")
	}
}

func TestPairRevokeDisconnects(t *testing.T) {
	s, cut := newServer(t)
	admin := s.SetupHandler()
	w := req(admin, "POST", "/admin/api/pairing", "127.0.0.1:5000", "localhost:8080", "cle", `{"role":"control"}`)
	var p map[string]any
	json.Unmarshal(w.Body.Bytes(), &p)
	if p["pair_qr"] == nil || p["setup_qr"] == nil {
		t.Fatalf("QR codes absents : %v", p)
	}
	w = req(s.HTTPSHandler(), "POST", "/api/pair", "192.168.1.20:5000", "192.168.1.10:8443", "", `{"code":"`+p["code"].(string)+`","name":"iPad"}`)
	if w.Code != 200 {
		t.Fatalf("appairage : %d %s", w.Code, w.Body)
	}
	var r struct {
		Device struct{ ID string } `json:"device"`
	}
	json.Unmarshal(w.Body.Bytes(), &r)
	if w := req(admin, "POST", "/admin/api/devices/"+r.Device.ID+"/role", "127.0.0.1:5000", "localhost:8080", "cle", `{"role":"read"}`); w.Code != 200 {
		t.Fatalf("rôle : %d", w.Code)
	}
	if w := req(admin, "POST", "/admin/api/devices/"+r.Device.ID+"/revoke", "127.0.0.1:5000", "localhost:8080", "cle", `{}`); w.Code != 200 {
		t.Fatalf("révocation : %d", w.Code)
	}
	if len(*cut) != 2 || (*cut)[0] != r.Device.ID {
		t.Fatalf("connexions coupées : %v", *cut)
	}
}

func TestDocsServed(t *testing.T) {
	s, _ := newServer(t)
	for _, h := range []http.Handler{s.HTTPSHandler(), s.SetupHandler()} {
		w := req(h, "GET", "/docs/", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
		if w.Code != 200 || !strings.Contains(w.Body.String(), "guide.md") {
			t.Fatalf("sommaire : %d", w.Code)
		}
		w = req(h, "GET", "/docs/guide.md", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
		if w.Code != 200 || !strings.Contains(w.Body.String(), "<table>") || !strings.Contains(w.Header().Get("Content-Type"), "text/html") {
			t.Fatalf("guide en HTML : %d", w.Code)
		}
		w = req(h, "GET", "/docs/guide.md?format=md", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
		if !strings.HasPrefix(w.Body.String(), "# Guide") || !strings.Contains(w.Header().Get("Content-Type"), "markdown") {
			t.Fatalf("source Markdown : %q", w.Header().Get("Content-Type"))
		}
		if w := req(h, "GET", "/docs/inconnu.md", "192.168.1.20:5000", "192.168.1.10:8443", "", ""); w.Code != 404 {
			t.Fatalf("page inconnue : %d", w.Code)
		}
		// Même contrôle réseau que le reste du serveur.
		if w := req(h, "GET", "/docs/", "8.8.8.8:5000", "192.168.1.10:8443", "", ""); w.Code != http.StatusForbidden {
			t.Fatalf("adresse publique : %d", w.Code)
		}
	}
}

func TestShipImage(t *testing.T) {
	s, _ := newServer(t)
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "RSI_Aurora_MR.jpg"), []byte("\xff\xd8\xffimage"), 0o644)
	s.d.Ships = &ships.Finder{Dir: dir, Offline: true}
	h := s.HTTPSHandler()
	const tab, host = "192.168.1.20:5000", "192.168.1.10:8443"
	w := req(h, "GET", "/api/vaisseau/image?c=RSI_Aurora_MR&n=RSI+Aurora+Mk+I+MR", tab, host, "", "")
	if w.Code != 200 || w.Header().Get("Content-Type") != "image/jpeg" || w.Header().Get("Last-Modified") == "" {
		t.Fatalf("image : %d %v", w.Code, w.Header())
	}
	w = req(h, "GET", "/api/vaisseau/info?c=RSI_Aurora_MR", tab, host, "", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"source":"joueur"`) || strings.Contains(w.Body.String(), dir) {
		t.Fatalf("info : %d %s", w.Code, w.Body)
	}
	for _, target := range []string{
		"/api/vaisseau/image?c=Inconnu",
		"/api/vaisseau/image?c=..%2F..%2Fdevices",
		"/api/vaisseau/image?c=RSI_Aurora_MR&n=" + strings.Repeat("x", 200),
		"/api/vaisseau/info?c=..%2Fx",
	} {
		if w := req(h, "GET", target, tab, host, "", ""); w.Code != 404 {
			t.Errorf("%s : %d", target, w.Code)
		}
	}
	// Depuis Internet : refusé comme le reste.
	if w := req(h, "GET", "/api/vaisseau/image?c=RSI_Aurora_MR", "8.8.8.8:5000", host, "", ""); w.Code != 403 {
		t.Errorf("hors réseau local : %d", w.Code)
	}
}

func TestSetupPageAdminLinkOnlyOnPC(t *testing.T) {
	s, _ := newServer(t)
	s.d.LocalIPs = func() []net.IP { return []net.IP{net.ParseIP("192.168.1.10")} }
	h := s.SetupHandler()
	for _, c := range []struct {
		remote, host string
		want         bool
	}{
		{"127.0.0.1:5000", "localhost:8080", true},
		{"192.168.1.10:5000", "192.168.1.10:8080", true},  // le PC par son adresse réseau
		{"192.168.1.20:5000", "192.168.1.10:8080", false}, // une tablette
	} {
		w := req(h, "GET", "/", c.remote, c.host, "", "")
		has := strings.Contains(w.Body.String(), "/admin#k=cle")
		if w.Code != 200 || has != c.want {
			t.Errorf("%s : code %d, lien %v", c.remote, w.Code, has)
		}
	}
}

func TestShipModel(t *testing.T) {
	s, _ := newServer(t)
	dir := t.TempDir()
	s.d.Ships = &ships.Finder{Dir: dir, Offline: true}
	h := s.HTTPSHandler()
	const tab, host = "192.168.1.20:5000", "192.168.1.10:8443"
	w := req(h, "GET", "/api/vaisseau/modele?c=AEGS_Gladius&n=Aegis+Gladius", tab, host, "", "")
	if w.Code != 200 || strings.Contains(w.Body.String(), "ctm") {
		t.Fatalf("sans modèle : %d %s", w.Code, w.Body)
	}
	os.MkdirAll(filepath.Join(dir, "auto"), 0o755)
	os.WriteFile(filepath.Join(dir, "auto", "AEGS_Gladius.rsi.json"), []byte(`{"name":"Gladius","ctm":"https://robertsspaceindustries.com/media/x/source/G.ctm","page":"https://robertsspaceindustries.com/pledge/ships/gladius/Gladius","v":2}`), 0o644)
	w = req(h, "GET", "/api/vaisseau/modele?c=AEGS_Gladius", tab, host, "", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"ctm":"https://robertsspaceindustries.com/media/x/source/G.ctm"`) {
		t.Fatalf("modèle : %d %s", w.Code, w.Body)
	}
	// Caractéristiques : tirées de la liste RSI gardée sur le PC.
	w = req(h, "GET", "/api/vaisseau/stats?c=AEGS_Gladius&n=Aegis+Gladius", tab, host, "", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"error"`) {
		t.Fatalf("sans liste : %d %s", w.Code, w.Body)
	}
	os.WriteFile(filepath.Join(dir, "rsi-vaisseaux-2.json"), []byte(`[{"name":"Gladius","url":"/pledge/ships/gladius/Gladius","code":"AEGS","stats":{"manufacturer":"Aegis Dynamics","length":21,"weapons":[{"size":3,"count":3}]}}]`), 0o644)
	s.d.Ships = &ships.Finder{Dir: dir, Offline: true} // nouveau démarrage : l'échec précédent est oublié
	w = req(h, "GET", "/api/vaisseau/stats?c=AEGS_Gladius&n=Aegis+Gladius", tab, host, "", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"manufacturer":"Aegis Dynamics"`) || !strings.Contains(w.Body.String(), `"name":"Gladius"`) {
		t.Fatalf("caractéristiques : %d %s", w.Code, w.Body)
	}
	// Données de jeu (Star Citizen Wiki) : gardées sur le PC.
	w = req(h, "GET", "/api/vaisseau/combat?c=AEGS_Gladius&n=Aegis+Gladius", tab, host, "", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"error"`) {
		t.Fatalf("sans données de jeu : %d %s", w.Code, w.Body)
	}
	os.WriteFile(filepath.Join(dir, "auto", "AEGS_Gladius.combat.json"), []byte(`{"v":1,"title":"Gladius","page":"https://starcitizen.tools/Gladius","hull_hp":6110,"shield_hp":6336}`), 0o644)
	w = req(h, "GET", "/api/vaisseau/combat?c=AEGS_Gladius&n=Aegis+Gladius", tab, host, "", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"hull_hp":6110`) || !strings.Contains(w.Body.String(), `"shield_hp":6336`) {
		t.Fatalf("données de jeu : %d %s", w.Code, w.Body)
	}
	if w := req(h, "GET", "/api/vaisseau/combat?c=..%2Fx", tab, host, "", ""); w.Code != 404 {
		t.Errorf("combat, classe invalide : %d", w.Code)
	}
	if w := req(h, "GET", "/api/vaisseau/combat?c=AEGS_Gladius", "8.8.8.8:5000", host, "", ""); w.Code != 403 {
		t.Errorf("combat depuis Internet : %d", w.Code)
	}
	if w := req(h, "GET", "/api/vaisseau/stats?c=..%2Fx", tab, host, "", ""); w.Code != 404 {
		t.Errorf("stats, classe invalide : %d", w.Code)
	}
	if w := req(h, "GET", "/api/vaisseau/modele?c=..%2Fx", tab, host, "", ""); w.Code != 404 {
		t.Errorf("classe invalide : %d", w.Code)
	}
	csp := w.Header().Get("Content-Security-Policy")
	if !strings.Contains(csp, "connect-src 'self' https://robertsspaceindustries.com https://media.robertsspaceindustries.com;") {
		t.Errorf("CSP : %s", csp)
	}
}

// Le jeu ne donne que l'état allumé ou éteint des systèmes, pas leur niveau :
// la page Énergie ne doit plus dessiner de jauges dans ses colonnes.
func TestEnergyPanelHasNoGauges(t *testing.T) {
	for _, f := range append(pageScripts(t), "style.css") {
		if strings.Contains(pageFile(t, f), "pp-gauge") {
			t.Errorf("%s : les jauges du panneau d'énergie doivent avoir disparu", f)
		}
	}
	if !strings.Contains(pageFile(t, "power.js"), `cls: "pp-toggle"`) {
		t.Error("le bouton ON / OFF de chaque colonne doit rester")
	}
}

// Le bouton Keep Alive reste petit : pas toute la largeur de la carte, pas
// plus haut qu'un bouton ordinaire.
func TestKeepAliveButtonIsSmall(t *testing.T) {
	b, err := staticFS.ReadFile("static/style.css")
	if err != nil {
		t.Fatal(err)
	}
	var rule string
	for _, line := range strings.Split(string(b), "\n") {
		if strings.HasPrefix(line, `.w[data-type="keepalive"] .ka-btn {`) {
			rule = line
		}
	}
	if rule == "" {
		t.Fatal("règle du bouton Keep Alive introuvable")
	}
	if strings.Contains(rule, "width: 100%") || strings.Contains(rule, "min-height: 64px") {
		t.Errorf("le bouton Keep Alive doit être petit : %s", rule)
	}
}

// L'explication sous le bouton Keep Alive dit ce qu'il fait, en une phrase.
func TestKeepAliveExplanation(t *testing.T) {
	const want = "Active la lampe et accroupis le personnage au hasard toutes les 2 à 3 minutes."
	if !strings.Contains(pageFile(t, "widgets.js"), want) {
		t.Errorf("l'explication du Keep Alive doit dire : %s", want)
	}
	for _, name := range pageScripts(t) {
		if strings.Contains(pageFile(t, name), "lampe et/ou accroupi") {
			t.Errorf("%s : l'ancienne explication du Keep Alive doit avoir disparu", name)
		}
	}
}

// Suite de la page Diagnostic : script servi par la page des tablettes, chargé après
// app.js, sans innerHTML pour les textes du jeu ni nom d'action libre.
func TestDebugTabServed(t *testing.T) {
	s, _ := newServer(t)
	w := req(s.HTTPSHandler(), "GET", "/", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
	page := w.Body.String()
	app, dbg := strings.Index(page, `<script src="/app.js">`), strings.Index(page, `<script src="/debug.js">`)
	if app < 0 || dbg < app {
		t.Fatalf("debug.js doit être chargé après app.js : %d, %d", app, dbg)
	}
	w = req(s.HTTPSHandler(), "GET", "/debug.js", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
	if w.Code != 200 || !strings.Contains(w.Header().Get("Content-Type"), "javascript") {
		t.Fatalf("debug.js : %d %q", w.Code, w.Header().Get("Content-Type"))
	}
	js := w.Body.String()
	if strings.Contains(js, "innerHTML") {
		t.Error("debug.js ne doit pas utiliser innerHTML")
	}
	if strings.Contains(js, `t: "press"`) {
		t.Error("debug.js doit passer par un bouton de la page (makeWidget, identifiant de bouton), pas envoyer d'appui lui-même")
	}
	nav := pageFile(t, "nav.js")
	if !strings.Contains(nav, `paths: everything ? [""] : [...paths]`) || !strings.Contains(nav, "if (everything) addDebugSections(root, ") {
		t.Error("nav.js : la page Diagnostic doit s'abonner à tout l'état et montrer la suite")
	}
	if !strings.Contains(js, `const DIAG_PAGE = { id: "diag"`) || strings.Contains(js+nav, "DEBUG_PAGE") {
		t.Error("un seul onglet Diagnostic attendu, sans onglet Debug à part")
	}
}

// Check boutons : un bouton à état (state_path) hors panneau d'énergie reçoit
// un interrupteur, et la feuille de style le dessine (curseur à droite quand
// il est allumé, bouton qui reste sombre).
func TestCheckButtons(t *testing.T) {
	js := pageFile(t, "buttons.js")
	for _, want := range []string{`if (w.state_path && !w.cls) {`, `node.classList.add("check")`, `el("span", "sw")`, `setAttr(node, "aria-pressed", on)`} {
		if !strings.Contains(js, want) {
			t.Errorf("buttons.js : %s absent", want)
		}
	}
	css, err := staticFS.ReadFile("static/style.css")
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		`.btn.check { justify-content: space-between;`,
		`.btn.check .sw { position: relative; flex: none; width: 46px; height: 26px;`,
		`.btn.check.on .sw { border-color: var(--ok); background: var(--ok);`,
		`.btn.check.on .sw::after { left: 23px;`,
		// Allumé, seul l'interrupteur change : ni fond de couleur, ni filet vert des autres boutons.
		`.btn.check.on { box-shadow: var(--relief); }`,
	} {
		if !strings.Contains(string(css), want) {
			t.Errorf("règle absente de style.css : %s", want)
		}
	}
}

// Carte groupée « inline » (Instruments de vol) : widgets.js la reconnaît, et la
// feuille de style met les mesures côte à côte, deux par ligne sur téléphone.
func TestInlineGroupStyle(t *testing.T) {
	if !strings.Contains(pageFile(t, "widgets.js"), `w.style === "inline"`) {
		t.Error("widgets.js doit reconnaître le style inline des cartes groupées")
	}
	css, err := staticFS.ReadFile("static/style.css")
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		`.w[data-type="group"].inline .grp { grid-auto-flow: column;`,
		`html.narrow .w[data-type="group"].inline .grp { grid-auto-flow: row; grid-template-columns: 1fr 1fr;`,
		`.w[data-type="group"].inline .grp-val { font-size: 34px;`,
	} {
		if !strings.Contains(string(css), want) {
			t.Errorf("règle absente de style.css : %s", want)
		}
	}
}

func TestDocCaptures(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	const tab, host = "192.168.1.20:5000", "192.168.1.10:8443"
	w := req(h, "GET", "/docs/captures/deck-xl-tablette.png", tab, host, "", "")
	if w.Code != 200 || w.Header().Get("Content-Type") != "image/png" || !strings.HasPrefix(w.Body.String(), "\x89PNG") {
		t.Fatalf("capture : %d %s", w.Code, w.Header().Get("Content-Type"))
	}
	for _, bad := range []string{"/docs/captures/..%2Fguide.md", "/docs/captures/absente.png", "/docs/captures/x.svg"} {
		if w := req(h, "GET", bad, tab, host, "", ""); w.Code != 404 {
			t.Errorf("%s : %d", bad, w.Code)
		}
	}
	// La page du guide montre les captures.
	if w := req(h, "GET", "/docs/guide.md", tab, host, "", ""); !strings.Contains(w.Body.String(), `<img src="captures/deck-xl-tablette.png"`) {
		t.Error("le guide doit afficher la capture de l'onglet Deck")
	}
}
