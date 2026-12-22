package web

import (
	"strings"
	"testing"
)

// Le Deck passe à HORS LIGNE ou FIGÉ tout seul, et en revient. Quand le PC ou
// le jeu ne répond plus, aucune valeur n'arrive : sans dessin demandé par
// setLink et par l'horloge de la page, les dernières valeurs restaient
// affichées comme fraîches. L'état est calculé par DeckCore.faceState
// (tests/deck).
func TestLinkChangeRedraws(t *testing.T) {
	b, err := staticFS.ReadFile("static/app.js")
	if err != nil {
		t.Fatal(err)
	}
	app := string(b)
	between := func(from, to string) string {
		_, s, ok := strings.Cut(app, from)
		if !ok {
			t.Fatalf("app.js : %q absent", from)
		}
		s, _, _ = strings.Cut(s, to)
		return s
	}
	if !strings.Contains(between("function setLink(state, message) {", "\n}"), "\n  render();") {
		t.Error("app.js : un changement de liaison doit redessiner la page")
	}
	if !strings.Contains(between("setInterval(() => {\n", "\n}, 500);"), "render();") {
		t.Error("app.js : l'horloge de la page doit redessiner (FIGÉ sans aucun message du PC)")
	}
	// Tout message compte, « pong » compris : un menu où rien ne change
	// n'envoie aucune valeur et ne doit pas passer pour figé.
	if !strings.Contains(between("ws.onmessage = ", "\n"), "app.lastMessage = Date.now()") {
		t.Error("app.js : l'heure de chaque message du PC doit être notée")
	}
	deck, err := staticFS.ReadFile("static/deck.js")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(deck), "DeckCore.faceState(app.link && app.link.state, app.lastMessage, Date.now(), rules.stale_s)") {
		t.Error("deck.js : l'état de la façade doit venir de DeckCore.faceState")
	}
}
