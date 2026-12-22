package web

import (
	"strings"
	"testing"
)

// Un bouton retiré de la page pendant qu'un doigt le tient ne reçoit plus le
// relâchement. Sans « release », un appui long interrompu (éjection) irait à
// son terme côté PC, et un bouton maintenu refuserait l'appui suivant. Le Deck
// change de page tout seul : il attend donc le relâchement, et tout changement
// de page termine d'abord les appuis en cours, avant de retirer les boutons.
func TestHeldButtonReleasedOnPageChange(t *testing.T) {
	js := pageFile(t, "buttons.js")
	for _, want := range []string{`send({ t: "press", button, id });`, "return held.begin(() => {",
		`if (PressCore.needsRelease(def)) send({ t: "release", button });`,
		`for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) node.addEventListener(type, f);`} {
		if !strings.Contains(js, want) {
			t.Errorf("buttons.js : %s absent", want)
		}
	}
	// Un seul endroit envoie les appuis : les touches du Deck passent par lui.
	for _, name := range pageScripts(t) {
		if name != "buttons.js" && strings.Contains(pageFile(t, name), `t: "press"`) {
			t.Errorf("%s : les appuis passent par startPress (buttons.js)", name)
		}
	}
	_, show, ok := strings.Cut(pageFile(t, "nav.js"), "function showPage(id) {")
	if !ok {
		t.Fatal("nav.js : showPage absente")
	}
	end, clear := strings.Index(show, "held.endAll();"), strings.Index(show, "root.replaceChildren();")
	if end < 0 || clear < end {
		t.Error("nav.js : les appuis en cours doivent finir avant que leurs boutons soient retirés")
	}
	_, auto, _ := strings.Cut(pageFile(t, "deck.js"), "function deckAutoSwitch(now) {")
	wait, change := strings.Index(auto, "held.any()) return;"), strings.Index(auto, "deck.tracker.observe(")
	if wait < 0 || change < wait {
		t.Error("deck.js : la page automatique doit attendre que le doigt se lève")
	}
	// press-core.js : chargé avant les scripts qui s'en servent, sans DOM.
	page := pageFile(t, "index.html")
	core, btn := strings.Index(page, `src="/press-core.js"`), strings.Index(page, `src="/buttons.js"`)
	if core < 0 || btn < core || strings.Contains(pageFile(t, "press-core.js"), "document") {
		t.Errorf("press-core.js : chargé avant buttons.js (%d, %d) et sans DOM", core, btn)
	}
}
