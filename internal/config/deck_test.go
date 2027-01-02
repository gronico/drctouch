package config

import (
	"cmp"
	"encoding/json"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"unicode/utf8"

	"drctouch/internal/actions"
	"drctouch/internal/secret"
)

// deckFile reprend la forme de deck.json (scripts/import-stardeck.py).
type deckFile struct {
	Source map[string]string
	Switch map[string]any
	Fields map[string]struct {
		Path, Extract, Label, Long, Kind, Toggle string
		Invert                                   bool
		Cycle                                    *struct{ Forward, Back string }
		Low, High                                map[string]float64 // seuils : à la valeur ou en dessous, à la valeur ou au-dessus
		Alarm                                    map[string]string  // niveau d'un oui ou non, par état
	}
	Actions map[string]struct {
		Label, Category string
		HoldToConfirm   bool `json:"hold_to_confirm"`
		Danger          bool `json:"danger"`
		Glyph           string
	}
	Decks []struct {
		ID, Label               string
		TwinOf                  string `json:"twin_of"`
		Columns, Rows, Encoders int
		Fold                    int // colonnes d'un bloc, page debout ; 0 : la grille ne se replie pas
		Pages                   []deckPage
	}
}

type deckPage struct {
	Name, Label, Parent string
	Folder              bool
	Columns, Rows       int // grille propre à la page ; 0 : celle du modèle
	Keys                []deckKey
	Cards               []string             // cartes sous les touches (DIVERS)
	Groups              []deckGroup          // groupes d'émotes, ouverts sous les touches (À PIED)
	Modes               map[string][]deckKey // zone Mode OP : ses touches, par mode opérateur
	Dials               []struct {
		At   int
		Dial string
	}
}

// deckGroup : les touches d'un groupe n'ont pas de place, elles se suivent sous celles de la page (deck-core.js, groupKeys).
type deckGroup struct {
	Name, Label, Icon string
	Keys              []deckKey
}

type deckKey struct {
	X, Y                int
	Kind, Field, Target string
	Long                string
	LongAction          string                     `json:"long_action"` // autre action, par un appui long
	LongLabel           string                     `json:"long_label"`
	Button              string                     // bouton d'actions.json (BOOST, mode MISSILES)
	Label, Glyph, Left  string                     // nom et icône d'une touche à button ; contre-mesure dont elle montre ce qui reste
	Head                string                     // tête de récupération : left ou right
	Hold                string                     // réglage basculé par un appui long
	Tap                 string                     // action d'un appui court, l'état affiché passant sur l'appui long
	GameAction          string                     `json:"game_action"`
	Slide               *struct{ Up, Down string } // actions tenues en glissant vers le haut ou le bas
	Also                []string
	W, H                int                      // largeur et hauteur en cases ; 0 : une
	Fields              []string                 // bloc de voyants, Circuit, rangée d'interrupteurs
	Actions             []deckAction             // bloc d'actions (tourelles)
	Levels              []map[string]string      // Circuit : boutons d'actions.json qui règlent le niveau de chaque système
	Raise               []string                 // écran des boucliers : le bouton qui renforce chaque face
	Reset               string                   // Circuit, écran des boucliers : le bouton qui remet tout à égalité
	AlwaysOpen          bool                     `json:"always_open"` // onglets des émotes : un groupe reste toujours ouvert (Tablette)
	Gauges              []struct{ Field string } // plusieurs jauges dans une touche
	Settings            map[string]any
	Keys                []deckKey            // bloc MODE OP : ses touches sans mode (la visée), x compté dans le bloc
	Modes               map[string][]deckKey // bloc MODE OP : ses touches, par mode opérateur
}

// deckAction : une touche d'un bloc d'actions, une action du jeu ou une touche trigger entière (EXIT).
type deckAction struct {
	Name string
	Key  *deckKey
}

func (a *deckAction) UnmarshalJSON(b []byte) error {
	if b[0] == '"' {
		return json.Unmarshal(b, &a.Name)
	}
	a.Key = &deckKey{Kind: "trigger"}
	return json.Unmarshal(b, a.Key)
}

func (a deckAction) id() string {
	if a.Key != nil {
		return a.Key.id()
	}
	return a.Name
}

func (k deckKey) actionIDs() []string {
	out := []string{}
	for _, a := range k.Actions {
		out = append(out, a.id())
	}
	return out
}

func (k deckKey) id() string {
	if len(k.Gauges) > 0 {
		return strings.Join(k.gauges(), "+")
	}
	if k.Kind == "trigger" && k.Slide != nil { // deux actions en glissant (FOCUS)
		return k.Slide.Up + "/" + k.Slide.Down
	}
	return cmp.Or(k.Field, k.GameAction, k.Button, k.Target, k.Kind)
}

func (k deckKey) gauges() []string {
	out := []string{}
	for _, g := range k.Gauges {
		out = append(out, g.Field)
	}
	return out
}

// all : les touches d'une page, avec celles de tous les modes de sa zone Mode OP ou de son bloc MODE OP. Sans celles des groupes d'émotes.
func (p deckPage) all() []deckKey {
	out := []deckKey{}
	for _, k := range p.Keys {
		out = append(out, k)
		out = append(out, deckPage{Keys: k.Keys, Modes: k.Modes}.all()...)
	}
	for _, mode := range slices.Sorted(maps.Keys(p.Modes)) {
		out = append(out, p.Modes[mode]...)
	}
	return out
}

