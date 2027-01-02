package web

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"io"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"

	"drctouch/internal/security"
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
	deckFiles := []string{"/deck-core.js", "/bascule-core.js", "/chasseur-core.js", "/deck-svg.js", "/chasseur.js", "/deck-keys.js", "/deck-dials.js", "/deck.js"}
	last := -1
	for _, f := range append(append([]string{"/app.js"}, deckFiles...), "/debug.js") {
		at := strings.Index(page, `src="`+f+`"`)
		if at < 0 || at < last {
			t.Fatalf("ordre des scripts : %s à %d, après %d", f, at, last)
		}
		last = at
	}
	for _, f := range deckFiles {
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
	js := pageFile(t, "deck.js")
	for file, wants := range map[string][]string{
		"deck.js":      {`fetch("/api/deck"`, `"sdk:" + name`, `"ACTOR_DEAD"`, "const deckStale = "},
		"deck-svg.js":  {"const press = (r) => deckPress(node, r.button, () => { end = null; });", "return startPress(node, button, def, onEnd);"},
		"deck-keys.js": {"deckStale()"},
	} {
		for _, want := range wants {
			if !strings.Contains(pageFile(t, file), want) {
				t.Errorf("%s : %s absent", file, want)
			}
		}
	}
	nav := pageFile(t, "nav.js")
	// Le Deck est l'affichage principal : ses pages dans la barre des onglets,
	// puis Diagnostic et Son ; plus de suivi des pages de layout.json.
	for _, want := range []string{"DECK_PAGE", `const DECK_APP_PAGES = ["diag"];`, "deckPageTabs()", "deckOpenPage(t.name, true)",
		`return DECK_PAGE.id;`} {
		if !strings.Contains(nav, want) {
			t.Errorf("nav.js : %s absent", want)
		}
	}
	for _, want := range []string{"function deckPageTabs()", "function deckCurrentTab()", "buildTabs();"} {
		if !strings.Contains(js, want) {
			t.Errorf("deck.js : %s absent", want)
		}
	}
	if strings.Contains(js, "dk-pg") {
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

// iconKey : une touche de deck.json, pour son icône propre (glyph, mode MISSILES) ; un bloc MODE OP a ses touches.
type iconKey struct {
	Glyph, Button string
	Keys          []iconKey
	Modes         map[string][]iconKey
}

func allIconKeys(keys []iconKey, modes map[string][]iconKey) []iconKey {
	out := slices.Clone(keys)
	for _, list := range modes {
		out = append(out, list...)
	}
	for _, k := range keys {
		out = append(out, allIconKeys(k.Keys, k.Modes)...)
	}
	return out
}

// Icônes de CIG (copie de tools/sc-icons de StarDeck) : intégrées à l'exe avec
// leur licence, servies en SVG, et chaque icône nommée par deck.json existe.
func TestDeckIconsServed(t *testing.T) {
	s, _ := newServer(t)
	get := func(path string) *httptest.ResponseRecorder {
		return req(s.HTTPSHandler(), "GET", path, "192.168.1.20:5000", "192.168.1.10:8443", "", "")
	}
	w := get("/sc-icons/3-ship/v_lights__Engineering_Icon_NotificationLights_on.svg")
	if w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Type"), "image/svg+xml") {
		t.Fatalf("icône : %d %q", w.Code, w.Header().Get("Content-Type"))
	}
	if w := get("/sc-icons/1-logo/plugin_icon%2Bcategory_icon__emblem.svg"); w.Code != 200 {
		t.Errorf("nom avec « + » : %d", w.Code)
	}
	if w := get("/sc-icons/brand/stardeck_emblem.svg"); w.Code != 200 {
		t.Errorf("emblème de StarDeck : %d", w.Code)
	}
	lic, err := staticFS.ReadFile("static/sc-icons/LICENSE.md")
	if err != nil || !strings.Contains(string(lic), "Cloud Imperium Games") {
		t.Fatal("sc-icons/LICENSE.md (licence des visuels de CIG) doit accompagner les icônes")
	}
	// Même contrôle réseau que le reste.
	if w := req(s.HTTPSHandler(), "GET", "/sc-icons/brand/stardeck_emblem.svg", "192.168.1.20:5000", "evil.example:8443", "", ""); w.Code != http.StatusForbidden {
		t.Errorf("hôte étranger : %d", w.Code)
	}

	b, err := os.ReadFile("../config/defaults/deck.json")
	if err != nil {
		t.Fatal(err)
	}
	var d struct {
		Actions map[string]struct {
			Glyph string `json:"glyph"`
		} `json:"actions"`
		Decks []struct {
			ID    string `json:"id"`
			Pages []struct {
				Name   string `json:"name"`
				Icon   string `json:"icon"`
				Keys   []iconKey
				Modes  map[string][]iconKey
				Groups []struct {
					Name, Icon string
				} `json:"groups"`
			} `json:"pages"`
		} `json:"decks"`
	}
	if err := json.Unmarshal(b, &d); err != nil {
		t.Fatal(err)
	}
	want := map[string]string{}
	for name, a := range d.Actions {
		if a.Glyph != "" {
			want[a.Glyph] = "action " + name
		}
	}
	for _, dk := range d.Decks {
		for _, p := range dk.Pages {
			if p.Icon != "" {
				want[p.Icon] = "dossier " + dk.ID + "/" + p.Name
			}
			for _, g := range p.Groups {
				want[g.Icon] = "groupe " + dk.ID + "/" + g.Name
			}
			for _, k := range allIconKeys(p.Keys, p.Modes) {
				if k.Glyph != "" {
					want[k.Glyph] = "touche " + dk.ID + "/" + p.Name + " " + k.Button
				}
			}
		}
	}
	if len(want) < 100 {
		t.Errorf("%d icônes nommées par deck.json seulement", len(want))
	}
	for icon, who := range want {
		if _, err := fs.Stat(staticFS, "static/sc-icons/"+icon); err != nil {
			t.Errorf("%s : icône %s absente de static/sc-icons", who, icon)
		}
	}

	// deck-svg.js teinte les icônes par un masque (pas de HTML brut), et les
	// touches gardent le dessin d'avant pour une action sans icône (deck.json
	// modifié à la main).
	for file, wants := range map[string][]string{
		"deck-svg.js": {"function svIcon(", `"mask-type": "alpha"`},
		"deck-keys.js": {"DeckCore.actionGlyph(deck.data.actions, name)", "DeckCore.toggleGlyph(f, deck.data.actions)",
			"DeckCore.iconHref(target && target.icon)", "DeckCore.CRIME_SEAL", "DeckCore.EMBLEM", `class: "dk-glyph"`, `class: "dk-track"`},
		"deck-dials.js": {"DeckCore.makerLogo("},
	} {
		for _, want := range wants {
			if !strings.Contains(pageFile(t, file), want) {
				t.Errorf("%s : %s absent", file, want)
			}
		}
	}
	css, _ := staticFS.ReadFile("static/style.css")
	for _, want := range []string{".dk-icon mask { mask-type: alpha; }", ".dk-icon-ink", ".dk-icon.danger .dk-icon-ink"} {
		if !strings.Contains(string(css), want) {
			t.Errorf("style.css : %s absent", want)
		}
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

// La classe du cadre d'une jauge vient de son visuel (« dk-vis-ring »…) et ne
// doit pas reprendre la classe d'un de ses dessins : avec « dk-ring » sur le
// cadre, le trait épais de l'anneau passait à tout le texte de la touche et
// le titre OXYGÈNE devenait une grosse barre bleue illisible.
func TestDeckGaugeFrameClass(t *testing.T) {
	if !strings.Contains(pageFile(t, "deck-keys.js"), `keyFrame("dk-gauge dk-vis-" + visual)`) {
		t.Fatal(`deck-keys.js : le cadre d'une jauge doit avoir la classe « dk-vis-<visuel> »`)
	}
	css, _ := staticFS.ReadFile("static/style.css")
	b, err := os.ReadFile("../config/defaults/deck.json")
	if err != nil {
		t.Fatal(err)
	}
	var d struct {
		Decks []struct {
			Pages []struct {
				Keys []struct {
					Kind     string `json:"kind"`
					Settings struct {
						Visual string `json:"visual"`
					} `json:"settings"`
				} `json:"keys"`
			} `json:"pages"`
		} `json:"decks"`
	}
	if err := json.Unmarshal(b, &d); err != nil {
		t.Fatal(err)
	}
	visuals := map[string]bool{"number": true, "ring": true}
	for _, dk := range d.Decks {
		for _, p := range dk.Pages {
			for _, k := range p.Keys {
				if k.Kind == "gauge" && k.Settings.Visual != "" {
					visuals[k.Settings.Visual] = true
				}
			}
		}
	}
	for v := range visuals {
		if strings.Contains(string(css), ".dk-vis-"+v) {
			t.Errorf("style.css : .dk-vis-%s stylerait toute la touche, titre compris", v)
		}
	}
	// Le style de l'arc existe toujours, mais seulement pour l'arc.
	if !strings.Contains(string(css), ".dk-ring {") {
		t.Error("style.css : .dk-ring (arc de l'anneau) absent")
	}
}
