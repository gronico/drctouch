package web

import (
	"strings"
	"testing"
)

// « Appairer un appareil… » du menu de l'icône : l'administration ouverte
// avec pair=1 dans le fragment lance l'appairage tout de suite, une seule fois
// (fragment effacé).
func TestAdminPairFromFragment(t *testing.T) {
	b, err := staticFS.ReadFile("static/admin.js")
	if err != nil {
		t.Fatal(err)
	}
	js := string(b)
	for _, want := range []string{
		`const PAIR = frag.has("pair");`,
		`const newPairing = () => api("pairing", {}).then(showPairing).then(refresh);`,
		"if (PAIR) {\n  newPairing()",
		`history.replaceState(null, "", location.pathname)`,
	} {
		if !strings.Contains(js, want) {
			t.Errorf("admin.js : %q absent", want)
		}
	}
	// Le fragment est lu avant d'être effacé.
	if strings.Index(js, `frag.has("pair")`) < strings.Index(js, "const frag") {
		t.Error("pair lu avant le fragment")
	}
}

// Un seul appairage, « Appairer un appareil » : tous les appareils ont les
// boutons, sans rôle à choisir ni à changer ensuite.
func TestAdminPairsOneKindOfDevice(t *testing.T) {
	b, err := templatesFS.ReadFile("templates/admin.html")
	if err != nil {
		t.Fatal(err)
	}
	html := string(b)
	if !strings.Contains(html, `<button id="pair-device">Appairer un appareil</button>`) {
		t.Error("admin.html : bouton « Appairer un appareil » absent")
	}
	js := pageFile(t, "admin.js")
	if !strings.Contains(js, `$("#pair-device").onclick = newPairing;`) {
		t.Error("admin.js : le bouton doit lancer l'appairage")
	}
	for name, text := range map[string]string{"admin.html": html, "admin.js": js} {
		for _, old := range []string{"ecture seule", "vec boutons", "pair-read", "role:", "/role"} {
			if strings.Contains(text, old) {
				t.Errorf("%s : %q doit avoir disparu", name, old)
			}
		}
	}
}