func loadDeck(t testing.TB) deckFile {
	t.Helper()
	s, err := Open(t.TempDir(), secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	raw, err := s.Deck()
	if err != nil {
		t.Fatal(err)
	}
	var d deckFile
	if err := json.Unmarshal(raw, &d); err != nil {
		t.Fatal(err)
	}
	return d
}

// Types de touches que deck.js sait dessiner.
var deckKinds = map[string]bool{
	"trigger": true, "state-toggle": true, "gauge": true, "annunciator": true, "page": true, "folder": true,
	"status": true, "game": true, "boost": true, "flight-instrument": true, "master-mode": true,
	"annunciators": true, "gauge-pair": true, "gauge-list": true, "flight-core": true, "operator-mode": true, "mode-tabs": true, "power-circuit": true, "switch-row": true, "shield-screen": true, "countermeasures": true, "salvage-head": true, "action-row": true, "weapon-rack": true, "quantum-drive": true, "pilot": true, "mission": true, "navigation": true,
	"group": true, "group-tabs": true, "vitals-strip": true, "keepalive": true, "alert-row": true, "debug": true,
}

// Cartes que deck.js pose sous les touches d'une page (DECK_CARDS).
var deckCards = map[string]bool{"perf": true, "courbes": true}

// Molettes que deck.js sait dessiner.
var deckDials = map[string]bool{
	"encoder-pilot": true, "encoder-navigation": true, "encoder-mission": true,
	"encoder-instruments": true, "encoder-game": true, "encoder-ship": true, "instruments": true,
}

// Profils importés de StarDeck : chaque modèle, chaque page, chaque touche.
func TestDeckProfiles(t *testing.T) {
	d := loadDeck(t)
	if !strings.Contains(d.Source["repo"], "cig-oss/sc-stardeck-plugin") || d.Source["commit"] == "" || d.Source["licence"] == "" {
		t.Errorf("provenance incomplète : %v", d.Source)
	}
	want := map[string][3]int{ // colonnes, rangées, molettes
		"tablette": {8, 4, 1}, "mobile": {9, 3, 0},
	}
	if len(d.Decks) != len(want) {
		t.Fatalf("%d modèles, %d attendus", len(d.Decks), len(want))
	}
	official := map[string]bool{}
	for _, a := range OfficialActions() {
		official[a.Name] = true
	}
	s, _ := Open(t.TempDir(), secret.Plain{})
	buttons, err := s.Buttons()
	if err != nil {
		t.Fatal(err)
	}
	for _, m := range d.Decks {
		w, ok := want[m.ID]
		if !ok || m.Columns != w[0] || m.Rows != w[1] || m.Encoders != w[2] {
			t.Errorf("%s : %d×%d, %d molettes, attendu %v", m.ID, m.Columns, m.Rows, m.Encoders, w)
		}
		if m.TwinOf != "" {
			t.Errorf("%s : lié au modèle %q, chaque modèle doit se suffire", m.ID, m.TwinOf)
		}
		if name := map[string]string{"tablette": "Tablette", "mobile": "Mobile"}[m.ID]; name != "" && m.Label != name {
			t.Errorf("%s : nom affiché %q, %q attendu", m.ID, m.Label, name)
		}
		names := map[string]bool{}
		for _, p := range m.Pages {
			if names[p.Name] {
				t.Errorf("%s : page %q en double", m.ID, p.Name)
			}
			names[p.Name] = true
		}
		labels := []string{}
		for _, p := range m.Pages {
			if !p.Folder {
				labels = append(labels, p.Label)
			}
			if p.Folder && !names[p.Parent] {
				t.Errorf("%s : dossier %q sans page parente %q", m.ID, p.Name, p.Parent)
			}
			where := fmt.Sprintf("%s/%s", m.ID, p.Name)
			seen := map[string]bool{}
			columns, rows := cmp.Or(p.Columns, m.Columns), cmp.Or(p.Rows, m.Rows)
			for _, c := range p.Cards {
				if !deckCards[c] {
					t.Errorf("%s : carte %q inconnue de deck.js", where, c)
				}
			}
			groups := map[string]bool{}
			for _, g := range p.Groups {
				if groups[g.Name] || g.Label == "" || g.Icon == "" || len(g.Keys) == 0 {
					t.Errorf("%s : groupe %q en double, vide, sans nom ou sans icône", where, g.Name)
				}
				groups[g.Name] = true
				for _, k := range g.Keys {
					if k.Kind != "trigger" || !official[k.GameAction] || k.X != 0 || k.Y != 0 {
						t.Errorf("%s, groupe %s : %+v", where, g.Name, k)
					}
				}
			}
			for _, k := range p.Keys {
				for i := range max(k.W, 1) * max(k.H, 1) { // une touche large ou haute occupe toutes ses cases
					at := fmt.Sprintf("%d,%d", k.X+i%max(k.W, 1), k.Y+i/max(k.W, 1))
					if seen[at] {
						t.Errorf("%s : deux touches en %s", where, at)
					}
					seen[at] = true
				}
			}
			for _, k := range p.all() {
				at := fmt.Sprintf("%d,%d", k.X, k.Y)
				if k.X < 0 || k.Y < 0 || k.X+max(k.W, 1) > columns || k.Y+max(k.H, 1) > rows {
					t.Errorf("%s : touche %s hors de la grille", where, at)
				}
				if !deckKinds[k.Kind] {
					t.Errorf("%s %s : type de touche %q inconnu de deck.js", where, at, k.Kind)
				}
				if (k.Kind == "page" || k.Kind == "folder") && !names[k.Target] {
					t.Errorf("%s %s : page %q absente", where, at, k.Target)
				}
				if k.Kind == "group" && !groups[k.Target] {
					t.Errorf("%s %s : groupe %q absent", where, at, k.Target)
				}
				for _, a := range k.Also {
					if !names[a] {
						t.Errorf("%s %s : page associée %q absente", where, at, a)
					}
				}
				if k.Slide != nil && (!official[k.Slide.Up] || !official[k.Slide.Down]) {
					t.Errorf("%s %s : glissé %+v absent de la liste officielle", where, at, k.Slide)
				}
				if k.Kind == "trigger" && k.Button != "" && (buttons[k.Button] == nil || k.GameAction != "" || k.Slide != nil || k.Label == "" || k.Glyph == "") {
					t.Errorf("%s %s : %+v, un bouton d'actions.json avec son nom et son icône attendu", where, at, k)
				}
				if k.Kind == "trigger" && k.Slide == nil && k.Button == "" && !official[k.GameAction] {
					t.Errorf("%s %s : action %q absente de la liste officielle", where, at, k.GameAction)
				}
				if k.LongAction != "" && !official[k.LongAction] {
					t.Errorf("%s %s : appui long %q absent de la liste officielle", where, at, k.LongAction)
				}
				for _, a := range k.Actions {
					if b := a.Key; b != nil {
						if b.Kind != "trigger" || buttons[b.Button] == nil || b.GameAction != "" || b.Label == "" || b.Glyph == "" || b.LongAction != "" && !official[b.LongAction] {
							t.Errorf("%s %s : %+v, un bouton d'actions.json avec son nom et son icône attendu", where, at, *b)
						}
					} else if !official[a.Name] {
						t.Errorf("%s %s : action %q absente de la liste officielle", where, at, a.Name)
					}
				}
				for _, f := range append(append(slices.Clone(k.Fields), k.gauges()...), k.Field) {
					if _, ok := d.Fields[f]; f != "" && !ok && !(k.Kind == "switch-row" && official[f]) { // une rangée accepte aussi une action
						t.Errorf("%s %s : valeur %q absente du catalogue", where, at, f)
					}
				}
				if k.Kind == "state-toggle" && d.Fields[k.Field].Toggle == "" && d.Fields[k.Field].Cycle == nil {
					t.Errorf("%s %s : interrupteur %q sans action", where, at, k.Field)
				}
				if a, _ := k.Settings["press_action"].(string); a != "" && !official[a] {
					t.Errorf("%s %s : action d'appui %q absente de la liste officielle", where, at, a)
				}
				if _, ok := k.Settings["press_keys"]; ok {
					t.Errorf("%s %s : appui de touche libre (press_keys) non retiré", where, at)
				}
			}
			for _, dl := range p.Dials {
				if dl.At < 0 || dl.At >= m.Encoders {
					t.Errorf("%s : molette %d hors du modèle (%d molettes)", where, dl.At, m.Encoders)
				}
				if !deckDials[dl.Dial] {
					t.Errorf("%s : molette %q inconnue de deck.js", where, dl.Dial)
				}
			}
		}
		if len(labels) < 3 {
			t.Errorf("%s : pages %v", m.ID, labels)
		}
	}
	// Pages de l'article de CIG : ARMES, IFCS, MINAGE, RÉCUP et SCAN réunies avec BORD, SOCIAL avec À PIED. Puis DIVERS, de DRCTouch.
	for _, id := range []string{"tablette", "mobile"} {
		for _, m := range d.Decks {
			if m.ID != id {
				continue
			}
			got := []string{}
			for _, p := range m.Pages {
				if !p.Folder {
					got = append(got, p.Label)
				}
			}
			if strings.Join(got, " ") != "PILOTE BORD À PIED DIVERS" {
				t.Errorf("%s : pages %v", id, got)
			}
		}
	}
}

// Les onglets ouvrent déjà chaque page : aucune touche ne le fait en double. Dans un dossier, la place 0,0 reste libre pour RETOUR, que deck.js y met.
func TestDeckNoTabKeys(t *testing.T) {
	folders := 0
	for _, m := range loadDeck(t).Decks {
		first := false // la première colonne sert
		for _, p := range m.Pages {
			if p.Folder {
				folders++
			}
			for _, k := range p.Keys {
				if k.Kind == "page" {
					t.Errorf("%s/%s %d,%d : touche en double avec l'onglet %s", m.ID, p.Name, k.X, k.Y, k.Target)
				}
				if p.Folder && k.X == 0 && k.Y == 0 {
					t.Errorf("%s/%s : la place 0,0 doit rester à la touche RETOUR", m.ID, p.Name)
				}
				first = first || k.X == 0
			}
		}
		if !first {
			t.Errorf("%s : première colonne vide", m.ID)
		}
	}
	if folders != 1 {
		t.Errorf("%d dossiers, RÉGLAGES (Mobile) seulement attendu", folders)
	}
}

// Bandes tactiles : ni PILOTE (les bandeaux du haut et du bas), ni MISSION (le bandeau du haut la montre), ni VAISSEAU (déjà dans les
// touches du haut), ni JEU (bandeau du bas et Diagnostic),
// ni NAVIGATION (le bandeau et la touche QUANTIQUE) ; celles qui restent se suivent sans trou.
func TestDeckDialsNotRepeated(t *testing.T) {
	want := map[string]string{
		"Flight":  "instruments",
		"On Foot": "",
		"Misc":    "",
	}
	for _, m := range loadDeck(t).Decks {
		for _, p := range m.Pages {
			got := []string{}
			for i, dl := range p.Dials {
				if dl.At != i {
					t.Errorf("%s/%s : bande %d à la place %d", m.ID, p.Name, i, dl.At)
				}
				if dl.Dial == "encoder-pilot" || dl.Dial == "encoder-mission" || dl.Dial == "encoder-ship" || dl.Dial == "encoder-game" || dl.Dial == "encoder-navigation" {
					t.Errorf("%s/%s : bande %s encore là", m.ID, p.Name, dl.Dial)
				}
				got = append(got, dl.Dial)
			}
			if w, ok := want[p.Name]; m.ID == "tablette" && ok && strings.Join(got, " ") != w {
				t.Errorf("tablette/%s : bandes %v, attendu %s", p.Name, got, w)
			}
		}
	}
}

// Mobile : 9×3, replié en 3×9 page debout, avec toutes les commandes de la Tablette.
// Les réglages qui ne tiennent pas sur BORD sont dans son dossier RÉGLAGES.
func TestDeckMobile(t *testing.T) {
	keys := map[string]map[string]bool{} // touches de chaque modèle, toutes pages réunies
	settings := map[string]bool{}
	opened, parent := false, ""
	for _, m := range loadDeck(t).Decks {
		keys[m.ID] = map[string]bool{}
		if (m.ID == "mobile") != (m.Fold == 3) {
			t.Errorf("%s : repli par blocs de %d colonnes", m.ID, m.Fold)
		}
		for _, p := range m.Pages {
			if m.ID == "mobile" && p.Name != "Ship" && (p.Columns != 0 || p.Rows != 0 || len(p.Dials) != 0) {
				t.Errorf("mobile/%s : ni grille propre ni bandes tactiles attendues", p.Name)
			}
			if m.ID == "mobile" && p.Name == "Settings" {
				parent = p.Parent
			}
			for _, k := range p.all() {
				id := k.id()
				if k.Kind == "flight-core" { // Mobile garde les touches de ce bloc
					for _, part := range []string{k.Field, "boost", strings.Join(k.gauges()[:2], "+"), strings.Join(k.gauges()[2:], "+")} {
						keys[m.ID][part] = true
					}
					continue
				}
				if k.Kind == "power-circuit" || k.Kind == "switch-row" { // de même ; ÉNERGIE est sur PILOTE
					for _, part := range k.Fields {
						keys[m.ID][part] = true // un champ, ou une action (HUD AVANCÉ)
					}
					continue
				}
				if k.Kind == "action-row" {
					for _, part := range k.actionIDs() {
						keys[m.ID][part] = true
					}
					continue
				}
				if k.Kind == "vitals-strip" { // Mobile garde les jauges de ce bandeau
					g := k.gauges()
					for _, part := range []string{g[2], g[3], g[4], g[0] + "+" + g[1], g[5] + "+" + g[6], strings.Join(g[7:10], "+"), g[10] + "+" + g[11]} {
						keys[m.ID][part] = true
					}
					continue
				}
				if k.Kind == "mode-tabs" {
					id = "operator-mode"
				}
				keys[m.ID][id] = true
				if m.ID == "mobile" && p.Name == "Settings" {
					settings[id] = true
				}
				if m.ID == "mobile" && p.Name == "Ship" && k.Kind == "folder" && k.Target == "Settings" {
					opened = true
				}
			}
		}
	}
	if !opened || parent != "Ship" {
		t.Errorf("RÉGLAGES : ouvert depuis BORD %v, page parente %q", opened, parent)
	}
	for _, id := range []string{"ifcs_core", "ifcs_command_behaviour", "ifcs_stability",
		"ifcs_wind_comp", "v_flight_advanced_hud_toggle",
		"v_set_refuel_mode", "v_atc_request"} {
		if !settings[id] {
			t.Errorf("RÉGLAGES : %s absent", id)
		}
	}
	for id := range keys {
		if keys[id]["ifcs_g_safe_boost_off+ifcs_spacebrake_boost"] || keys[id]["ifcs_g_safe_boost_off"] || keys[id]["ifcs_spacebrake_boost"] {
			t.Errorf("%s : GSF BST et FREIN, retirés du Deck, encore là", id)
		}
		if keys[id]["ifcs_prox_assist_landing"] || keys[id]["flight-instrument"] || keys[id]["status"] {
			t.Errorf("%s : PROX ATT, ATMO ou JEU, retirées du Deck, encore là", id)
		}
	}
	for id := range keys["tablette"] {
		if !keys["mobile"][id] && !slices.Contains([]string{"weapon-rack", "shield-screen", "countermeasures"}, id) { // la liste des armes, l'écran des boucliers et les contre-mesures ne sont que sur la Tablette
			t.Errorf("%s : sur la Tablette, absent de Mobile", id)
		}
	}
}

// ATC et ATC CARGO en une touche, partout ; plus sur À PIED. Sur PILOTE, tout en bas à gauche, dans tous les modes.
func TestDeckATC(t *testing.T) {
	for _, m := range loadDeck(t).Decks {
		pages := []string{}
		for _, p := range m.Pages {
			for _, k := range p.all() {
				if k.GameAction == "v_atc_loading_area_request" {
					t.Errorf("%s/%s : ATC CARGO encore à part", m.ID, p.Name)
				}
				if k.GameAction == "v_atc_request" {
					pages = append(pages, p.Name)
					if k.LongAction != "v_atc_loading_area_request" || k.LongLabel != "CARGO" {
						t.Errorf("%s/%s : ATC sans ATC CARGO à l'appui long, %+v", m.ID, p.Name, k)
					}
				}
			}
		}
		if want := map[string][]string{"tablette": {"Flight"}, "mobile": {"Flight", "Settings"}}[m.ID]; !slices.Equal(pages, want) {
			t.Errorf("%s : ATC sur %v, attendu %v", m.ID, pages, want)
		}
		p := m.Pages[slices.IndexFunc(m.Pages, func(p deckPage) bool { return p.Name == "Flight" })]
		n := 0
		for _, k := range p.all() {
			if k.X == 0 && k.Y == m.Rows-1 {
				n++
				if k.Kind != "trigger" || k.GameAction != "v_atc_request" || k.LongAction != "v_atc_loading_area_request" || k.LongLabel != "CARGO" || k.Hold+k.Long != "" {
					t.Errorf("%s : ATC attendue en bas à gauche, %+v", m.ID, k)
				}
			} else if k.GameAction == "v_atc_request" || k.LongAction != "" {
				t.Errorf("%s : %s en %d,%d", m.ID, k.id(), k.X, k.Y)
			}
		}
		if n != 1 {
			t.Errorf("%s : %d touches en bas à gauche, une seule attendue, dans aucun mode", m.ID, n)
		}
	}
}

// PING : appui long pour le ping automatique, sur toutes ses touches et aucune autre.
func TestDeckPingLong(t *testing.T) {
	for _, m := range loadDeck(t).Decks {
		pings := 0
		for _, p := range m.Pages {
			for _, k := range p.all() {
				want := ""
				if k.GameAction == "v_invoke_ping" {
					want = "autoping"
					pings++
				}
				if k.Long != want {
					t.Errorf("%s/%s %s : appui long %q, %q attendu", m.ID, p.Name, k.GameAction, k.Long, want)
				}
			}
		}
		if pings == 0 {
			t.Errorf("%s : aucune touche PING", m.ID)
		}
	}
}

// Train, VTOL, transformation, feux et amplification de lumière : sur PILOTE, plus sur BORD. DÉCOUPLÉ : l'inverse.
func TestDeckShipWithoutPilotKeys(t *testing.T) {
	for _, m := range loadDeck(t).Decks {
		where := map[string][]string{}
		for _, p := range m.Pages {
			for _, k := range p.Keys {
				for _, id := range append([]string{k.id()}, k.Fields...) {
					where[id] = append(where[id], p.Name)
				}
			}
		}
		for id, want := range map[string]string{"gear": "Flight", "vtol": "Flight", "transformation": "Flight", "lights": "Flight", "light_amp": "Flight", "ifcs_coupled": "Ship"} {
			if !slices.Equal(where[id], []string{want}) {
				t.Errorf("%s : %s sur %v, attendu %s", m.ID, id, where[id], want)
			}
		}
		if m.ID != "tablette" {
			continue
		}
		// PILOTE : TestDeckPilotTablet. BORD : rangées 2 et 3 dans l'ordre voulu, « . » pour une place vide ; la 1re est au bloc MODE OP, la 4e et la 5e ont des blocs (TestDeckSwitchRow).
		for _, p := range m.Pages {
			places := map[[2]int]bool{}
			for _, k := range p.Keys {
				places[[2]int{k.X, k.Y}] = true
			}
			if p.Name == "Ship" {
				for y, want := range map[int]string{
					0: "mode-tabs . . . . . . . v_emergency_exit", // SORTIE, tout à droite
					1: "pwr_all . . . weapon-rack . . . .",        // le bloc Circuit tient 4 places sur deux rangées ; à droite, la liste des armes
					2: ". . . . v_target_hail v_toggle_docking_request . . v_self_destruct",
				} {
					row := make([]string, 9)
					for x := range row {
						row[x] = "."
						if i := slices.IndexFunc(p.Keys, func(k deckKey) bool { return k.X == x && k.Y == y }); i >= 0 {
							row[x] = p.Keys[i].id()
						}
					}
					if got := strings.Join(row, " "); got != want {
						t.Errorf("BORD, rangée %d : %s", y+1, got)
					}
				}
			}
			if p.Name == "Ship" && (len(p.Keys) != 10 || len(places) != 10 || slices.Contains(where["g_current"], "Ship")) {
				t.Errorf("BORD : %d touches à %d places, 10 attendues sans G-MÈTRE ni limiteur", len(p.Keys), len(places))
			}
		}
	}
}

// Limiteur de vitesse : un appui long sur VITESSE de PILOTE, sur les deux modèles, et glisser pour le régler ; plus de touche LIM.
// Verrous des portes : un appui long sur PORTES, sur PILOTE (Tablette) et BORD (Mobile). Le réglage d'un appui long existe et se bascule.
func TestDeckHold(t *testing.T) {
	d := loadDeck(t)
	for _, m := range d.Decks {
		got := []string{}
		for _, p := range m.Pages {
			for _, k := range p.all() {
				if k.Field == "ifcs_speed_limiter" {
					t.Errorf("%s/%s : touche LIM VIT encore là", m.ID, p.Name)
				}
				if slices.Contains([]string{"v_ifcs_speed_limiter_up", "v_ifcs_speed_limiter_down"}, k.GameAction) {
					t.Errorf("%s/%s : touche %s encore là", m.ID, p.Name, k.GameAction)
				}
				if k.Kind != "trigger" && (k.Slide != nil) != (k.Field == "speed") || k.Field == "speed" && (k.Slide.Up != "v_ifcs_speed_limiter_up" || k.Slide.Down != "v_ifcs_speed_limiter_down") {
					t.Errorf("%s/%s %s : glissé %+v", m.ID, p.Name, k.id(), k.Slide)
				}
				if k.Hold == "" {
					continue
				}
				got = append(got, p.Name+" "+k.Field+" "+k.Hold)
				if !slices.Contains([]string{"gauge", "flight-core", "state-toggle"}, k.Kind) || k.Long != "" || d.Fields[k.Hold].Toggle == "" {
					t.Errorf("%s/%s %s : appui long %q impossible", m.ID, p.Name, k.id(), k.Hold)
				}
			}
		}
		for _, p := range m.Pages {
			for _, k := range p.all() {
				if (k.Field == "doors_open") != (k.LongLabel == "VERROU") {
					t.Errorf("%s/%s %s : « LONG : VERROU » sur PORTES seulement, %q", m.ID, p.Name, k.id(), k.LongLabel)
				}
			}
		}
		doors := map[string]string{"tablette": "Flight", "mobile": "Ship"}[m.ID] + " doors_open doors_lock"
		if !slices.Equal(got, []string{"Flight speed ifcs_speed_limiter", doors}) {
			t.Errorf("%s : appuis longs %q", m.ID, got)
		}
	}
}

// Rangée Mode OP, la première de BORD : MODE OP, les touches de visée, et à leur place celles du minage, de la récupération ou du
// scan. Elle ne recouvre rien d'autre ; PILOTE n'a plus ni MODE OP ni zone. PING y est toujours à droite d'ATC.
func TestDeckModeRow(t *testing.T) {
	aim := "wpn_gimbal wpn_stagger wpn_prec_lines wpn_single_pip wpn_lag_pip wpn_pip_fade wpn_magnified"
	mining := "v_mining_use_consumable1 v_mining_use_consumable2 v_mining_use_consumable3 v_mining_use_permanent_modifier v_toggle_mining_laser_type v_jettison_volatile_cargo"
	salvage := "v_salvage_cycle_modifiers_left . v_salvage_focus_all_heads v_salvage_focus_fracture v_salvage_focus_disintegrate v_salvage_toggle_gimbal_mode . v_salvage_cycle_modifiers_right" // « . » : place vide
	scan := "v_scanning_trigger_scan v_inc_scan_focus_level/v_dec_scan_focus_level"
	missiles := "missile_minus missile_plus missile_reset missile_type . . decoy noise"
	want := map[string]map[string]string{
		"tablette": {"MINING": mining, "SALVAGE": salvage, "SCANNING": scan, "MISSILE": missiles},
		"mobile":   {"MINING": mining + " v_scanning_trigger_scan", "SALVAGE": strings.ReplaceAll(salvage, " .", ""), "SCANNING": scan, "MISSILE": missiles},
	}
	for _, m := range loadDeck(t).Decks {
		// ids : les touches d'une rangée, depuis la colonne from.
		ids := func(keys []deckKey, y, from int) string {
			got := []string{}
			for _, k := range keys {
				if k.Y != y {
					continue
				}
				for from+len(got) < k.X {
					got = append(got, ".")
				}
				if k.X != from+len(got) {
					t.Errorf("%s : %s en %d,%d, colonne %d attendue", m.ID, k.id(), k.X, k.Y, from+len(got))
				}
				got = append(got, k.id())
			}
			return strings.Join(got, " ")
		}
		for _, p := range m.Pages {
			if slices.Contains([]string{"Mining", "Salvage", "Scanning"}, p.Name) {
				t.Errorf("%s : la page %s doit avoir disparu", m.ID, p.Name)
			}
			if p.Name == "Flight" && !slices.ContainsFunc(p.Keys, func(k deckKey) bool { return k.X == 1 && k.Y == m.Rows-1 && k.id() == "v_invoke_ping" }) {
				t.Errorf("%s : PING attendu à droite d'ATC", m.ID)
			}
			if p.Name != "Ship" {
				if len(p.Modes) != 0 || slices.ContainsFunc(p.Keys, func(k deckKey) bool { return k.Kind == "operator-mode" || strings.HasPrefix(k.Field, "wpn_") }) {
					t.Errorf("%s/%s : touches de mode inattendues", m.ID, p.Name)
				}
				continue
			}
			if columns := map[string]int{"tablette": 9, "mobile": m.Columns}[m.ID]; p.Columns != columns || p.Rows != m.Rows+1 || len(p.Dials) != 0 {
				t.Errorf("%s/BORD : %d×%d, une rangée de plus que le modèle attendue", m.ID, p.Columns, p.Rows)
			}
			first, from, modes := "operator-mode "+aim, 1, p.Modes
			if m.ID == "tablette" { // un seul bloc sur la rangée, qui a ses touches
				first, from, modes = "mode-tabs", 0, p.Keys[0].Modes
				if got := ids(p.Keys[0].Keys, 0, 0); got != aim || p.Keys[0].W != 8 || p.Keys[0].H != 0 || len(p.Modes) != 0 {
					t.Errorf("bloc MODE OP : %d×%d cases, %s, modes de la page %v", p.Keys[0].W, p.Keys[0].H, got, p.Modes)
				}
			}
			top := p.Keys
			if m.ID == "tablette" { // SORTIE, au bout de la rangée, n'est pas du bloc
				top = p.Keys[:1]
			}
			if got := ids(top, 0, 0); got != first {
				t.Errorf("%s : rangée Mode OP %s", m.ID, got)
			}
			if len(modes) != 4 {
				t.Errorf("%s : %d modes, 4 attendus", m.ID, len(modes))
			}
			for mode, w := range want[m.ID] {
				got := ids(modes[mode], 0, from)
				if got != w || len(strings.Fields(strings.ReplaceAll(got, ".", ""))) != len(modes[mode]) {
					t.Errorf("%s, mode %s : %s\nattendu : %s", m.ID, mode, got, w)
				}
			}
		}
	}
}

// Mode RÉCUP : une touche double par tête, à gauche et à droite de la rangée, avec le modificateur de son côté ; GRATTAGE, FRACTURE,
// DÉSINTÈGRE et GIMBAL entre elles, avec leur icône. MOD STR et l'écart des faisceaux n'y sont plus.
func TestDeckSalvageKeys(t *testing.T) {
	s, _ := Open(t.TempDir(), secret.Plain{})
	data, err := s.Deck()
	if err != nil {
		t.Fatal(err)
	}
	var d struct {
		Actions map[string]struct{ Label, Glyph string }
		Fields  map[string]struct{ Label string }
	}
	if err := json.Unmarshal(data, &d); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string][2]string{
		"v_salvage_focus_all_heads":    {"GRATTAGE", "5-modes/v_salvage_focus_all_heads__derived_scrape.svg"},
		"v_salvage_focus_fracture":     {"FRACTURE", "5-modes/v_salvage_focus_fracture__derived_fracture.svg"},
		"v_salvage_focus_disintegrate": {"DÉSINTÈGRE", "5-modes/v_salvage_focus_disintegrate__derived_disintegrate.svg"},
		"v_salvage_toggle_gimbal_mode": {"GIMBAL", "5-modes/v_salvage_toggle_gimbal_mode__icon_common_gimbal_mode.svg"},
	} {
		if got := d.Actions[name]; got.Label != want[0] || got.Glyph != want[1] {
			t.Errorf("%s : %+v, attendu %v", name, got, want)
		}
	}
	if got := d.Fields["wpn_gimbal"].Label; got != "GIMBAL" {
		t.Errorf("visée : %q, GIMBAL attendu", got)
	}
	for _, m := range loadDeck(t).Decks {
		heads := []string{}
		for _, p := range m.Pages {
			for _, k := range p.all() {
				if k.Kind == "salvage-head" {
					heads = append(heads, p.Name+" "+k.Head+" "+k.GameAction)
				} else if k.Head != "" {
					t.Errorf("%s/%s : %s n'est pas une tête, %q", m.ID, p.Name, k.id(), k.Head)
				}
				if k.GameAction == "v_salvage_cycle_modifiers_structural" || strings.HasSuffix(k.GameAction, "_beam_spacing") {
					t.Errorf("%s/%s : %s encore là", m.ID, p.Name, k.GameAction)
				}
			}
		}
		if want := []string{"Ship left v_salvage_cycle_modifiers_left", "Ship right v_salvage_cycle_modifiers_right"}; !slices.Equal(heads, want) {
			t.Errorf("%s : têtes %v, attendu %v", m.ID, heads, want)
		}
	}
}

