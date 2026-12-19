package ships

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// Données de jeu du Star Citizen Wiki (starcitizen.tools) : le wiki publie,
// pour chaque vaisseau, les valeurs tirées des fichiers du jeu (points de vie
// de la coque et des boucliers, résistances, DPS, carburant...). On les lit
// avec l'API « bucket » du wiki, sans clé ni compte :
//
//	bucket('entity')        classe du jeu (DRAK_Clipper) → page du wiki (Clipper)
//	bucket('vehicle_stats') page du wiki → valeurs de combat et de voyage
//
// Le résultat est gardé une semaine dans auto/<classe>.combat.json.

// ErrNoCombat : le wiki n'a pas de données de jeu pour ce vaisseau.
var ErrNoCombat = errors.New("pas de données de jeu pour ce vaisseau sur le Star Citizen Wiki")

// WikiSite est l'adresse des pages du Star Citizen Wiki.
const WikiSite = "https://starcitizen.tools"

// combatCacheVersion change quand le contenu de Combat change.
const combatCacheVersion = 1

// Combat sont les valeurs de jeu d'un vaisseau. Une valeur nulle veut dire
// « non publiée ». Les résistances sont en % de dégâts évités (25 = la coque
// ne prend que 75 % des dégâts physiques).
type Combat struct {
	V     int    `json:"v"`
	Title string `json:"title"` // page du wiki (« Clipper »)
	Page  string `json:"page"`  // adresse de la page

	Hull   float64 `json:"hull_hp,omitempty"`   // points de vie de la coque
	Shield float64 `json:"shield_hp,omitempty"` // points de vie des boucliers

	PhysicalDeflection float64 `json:"physical_deflection,omitempty"` // dégâts physiques par impact ignorés
	EnergyDeflection   float64 `json:"energy_deflection,omitempty"`
	PhysicalResist     float64 `json:"physical_resist,omitempty"` // %
	EnergyResist       float64 `json:"energy_resist,omitempty"`
	DistortionResist   float64 `json:"distortion_resist,omitempty"`
	ThermalResist      float64 `json:"thermal_resist,omitempty"`
	BiochemicalResist  float64 `json:"biochemical_resist,omitempty"`
	StunResist         float64 `json:"stun_resist,omitempty"`

	PilotDPS      float64 `json:"pilot_dps,omitempty"`      // armes du pilote
	TurretDPS     float64 `json:"turret_dps,omitempty"`     // tourelles
	MissileDamage float64 `json:"missile_damage,omitempty"` // total des missiles

	SCMSpeed     float64 `json:"scm_speed,omitempty"`   // m/s
	MaxSpeed     float64 `json:"max_speed,omitempty"`   // m/s
	ZeroToMax    float64 `json:"zero_to_max,omitempty"` // s
	Pitch        float64 `json:"pitch,omitempty"`       // °/s
	Yaw          float64 `json:"yaw,omitempty"`
	Roll         float64 `json:"roll,omitempty"`
	QuantumSpeed float64 `json:"quantum_speed,omitempty"` // Mm/s
	QuantumSpool float64 `json:"quantum_spool,omitempty"` // s
	QuantumRange float64 `json:"quantum_range,omitempty"` // Gm
	QuantumFuel  float64 `json:"quantum_fuel,omitempty"`  // SCU
	HydrogenFuel float64 `json:"hydrogen_fuel,omitempty"` // SCU

	EM           float64 `json:"em,omitempty"`            // signature électromagnétique
	IR           float64 `json:"ir,omitempty"`            // signature infrarouge
	CrossSection float64 `json:"cross_section,omitempty"` // signature de section (moyenne)
}

// wikiEntity est la ligne du vaisseau dans bucket('entity').
type wikiEntity struct {
	Page         string  `json:"page_name"`
	Class        string  `json:"class_name"`
	SCMSpeed     flexNum `json:"scm_speed"`
	MaxSpeed     flexNum `json:"max_speed"`
	QuantumSpeed flexNum `json:"quantum_speed"`
	QuantumSpool flexNum `json:"quantum_spool_time"`
}

