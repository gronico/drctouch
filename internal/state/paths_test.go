package state

import (
	"strings"
	"testing"

	"drctouch/internal/fakegame"
)

// Chaque valeur envoyée par le jeu (ici le faux jeu, état complet) doit
// correspondre à un chemin listé par SchemaPaths : sinon la page Diagnostic ne
// montrerait pas tout.
func TestSchemaPathsCoverFlatten(t *testing.T) {
	paths := SchemaPaths(sch.StreamResponse, DefaultMapping)
	known := map[string]PathInfo{}
	for _, p := range paths {
		known[p.Path] = p
	}
	for _, js := range []string{seatedFrame, fakegame.Scenario(3, true, true, true), fakegame.Scenario(7, false, false, false)} {
		for k, v := range Flatten(frame(t, js), DefaultMapping) {
			if _, ok := known[k]; ok {
				continue
			}
			if _, isMsg := v.(map[string]any); isMsg {
				// Message présent mais vide : ses champs sont listés en dessous.
				found := false
				for _, p := range paths {
					if strings.HasPrefix(p.Path, k+".") {
						found = true
						break
					}
				}
				if found {
					continue
				}
			}
			t.Errorf("chemin %q envoyé par le jeu mais absent de SchemaPaths", k)
		}
	}
}

func TestSchemaPathsDetails(t *testing.T) {
	paths := SchemaPaths(sch.StreamResponse, DefaultMapping)
	if len(paths) < 150 {
		t.Fatalf("seulement %d chemins : le schéma n'est pas parcouru en entier", len(paths))
	}
	by := map[string]PathInfo{}
	for i, p := range paths {
		if i > 0 && paths[i-1].Path >= p.Path {
			t.Fatalf("liste non triée ou en double : %q puis %q", paths[i-1].Path, p.Path)
		}
		if strings.HasPrefix(p.Path, "events") {
			t.Errorf("events n'est pas aplati, il ne doit pas être listé : %q", p.Path)
		}
		if strings.HasPrefix(p.Path, "vehicle.state.") {
			t.Errorf("le renommage vehicle.state → vehicle n'est pas appliqué : %q", p.Path)
		}
		by[p.Path] = p
	}
	check := func(path, kind string, optional bool) PathInfo {
		t.Helper()
		p, ok := by[path]
		if !ok {
			t.Fatalf("chemin %q absent", path)
		}
		if p.Kind != kind || p.Optional != optional {
			t.Errorf("%s : kind %q optional %v, attendu %q %v", path, p.Kind, p.Optional, kind, optional)
		}
		return p
	}
	check("vehicle.flight.instruments.speed", "number", false)
	check("vehicle.flight.instruments.altitude", "number", true)
	check("vehicle.lights_enabled", "bool", false)
	check("actor.state.player_name", "string", false)
	gear := check("vehicle.flight.state.gear", "enum", true)
	if !contains(gear.Enum, "DEPLOYED") || contains(gear.Enum, "UNSPECIFIED") {
		t.Errorf("valeurs du train : %v", gear.Enum)
	}
	w := check("weapons.weapons", "list", false)
	if !contains(w.Item, "name") || !contains(w.Item, "ready_to_fire") {
		t.Errorf("champs d'une arme : %v", w.Item)
	}
	if by["vehicle.flight.settings.ifcs_coupled.active"].Doc == "" && by["vehicle.flight.instruments.speed"].Doc == "" {
		t.Error("aucun commentaire du schéma n'est repris")
	}
}

func contains(l []string, s string) bool {
	for _, x := range l {
		if x == s {
			return true
		}
	}
	return false
}

// La page Diagnostic demande la liste à chaque connexion d'appareil : elle doit
// rester bon marché.
func BenchmarkSchemaPaths(b *testing.B) {
	for i := 0; i < b.N; i++ {
		SchemaPaths(sch.StreamResponse, DefaultMapping)
	}
}