// Mode MISSILES : pas d'action native, des boutons d'actions.json au clavier. Ceux des missiles ne partent que dans ce mode, sinon G
// change les cardans et la molette fait autre chose ; LEURRE et BRUIT, seuls, montrent ce qui reste. EXIT, hors de la zone, part dans tous les modes.
func TestDeckMissileKeys(t *testing.T) {
	s, _ := Open(t.TempDir(), secret.Plain{})
	buttons, err := s.Buttons()
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]struct{ keys, mode, left string }{
		"missile_minus": {"", "MISSILE", ""}, "missile_plus": {"G", "MISSILE", ""}, "missile_reset": {"LAlt+G", "MISSILE", ""},
		"missile_type": {"WheelUp", "MISSILE", ""}, "decoy": {"H", "", "decoy"}, "noise": {"J", "", "noise"},
		"turret_exit": {"Y", "", ""}, // EXIT, à côté des tourelles
	}
	for id, w := range want {
		if b := buttons[id]; b == nil || b.Keys != w.keys || b.OnlyMode != w.mode || b.Native != "" || b.Mode != "" || b.Protect != "" {
			t.Errorf("%s : %+v", id, b)
		}
	}
	if b := buttons["helmet_force"]; b == nil || b.Keys != "LAlt+H" || b.Native != "" || b.Mode != "" || b.Protect != "" { // appui long de CASQUE
		t.Errorf("helmet_force : %+v", b)
	}
	if c := buttons["missile_minus"].CountDown; c == nil || c.Reset != "missile_reset" || c.Plus != "missile_plus" {
		t.Errorf("MOINS : %+v", c)
	}
	for _, m := range loadDeck(t).Decks {
		for _, p := range m.Pages {
			n := 0
			for _, k := range p.all() {
				if k.Kind != "trigger" || k.Button == "" {
					continue
				}
				n++
				if w, ok := want[k.Button]; !ok || k.Left != w.left {
					t.Errorf("%s/%s : %+v", m.ID, p.Name, k)
				}
			}
			if attendu := map[string]int{"tablette/Ship": 6, "mobile/Ship": 7}[m.ID+"/"+p.Name]; n != attendu { // EXIT : sur Tablette, dans le cadre des tourelles (TestDeckTurretExit)
				t.Errorf("%s/%s : %d touches d'actions.json, attendu %d", m.ID, p.Name, n, attendu)
			}
		}
	}
}