var vehicleStatsFields = []string{
	"page_name", "health_point", "shield_health_point", "physical_deflection", "energy_deflection",
	"physical_damage_modifier", "energy_damage_modifier", "distortion_damage_modifier",
	"thermal_damage_modifier", "biochemical_damage_modifier", "stun_damage_modifier",
	"pilot_dps", "turret_dps", "missile_damage", "zero_to_maximum_speed_time",
	"pitch_rate", "yaw_rate", "roll_rate", "quantum_range", "quantum_fuel_capacity",
	"hydrogen_fuel_capacity", "em_emission", "ir_emission", "cross_section",
}

type wikiVehicleStats struct {
	Hull         flexNum  `json:"health_point"`
	Shield       flexNum  `json:"shield_health_point"`
	PhysDefl     flexNum  `json:"physical_deflection"`
	EnergyDefl   flexNum  `json:"energy_deflection"`
	PhysMod      *flexNum `json:"physical_damage_modifier"`
	EnergyMod    *flexNum `json:"energy_damage_modifier"`
	DistMod      *flexNum `json:"distortion_damage_modifier"`
	ThermMod     *flexNum `json:"thermal_damage_modifier"`
	BioMod       *flexNum `json:"biochemical_damage_modifier"`
	StunMod      *flexNum `json:"stun_damage_modifier"`
	PilotDPS     flexNum  `json:"pilot_dps"`
	TurretDPS    flexNum  `json:"turret_dps"`
	Missiles     flexNum  `json:"missile_damage"`
	ZeroToMax    flexNum  `json:"zero_to_maximum_speed_time"`
	Pitch        flexNum  `json:"pitch_rate"`
	Yaw          flexNum  `json:"yaw_rate"`
	Roll         flexNum  `json:"roll_rate"`
	QuantumRange flexNum  `json:"quantum_range"`
	QuantumFuel  flexNum  `json:"quantum_fuel_capacity"`
	HydrogenFuel flexNum  `json:"hydrogen_fuel_capacity"`
	EM           flexNum  `json:"em_emission"`
	IR           flexNum  `json:"ir_emission"`
	CrossSection flexNum  `json:"cross_section"`
}

// resist convertit un multiplicateur de dégâts (0,75) en % évités (25).
func resist(m *flexNum) float64 {
	if m == nil {
		return 0
	}
	r := (1 - float64(*m)) * 100
	if r < 0.05 && r > -0.05 {
		return 0
	}
	return float64(int(r*10+0.5*sign(r))) / 10
}

func sign(x float64) float64 {
	if x < 0 {
		return -1
	}
	return 1
}

