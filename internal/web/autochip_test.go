package web

import (
	"strings"
	"testing"
)

// Pastille d'état du jeu (« Jeu connecté ») : un bouton qui coupe ou rallume le
// changement automatique d'interface (pages du Deck selon la place du joueur,
// ou suivi du mode opérateur sans le Deck), avec « auto coupé » et un bord en pointillé quand
// il est coupé. Le bouton Auto du Deck n'existe plus : la pastille le remplace.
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
	if strings.Contains(string(deck), "dk-auto") {
		t.Error("deck.js : le bouton Auto du Deck doit avoir disparu")
	}
	for _, want := range []string{"function deckSetAuto(on)", `localStorage.setItem(DECK_AUTO_KEY, on ? "1" : "0")`} {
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
