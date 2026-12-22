package state

import (
	"maps"
	"reflect"
	"testing"

	"drctouch/internal/fakegame"
)

const onFootFrame = `{"actor": {"state": {"locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT"}}}`

// D'une trame à l'autre, le même Flattener donne ce que donnerait un nouveau :
// les chemins retenus ne laissent rien passer d'un message dans le suivant.
func TestFlattenerKeepsNothingBetweenFrames(t *testing.T) {
	f := NewFlattener(DefaultMapping)
	frames := []string{seatedFrame, onFootFrame, `{}`, fakegame.Scenario(3, true, true, true), seatedFrame, fakegame.Scenario(7, false, false, false), fakegame.Scenario(3, true, true, true)}
	for i, js := range frames {
		got, want := f.Flatten(frame(t, js)), Flatten(frame(t, js), DefaultMapping)
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("trame %d : %v, attendu %v", i, got, want)
		}
	}
}

// Un état publié est lu par plusieurs tâches : la trame suivante ne doit pas
// le modifier.
func TestFlattenerReturnsNewState(t *testing.T) {
	f := NewFlattener(DefaultMapping)
	first := f.Flatten(frame(t, seatedFrame))
	kept := maps.Clone(first)
	f.Flatten(frame(t, onFootFrame))
	if !reflect.DeepEqual(first, kept) {
		t.Error("le premier état a changé")
	}
}

func TestMappingLongestPrefixWins(t *testing.T) {
	mapping := Mapping{"vehicle": "v", "vehicle.state": "vaisseau", "vehicle.state.flight.state.gear": "train", "name": "jamais"}
	v := Flatten(frame(t, seatedFrame), mapping)
	for path, want := range map[string]any{
		"train":                             "DEPLOYED",
		"vaisseau.class_name":               "RSI_Aurora_MR",
		"vaisseau.flight.state.is_landed":   true,
		"vaisseau.flight.instruments.speed": 0.1235,
		"vaisseau.quantum_travel.state":     "IDLE",
		"actor.state.locomotion":            "SEATED",
		"vaisseau.flight.state.gear":        nil,
		"vehicle.state.class_name":          nil,
		"v.state.class_name":                nil,
	} {
		if got := v[path]; !equal(got, want) {
			t.Errorf("%s = %#v, attendu %#v", path, got, want)
		}
	}
	// Dans une liste, les champs gardent leur nom : ce ne sont pas des chemins.
	if ws, _ := v["weapons.weapons"].([]any); len(ws) != 1 || ws[0].(map[string]any)["name"] != "gun_1" {
		t.Errorf("weapons = %#v", v["weapons.weapons"])
	}
	// La liste des chemins de la page Diagnostic suit le même renommage.
	known := map[string]bool{}
	for _, p := range SchemaPaths(sch.StreamResponse, mapping) {
		known[p.Path] = true
	}
	for path := range v {
		if !known[path] {
			t.Errorf("%s absent de SchemaPaths", path)
		}
	}
}

// Un message présent mais vide se voit : « vehicle » n'existe qu'assis.
func TestFlattenEmptyMessages(t *testing.T) {
	empty := map[string]any{}
	for _, c := range []struct {
		js   string
		want Values
	}{
		{`{}`, Values{}},
		{`{"vehicle": {}}`, Values{"vehicle": empty}},
		{`{"vehicle": {"state": {}}}`, Values{"vehicle": empty}},
		{`{"vehicle": {"state": {"flight": {}}}}`, Values{"vehicle.flight": empty}},
		{`{"weapons": {"weapons": [{}, {"name": "a"}]}}`, Values{"weapons.weapons": []any{map[string]any{}, map[string]any{"name": "a"}}}},
		{`{"events": {"events": [{"type": "GAME_EVENT_TYPE_ACTOR_ENTER_SEAT"}]}}`, Values{}},
	} {
		if got := Flatten(frame(t, c.js), DefaultMapping); !reflect.DeepEqual(got, c.want) {
			t.Errorf("%s : %#v, attendu %#v", c.js, got, c.want)
		}
	}
}

func TestDiffNothingChanged(t *testing.T) {
	v := Flatten(frame(t, seatedFrame), DefaultMapping)
	calls := 0
	d := Diff(v, Flatten(frame(t, seatedFrame), DefaultMapping), func(string) bool { calls++; return true })
	if d != nil || calls != 0 {
		t.Errorf("diff = %#v, filtre appelé %d fois", d, calls)
	}
	if d := Diff(nil, nil, nil); len(d) != 0 {
		t.Errorf("deux états vides : %#v", d)
	}
}

// Appliquer une différence à l'état d'avant donne l'état d'après : c'est ce que
// fait la page de son côté, et le hub pour savoir ce qu'elle connaît.
func TestDiffThenApply(t *testing.T) {
	states := []Values{
		{},
		Flatten(frame(t, seatedFrame), DefaultMapping),
		Flatten(frame(t, onFootFrame), DefaultMapping),
		Flatten(frame(t, fakegame.Scenario(3, true, true, true)), DefaultMapping),
		Flatten(frame(t, fakegame.Scenario(4, true, false, true)), DefaultMapping),
		{"vehicle": map[string]any{}, "vehicle.shields.faces": []any{1.0, 0.5}},
	}
	filters := map[string]func(string) bool{"tout": nil, "vehicle": PrefixFilter([]string{"vehicle"}), "actor.state": PrefixFilter([]string{"actor.state"})}
	for name, filter := range filters {
		known := Select(states[0], filter)
		for i := range 2 * len(states) {
			next := states[i%len(states)]
			kept := maps.Clone(next)
			known.Apply(Diff(known, next, filter))
			if want := Select(next, filter); !reflect.DeepEqual(known, want) {
				t.Fatalf("filtre %s, état %d : %v, attendu %v", name, i, known, want)
			}
			if !reflect.DeepEqual(next, kept) {
				t.Fatalf("filtre %s : l'état %d publié a été modifié", name, i)
			}
		}
	}
}

func TestUnder(t *testing.T) {
	for _, c := range []struct {
		path, prefix string
		want         bool
	}{
		{"a.b", "a", true}, {"a", "a", true}, {"ab", "a", false}, {"a", "a.b", false}, {"a.b.c", "a.b", true}, {"a.bc", "a.b", false}, {"", "a", false},
	} {
		if got := under(c.path, c.prefix); got != c.want {
			t.Errorf("under(%q, %q) = %v", c.path, c.prefix, got)
		}
	}
	if f := PrefixFilter([]string{""}); !f("vehicle.speed") || !f("") {
		t.Error("le préfixe vide accepte tout (page Diagnostic)")
	}
}
