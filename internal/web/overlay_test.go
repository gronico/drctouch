package web

import (
	"regexp"
	"strings"
	"testing"

	"drctouch/internal/schema"
	"drctouch/internal/state"
)

// Alertes et carte de saut quantique : visibles sur toutes les pages, donc
// abonnées partout, à des chemins que le jeu envoie vraiment.
func TestOverlayPathsInSchema(t *testing.T) {
	known := state.SchemaPaths(schema.MustEmbedded().StreamResponse, state.DefaultMapping)
	quoted := regexp.MustCompile(`"(vehicle\.[a-z_.]+)"`)
	for _, name := range []string{"alerts-core.js", "jump-core.js"} {
		found := quoted.FindAllStringSubmatch(pageFile(t, name), -1)
		if len(found) < 2 {
			t.Errorf("%s : chemins introuvables", name)
		}
		for _, m := range found {
			path, ok := strings.TrimSuffix(m[1], "."), false
			for _, k := range known {
				ok = ok || k.Path == path || strings.HasPrefix(k.Path, path+".")
			}
			if !ok {
				t.Errorf("%s : %s n'existe pas dans le schéma du jeu", name, path)
			}
		}
	}
	if n := strings.Count(pageFile(t, "nav.js"), "...everywhere()"); n != 2 {
		t.Errorf("nav.js : %d abonnements sur 2 ajoutent les chemins des alertes et du saut", n)
	}
}

// L'écran rouge laisse passer les touchers : les boutons dessous (leurres…)
// doivent marcher pendant une alerte.
func TestAlertLetsTouchesThrough(t *testing.T) {
	_, rule, ok := strings.Cut(pageFile(t, "style.css"), "\n#alert {")
	rule, _, _ = strings.Cut(rule, "}")
	if !ok || !strings.Contains(rule, "pointer-events: none") {
		t.Errorf("style.css : #alert doit laisser passer les touchers : %q", rule)
	}
}
