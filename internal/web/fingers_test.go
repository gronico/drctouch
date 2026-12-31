package web

import (
	"strings"
	"testing"
)

// « Afficher les appuis » : fingers.js servi et chargé entre dom.js, dont il se
// sert, et debug.js, qui a son interrupteur ; les ronds, posés hors de <body>,
// ne reçoivent aucun toucher. Le comportement est vérifié par tests/doigts.
func TestFingersServed(t *testing.T) {
	page := pageFile(t, "index.html")
	dom, f, dbg := strings.Index(page, `src="/dom.js"`), strings.Index(page, `src="/fingers.js"`), strings.Index(page, `src="/debug.js"`)
	if dom < 0 || f < dom || dbg < f {
		t.Errorf("fingers.js doit être chargé après dom.js et avant debug.js : %d, %d, %d", dom, f, dbg)
	}
	js := pageFile(t, "fingers.js")
	for _, want := range []string{`FINGERS_KEY = "drctouch.fingers"`, "document.documentElement.append(dot)", "passive: true"} {
		if !strings.Contains(js, want) {
			t.Errorf("fingers.js : %s absent", want)
		}
	}
	if strings.Contains(js, "send(") {
		t.Error("fingers.js ne doit rien envoyer au PC")
	}
	_, rule, ok := strings.Cut(pageFile(t, "style.css"), "\n.finger {")
	rule, _, _ = strings.Cut(rule, "}")
	if !ok || !strings.Contains(rule, "pointer-events: none") || !strings.Contains(rule, "position: fixed") {
		t.Errorf("style.css : .finger doit être fixe et laisser passer les touchers : %q", rule)
	}
}
