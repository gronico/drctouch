package web

import (
	"strings"
	"testing"
)

// Pastille d'état du jeu (« Jeu connecté ») : un bouton qui coupe ou rallume le
// changement automatique d'interface (bouton Auto du Deck, ou suivi du mode
// opérateur sans le Deck), avec « auto coupé » et un bord en pointillé quand
// il est coupé ; le bouton Auto du Deck et la pastille restent d'accord.
func TestLinkChipTogglesAuto(t *testing.T) {
	s, _ := newServer(t)
	page := req(s.HTTPSHandler(), "GET", "/", "192.168.1.20:5000", "192.168.1.10:8443", "", "").Body.String()
	if !strings.Contains(page, `<button id="link" class="chip"`) || !strings.Contains(page, `<small id="link-auto">auto coupé</small>`) {
		t.Error("la pastille d'état doit être un bouton avec la mention « auto coupé »")
	}
	app, _ := staticFS.ReadFile("static/app.js")
	for _, want := range []string{`$("#link").addEventListener("click", toggleAuto)`, "deckSetAuto(!deck.auto)", "setFollow(!app.follow)",
		"chip.dataset.auto = on ? \"on\" : \"off\"", "updateAutoChip();"} {
		if !strings.Contains(string(app), want) {
			t.Errorf("app.js : %s absent", want)
		}
	}
	deck, _ := staticFS.ReadFile("static/deck.js")
	for _, want := range []string{"function deckSetAuto(on)", `auto.addEventListener("click", () => deckSetAuto(!deck.auto))`,
		`localStorage.setItem(DECK_AUTO_KEY, on ? "1" : "0")`, `document.querySelectorAll(".dk-auto")`} {
		if !strings.Contains(string(deck), want) {
			t.Errorf("deck.js : %s absent", want)
		}
	}
	css, _ := staticFS.ReadFile("static/style.css")
	for _, want := range []string{`#link[data-auto="off"] { border-style: dashed; }`, `#link[data-auto="off"] #link-auto { display: block; }`} {
		if !strings.Contains(string(css), want) {
			t.Errorf("style.css : %s absent", want)
		}
	}
}
