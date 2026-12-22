package web

import (
	"io/fs"
	"path"
	"strings"
	"testing"
)

// Un bouton retiré de la page pendant qu'un doigt le tient ne reçoit plus le
// relâchement. Sans « release », un appui long interrompu (éjection) irait à
// son terme côté PC, et un bouton maintenu refuserait l'appui suivant. Ici, le
// branchement dans la page ; le comportement est vérifié par tests/appuis.
func TestHeldButtonReleasedOnPageChange(t *testing.T) {
	read := func(name string) string {
		b, err := staticFS.ReadFile("static/" + name)
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	// before vérifie que « first » vient avant « then » dans la fonction donnée.
	before := func(name, function, first, then string) {
		t.Helper()
		_, body, ok := strings.Cut(read(name), "\n"+function)
		if !ok {
			t.Fatalf("%s : %s absent", name, function)
		}
		body, _, _ = strings.Cut(body, "\n}\n")
		if a, b := strings.Index(body, first), strings.Index(body, then); a < 0 || b < a {
			t.Errorf("%s, %s : %s doit venir avant %s", name, function, first, then)
		}
	}
	before("app.js", "function showPage(id) {", "held.endAll();", "root.replaceChildren();")
	before("app.js", "function connect() {", "held.endAll();", "setTimeout(connect, app.retry);")
	before("app.js", "function onMessage(m) {", "held.reconnected();", "showPage(pickPage());")
	before("app.js", "function maybeFollow() {", "!held.any()", "showPage(target);")
	before("deck.js", "function deckAutoSwitch(now) {", "held.any()) return;", "deck.tracker.observe(")
	if !strings.Contains(read("app.js"), `if (document.visibilityState === "hidden") held.endAll();`) {
		t.Error("app.js : une page masquée doit terminer les appuis en cours")
	}

	// Un seul endroit envoie les appuis : boutons et touches du Deck passent par lui.
	files, err := fs.Glob(staticFS, "static/*.js")
	if err != nil || len(files) == 0 {
		t.Fatalf("scripts de la page : %v, %v", files, err)
	}
	for _, f := range files {
		name := path.Base(f)
		for _, msg := range []string{`t: "press"`, `t: "release"`} {
			if has := strings.Contains(read(name), msg); has != (name == "press-core.js") {
				t.Errorf("%s : les messages %s partent de press-core.js, et de lui seul", name, msg)
			}
		}
	}

	// press-core.js : chargé avant les scripts qui s'en servent, sans DOM.
	page := read("index.html")
	core, app := strings.Index(page, `src="/press-core.js"`), strings.Index(page, `src="/app.js"`)
	if core < 0 || app < core || strings.Contains(read("press-core.js"), "document") {
		t.Errorf("press-core.js : chargé avant app.js (%d, %d) et sans DOM", core, app)
	}
}
