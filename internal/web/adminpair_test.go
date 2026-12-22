package web

import (
	"strings"
	"testing"
)

// « Appairer un appareil… » du menu de l'icône : l'administration ouverte
// avec pair=control dans le fragment lance l'appairage tout de suite, une
// seule fois (fragment effacé), et seulement pour un rôle connu.
func TestAdminPairFromFragment(t *testing.T) {
	b, err := staticFS.ReadFile("static/admin.js")
	if err != nil {
		t.Fatal(err)
	}
	js := string(b)
	for _, want := range []string{
		`const PAIR = frag.get("pair");`,
		`if (PAIR === "control" || PAIR === "read") {`,
		`api("pairing", { role: PAIR }).then(showPairing)`,
		`history.replaceState(null, "", location.pathname)`,
	} {
		if !strings.Contains(js, want) {
			t.Errorf("admin.js : %q absent", want)
		}
	}
	// Le fragment est lu avant d'être effacé.
	if strings.Index(js, `frag.get("pair")`) < strings.Index(js, "const frag") {
		t.Error("pair lu avant le fragment")
	}
}
