package web

import (
	"bytes"
	"image/png"
	"strings"
	"testing"
)

// Icônes du site (blason Dark Red Crew, produites par scripts/icone) : servies
// par la page des tablettes et par la page d'installation (onglet du
// navigateur pour l'installation, l'administration et la documentation),
// référencées par les pages et le manifeste ; plus d'ancien icon.svg.
func TestWebIcons(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	page := req(h, "GET", "/", "192.168.1.20:5000", "192.168.1.10:8443", "", "").Body.String()
	for _, want := range []string{`href="/favicon.ico"`, `href="/icon-32.png"`, `<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180">`} {
		if !strings.Contains(page, want) {
			t.Errorf("page des tablettes : %s absent", want)
		}
	}
	if strings.Contains(page, "icon.svg") {
		t.Error("page des tablettes : icon.svg ne doit plus être référencé")
	}
	if _, err := staticFS.ReadFile("static/icon.svg"); err == nil {
		t.Error("static/icon.svg doit avoir disparu")
	}
	man, _ := staticFS.ReadFile("static/manifest.webmanifest")
	for _, want := range []string{`"src": "/icon-192.png", "sizes": "192x192", "type": "image/png"`, `"src": "/icon-512.png", "sizes": "512x512", "type": "image/png"`} {
		if !strings.Contains(string(man), want) {
			t.Errorf("manifeste : %s absent", want)
		}
	}

	sizes := map[string]int{"/icon-32.png": 32, "/apple-touch-icon.png": 180, "/icon-192.png": 192, "/icon-512.png": 512}
	for path, size := range sizes {
		w := req(h, "GET", path, "192.168.1.20:5000", "192.168.1.10:8443", "", "")
		if w.Code != 200 || w.Header().Get("Content-Type") != "image/png" {
			t.Errorf("%s : %d %q", path, w.Code, w.Header().Get("Content-Type"))
			continue
		}
		cfg, err := png.DecodeConfig(bytes.NewReader(w.Body.Bytes()))
		if err != nil || cfg.Width != size || cfg.Height != size {
			t.Errorf("%s : %v, %d×%d au lieu de %d", path, err, cfg.Width, cfg.Height, size)
		}
	}
	w := req(h, "GET", "/favicon.ico", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
	if b := w.Body.Bytes(); w.Code != 200 || len(b) < 6 || !bytes.Equal(b[:4], []byte{0, 0, 1, 0}) || b[4] != 3 {
		t.Errorf("/favicon.ico : %d, %d octets (3 tailles attendues)", w.Code, len(b))
	}

	// Page d'installation (HTTP) : son icône et celle de l'administration et de la documentation.
	sh := s.SetupHandler()
	for _, tc := range []struct{ path, typ string }{{"/icon-32.png", "image/png"}, {"/favicon.ico", "image/x-icon"}, {"/blason.png", "image/png"}} {
		w := req(sh, "GET", tc.path, "192.168.1.20:5000", "192.168.1.10:8080", "", "")
		if w.Code != 200 || w.Header().Get("Content-Type") != tc.typ || w.Body.Len() == 0 {
			t.Errorf("installation %s : %d %q", tc.path, w.Code, w.Header().Get("Content-Type"))
		}
	}
	for _, name := range []string{"admin", "setup", "docs"} {
		b, _ := templatesFS.ReadFile("templates/" + name + ".html")
		if !strings.Contains(string(b), `<link rel="icon" href="/icon-32.png" type="image/png" sizes="32x32">`) {
			t.Errorf("templates/%s.html : icône absente", name)
		}
	}
}

// Blason sans fond : en tête du rail, de l'appairage et des pages d'aide. Le hangar peint derrière
// lui dans le logo est transparent, le blason ne l'est pas.
func TestCrestHasNoBackground(t *testing.T) {
	s, _ := newServer(t)
	w := req(s.HTTPSHandler(), "GET", "/blason.png", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
	if w.Code != 200 || w.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("/blason.png : %d %q", w.Code, w.Header().Get("Content-Type"))
	}
	img, err := png.Decode(w.Body)
	if err != nil {
		t.Fatal(err)
	}
	size := img.Bounds().Size()
	if size.Y != 348 || size.X != 263 {
		t.Fatalf("blason.png : %d × %d, attendu 263 × 348 (scripts/icone)", size.X, size.Y)
	}
	alpha := func(x, y int) uint32 { _, _, _, a := img.At(x, y).RGBA(); return a }
	for _, p := range [][2]int{{0, 0}, {size.X - 1, 0}, {0, size.Y - 1}, {size.X - 1, size.Y - 1}, {12, 63}, {250, 63}, {12, 220}, {250, 220}} {
		if a := alpha(p[0], p[1]); a != 0 {
			t.Errorf("fond en %v : opacité %d, attendu transparent", p, a)
		}
	}
	for what, p := range map[string][2]int{"tête de mort": {131, 59}, "pieuvre": {90, 150}, "ruban": {131, 292}, "pointe de l'écu": {131, 335}} {
		if a := alpha(p[0], p[1]); a != 0xffff {
			t.Errorf("%s en %v : opacité %d, attendu opaque", what, p, a)
		}
	}
	css, _ := staticFS.ReadFile("static/style.css")
	if n := strings.Count(string(css), `url("/blason.png") center / contain no-repeat`); n != 4 || strings.Contains(string(css), "/icon-") {
		t.Errorf("style.css : blason sans fond attendu dans le rail, l'appairage, les pages d'aide et le sélecteur de thème (%d trouvés), sans autre icône", n)
	}
}
