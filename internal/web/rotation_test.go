package web

import (
	"encoding/json"
	"strings"
	"testing"
)

// L'appareil tourne lui-même la page : plus de bouton ni d'angle choisi à la main, l'ancien réglage est
// effacé, et rien ne bloque un sens (manifeste, scripts). La version est en haut de la suite de Diagnostic.
func TestRotationFollowsDevice(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	get := func(path string) string {
		return req(h, "GET", path, "192.168.1.20:5000", "192.168.1.10:8443", "", "").Body.String()
	}
	if page := get("/"); strings.Contains(page, `id="rotate"`) || strings.Contains(page, "rotation-core.js") || strings.Contains(page, `id="version"`) {
		t.Error("bouton de rotation ou numéro de version encore dans la barre")
	}
	var manifest struct{ Orientation string }
	if err := json.Unmarshal([]byte(get("/manifest.webmanifest")), &manifest); err != nil || manifest.Orientation != "any" {
		t.Errorf("manifeste : sens %q, any attendu (%v)", manifest.Orientation, err)
	}
	if !strings.Contains(pageFile(t, "screen.js"), `localStorage.removeItem("drctouch.rotation");`) {
		t.Error("screen.js : l'ancien angle doit être effacé")
	}
	for _, name := range pageScripts(t) {
		for _, bad := range []string{"orientation.lock", "RotationCore", "showVersion", "drctouch-rotation"} {
			if strings.Contains(pageFile(t, name), bad) {
				t.Errorf("%s : %s doit avoir disparu", name, bad)
			}
		}
	}
	css, _ := staticFS.ReadFile("static/style.css")
	for _, bad := range []string{"rot-90", "--rot-w", "#rotate"} {
		if strings.Contains(string(css), bad) {
			t.Errorf("style.css : %s doit avoir disparu", bad)
		}
	}
	deck := pageFile(t, "deck.js")
	if !strings.Contains(deck, `addEventListener("resize", deckScreenChanged)`) || !strings.Contains(deck, `addEventListener("drctouch-layout", deckScreenChanged)`) {
		t.Error("deck.js : la taille des touches doit suivre l'écran")
	}
	dbg := pageFile(t, "debug.js")
	if !strings.Contains(dbg, `el("p", "dbg-version", "DRCTouch "`) || !strings.Contains(dbg, "bar.node.prepend(version)") {
		t.Error("debug.js : la version doit être affichée en haut de la suite de Diagnostic")
	}
}

// Onglet Son en dernier, poussé tout à droite des onglets, contre l'état du jeu.
func TestSonTabLast(t *testing.T) {
	a := pageFile(t, "nav.js")
	diag, son := strings.Index(a, "out.push(DIAG_PAGE)"), strings.Index(a, "return [...out, SON_PAGE]")
	if diag < 0 || son < diag {
		t.Errorf("Son doit être le dernier onglet, après Diagnostic : %d, %d", diag, son)
	}
	if !strings.Contains(a, `p.id === "son" ? "tab-son"`) {
		t.Error("nav.js : classe tab-son absente")
	}
	css, _ := staticFS.ReadFile("static/style.css")
	for _, want := range []string{"#tabs button.tab-son { margin-left: auto; }", "#tabs { display: flex; flex: 1 1 auto;"} {
		if !strings.Contains(string(css), want) {
			t.Errorf("style.css : %s absent", want)
		}
	}
}
