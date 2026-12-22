package web

import (
	"strings"
	"testing"
)

// Onglets du rail ou de la barre à la taille de l'écran, comme les touches du Deck :
// layout-core.js et tabs-core.js chargés avant app.js et sans DOM, fitTabs recalculé à la
// construction des onglets, au redimensionnement, au changement d’orientation
// et à la rotation (après la mesure de la page tournée), tailles reprises par
// la CSS, noms cachés en mode compact.
func TestTabsFitBar(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	page := req(h, "GET", "/", "192.168.1.20:5000", "192.168.1.10:8443", "", "").Body.String()
	a := strings.Index(page, `<script src="/app.js">`)
	for _, f := range []string{"layout-core.js", "tabs-core.js"} {
		if i := strings.Index(page, `<script src="/`+f+`">`); i < 0 || i > a {
			t.Fatalf("%s doit être chargé avant app.js : %d, %d", f, i, a)
		}
		w := req(h, "GET", "/"+f, "192.168.1.20:5000", "192.168.1.10:8443", "", "")
		if w.Code != 200 || strings.Contains(w.Body.String(), "document.") {
			t.Fatalf("%s : %d, doit rester sans DOM", f, w.Code)
		}
	}
	nav, screen := pageFile(t, "nav.js"), pageFile(t, "screen.js")
	for _, want := range []string{"TabsCore.fit(nav.clientWidth, n, gap, lines)", "TabsCore.column(nav.clientHeight, n, gap,", `parseFloat(rail ? style.rowGap : style.columnGap)`, `"--tab-w"`, `"--tab-h"`, `"--tab-ico"`, `"--tab-font"`,
		"  markTabs();\n  fitTabs();", `nav.classList.toggle("tabs-compact", !!f.compact)`} {
		if !strings.Contains(nav, want) {
			t.Errorf("nav.js : %q absent", want)
		}
	}
	for _, want := range []string{`window.addEventListener("resize", screenChanged)`, `function screenChanged() { measureScreen(); orientationChanged(); }`,
		`portrait.addEventListener("change", screenChanged)`, "  fitTabs();\n  revealTab();",
		// D'après la page tournée, et non l'écran réel.
		`const v = viewSize(), d = LayoutCore.describe(v.w, v.h)`, `html.dataset.cross = LayoutCore.cross(d.nav, app.rotation)`} {
		if !strings.Contains(screen, want) {
			t.Errorf("screen.js : %q absent", want)
		}
	}
	css, _ := staticFS.ReadFile("static/style.css")
	for _, want := range []string{"#bar #tabs button { flex: 0 1 var(--tab-w, 62px)", "height: var(--tab-h, 48px)", "font: 700 var(--tab-font, 9.5px)", "width: var(--tab-ico, 20px)", "#tabs.tabs-compact button { font-size: 0;", "#tabs.tabs-lines { flex-wrap: wrap; }",
		"html[data-nav=\"rail\"] body:not(.doc) { grid-template:", "html.stacked #status { order: -1; }"} {
		if !strings.Contains(string(css), want) {
			t.Errorf("style.css : %q absent", want)
		}
	}
}