// EXIT : sur Tablette la dernière touche du cadre des tourelles, sur Mobile à côté d'elles ; un appui long force la sortie, comme SORTIE.
func TestDeckTurretExit(t *testing.T) {
	got := []string{}
	for _, m := range loadDeck(t).Decks {
		for _, p := range m.Pages {
			for _, k := range p.all() {
				exits := []deckKey{k}
				for _, a := range k.Actions {
					if a.Key != nil {
						exits = append(exits, *a.Key)
					}
				}
				for _, e := range exits {
					if e.Button != "turret_exit" {
						continue
					}
					got = append(got, m.ID+" "+p.Name+" "+k.Kind)
					if e.Label != "EXIT" || e.LongAction != "v_emergency_exit" || e.LongLabel != "FORCE" || e.Long+e.Hold != "" {
						t.Errorf("%s/%s : %+v", m.ID, p.Name, e)
					}
				}
			}
		}
	}
	if !slices.Equal(got, []string{"tablette Ship action-row", "mobile Ship trigger"}) {
		t.Errorf("EXIT : %q", got)
	}
}

// RAVITAIL et FEUX : les icônes choisies par Nicolas. Interrupteurs à bascule : sur Tablette seulement, sur des touches qui s'allument et se coupent.
func TestDeckBascules(t *testing.T) {
	raw := map[string]any{}
	s, _ := Open(t.TempDir(), secret.Plain{})
	data, err := s.Deck()
	if err != nil || json.Unmarshal(data, &raw) != nil {
		t.Fatal(err)
	}
	for name, glyph := range map[string]string{
		"v_set_refuel_mode": "5-modes/v_set_refuel_mode__icon_services_ship2ship_refuel.svg", "v_lights": "3-ship/v_lights__icon_common_ship_headlight.svg",
	} {
		if got := raw["actions"].(map[string]any)[name].(map[string]any)["glyph"]; got != glyph {
			t.Errorf("%s : icône %v", name, got)
		}
	}
	n := map[string]int{}
	d := loadDeck(t)
	for _, m := range d.Decks {
		for _, p := range m.Pages {
			for _, k := range p.all() {
				if k.Settings["toggle_style"] != "bascule" {
					continue
				}
				n[m.ID+" "+p.Name]++
				if f := d.Fields[k.Field]; k.Kind != "state-toggle" || f.Toggle == "" && f.Cycle == nil {
					t.Errorf("%s/%s : %s en interrupteur à bascule sans bascule", m.ID, p.Name, k.id())
				}
			}
		}
	}
	if !maps.Equal(n, map[string]int{"tablette Flight": 1}) {
		t.Errorf("interrupteurs à bascule : %v", n)
	}
}

