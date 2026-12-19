package web

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"grotouch/internal/security"
)

func deckServer(t testing.TB, deck []byte) *Server {
	t.Helper()
	reg, err := security.OpenRegistry(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return New(Deps{Registry: reg, WS: http.NotFoundHandler(), Deck: deck, SkipRequestCheck: true})
}

// /api/deck sert deck.json, compressé quand le navigateur l'accepte.
func TestDeckServed(t *testing.T) {
	body := []byte(`{"decks":[{"id":"xl"}],"pad":"` + strings.Repeat("x", 5000) + `"}`)
	s := deckServer(t, body)
	r := httptest.NewRequest("GET", "/api/deck", nil)
	r.Header.Set("Accept-Encoding", "gzip, deflate, br")
	w := httptest.NewRecorder()
	s.HTTPSHandler().ServeHTTP(w, r)
	if w.Code != 200 || w.Header().Get("Content-Encoding") != "gzip" || !strings.Contains(w.Header().Get("Content-Type"), "json") {
		t.Fatalf("réponse : %d %v", w.Code, w.Header())
	}
	if w.Body.Len() >= len(body)/4 {
		t.Errorf("pas compressé : %d octets pour %d", w.Body.Len(), len(body))
	}
	zr, err := gzip.NewReader(w.Body)
	if err != nil {
		t.Fatal(err)
	}
	got, _ := io.ReadAll(zr)
	if !bytes.Equal(got, body) {
		t.Error("contenu décompressé différent de deck.json")
	}
	// Sans gzip : en clair.
	r = httptest.NewRequest("GET", "/api/deck", nil)
	w = httptest.NewRecorder()
	s.HTTPSHandler().ServeHTTP(w, r)
	if w.Code != 200 || w.Header().Get("Content-Encoding") != "" || !bytes.Equal(w.Body.Bytes(), body) {
		t.Errorf("sans gzip : %d %v", w.Code, w.Header())
	}
	// Pas de deck.json : 404, la page affiche « Mode Deck indisponible ».
	w = httptest.NewRecorder()
	deckServer(t, nil).HTTPSHandler().ServeHTTP(w, httptest.NewRequest("GET", "/api/deck", nil))
	if w.Code != 404 {
		t.Errorf("sans deck.json : %d", w.Code)
	}
}

// Même contrôle réseau que le reste : une autre adresse que celle du PC est refusée.
func TestDeckRequestChecked(t *testing.T) {
	s, _ := newServer(t)
	w := req(s.HTTPSHandler(), "GET", "/api/deck", "192.168.1.20:5000", "evil.example:8443", "", "")
	if w.Code != http.StatusForbidden {
		t.Errorf("hôte étranger : %d", w.Code)
	}
}

// Fichiers de l'onglet Deck : servis, chargés dans le bon ordre, sans HTML brut,
// et les appuis passent par un identifiant de bouton (« sdk: »), jamais une touche libre.
func TestDeckTabServed(t *testing.T) {
	s, _ := newServer(t)
	page := req(s.HTTPSHandler(), "GET", "/", "192.168.1.20:5000", "192.168.1.10:8443", "", "").Body.String()
	a, core, dk, dbg := strings.Index(page, `src="/app.js"`), strings.Index(page, `src="/deck-core.js"`), strings.Index(page, `src="/deck.js"`), strings.Index(page, `src="/debug.js"`)
	if !(a >= 0 && a < core && core < dk && dk < dbg) {
		t.Fatalf("ordre des scripts : app %d, deck-core %d, deck %d, debug %d", a, core, dk, dbg)
	}
	for _, f := range []string{"/deck.js", "/deck-core.js"} {
		w := req(s.HTTPSHandler(), "GET", f, "192.168.1.20:5000", "192.168.1.10:8443", "", "")
		if w.Code != 200 || !strings.Contains(w.Header().Get("Content-Type"), "javascript") {
			t.Fatalf("%s : %d", f, w.Code)
		}
		js := w.Body.String()
		if strings.Contains(js, "innerHTML") || strings.Contains(js, "insertAdjacentHTML") {
			t.Errorf("%s ne doit pas écrire de HTML brut", f)
		}
		if strings.Contains(js, "press_keys") || strings.Contains(js, `"keys"`) {
			t.Errorf("%s : aucun appui de touche libre", f)
		}
	}
	js, _ := staticFS.ReadFile("static/deck.js")
	for _, want := range []string{`fetch("/api/deck"`, `"sdk:" + name`, `send({ t: "press", button: r.button, id })`, `send({ t: "release", button: d.button })`,
		`role !== "control"`, `"ACTOR_DEAD"`, "deckStale()"} {
		if !strings.Contains(string(js), want) {
			t.Errorf("deck.js : %s absent", want)
		}
	}
	app, _ := staticFS.ReadFile("static/app.js")
	// Le Deck est l'affichage principal : ses pages dans la barre des onglets,
	// puis seulement Vaisseau, Diagnostic et Debug ; plus de suivi des pages de layout.json.
	for _, want := range []string{"DECK_PAGE", `const DECK_APP_PAGES = ["vaisseau", "diag"];`, "deckPageTabs()", "deckOpenPage(t.name, true)",
		`if (hasDeck() || !app.follow || !f) return;`, `$("#follow").hidden = hasDeck();`, `return hasDeck() ? DECK_PAGE.id`} {
		if !strings.Contains(string(app), want) {
			t.Errorf("app.js : %s absent", want)
		}
	}
	for _, want := range []string{"function deckPageTabs()", "function deckCurrentTab()", "buildTabs();"} {
		if !strings.Contains(string(js), want) {
			t.Errorf("deck.js : %s absent", want)
		}
	}
	if strings.Contains(string(js), "dk-pg") {
		t.Error("deck.js : les pages du Deck ne sont plus dans la barre du Deck mais dans les onglets")
	}
	css, _ := staticFS.ReadFile("static/style.css")
	for _, want := range []string{".dk-face.offline", ".dk-face.stale", ".dk-face.dead", ".dk-ann[data-lamp=\"major\"]", ".dk-toggle[data-state=\"on\"]", ".dk-strip"} {
		if !strings.Contains(string(css), want) {
			t.Errorf("style.css : %s absent", want)
		}
	}

	// Tout est sur le fond noir du Deck : pas de dégradé vert derrière, ni de
	// cadre de panneau autour du Deck.
	cssText := string(css)
	if !strings.Contains(cssText, "--bg: #0c0d0f;") || strings.Contains(cssText, "#0d2a36 0%") {
		t.Error("style.css : le fond doit être le noir du Deck, sans dégradé")
	}
	if !strings.Contains(cssText, "body .w.dk-wrap { background: none; border: 0; box-shadow: none;") {
		t.Error("style.css : le Deck ne doit pas être dans un panneau")
	}
}

// Servir deck.json compressé ne coûte presque rien (compression faite une fois au démarrage).
func BenchmarkDeckServe(b *testing.B) {
	s := deckServer(b, bytes.Repeat([]byte(`{"x":1},`), 15000))
	h := s.HTTPSHandler()
	r := httptest.NewRequest("GET", "/api/deck", nil)
	r.Header.Set("Accept-Encoding", "gzip")
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		h.ServeHTTP(httptest.NewRecorder(), r)
	}
}
