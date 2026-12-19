package ships

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sync/atomic"
	"testing"
	"time"
)

// fakeBucketWiki imite l'API bucket et parse du Star Citizen Wiki.
type fakeBucketWiki struct {
	entities map[string]string // classe → page
	stats    map[string]string // page → ligne JSON de vehicle_stats
	text     map[string]string // page → wikitext
	empty    bool              // répond {} comme le wiki quand il est trop sollicité
	calls    atomic.Int32
}

var whereRe = regexp.MustCompile(`where\('(class_name|page_name)','((?:[^'\\]|\\.)*)'\)`)

func (fw *fakeBucketWiki) handler(w http.ResponseWriter, q *http.Request) {
	fw.calls.Add(1)
	if fw.empty {
		io.WriteString(w, `{}`)
		return
	}
	switch q.URL.Query().Get("action") {
	case "bucket":
		query := q.URL.Query().Get("query")
		m := whereRe.FindStringSubmatch(query)
		if m == nil {
			io.WriteString(w, `{"error":"requête inattendue"}`)
			return
		}
		val := regexp.MustCompile(`\\(.)`).ReplaceAllString(m[2], "$1")
		rows := "[]"
		switch {
		case regexp.MustCompile(`^bucket\('entity'\)`).MatchString(query):
			page := ""
			if m[1] == "class_name" {
				page = fw.entities[val]
			} else {
				for _, p := range fw.entities {
					if p == val {
						page = p
					}
				}
			}
			if page != "" {
				b, _ := json.Marshal([]map[string]any{{"page_name": page, "class_name": "X", "scm_speed": 205, "max_speed": 1000, "quantum_speed": 188.3127, "quantum_spool_time": 5.3}})
				rows = string(b)
			}
		case regexp.MustCompile(`^bucket\('vehicle_stats'\)`).MatchString(query):
			if s, ok := fw.stats[val]; ok {
				rows = "[" + s + "]"
			}
		}
		io.WriteString(w, `{"bucketQuery":"x","bucket":`+rows+`}`)
	case "parse":
		t, ok := fw.text[q.URL.Query().Get("page")]
		if !ok {
			io.WriteString(w, `{"error":{"code":"missingtitle"}}`)
			return
		}
		b, _ := json.Marshal(map[string]any{"parse": map[string]any{"wikitext": t}})
		w.Write(b)
	default:
		http.Error(w, "action inconnue", 400)
	}
}

// Valeurs réelles du Clipper (Star Citizen Wiki, 4.4).
const clipperStats = `{"pilot_dps":2800.2,"roll_rate":125,"quantum_range":99.068753715,"em_emission":39201,"shield_health_point":4320,
	"quantum_fuel_capacity":1,"health_point":31551,"yaw_rate":38,"pitch_rate":38,"page_name":"Clipper","physical_damage_modifier":0.75,
	"energy_damage_modifier":0.6,"physical_deflection":9,"ir_emission":5069,"missile_damage":23160,"cross_section":11712.666666667,
	"hydrogen_fuel_capacity":1.6,"energy_deflection":8,"distortion_damage_modifier":1,"thermal_damage_modifier":"1","stun_damage_modifier":null,
	"zero_to_maximum_speed_time":"9.5"}`

func newWikiFinder(t *testing.T) (*Finder, *fakeBucketWiki, *fakeRSI) {
	r := newFakeRSI(t)
	fw := &fakeBucketWiki{
		entities: map[string]string{"DRAK_Clipper": "Clipper", "XNAA_SanTokYai": "San'tok.yāi"},
		stats:    map[string]string{"Clipper": clipperStats, "San'tok.yāi": `{"health_point":5000,"shield_health_point":3000}`},
		text:     map[string]string{},
	}
	r.wiki = fw.handler
	return r.finder(t), fw, r
}

func TestCombatFromWiki(t *testing.T) {
	f, fw, _ := newWikiFinder(t)
	c, err := f.Combat(context.Background(), "DRAK_Clipper", "Drake Clipper")
	if err != nil {
		t.Fatal(err)
	}
	if c.Title != "Clipper" || c.Page != WikiSite+"/Clipper" || c.Hull != 31551 || c.Shield != 4320 ||
		c.PhysicalResist != 25 || c.EnergyResist != 40 || c.DistortionResist != 0 || c.ThermalResist != 0 || c.StunResist != 0 ||
		c.PhysicalDeflection != 9 || c.EnergyDeflection != 8 || c.PilotDPS != 2800.2 || c.MissileDamage != 23160 ||
		c.SCMSpeed != 205 || c.MaxSpeed != 1000 || c.QuantumSpeed != 188.3127 || c.QuantumSpool != 5.3 || c.ZeroToMax != 9.5 ||
		c.Pitch != 38 || c.Roll != 125 || c.HydrogenFuel != 1.6 || c.EM != 39201 || c.IR != 5069 {
		t.Fatalf("données = %+v", c)
	}
	// Gardé sur le PC : pas de nouvelle requête, même après redémarrage.
	n := fw.calls.Load()
	f2 := &Finder{Dir: f.Dir, API: f.API, Client: f.Client}
	if c2, err := f2.Combat(context.Background(), "DRAK_Clipper", ""); err != nil || c2 != c {
		t.Fatalf("relu : %+v %v", c2, err)
	}
	if fw.calls.Load() != n {
		t.Fatal("wiki redemandé alors que les données sont gardées")
	}
	// Hors ligne, même une vieille fiche sert.
	old := time.Now().Add(-30 * 24 * time.Hour)
	os.Chtimes(filepath.Join(f.Dir, "auto", "DRAK_Clipper.combat.json"), old, old)
	if c3, err := (&Finder{Dir: f.Dir, Offline: true}).Combat(context.Background(), "DRAK_Clipper", ""); err != nil || c3.Hull != 31551 {
		t.Fatalf("hors ligne : %+v %v", c3, err)
	}
}