// BORD de la Tablette : le contrôle de vol en une rangée de huit interrupteurs à bascule, trois autres au-dessus (RAVITAIL n'est plus qu'un onglet du bloc MODE OP) et les tourelles, avec EXIT, en un
// bloc, plus en touches séparées. Mobile garde les siennes.
func TestDeckSwitchRow(t *testing.T) {
	want := map[string]string{
		"switch-row 0,2 5": "gear vtol transformation lights light_amp", // PILOTE
		"action-row 0,3 4": "v_enter_remote_turret_1 v_enter_remote_turret_2 v_enter_remote_turret_3 turret_exit",
		"switch-row 4,3 3": "ifcs_coupled v_flight_advanced_hud_toggle ifcs_cruise",
		"switch-row 0,4 9": "ifcs_g_safe ifcs_esp ifcs_prox_assist ifcs_wind_comp ifcs_gravity_comp ifcs_core ifcs_command_behaviour ifcs_stability",
	}
	all := strings.Fields(strings.Join(slices.Collect(maps.Values(want)), " "))
	d, got := loadDeck(t), map[string]string{}
	for _, m := range d.Decks {
		for _, p := range m.Pages {
			for _, k := range p.all() {
				if m.ID == "tablette" && slices.Contains(all, cmp.Or(k.Field, k.GameAction)) {
					t.Errorf("tablette/%s : touche %s encore à part", p.Name, k.id())
				}
				if k.Kind != "switch-row" && k.Kind != "action-row" {
					continue
				}
				if m.ID != "tablette" || p.Name != "Ship" && (p.Name != "Flight" || k.Y != 2) {
					t.Errorf("%s/%s : bloc %+v", m.ID, p.Name, k)
				}
				got[fmt.Sprintf("%s %d,%d %d", k.Kind, k.X, k.Y, k.W)] = strings.Join(append(k.Fields, k.actionIDs()...), " ")
				for _, f := range k.Fields {
					if d.Fields[f].Toggle == "" && d.Fields[f].Cycle == nil && f != "v_flight_advanced_hud_toggle" { // celle-là : DeckCore.ACTION_STATE
						t.Errorf("rangée : %s sans bascule", f)
					}
				}
			}
		}
	}
	if !maps.Equal(got, want) {
		t.Errorf("rangées de PILOTE et de BORD : %v", got)
	}
}

// BORD de la Tablette : ÉNERGIE et les trois systèmes qu'elle alimente en un bloc de quatre cases, plus en touches séparées. Mobile garde les siennes.
func TestDeckPowerCircuit(t *testing.T) {
	d := loadDeck(t)
	var doc struct {
		Buttons map[string]struct{ Keys, Mode, Protect string }
	}
	raw, err := defaults.ReadFile("defaults/actions.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	for _, m := range d.Decks {
		for _, p := range m.Pages {
			for _, k := range p.all() {
				if m.ID == "tablette" && slices.Contains([]string{"pwr_shields", "pwr_engines", "pwr_weapons"}, k.Field) {
					t.Errorf("tablette/%s : touche %s encore à part", p.Name, k.Field)
				}
				if k.Kind != "power-circuit" {
					continue
				}
				if m.ID != "tablette" || p.Name != "Ship" || k.X != 0 || k.Y != 1 || k.W != 4 || k.H != 2 || k.Field != "pwr_all" || k.Tap != "v_flightready" || strings.Join(k.Fields, " ") != "pwr_weapons pwr_engines pwr_shields" {
					t.Errorf("%s/%s : bloc Circuit %+v", m.ID, p.Name, k)
				}
				for _, f := range append([]string{k.Field}, k.Fields...) {
					if d.Fields[f].Toggle == "" {
						t.Errorf("bloc Circuit : %s sans bascule", f)
					}
				}
				// Niveaux : des boutons d'actions.json, un appui simple au clavier ; jamais une touche libre.
				names := map[string]string{"pwr_weapons": "weapons", "pwr_engines": "engines", "pwr_shields": "shields"}
				if len(k.Levels) != len(k.Fields) || k.Reset != "power_reset" || doc.Buttons[k.Reset].Keys == "" {
					t.Fatalf("bloc Circuit : niveaux %v, remise à égalité %q", k.Levels, k.Reset)
				}
				for i, f := range k.Fields {
					want := map[string]string{}
					for _, s := range []string{"up", "down", "max", "min"} {
						want[s] = names[f] + "_" + s
						if b := doc.Buttons[want[s]]; b.Keys == "" || b.Mode != "" || b.Protect != "" {
							t.Errorf("actions.json : %s doit être un appui simple au clavier, %+v", want[s], b)
						}
					}
					if !maps.Equal(k.Levels[i], want) {
						t.Errorf("bloc Circuit, %s : niveaux %v, attendus %v", f, k.Levels[i], want)
					}
				}
			}
		}
	}
}

// PILOTE : les dix voyants dans un seul bloc, dans l'ordre du cockpit, plus aucun voyant séparé ; aucune autre place
// vide, aucune touche en double. Sur Mobile, le repli par blocs de colonnes ne le coupe pas.
func TestDeckLampBlock(t *testing.T) {
	lamps := strings.Fields("ann_pwr ann_wpn ann_thr ann_shld ann_cool ann_qdrv ann_radr ann_prox ann_hit ann_misl")
	at := map[string][3]int{"tablette": {0, 1, 5}, "mobile": {3, 1, 3}} // colonne, rangée, largeur
	for _, m := range loadDeck(t).Decks {
		for _, p := range m.Pages {
			blocks := 0
			for _, k := range p.all() {
				if k.Kind == "annunciator" {
					t.Errorf("%s/%s : voyant %s hors du bloc", m.ID, p.Name, k.Field)
				}
				if k.Kind != "annunciators" {
					continue
				}
				blocks++
				if p.Name != "Flight" || [3]int{k.X, k.Y, k.W} != at[m.ID] || !slices.Equal(k.Fields, lamps) {
					t.Errorf("%s/%s : bloc de voyants en %d,%d sur %d cases : %v", m.ID, p.Name, k.X, k.Y, k.W, k.Fields)
				}
				if m.Fold > 0 && k.X/m.Fold != (k.X+k.W-1)/m.Fold {
					t.Errorf("%s : bloc de voyants coupé par le repli", m.ID)
				}
			}
			if p.Name != "Flight" {
				continue
			}
			if blocks != 1 {
				t.Errorf("%s : %d blocs de voyants", m.ID, blocks)
			}
			for _, mode := range append([]string{""}, slices.Sorted(maps.Keys(p.Modes))...) {
				shown, cells := map[[2]int]string{}, 0
				for _, k := range append(slices.Clone(p.Keys), p.Modes[mode]...) {
					shown[[2]int{k.X, k.Y}] = k.id() // la touche du mode remplace celle de PILOTE
					cells += max(k.W, 1) * max(k.H, 1)
				}
				free := map[string]int{"tablette": 7, "mobile": 8}[m.ID] // Tablette : le logo de la marque (4) et trois places libres. Mobile : MODE OP, AMARRAGE et HÉLER (sur BORD), JEU (bandeau du bas), COQUE et CARB QT (deux jauges par touche), VERROUS (Tablette), RÉGUL (sur BORD), ATC CARGO (sur ATC)
				if all := cmp.Or(p.Columns, m.Columns) * cmp.Or(p.Rows, m.Rows); mode == "" && cells != all-free {
					t.Errorf("%s : %d places remplies sur %d", m.ID, cells, all-free)
				}
				seen := map[string]bool{}
				for _, id := range shown {
					if seen[id] {
						t.Errorf("%s, mode %q : %s en double", m.ID, mode, id)
					}
					seen[id] = true
				}
			}
		}
	}
}

