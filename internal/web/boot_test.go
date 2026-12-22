package web

import (
	"regexp"
	"strings"
	"testing"
)

// La page ne se connecte qu'une fois tous ses scripts chargés : boot.js est le
// dernier, et lui seul lance la connexion. Sinon le PC pouvait répondre avant
// l'arrivée de deck.js, et la page s'ouvrait sans le Deck.
func TestBootIsLastScript(t *testing.T) {
	page, err := staticFS.ReadFile("static/index.html")
	if err != nil {
		t.Fatal(err)
	}
	scripts := regexp.MustCompile(`<script src="/([^"]+)"></script>`).FindAllStringSubmatch(string(page), -1)
	if len(scripts) < 2 || scripts[len(scripts)-1][1] != "boot.js" {
		t.Fatalf("boot.js doit être le dernier script : %v", scripts)
	}
	for _, s := range scripts {
		js, err := staticFS.ReadFile("static/" + s[1])
		if err != nil {
			t.Errorf("%s absent de static/", s[1])
			continue
		}
		starts := strings.Contains(string(js), "boot()") && strings.Contains(string(js), "start(); else showPairing();")
		if starts != (s[1] == "boot.js") {
			t.Errorf("%s : seul boot.js doit lancer la page", s[1])
		}
	}
}
