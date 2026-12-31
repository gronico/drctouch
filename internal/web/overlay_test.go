package web

import (
	"regexp"
	"strings"
	"testing"

	"drctouch/internal/schema"
	"drctouch/internal/state"
)

// Alertes, carte de saut quantique, bandeaux et habillage : visibles sur toutes les pages, donc
// abonnées partout, à des chemins que le jeu envoie vraiment.
func TestOverlayPathsInSchema(t *testing.T) {
	known := state.SchemaPaths(schema.MustEmbedded().StreamResponse, state.DefaultMapping)
	quoted := regexp.MustCompile(`"((?:vehicle|actor|weapons)\.[a-z_.]+)"`)
	for _, name := range []string{"alerts-core.js", "casque-core.js", "jump-core.js", "band-core.js", "skin-core.js"} {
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
	// Champs lus par le bandeau sous ces deux groupes.
	for _, path := range []string{"location.hierarchy", "location.armistice_zone", "location.jurisdiction.display_name", "location.jurisdiction.id", "tracked_contract.details.title", "tracked_contract.details.giver_name",
		"tracked_contract.details.current_objective.text", "tracked_contract.details.objectives_completed", "tracked_contract.details.objectives_total", "tracked_contract.details.ends_at_unix_ms"} {
		ok := false
		for _, k := range known {
			ok = ok || k.Path == "actor.state."+path
		}
		if !ok {
			t.Errorf("bandeau : actor.state.%s n'existe pas dans le schéma du jeu", path)
		}
	}
	if n := strings.Count(pageFile(t, "nav.js"), "...everywhere()"); n != 2 {
		t.Errorf("nav.js : %d abonnements sur 2 ajoutent les chemins des alertes, du saut et des bandeaux", n)
	}
}

// L'écran rouge laisse passer les touchers : les touches dessous marchent pendant une alerte. Seules celles qui ont leurs
// propres boutons (missile, dépressurisation : classe touch) les prennent.
func TestAlertLetsTouchesThrough(t *testing.T) {
	css := pageFile(t, "style.css")
	if !strings.Contains(css, "\n#alert.touch { pointer-events: auto;") || strings.Count(css, "#alert.touch") != 1 {
		t.Error("style.css : seule #alert.touch prend les touchers")
	}
	_, rule, ok := strings.Cut(css, "\n#alert {")
	rule, _, _ = strings.Cut(rule, "}")
	if !ok || !strings.Contains(rule, "pointer-events: none") {
		t.Errorf("style.css : #alert doit laisser passer les touchers : %q", rule)
	}
}
