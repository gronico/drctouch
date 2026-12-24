package web

import (
	"strings"
	"testing"
)

// Page MFD : mfd-core.js sans DOM, mfd.js après widgets.js, dont il complète
// la liste de cartes, et des niveaux d'énergie toujours donnés pour estimés :
// le jeu ne les envoie pas.
func TestMfdServed(t *testing.T) {
	order := strings.Join(pageScripts(t), " ") + " "
	core, widgets, mfd := strings.Index(order, "mfd-core.js "), strings.Index(order, " widgets.js "), strings.Index(order, " mfd.js ")
	if core < 0 || widgets < core || mfd < widgets {
		t.Fatalf("ordre des scripts : %s", order)
	}
	if strings.Contains(pageFile(t, "mfd-core.js"), "document.") {
		t.Error("mfd-core.js doit rester sans DOM")
	}
	if !strings.Contains(pageFile(t, "mfd.js"), "niveau estimé d'après tes appuis ici, le jeu ne le donne pas") {
		t.Error("la page doit dire que les niveaux d'énergie sont estimés")
	}
	if !strings.Contains(pageFile(t, "buttons.js"), "mfdPressed(m.button)") {
		t.Error("buttons.js : seuls les appuis reçus par le jeu sont comptés")
	}
}
