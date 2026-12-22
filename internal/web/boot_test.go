package web

import (
	"strings"
	"testing"
)

// La page ne se connecte qu'une fois tous ses scripts chargés : boot.js est le
// dernier, et lui seul lance la connexion. Sinon le PC pouvait répondre avant
// l'arrivée de deck.js, et la page s'ouvrait sans le Deck.
func TestBootIsLastScript(t *testing.T) {
	scripts := pageScripts(t)
	if scripts[len(scripts)-1] != "boot.js" {
		t.Fatalf("boot.js doit être le dernier script : %v", scripts)
	}
	for _, s := range scripts {
		starts := strings.Contains(pageFile(t, s), "start(); else showPairing();")
		if starts != (s == "boot.js") {
			t.Errorf("%s : seul boot.js doit lancer la page", s)
		}
	}
}
