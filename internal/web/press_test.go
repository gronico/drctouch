package web

import (
	"strings"
	"testing"
)

// Un bouton retiré de la page pendant qu'un doigt le tient ne reçoit plus le
// relâchement. Sans « release », un appui long interrompu (éjection) irait à
// son terme côté PC, et un bouton maintenu refuserait l'appui suivant. Ici, le
// branchement dans la page ; le comportement est vérifié par tests/appuis.
func TestHeldButtonReleasedOnPageChange(t *testing.T) {
	// before vérifie que « first » vient avant « then » dans la fonction donnée.
	before := func(name, function, first, then string) {
		t.Helper()
		_, body, ok := strings.Cut(pageFile(t, name), "\n"+function)
		if !ok {
			t.Fatalf("%s : %s absent", name, function)
		}
		body, _, _ = strings.Cut(body, "\n}\n")
		if a, b := strings.Index(body, first), strings.Index(body, then); a < 0 || b < a {
			t.Errorf("%s, %s : %s doit venir avant %s", name, function, first, then)
		}
	}
	before("nav.js", "function showPage(id) {", "held.endAll();", "root.replaceChildren();")
	before("app.js", "function connect() {", "held.endAll();", "setTimeout(connect, app.retry);")
	before("app.js", "function onMessage(m) {", "held.reconnected();", "showPage(pickPage());")
	before("nav.js", "function maybeFollow() {", "!held.any()", "showPage(target);")
	before("deck.js", "function deckAutoSwitch(now) {", "held.any()) return;", "deck.tracker.observe(")
	js := pageFile(t, "buttons.js")
	for _, want := range []string{`if (document.visibilityState === "hidden") held.endAll();`, "return held.press(button, id, def, () => {",
		`for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) node.addEventListener(type, f);`} {
		if !strings.Contains(js, want) {
			t.Errorf("buttons.js : %s absent", want)
		}
	}

	// Un seul endroit envoie les appuis : boutons et touches du Deck passent par lui.
	for _, name := range pageScripts(t) {
		for _, msg := range []string{`t: "press"`, `t: "release"`} {
			if has := strings.Contains(pageFile(t, name), msg); has != (name == "press-core.js") {
				t.Errorf("%s : les messages %s partent de press-core.js, et de lui seul", name, msg)
			}
		}
	}

	// press-core.js : chargé avant les scripts qui s'en servent, sans DOM.
	page := pageFile(t, "index.html")
	core, btn := strings.Index(page, `src="/press-core.js"`), strings.Index(page, `src="/buttons.js"`)
	if core < 0 || btn < core || strings.Contains(pageFile(t, "press-core.js"), "document") {
		t.Errorf("press-core.js : chargé avant buttons.js (%d, %d) et sans DOM", core, btn)
	}
}