// PILOTE sur Tablette : cinq rangées, à leur place (« . » : place vide, ou sous une touche large). En haut au milieu, quatre places vides pour
// le logo de la marque. Mobile n'a ni rangée d'interrupteurs, ni écran des boucliers, ni contre-mesures.
func TestDeckPilotTablet(t *testing.T) {
	want := []string{
		"shields+hull+h2_fuel+qt_fuel . . . . . . v_eject v_emergency_exit",
		"annunciators . . . . . . v_toggle_all_portlocks doors_open",
		"switch-row . . . . shield-screen . . .",
		"v_atc_request v_invoke_ping countermeasures . . . . . .",
		"master-mode quantum-drive pwr_all . . . . . .",
	}
	wide := map[string]int{"flight-core": 5, "annunciators": 5, "switch-row": 5, "shield-screen": 4, "state-toggle": 2} // largeurs en cases ; ÉNERGIE est le seul interrupteur large
	raw, err := defaults.ReadFile("defaults/actions.json")
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Buttons map[string]struct{ Native, Keys, Mode, Protect string }
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	for _, m := range loadDeck(t).Decks {
		p := m.Pages[slices.IndexFunc(m.Pages, func(p deckPage) bool { return p.Name == "Flight" })]
		if m.ID != "tablette" {
			if slices.ContainsFunc(p.Keys, func(k deckKey) bool {
				return slices.Contains([]string{"switch-row", "shield-screen", "countermeasures"}, k.Kind)
			}) {
				t.Errorf("%s : PILOTE garde ses touches", m.ID)
			}
			continue
		}
		if p.Columns != 9 || p.Rows != len(want) {
			t.Fatalf("PILOTE : %d×%d", p.Columns, p.Rows)
		}
		got := make([][]string, len(want))
		for y := range got {
			got[y] = slices.Repeat([]string{"."}, 9)
		}
		for _, k := range p.Keys {
			got[k.Y][k.X] = k.id()
			if w := wide[k.Kind]; k.W != w && k.id() != "doors_open" {
				t.Errorf("PILOTE : %s sur %d cases, attendu %d", k.id(), k.W, w)
			}
			if k.Kind != "shield-screen" {
				continue
			}
			if k.W != 4 || k.H != 3 || k.Reset != "shield_reset" || !slices.Equal(k.Raise, []string{"shield_front", "shield_back", "shield_left", "shield_right"}) {
				t.Errorf("écran des boucliers : %+v", k)
			}
			// Raccourcis du jeu, au pavé numérique : un appui simple, jamais une touche libre.
			for id, keys := range map[string]string{"shield_front": "Num8", "shield_back": "Num2", "shield_left": "Num4", "shield_right": "Num6", "shield_reset": "Num5"} {
				if b := doc.Buttons[id]; b.Keys != keys || b.Native != "" || b.Mode != "" || b.Protect != "" {
					t.Errorf("actions.json : %s : %+v", id, b)
				}
			}
		}
		for y, row := range want {
			if line := strings.Join(got[y], " "); line != row {
				t.Errorf("PILOTE, rangée %d : %s, attendu %s", y+1, line, row)
			}
		}
	}
}

// PILOTE sur Tablette : ÉJECTION, protégée, seulement là.
// RÉGUL n'est que sur BORD. G-SAFE n'est que sur BORD.
func TestDeckPilotEject(t *testing.T) {
	for _, m := range loadDeck(t).Decks {
		at := map[string]map[[2]int]string{}
		where := map[string][]string{}
		for _, p := range m.Pages {
			at[p.Name] = map[[2]int]string{}
			for _, k := range p.Keys {
				at[p.Name][[2]int{k.X, k.Y}] = k.id()
				where[k.id()] = append(where[k.id()], p.Name)
				if k.Kind == "switch-row" {
					for _, f := range k.Fields {
						where[f] = append(where[f], p.Name)
					}
				}
			}
		}
		if slices.Contains(where["ifcs_g_safe"], "Flight") || !slices.Contains(where["ifcs_g_safe"], "Ship") || !slices.Equal(where["v_eject"], []string{"Flight"}) || !slices.Equal(where["ifcs_cruise"], []string{"Ship"}) {
			t.Errorf("%s : G-SAFE sur %v, ÉJECTION sur %v, RÉGUL sur %v", m.ID, where["ifcs_g_safe"], where["v_eject"], where["ifcs_cruise"])
		}
		for id, x := range map[string]int{"shields+hull": 3, "h2_fuel+qt_fuel": 5} { // Mobile : deux jauges par touche ; Tablette : bloc de vol
			if m.ID != "mobile" {
				continue
			}
			if at["Flight"][[2]int{x, 0}] != id || !slices.Equal(where[id], []string{"Flight"}) {
				t.Errorf("%s : %s attendu en %d,0 de PILOTE : %v", m.ID, id, x, at["Flight"])
			}
		}
		if m.ID != "tablette" {
			if at["Flight"][[2]int{6, 1}] != "v_eject" || at["Ship"][[2]int{3, 2}] != "v_emergency_exit" {
				t.Errorf("Mobile : PILOTE %v, BORD %v", at["Flight"], at["Ship"])
			}
			continue
		}
		for place, id := range map[[2]int]string{{7, 0}: "v_eject", {8, 0}: "v_emergency_exit"} {
			if got := at["Flight"][place]; got != id {
				t.Errorf("PILOTE %v : %s, attendu %s", place, got, id)
			}
		}
	}
	s, _ := Open(t.TempDir(), secret.Plain{})
	buttons, _ := s.Buttons()
	b := actions.WithDebugButtons(buttons, []actions.NativeAction{{Name: "v_eject", Holdable: true}})[actions.DebugButtonID("v_eject")]
	if b == nil || b.Protect != actions.ProtectHold || b.HoldMs != 1500 {
		t.Errorf("ÉJECTION : appui long de 1,5 s attendu, %+v", b)
	}
}

// Seuils du corps : ceux choisis pour DRCTouch, et aucune couleur sur POULS, GRAV et PRESSION. ESSUIE a son icône, distincte de CASQUE.
func TestDeckVitals(t *testing.T) {
	low := func(w, d, c float64) map[string]float64 {
		return map[string]float64{"warning": w, "danger": d, "critical": c}
	}
	want := map[string][2]map[string]float64{ // bas, haut
		"hunger": {low(35, 20, 10)}, "thirst": {low(35, 20, 10)}, "oxygen": {low(80, 50, 25)}, "health": {low(50, 25, 10)},
		"intoxication": {nil, {"warning": 2, "danger": 3}}, "heart_rate": {}, "gravity": {}, "pressure": {}, "breathable": {},
	}
	d := loadDeck(t)
	for id, w := range want {
		f, ok := d.Fields[id]
		if !ok || !maps.Equal(f.Low, w[0]) || !maps.Equal(f.High, w[1]) {
			t.Errorf("%s : seuils %v et %v, attendu %v", id, f.Low, f.High, w)
		}
		if alarm := f.Alarm["off"]; (alarm == "danger") != (id == "breathable") || f.Alarm["on"] != "" {
			t.Errorf("%s : niveau d'un oui ou non %v", id, f.Alarm)
		}
	}
	if a, b := d.Actions["visor_wipe"].Glyph, d.Actions["toggleEquipHelmet"].Glyph; a != "2-player/derived_visor_wipe.svg" || b == a {
		t.Errorf("icônes d'ESSUIE %q et de CASQUE %q", a, b)
	}
}

// ATMO (le « comportement des commandes » de l'IFCS) : son nom, et l'icône dessinée pour DRCTouch.
func TestDeckAtmo(t *testing.T) {
	d := loadDeck(t)
	if got := d.Fields["ifcs_command_behaviour"].Label; got != "ATMO" {
		t.Errorf("nom %q, attendu ATMO", got)
	}
	if got := d.Actions["v_ifcs_command_toggle"].Glyph; got != "6-flight/v_ifcs_command_toggle__derived_atmo.svg" {
		t.Errorf("icône d'ATMO %q", got)
	}
}

