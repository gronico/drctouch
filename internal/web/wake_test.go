package web

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Écran toujours allumé : wake-core.js chargé avant app.js (qui l'utilise dès
// le démarrage), sans HTML brut ; app.js redemande le verrou au retour sur la
// page et aux touchers ; la vidéo de repli est servie en video/mp4, par
// morceaux (Safari lit les vidéos avec des requêtes Range).
func TestKeepAwakeServed(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	page := req(h, "GET", "/", "192.168.1.20:5000", "192.168.1.10:8443", "", "").Body.String()
	wk, a := strings.Index(page, `<script src="/wake-core.js">`), strings.Index(page, `<script src="/app.js">`)
	if wk < 0 || wk > a {
		t.Fatalf("wake-core.js doit être chargé avant app.js : %d, %d", wk, a)
	}
	w := req(h, "GET", "/wake-core.js", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
	if w.Code != 200 || !strings.Contains(w.Header().Get("Content-Type"), "javascript") {
		t.Fatalf("wake-core.js : %d %s", w.Code, w.Header().Get("Content-Type"))
	}
	js := w.Body.String()
	if strings.Contains(js, "innerHTML") || strings.Contains(js, "document.") {
		t.Error("wake-core.js doit rester sans DOM")
	}
	for _, want := range []string{`request("screen")`, `addEventListener("release"`, "videoEl.play()"} {
		if !strings.Contains(js, want) {
			t.Errorf("wake-core.js : %s absent", want)
		}
	}
	app, _ := staticFS.ReadFile("static/app.js")
	for _, want := range []string{"WakeCore.KeepAwake(", `addEventListener("visibilitychange", keepAwake)`, `addEventListener("touchend", keepAwake`,
		`addEventListener("click", keepAwake`, `v.src = "/veille.mp4"`, "v.playsInline = true", "v.muted = true", `v.className = "veille-video"`} {
		if !strings.Contains(string(app), want) {
			t.Errorf("app.js : %s absent", want)
		}
	}
	css, _ := staticFS.ReadFile("static/style.css")
	if !strings.Contains(string(css), ".veille-video {") {
		t.Error("style.css : .veille-video absent (vidéo cachée sans style en ligne, interdit par la CSP)")
	}

	r := httptest.NewRequest("GET", "/veille.mp4", nil)
	r.Header.Set("Range", "bytes=0-1")
	rw := httptest.NewRecorder()
	deckServer(t, nil).HTTPSHandler().ServeHTTP(rw, r)
	if rw.Code != http.StatusPartialContent || rw.Header().Get("Content-Type") != "video/mp4" || rw.Body.Len() != 2 {
		t.Fatalf("veille.mp4 : %d %q, %d octets", rw.Code, rw.Header().Get("Content-Type"), rw.Body.Len())
	}
	full, _ := staticFS.ReadFile("static/veille.mp4")
	if len(full) > 20000 {
		t.Errorf("veille.mp4 trop lourde : %d octets", len(full))
	}
	if csp := rw.Header().Get("Content-Security-Policy"); strings.Contains(csp, "media-src") && !strings.Contains(csp, "media-src 'self'") {
		t.Errorf("la CSP doit autoriser la vidéo du site : %s", csp)
	}
}