func TestCombatByPageName(t *testing.T) {
	f, _, _ := newWikiFinder(t)
	// Classe inconnue du wiki, mais le nom affiché donne la page.
	c, err := f.Combat(context.Background(), "XNAA_Santok_Autre", "San'tok.yāi")
	if err != nil || c.Title != "San'tok.yāi" || c.Hull != 5000 {
		t.Fatalf("%+v %v", c, err)
	}
}

func TestCombatNotFoundAndRetry(t *testing.T) {
	f, fw, _ := newWikiFinder(t)
	if _, err := f.Combat(context.Background(), "ORIG_Inconnu", "Origin Inconnu"); !errors.Is(err, ErrNoCombat) {
		t.Fatalf("inconnu : %v", err)
	}
	n := fw.calls.Load()
	f.Combat(context.Background(), "ORIG_Inconnu", "Origin Inconnu")
	if fw.calls.Load() != n {
		t.Fatal("nouvel essai immédiat après « pas de données »")
	}
	if _, err := f.Combat(context.Background(), "../x", ""); err != ErrBadClass {
		t.Fatalf("classe invalide : %v", err)
	}
}

// Une réponse vide du wiki (trop sollicité) n'est pas « pas de données » :
// nouvel essai au bout de 30 s, pas 10 min.
func TestCombatEmptyReplyIsTransient(t *testing.T) {
	f, fw, _ := newWikiFinder(t)
	fw.empty = true
	if _, err := f.Combat(context.Background(), "DRAK_Clipper", ""); err == nil || errors.Is(err, ErrNoCombat) {
		t.Fatalf("réponse vide : %v", err)
	}
	f.mu.Lock()
	wait := time.Until(f.until["combat:DRAK_Clipper"])
	f.mu.Unlock()
	if wait <= 0 || wait > time.Minute {
		t.Fatalf("nouvel essai dans %v", wait)
	}
}

func TestLuaQuote(t *testing.T) {
	for in, want := range map[string]string{
		"Clipper":      `'Clipper'`,
		"San'tok.yāi":  `'San\'tok.yāi'`,
		`a\b`:          `'a\\b'`,
		"x')).run()--": `'x\')).run()--'`,
	} {
		if got := luaQuote(in); got != want {
			t.Errorf("%q → %s, attendu %s", in, got, want)
		}
	}
}

// Vaisseau absent de la liste ship-matrix : la page RSI vient de l'article
// du wiki, et le modèle 3D est quand même trouvé.
func TestModelFromWikiPledgeURL(t *testing.T) {
	f, fw, r := newWikiFinder(t)
	fw.entities["DRAK_Fantome"] = "Fantôme"
	fw.text["Fantôme"] = "{{Vehicle\n| name = Fantôme\n| pledgeurl = https://robertsspaceindustries.com/en/pledge/ships/gladius/Gladius\n| trailerurl = https://youtu.be/x\n}}"
	m, err := f.Model(context.Background(), "DRAK_Fantome", "Drake Fantôme")
	if err != nil {
		t.Fatal(err)
	}
	if m.Name != "Fantôme" || m.Page != RSISite+"/pledge/ships/gladius/Gladius" || m.CTM == "" {
		t.Fatalf("modèle = %+v", m)
	}
	if r.graphql.Load() != 1 {
		t.Fatalf("API RSI appelée %d fois", r.graphql.Load())
	}
	// Adresse hors du site de RSI dans le wiki : refusée.
	fw.entities["DRAK_Piege"] = "Piège"
	fw.text["Piège"] = "| pledgeurl = https://exemple.com/pledge/ships/x/X"
	if _, err := f.Model(context.Background(), "DRAK_Piege", ""); err == nil {
		t.Fatal("adresse étrangère acceptée")
	}
}

// Une adresse gardée par l'ancienne recherche (sans version) est recherchée
// à nouveau : elle pouvait désigner le mauvais vaisseau.
func TestOldModelCacheIsRefreshed(t *testing.T) {
	r := newFakeRSI(t)
	f := r.finder(t)
	os.MkdirAll(filepath.Join(f.Dir, "auto"), 0o755)
	os.WriteFile(filepath.Join(f.Dir, "auto", "AEGS_Gladius.rsi.json"), []byte(`{"name":"Gladius Valiant","ctm":"https://media.robertsspaceindustries.com/ancien/source.ctm"}`), 0o644)
	m, err := f.Model(context.Background(), "AEGS_Gladius", "Aegis Gladius")
	if err != nil || m.Name != "Gladius" || m.V != modelCacheVersion || r.graphql.Load() != 1 {
		t.Fatalf("%+v %v (API %d fois)", m, err, r.graphql.Load())
	}
}

// Site de RSI injoignable : nouvel essai au bout de 30 s seulement, pour que
// la 3D revienne vite à la place de l'image fixe.
func TestModelTransientFailureRetriesSoon(t *testing.T) {
	f := &Finder{Dir: t.TempDir(), RSI: "https://127.0.0.1:1", API: "https://127.0.0.1:1/api.php", Client: &http.Client{Timeout: time.Second}}
	if _, err := f.Model(context.Background(), "DRAK_Clipper", ""); err == nil {
		t.Fatal("site injoignable : pas d'erreur")
	}
	f.mu.Lock()
	wait := time.Until(f.until["rsi:DRAK_Clipper"])
	f.mu.Unlock()
	if wait <= 0 || wait > time.Minute {
		t.Fatalf("nouvel essai dans %v", wait)
	}
}