// À PIED et DIVERS : chaque touche à sa place, colonnes et rangées comptées depuis 0. Les groupes d'émotes sont les mêmes partout.
func TestDeckOnFootAndMisc(t *testing.T) {
	const pairs = "body_temp+intoxication hunger+thirst gravity+ambient_radiation"
	// KEEP ALIVE à côté du bloc des alertes, et DEBUG au bout, sans SORTIE. Sur Mobile, le bloc occupe les colonnes 3 à 5 : debout, la grille se replie tous les trois et il reste entier.
	misc := "0,0 foip_cyclechannel|1,0 hmd_toggle|2,0 hmd_theater_mode_toggle|3,0 hmd_recenter|4,0 keepalive|5,0 alert-row|8,0 debug"
	miscMobile := "0,0 foip_cyclechannel|1,0 hmd_toggle|2,0 hmd_theater_mode_toggle|3,0 alert-row|6,0 keepalive|7,0 hmd_recenter|8,0 debug"
	want := map[string]map[string]string{
		"tablette": {"Misc": misc, "On Foot": "0,0 hunger+thirst+health+heart_rate+oxygen+body_temp+intoxication+breathable+ext_temp+pressure+gravity+ambient_radiation|8,0 v_emergency_exit|" +
			"0,1 mobiglas|1,1 v_starmap|2,1 pc_pit_inventory|3,1 toggleEquipHelmet|4,1 visor_wipe|5,1 toggle_flashlight|6,1 headtrack_enabled|7,1 headtrack_recenter_device|8,1 foip_viewownplayer|" +
			"0,2 group-tabs"},
		"mobile": {"Misc": miscMobile, "On Foot": "0,0 health|1,0 heart_rate|2,0 oxygen|3,0 mobiglas|4,0 v_starmap|5,0 pc_pit_inventory|8,0 v_emergency_exit|" +
			"0,1 hunger+thirst|1,1 body_temp+intoxication|2,1 gravity+ambient_radiation|3,1 toggleEquipHelmet|4,1 visor_wipe|5,1 toggle_flashlight|6,1 group-tabs|" +
			"0,2 breathable+ext_temp+pressure|3,2 headtrack_enabled|4,2 headtrack_recenter_device|5,2 foip_viewownplayer"},
	}
	// Largeur et hauteur des blocs, en cases ; une touche simple n'a ni l'une ni l'autre.
	sizes := map[string]map[string][2]int{
		"tablette": {"vitals-strip": {8, 0}, "group-tabs": {9, 0}, "alert-row": {3, 0}},
		"mobile":   {"gauge-list": {3, 0}, "group-tabs": {3, 2}, "alert-row": {3, 0}},
	}
	d := loadDeck(t)
	for _, m := range d.Decks {
		others := map[string]bool{}
		for _, p := range m.Pages {
			if slices.Contains([]string{"Social", "Emotes", "VR", "Signal", "Happy", "Hostile", "Mood"}, p.Name) {
				t.Errorf("%s : la page %s doit avoir disparu", m.ID, p.Name)
			}
			for _, k := range p.all() {
				others[k.id()] = true
				if strings.HasPrefix(k.GameAction, "foip_pushtotalk") {
					t.Errorf("%s/%s : PARLER ou PARL PROX encore là", m.ID, p.Name)
				}
			}
			w, ok := want[m.ID][p.Name]
			if !ok {
				if len(p.Groups)+len(p.Cards) != 0 {
					t.Errorf("%s/%s : ni groupes ni cartes attendus", m.ID, p.Name)
				}
				continue
			}
			got := []string{}
			for _, k := range p.Keys {
				got = append(got, fmt.Sprintf("%d,%d %s", k.X, k.Y, k.id()))
				if size := sizes[m.ID][k.Kind]; k.W != size[0] || k.H != size[1] {
					t.Errorf("%s/%s %s : %d×%d cases, attendu %v", m.ID, p.Name, k.id(), k.W, k.H, size)
				}
				if strings.Contains(pairs, k.id()) && k.Kind != "gauge-pair" {
					t.Errorf("%s/%s %s : type %s", m.ID, p.Name, k.id(), k.Kind)
				}
				if k.AlwaysOpen != (m.ID == "tablette" && k.Kind == "group-tabs") {
					t.Errorf("%s/%s %s : un groupe toujours ouvert, sur les onglets de la Tablette seulement", m.ID, p.Name, k.id())
				}
				if k.GameAction == "foip_viewownplayer" && k.Settings["press_hold"] != "held" {
					t.Errorf("%s : CAM PERSO se tient, %v", m.ID, k.Settings)
				}
			}
			byPlace := func(list []string) []string {
				slices.SortFunc(list, func(a, b string) int { return cmp.Or(cmp.Compare(a[2], b[2]), cmp.Compare(a[0], b[0])) })
				return list
			}
			if w := strings.Split(w, "|"); !slices.Equal(byPlace(got), byPlace(w)) {
				t.Errorf("%s/%s : %q\nattendu : %q", m.ID, p.Name, got, w)
			}
			if columns, rows := cmp.Or(p.Columns, m.Columns), cmp.Or(p.Rows, m.Rows); columns != 9 || m.ID == "tablette" && rows != 5 {
				t.Errorf("%s/%s : grille %d×%d, neuf colonnes attendues, et cinq rangées sur Tablette, comme PILOTE et BORD", m.ID, p.Name, columns, rows)
			}
			counts := []string{}
			for _, g := range p.Groups {
				counts = append(counts, fmt.Sprintf("%s %d", g.Label, len(g.Keys)))
				if m.ID == "tablette" && 3+(len(g.Keys)+8)/9 > 5 {
					t.Errorf("groupe %s : plus haut que la place libre d'À PIED", g.Name)
				}
			}
			cards := map[string]string{"On Foot": "", "Misc": "perf courbes"}[p.Name]
			groups := map[string]string{"On Foot": "SIGNES 11 JOIE 9 HOSTILE 6 HUMEUR 8", "Misc": ""}[p.Name]
			if strings.Join(p.Cards, " ") != cards || strings.Join(counts, " ") != groups {
				t.Errorf("%s/%s : cartes %v, groupes %v", m.ID, p.Name, p.Cards, counts)
			}
		}
		// Retirées d'À PIED, les commandes de vaisseau restent sur les autres pages.
		for _, id := range strings.Fields("v_invoke_ping v_atc_request v_target_hail v_toggle_docking_request") {
			if !others[id] {
				t.Errorf("%s : %s sur aucune page", m.ID, id)
			}
		}
	}
	// PARLER et PARL PROX : plus de touche, mais les actions restent, pour un deck.json ou un layout.json personnalisé.
	s, _ := Open(t.TempDir(), secret.Plain{})
	buttons, _ := s.Buttons()
	for _, id := range []string{"ptt", "ptt_proximity", "crouch"} {
		if buttons[id] == nil {
			t.Errorf("%s absent d'actions.json", id)
		}
	}
	for _, id := range []string{"foip_pushtotalk", "foip_pushtotalk_proximity"} {
		if d.Actions[id].Label == "" {
			t.Errorf("%s absente de deck.json", id)
		}
	}
}

// Page ARMES réunie avec BORD : plus de page à part, et BORD a ses commandes.
func TestDeckWeaponsInShip(t *testing.T) {
	want := []string{"wpn_gimbal", "wpn_stagger", "wpn_prec_lines", "wpn_single_pip", "wpn_lag_pip", "wpn_pip_fade", "wpn_magnified"}
	for _, m := range loadDeck(t).Decks {
		ship := map[string]bool{}
		for _, p := range m.Pages {
			if p.Name == "Ship Weapons" {
				t.Errorf("%s : la page ARMES doit avoir disparu", m.ID)
			}
			for _, k := range p.all() {
				if p.Name == "Ship" {
					ship[k.Field] = true
				}
			}
		}
		for _, f := range want {
			if !ship[f] {
				t.Errorf("%s : %s absent de BORD", m.ID, f)
			}
		}
	}
}

// Page IFCS réunie avec BORD (Tablette), sans bandes
// tactiles ; chaque bande reste sur une autre page, sauf PILOTE, MISSION, VAISSEAU, JEU et NAVIGATION, retirées partout.
func TestDeckIFCSInShip(t *testing.T) {
	want := []string{"ifcs_g_safe",
		"ifcs_prox_assist", "ifcs_gravity_comp", "ifcs_core", "ifcs_command_behaviour", "ifcs_stability", "ifcs_wind_comp"}
	for _, m := range loadDeck(t).Decks {
		has := map[string]map[string]bool{"Flight": {}, "Ship": {}}
		strips := map[string]bool{}
		for _, p := range m.Pages {
			if p.Name == "Ship IFCS" {
				t.Errorf("%s : la page IFCS doit avoir disparu", m.ID)
			}
			if at := has[p.Name]; at != nil {
				for _, k := range p.Keys {
					at[k.id()] = true
					if k.Kind == "switch-row" {
						for _, f := range k.Fields {
							at[f] = true
						}
					}
				}
			}
			if m.ID != "tablette" {
				if p.Name != "Ship" && (p.Columns != 0 || p.Rows != 0) { // DIVERS et À PIED de Mobile : la grille du modèle
					t.Errorf("%s/%s : grille de page %d×%d inattendue", m.ID, p.Name, p.Columns, p.Rows)
				}
				continue
			}
			for _, dl := range p.Dials {
				strips[dl.Dial] = true
			}
		}
		if m.ID != "tablette" {
			continue
		}
		if want := map[string]bool{"instruments": true}; !maps.Equal(strips, want) {
			t.Errorf("Tablette : bandes %v, attendu %v", strips, want)
		}
		for _, k := range want {
			if !has["Ship"][k] {
				t.Errorf("%s : %s absent de BORD", m.ID, k)
			}
		}
		for _, k := range []string{"ifcs_coupled", "ifcs_cruise", "ifcs_esp"} {
			if has["Flight"][k] || !has["Ship"][k] {
				t.Errorf("%s : %s doit être sur BORD seulement", m.ID, k)
			}
		}
	}
}

// Règles de changement de page : celles de StarDeck (artilleur : BORD), vers des pages qui existent.
func TestDeckSwitchRules(t *testing.T) {
	d := loadDeck(t)
	want := map[string]any{"pilot": "Flight", "crew": "Ship", "gunner": "Ship", "on_foot": "On Foot",
		"mining": "Ship", "salvage": "Ship", "scanning": "Ship", "space": "same", "eva": "same",
		"switch_ms": 1000.0, "altitude_ms": 3000.0, "stale_s": 5.0, "dead_timeout_s": 30.0, "manual": "stay"}
	for k, v := range want {
		if d.Switch[k] != v {
			t.Errorf("règle %s = %v, attendu %v", k, d.Switch[k], v)
		}
	}
	for _, m := range d.Decks {
		names := map[string]bool{}
		for _, p := range m.Pages {
			names[p.Name] = true
		}
		for _, k := range []string{"pilot", "crew", "gunner", "on_foot", "mining", "salvage", "scanning"} {
			if !names[d.Switch[k].(string)] {
				t.Errorf("règle %s : page %v absente de %s", k, d.Switch[k], m.ID)
			}
		}
	}
}

// Catalogue des valeurs : chaque chemin existe dans le schéma officiel, et
// chaque interrupteur pilote une action de la liste officielle.
func TestDeckFieldsMatchSchema(t *testing.T) {
	d := loadDeck(t)
	if len(d.Fields) < 130 {
		t.Fatalf("%d valeurs seulement", len(d.Fields))
	}
	official := map[string]bool{}
	for _, a := range OfficialActions() {
		official[a.Name] = true
	}
	inside := regexp.MustCompile(`[a-z_]+(\.[a-z_]+)+`)
	for id, f := range d.Fields {
		if (f.Path == "") == (f.Extract == "") {
			t.Errorf("%s : il faut path ou extract", id)
		}
		if strings.HasPrefix(f.Path, "vehicle.state.") {
			t.Errorf("%s : chemin non renommé %q", id, f.Path)
		}
		paths := []string{f.Path}
		paths = append(paths, inside.FindAllString(f.Extract, -1)...)
		for _, p := range paths {
			if p != "" && !schemaHasPath(p) {
				t.Errorf("%s : chemin %q absent du schéma", id, p)
			}
		}
		if f.Toggle != "" && !official[f.Toggle] {
			t.Errorf("%s : action %q absente de la liste officielle", id, f.Toggle)
		}
		if f.Cycle != nil && (!official[f.Cycle.Forward] || !official[f.Cycle.Back]) {
			t.Errorf("%s : actions %+v absentes de la liste officielle", id, *f.Cycle)
		}
		if n := utf8.RuneCountInString(f.Label); n == 0 || n > 9 { // en caractères : « PRÉCISION » en fait 9, vérifié dans les thèmes aux polices larges
			t.Errorf("%s : libellé %q (9 caractères au plus)", id, f.Label)
		}
	}
	for name, a := range d.Actions {
		if !official[name] {
			t.Errorf("action %q absente de la liste officielle", name)
		}
		if a.Label == "" {
			t.Errorf("action %q sans libellé", name)
		}
	}
}