// luaQuote écrit une chaîne pour une requête bucket : 'San\'tok.yāi'.
func luaQuote(s string) string {
	return "'" + strings.NewReplacer(`\`, `\\`, `'`, `\'`, "\n", " ", "\r", " ").Replace(s) + "'"
}

func (f *Finder) wikiAPI() string {
	if f.API != "" {
		return f.API
	}
	return WikiAPI
}

// bucket lance une requête bucket sur le wiki et lit ses lignes dans rows.
func (f *Finder) bucket(ctx context.Context, query string, rows any) error {
	var rep struct {
		Error  string          `json:"error"`
		Bucket json.RawMessage `json:"bucket"`
	}
	q := url.Values{"action": {"bucket"}, "format": {"json"}, "query": {query}}
	if err := f.getJSON(ctx, f.wikiAPI()+"?"+q.Encode(), &rep); err != nil {
		return err
	}
	if rep.Error != "" {
		return fmt.Errorf("wiki : %s", rep.Error)
	}
	if len(rep.Bucket) == 0 {
		return errEmptyBucket
	}
	return json.Unmarshal(rep.Bucket, rows)
}

// errEmptyBucket : le wiki répond sans lignes ni erreur (il le fait quand il
// est trop sollicité) ; ce n'est pas « pas de données ».
var errEmptyBucket = errors.New("wiki : réponse vide")

// wikiEntity trouve la page du wiki du vaisseau : d'abord par la classe du
// jeu (exacte), sinon par les noms de SearchTerms.
func (f *Finder) wikiEntity(ctx context.Context, class, name string) (wikiEntity, error) {
	sel := "select('page_name','class_name','scm_speed','max_speed','quantum_speed','quantum_spool_time')"
	var rows []wikiEntity
	err := f.bucket(ctx, "bucket('entity')."+sel+".where('class_name',"+luaQuote(class)+").limit(1).run()", &rows)
	if err == nil && len(rows) > 0 && rows[0].Page != "" {
		return rows[0], nil
	}
	lastErr := err
	for _, term := range SearchTerms(class, name) {
		rows = nil
		err := f.bucket(ctx, "bucket('entity')."+sel+".where('page_name',"+luaQuote(term)+").limit(1).run()", &rows)
		if err == nil && len(rows) > 0 && rows[0].Page != "" {
			return rows[0], nil
		}
		if err != nil {
			lastErr = err
		}
	}
	if lastErr == nil {
		lastErr = ErrNoCombat
	}
	return wikiEntity{}, lastErr
}

// Combat renvoie les valeurs de jeu du vaisseau (coque, boucliers,
// résistances, DPS, voyage, signatures), d'après le Star Citizen Wiki.
func (f *Finder) Combat(ctx context.Context, class, name string) (Combat, error) {
	if !ValidClass(class) {
		return Combat{}, ErrBadClass
	}
	cache := filepath.Join(f.autoDir(), class+".combat.json")
	read := func(fresh bool) (Combat, bool) {
		st, err := os.Stat(cache)
		if err != nil || fresh && time.Since(st.ModTime()) > 7*24*time.Hour {
			return Combat{}, false
		}
		var c Combat
		b, err := os.ReadFile(cache)
		if err != nil || json.Unmarshal(b, &c) != nil || c.V != combatCacheVersion || c.Title == "" {
			return Combat{}, false
		}
		return c, true
	}
	if c, ok := read(true); ok {
		return c, nil
	}
	if f.Offline {
		if c, ok := read(false); ok { // hors ligne : même une vieille fiche
			return c, nil
		}
		return Combat{}, ErrNoCombat
	}
	key := "combat:" + class
	if f.recentlyFailed(key) {
		if c, ok := read(false); ok {
			return c, nil
		}
		return Combat{}, ErrNoCombat
	}
	f.wikiMu.Lock() // une recherche à la fois : le wiki n'aime pas les rafales
	defer f.wikiMu.Unlock()
	if c, ok := read(true); ok {
		return c, nil
	}
	sctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
	defer cancel()
	c, err := f.fetchCombat(sctx, class, name)
	if err != nil {
		f.markFailed(key, errors.Is(err, ErrNoCombat))
		if old, ok := read(false); ok { // le wiki ne répond pas : la fiche d'avant
			return old, nil
		}
		return Combat{}, err
	}
	if err := os.MkdirAll(f.autoDir(), 0o755); err == nil {
		b, _ := json.MarshalIndent(c, "", "  ")
		_ = os.WriteFile(cache, b, 0o644)
	}
	return c, nil
}

func (f *Finder) fetchCombat(ctx context.Context, class, name string) (Combat, error) {
	e, err := f.wikiEntity(ctx, class, name)
	if err != nil {
		return Combat{}, err
	}
	var rows []wikiVehicleStats
	q := "bucket('vehicle_stats').select('" + strings.Join(vehicleStatsFields, "','") + "').where('page_name'," + luaQuote(e.Page) + ").limit(1).run()"
	if err := f.bucket(ctx, q, &rows); err != nil {
		return Combat{}, err
	}
	if len(rows) == 0 {
		return Combat{}, ErrNoCombat
	}
	s := rows[0]
	c := Combat{
		V: combatCacheVersion, Title: e.Page, Page: WikiSite + "/" + url.PathEscape(strings.ReplaceAll(e.Page, " ", "_")),
		Hull: float64(s.Hull), Shield: float64(s.Shield),
		PhysicalDeflection: float64(s.PhysDefl), EnergyDeflection: float64(s.EnergyDefl),
		PhysicalResist: resist(s.PhysMod), EnergyResist: resist(s.EnergyMod), DistortionResist: resist(s.DistMod),
		ThermalResist: resist(s.ThermMod), BiochemicalResist: resist(s.BioMod), StunResist: resist(s.StunMod),
		PilotDPS: float64(s.PilotDPS), TurretDPS: float64(s.TurretDPS), MissileDamage: float64(s.Missiles),
		SCMSpeed: float64(e.SCMSpeed), MaxSpeed: float64(e.MaxSpeed), ZeroToMax: float64(s.ZeroToMax),
		Pitch: float64(s.Pitch), Yaw: float64(s.Yaw), Roll: float64(s.Roll),
		QuantumSpeed: float64(e.QuantumSpeed), QuantumSpool: float64(e.QuantumSpool), QuantumRange: float64(s.QuantumRange),
		QuantumFuel: float64(s.QuantumFuel), HydrogenFuel: float64(s.HydrogenFuel),
		EM: float64(s.EM), IR: float64(s.IR), CrossSection: float64(s.CrossSection),
	}
	if c.Hull == 0 && c.Shield == 0 && c.PilotDPS == 0 && c.SCMSpeed == 0 {
		return Combat{}, ErrNoCombat
	}
	return c, nil
}

// pledgeRe lit l'adresse de la page RSI dans le modèle {{Vehicle}} du wiki.
var pledgeRe = regexp.MustCompile(`(?m)^\s*\|\s*pledgeurl\s*=\s*https://robertsspaceindustries\.com((?:/[a-z]{2})?/pledge/ships/[A-Za-z0-9_.\-/]+?)\s*$`)

// wikiPledgePath renvoie la page RSI du vaisseau d'après son article du wiki
// (/pledge/ships/clipper/Clipper) : secours quand le vaisseau n'est pas dans
// la liste ship-matrix ou que son nom ne correspond pas.
func (f *Finder) wikiPledgePath(ctx context.Context, class, name string) (title, path string, err error) {
	e, err := f.wikiEntity(ctx, class, name)
	if err != nil {
		return "", "", err
	}
	var rep struct {
		Parse struct {
			Wikitext string `json:"wikitext"`
		} `json:"parse"`
	}
	q := url.Values{"action": {"parse"}, "format": {"json"}, "formatversion": {"2"}, "prop": {"wikitext"}, "redirects": {"1"}, "page": {e.Page}}
	if err := f.getJSON(ctx, f.wikiAPI()+"?"+q.Encode(), &rep); err != nil {
		return "", "", err
	}
	m := pledgeRe.FindStringSubmatch(rep.Parse.Wikitext)
	if m == nil {
		return "", "", ErrNoModel
	}
	p := m[1]
	if len(p) > 3 && p[0] == '/' && p[3] == '/' && !strings.HasPrefix(p, "/pledge") { // /en/pledge/... → /pledge/...
		p = p[3:]
	}
	return e.Page, p, nil
}

// recentlyFailed dit si une recherche a échoué il y a peu (pour ne pas
// interroger les sites en boucle).
func (f *Finder) recentlyFailed(key string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	t, ok := f.until[key]
	return ok && time.Now().Before(t)
}

// markFailed retient un échec : « rien pour ce vaisseau » pendant Retry
// (10 min par défaut), un site injoignable ou une réponse vide seulement
// 30 s, pour réessayer vite.
func (f *Finder) markFailed(key string, definitive bool) {
	d := 30 * time.Second
	if definitive || f.Retry > 0 && f.Retry < d {
		d = f.retry()
	}
	f.mu.Lock()
	if f.until == nil {
		f.until = map[string]time.Time{}
	}
	f.until[key] = time.Now().Add(d)
	f.mu.Unlock()
}
