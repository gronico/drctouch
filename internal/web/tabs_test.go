package web

import (
	"strings"
	"testing"
)

// Onglets de la barre à la taille de l'écran, comme les touches du Deck :
// tabs-core.js chargé avant app.js et sans DOM, fitTabs recalculé à la
// construction de la barre, au redimensionnement, au changement d’orientation
// et à la rotation (après la mesure de la page tournée), tailles reprises par
// la CSS, noms cachés en mode compact.
func TestTabsFitBar(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	page := req(h, "GET", "/", "192.168.1.20:5000", "192.168.1.10:8443", "", "").Body.String()
	tc, a := strings.Index(page, `<script src="/tabs-core.js">`), strings.Index(page, `<script src="/app.js">`)
	if tc < 0 || tc > a {
		t.Fatalf("tabs-core.js doit être chargé avant app.js : %d, %d", tc, a)
	}
	w := req(h, "GET", "/tabs-core.js", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
	if w.Code != 200 || strings.Contains(w.Body.String(), "document.") {
		t.Fatalf("tabs-core.js : %d, doit rester sans DOM", w.Code)
	}
	nav, screen := pageFile(t, "nav.js"), pageFile(t, "screen.js")
	for _, want := range []string{"TabsCore.fit(nav.clientWidth, n, gap)", `"--tab-w"`, `"--tab-ico"`, `"--tab-font"`,
		"  markTabs();\n  fitTabs();", `nav.classList.toggle("tabs-compact", f.compact)`} {
		if !strings.Contains(nav, want) {
			t.Errorf("nav.js : %q absent", want)
		}
	}
	for _, want := range []string{`window.addEventListener("resize", screenChanged)`, `function screenChanged() { measureScreen(); orientationChanged(); }`,
		`portrait.addEventListener("change", screenChanged)`, "  fitTabs();\n  revealTab();",
		`classList.toggle("bar-wrap", v.h > v.w && v.w <= 700)`} {
		if !strings.Contains(screen, want) {
			t.Errorf("screen.js : %q absent", want)
		}
	}
	css, _ := staticFS.ReadFile("static/style.css")
	for _, want := range []string{"#bar #tabs button { flex: 0 1 var(--tab-w, 62px)", "font-size: var(--tab-font, 9.5px)", "width: var(--tab-ico, 20px)", "#tabs.tabs-compact button { font-size: 0;", "html.bar-wrap body:not(.doc) #tabs { order: 2;"} {
		if !strings.Contains(string(css), want) {
			t.Errorf("style.css : %q absent", want)
		}
	}
}
