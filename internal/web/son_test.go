package web

import (
	"errors"
	"strings"
	"testing"
)

// Onglet Son : son-core.js et son.js chargés après app.js et avant
// debug.js (scripts ; l'onglet Son, lui, est le dernier de la barre).
func TestSonTabServed(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	page := req(h, "GET", "/", "192.168.1.20:5000", "192.168.1.10:8443", "", "").Body.String()
	a, core, son, dbg := strings.Index(page, `src="/app.js"`), strings.Index(page, `src="/son-core.js"`), strings.Index(page, `src="/son.js"`), strings.Index(page, `src="/debug.js"`)
	if a < 0 || core < a || son < core || dbg < son {
		t.Fatalf("ordre des scripts : app %d, son-core %d, son %d, debug %d", a, core, son, dbg)
	}
	for _, f := range []string{"/son.js", "/son-core.js"} {
		w := req(h, "GET", f, "192.168.1.20:5000", "192.168.1.10:8443", "", "")
		if w.Code != 200 || !strings.Contains(w.Header().Get("Content-Type"), "javascript") {
			t.Fatalf("%s : %d %q", f, w.Code, w.Header().Get("Content-Type"))
		}
	}
	core2, _ := staticFS.ReadFile("static/son-core.js")
	if strings.Contains(string(core2), "document") {
		t.Error("son-core.js doit rester sans DOM")
	}
	js, _ := staticFS.ReadFile("static/son.js")
	src := string(js)
	// innerHTML seulement pour les icônes fixes, jamais pour un nom d'application.
	if n := strings.Count(src, "innerHTML"); n != 1 || !strings.Contains(src, "s.innerHTML = SON_ICONS[name]") {
		t.Errorf("son.js : innerHTML seulement pour SON_ICONS (%d trouvés)", n)
	}
	if !strings.Contains(src, `paths: ["audio"]`) {
		t.Error("l'onglet Son doit s'abonner à un préfixe sans télémétrie")
	}
	if !strings.Contains(src, `id: "son"`) {
		t.Error("identifiant de page « son » attendu (hub.AudioPage)")
	}
	for file, wants := range map[string][]string{"nav.js": {"SON_PAGE", "makeSonPage"}, "app.js": {`case "audio"`, `case "levels"`}} {
		for _, want := range wants {
			if !strings.Contains(pageFile(t, file), want) {
				t.Errorf("%s doit brancher l'onglet Son : %s manquant", file, want)
			}
		}
	}
	css, _ := staticFS.ReadFile("static/style.css")
	if !strings.Contains(string(css), ".son-track") || !strings.Contains(string(css), "touch-action: none") {
		t.Error("curseurs de l'onglet Son absents de style.css")
	}
}

func TestAudioIcon(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	get := func() (int, string, string) {
		w := req(h, "GET", "/api/son/icone/discord", "192.168.1.20:5000", "192.168.1.10:8443", "", "")
		return w.Code, w.Header().Get("Content-Type"), w.Body.String()
	}
	if code, _, _ := get(); code != 404 {
		t.Errorf("sans onglet Son : %d", code)
	}
	s.d.AudioIcon = func(id string) ([]byte, error) {
		if id == "discord" {
			return []byte("\x89PNG"), nil
		}
		return nil, errors.New("pas d'icône")
	}
	if code, typ, body := get(); code != 200 || typ != "image/png" || body != "\x89PNG" {
		t.Errorf("icône : %d %q %q", code, typ, body)
	}
	if w := req(h, "GET", "/api/son/icone/inconnue", "192.168.1.20:5000", "192.168.1.10:8443", "", ""); w.Code != 404 {
		t.Errorf("application inconnue : %d", w.Code)
	}
	// Même contrôle que le reste de la page : une autre origine est refusée.
	w := req(h, "GET", "/api/son/icone/discord", "8.8.8.8:5000", "exemple.com", "", "")
	if w.Code != 403 {
		t.Errorf("requête d'ailleurs : %d", w.Code)
	}
}

func TestAudioCover(t *testing.T) {
	s, _ := newServer(t)
	h := s.HTTPSHandler()
	get := func(id, from, host string) (int, string, string) {
		w := req(h, "GET", "/api/son/pochette/"+id, from, host, "", "")
		return w.Code, w.Header().Get("Content-Type"), w.Body.String()
	}
	if code, _, _ := get("spotify", tablet, httpsHost); code != 404 {
		t.Errorf("sans onglet Son : %d", code)
	}
	const jpeg = "\xff\xd8\xff\xe0"
	s.d.AudioCover = func(id string) ([]byte, error) {
		switch id {
		case "spotify":
			return []byte(jpeg), nil
		case "page":
			return []byte("<html><script>"), nil
		}
		return nil, errors.New("pas de pochette")
	}
	if code, typ, body := get("spotify", tablet, httpsHost); code != 200 || typ != "image/jpeg" || body != jpeg {
		t.Errorf("pochette : %d %q %q", code, typ, body)
	}
	for _, id := range []string{"inconnue", "page"} { // jamais autre chose qu'une image
		if code, _, _ := get(id, tablet, httpsHost); code != 404 {
			t.Errorf("%s : %d", id, code)
		}
	}
	if code, _, _ := get("spotify", public, "exemple.com"); code != 403 {
		t.Errorf("requête d'ailleurs : %d", code)
	}
}