// Les actions que StarDeck fait tenir 1,5 s avant d'agir (éjection,
// autodestruction…) restent protégées sur les boutons « sdk: » du Deck.
func TestDeckDangerousActionsProtected(t *testing.T) {
	d := loadDeck(t)
	acts := []actions.NativeAction{}
	for _, a := range OfficialActions() {
		acts = append(acts, actions.NativeAction{Name: a.Name, Category: a.Category, Holdable: a.Holdable})
	}
	s, _ := Open(t.TempDir(), secret.Plain{})
	buttons, _ := s.Buttons()
	all := actions.WithDebugButtons(buttons, acts)
	n := 0
	for name, a := range d.Actions {
		if !a.HoldToConfirm {
			continue
		}
		n++
		b := all[actions.DebugButtonID(name)]
		if b == nil || b.Protect == actions.ProtectNone {
			t.Errorf("%s : action dangereuse sans protection sur le Deck (%+v)", name, b)
		}
	}
	if n < 3 {
		t.Errorf("%d actions dangereuses seulement", n)
	}
}

// SORTIE et PORTES agissent d'un simple appui, et gardent leur aspect de touche dangereuse ; les autres
// commandes rouges de PILOTE et BORD se tiennent toujours.
func TestDeckDirectKeys(t *testing.T) {
	d := loadDeck(t)
	acts := []actions.NativeAction{}
	for _, a := range OfficialActions() {
		acts = append(acts, actions.NativeAction{Name: a.Name, Category: a.Category, Holdable: a.Holdable})
	}
	s, _ := Open(t.TempDir(), secret.Plain{})
	buttons, _ := s.Buttons()
	all := actions.WithDebugButtons(buttons, acts)
	for name, label := range map[string]string{"v_emergency_exit": "SORTIE", "v_toggle_all_doors": "PORTES"} {
		b, a := all[actions.DebugButtonID(name)], d.Actions[name]
		if b == nil || b.Protect != actions.ProtectNone || b.Mode == actions.ModeHold {
			t.Errorf("%s : simple appui attendu, %+v", name, b)
		}
		if a.Label != label || !a.Danger || a.HoldToConfirm {
			t.Errorf("%s : %+v", name, a)
		}
	}
	if b := buttons["emergency_exit"]; b == nil || b.Protect != actions.ProtectNone || !b.Danger || b.Label != "Sortie" {
		t.Errorf("Sortie de l'onglet Vaisseau : %+v", b)
	}
	if f, a := d.Fields["ifcs_esp"], d.Actions["v_ifcs_toggle_esp"]; f.Label != "PRÉCISION" || a.Label != "PRÉCISION" {
		t.Errorf("ESP s'affiche PRÉCISION : %q, %q", f.Label, a.Label)
	}
	if a := d.Actions["v_toggle_all_portlocks"]; a.Label != "PORTS" {
		t.Errorf("sas : %+v", a)
	}
	// L'appui long de PORTES suffit : pas de second maintien demandé par le PC.
	if b := all[actions.DebugButtonID("v_toggle_all_doorlocks")]; b == nil || b.Protect != actions.ProtectNone || b.Mode == actions.ModeHold {
		t.Errorf("verrous des portes : %+v", b)
	}
	for _, name := range []string{"v_eject", "v_self_destruct", "v_toggle_all_portlocks"} {
		if b := all[actions.DebugButtonID(name)]; b == nil || b.Protect == actions.ProtectNone {
			t.Errorf("%s : protection attendue, %+v", name, b)
		}
	}
}

// VERROUS ne change rien dans le jeu : aucune touche à part, et les autres touches n'ont pas bougé.
func TestDoorLocksRemoved(t *testing.T) {
	d := loadDeck(t)
	for _, m := range d.Decks {
		at := map[string]string{}
		for _, p := range m.Pages {
			for _, k := range p.all() {
				if k.Field == "doors_lock" || k.id() == "v_toggle_all_doorlocks" {
					t.Errorf("%s/%s : VERROUS encore là", m.ID, p.Name)
				}
			}
			for _, k := range p.Keys {
				at[fmt.Sprintf("%s %d,%d", p.Name, k.X, k.Y)] = k.id()
			}
		}
		for place, id := range map[string]map[string]string{
			"tablette": {"Ship 3,3": "", "Ship 5,2": "v_toggle_docking_request", "Ship 4,2": "v_target_hail", "Ship 8,0": "v_emergency_exit", "Ship 6,2": "", "Flight 7,1": "v_toggle_all_portlocks", "Flight 8,1": "doors_open"},
			"mobile":   {"Ship 0,3": "pwr_weapons", "Ship 1,3": "pwr_engines", "Ship 2,3": "pwr_shields", "Ship 3,3": "Settings", "Ship 7,3": "v_toggle_docking_request", "Ship 8,3": "v_target_hail", "Settings 0,1": "", "Settings 3,1": "", "Settings 4,1": "", "Ship 1,1": "doors_open", "Ship 2,1": "turret_exit", "Ship 3,1": "v_enter_remote_turret_1", "Ship 0,2": "v_toggle_all_portlocks"},
		}[m.ID] {
			if at[place] != id {
				t.Errorf("%s, %s : %q, attendu %q", m.ID, place, at[place], id)
			}
		}
	}
}

// BOOST : une touche par modèle, tenue avec le doigt ; au clavier, le jeu n'ayant pas d'action native.
func TestDeckBoost(t *testing.T) {
	b, err := defaults.ReadFile("defaults/actions.json")
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Buttons map[string]struct{ Native, Keys, Mode string }
	}
	if err := json.Unmarshal(b, &doc); err != nil {
		t.Fatal(err)
	}
	if x := doc.Buttons["boost"]; x.Keys != "LShift" || x.Mode != "hold" || x.Native != "" {
		t.Errorf("bouton boost : %+v", x)
	}
	for _, m := range loadDeck(t).Decks {
		n := 0
		for _, p := range m.Pages {
			for _, k := range p.all() {
				if k.Kind == "boost" && p.Name == "Flight" && k.Button == "boost" {
					n++
				} else if k.Kind == "boost" || k.Button != "" && k.Kind != "trigger" {
					t.Errorf("%s/%s : %+v", m.ID, p.Name, k)
				}
			}
		}
		if want := map[string]int{"tablette": 0, "mobile": 1}[m.ID]; n != want {
			t.Errorf("%s : %d touches BOOST", m.ID, n)
		}
	}
}

// Prêt au vol et énergie en une touche, ÉNERGIE : appui court v_flightready, appui long v_power_toggle, état des centrales. Plus de
// touche ÉNERGIE à part, ni de prêt au vol sans énergie. Sur PILOTE, dans la dernière rangée.
func TestDeckFlightReadyPower(t *testing.T) {
	d := loadDeck(t)
	if f := d.Fields["pwr_all"]; f.Path != "vehicle.power.powerplants" || f.Extract != "" || f.Toggle != "v_power_toggle" {
		t.Errorf("pwr_all : %+v", f)
	}
	for _, m := range d.Decks {
		got := []string{}
		for _, p := range m.Pages {
			for _, k := range p.Keys {
				if k.GameAction == "v_flightready" || k.Field == "pwr_all" && k.Tap != "v_flightready" {
					t.Errorf("%s/%s : PRÊT VOL ou ÉNERGIE à part, %+v", m.ID, p.Name, k)
				}
				if k.Tap != "" {
					got = append(got, fmt.Sprintf("%s %d,%d", p.Name, k.X, k.Y))
				}
			}
		}
		if want := map[string][]string{"tablette": {"Flight 2,4", "Ship 0,1"}, "mobile": {"Flight 8,2"}}[m.ID]; !slices.Equal(got, want) {
			t.Errorf("%s : %q, attendu %q", m.ID, got, want)
		}
	}
}

// Lecture de deck.json à chaque démarrage : rapide malgré ses 85 Ko.
func BenchmarkDeckLoad(b *testing.B) {
	s, err := Open(b.TempDir(), secret.Plain{})
	if err != nil {
		b.Fatal(err)
	}
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := s.Deck(); err != nil {
			b.Fatal(err)
		}
	}
}

// Chaque page du Deck (hors dossier) a une icône d'onglet dans deck.js
// (DECK_TAB_ICONS), et cette icône est dessinée dans icons.js (PP_ICONS).
func TestDeckTabIcons(t *testing.T) {
	deckJS, err := os.ReadFile(filepath.Join("..", "web", "static", "deck.js"))
	if err != nil {
		t.Fatal(err)
	}
	iconsJS, err := os.ReadFile(filepath.Join("..", "web", "static", "icons.js"))
	if err != nil {
		t.Fatal(err)
	}
	drawings := regexp.MustCompile(`(?s)const PP_ICONS = \{(.*?)\n\};`).FindSubmatch(iconsJS)
	if drawings == nil {
		t.Fatal("PP_ICONS absent de icons.js")
	}
	drawn := map[string]bool{}
	for _, m := range regexp.MustCompile(`(?m)^  "?([\w-]+)"?: '<svg`).FindAllSubmatch(drawings[1], -1) {
		drawn[string(m[1])] = true
	}
	block := regexp.MustCompile(`(?s)const DECK_TAB_ICONS = \{(.*?)\n\};`).FindSubmatch(deckJS)
	if block == nil {
		t.Fatal("DECK_TAB_ICONS absent de deck.js")
	}
	icons := map[string]string{}
	for _, m := range regexp.MustCompile(`"([^"]+)": "([^"]+)"`).FindAllStringSubmatch(string(block[1]), -1) {
		icons[m[1]] = m[2]
	}
	d := loadDeck(t)
	for _, m := range d.Decks {
		for _, p := range m.Pages {
			if p.Folder {
				continue
			}
			icon, ok := icons[p.Name]
			if !ok {
				t.Errorf("%s : page %q sans icône d'onglet", m.ID, p.Name)
				continue
			}
			if !drawn[icon] {
				t.Errorf("icône %q de la page %q introuvable", icon, p.Name)
			}
		}
	}
}
