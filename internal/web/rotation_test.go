package web

import (
	"strings"
	"testing"
)

// Bouton ⟳ de rotation, à la place de l'ancien numéro de version :
// rotation-core.js chargé avant app.js, sans DOM ; app.js garde l'angle par
// appareil et pose la classe sur <html> ; la CSS tourne <body> et échange
// largeur et hauteur à 90° et 270° ; le Deck se recalcule après une rotation.
func TestRotationButton(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	page := req(h, "GET", "/", "192.168.1.20:5000", "192.168.1.10:8443", "", "").Body.String()
	if strings.Contains(page, `id="version"`) {
		t.Error("le numéro de version doit avoir laissé la place au bouton de rotation")
	}
	if !strings.Contains(page, `<button id="rotate"`) {
		t.Error("bouton de rotation absent")
	}
	rc, a := strings.Index(page, `<script src="/rotation-core.js">`), strings.Index(page, `<script src="/app.js">`)
	if rc < 0 || rc > a {
		t.Fatalf("rotation-core.js doit être chargé avant app.js : %d, %d", rc, a)
	}
	w := req(h, "GET", "/rotation-core.js", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
	if w.Code != 200 || !strings.Contains(w.Header().Get("Content-Type"), "javascript") {
		t.Fatalf("rotation-core.js : %d %s", w.Code, w.Header().Get("Content-Type"))
	}
	if js := w.Body.String(); strings.Contains(js, "document.") || strings.Contains(js, "innerHTML") {
		t.Error("rotation-core.js doit rester sans DOM")
	}
	app, _ := staticFS.ReadFile("static/app.js")
	for _, want := range []string{`ROTATION_KEY = "drctouch.rotation"`, "RotationCore.normalize(localStorage.getItem(ROTATION_KEY))",
		`$("#rotate").addEventListener("click"`, "RotationCore.next(app.rotation)", `"--rot-w"`, `"--rot-h"`, "applyRotation();"} {
		if !strings.Contains(string(app), want) {
			t.Errorf("app.js : %s absent", want)
		}
	}
	if strings.Contains(string(app), "showVersion") {
		t.Error("app.js : showVersion doit avoir disparu")
	}
	css, _ := staticFS.ReadFile("static/style.css")
	for _, want := range []string{"html.rot-90 body { transform: rotate(90deg)", "html.rot-270 body { transform: rotate(-90deg)",
		"html.rot-180 body {", "width: var(--rot-h, 100vh); height: var(--rot-w, 100vw)"} {
		if !strings.Contains(string(css), want) {
			t.Errorf("style.css : %s absent", want)
		}
	}
	deck, _ := staticFS.ReadFile("static/deck.js")
	if !strings.Contains(string(deck), `addEventListener("drctouch-rotation"`) || strings.Contains(string(deck), "window.innerHeight") {
		t.Error("deck.js : la taille des touches doit suivre la rotation (viewSize, événement drctouch-rotation)")
	}
	dbg, _ := staticFS.ReadFile("static/debug.js")
	if !strings.Contains(string(dbg), `"Version du serveur"`) {
		t.Error("debug.js : la version doit rester visible dans l'onglet Debug")
	}
}
