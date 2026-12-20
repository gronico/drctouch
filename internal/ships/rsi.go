package ships

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Modèle 3D officiel du vaisseau, celui de la vue holographique des pages
// du site de RSI. DRCTouch ne garde que son adresse : la tablette le charge
// elle-même depuis le site de RSI à chaque affichage (le site l'autorise,
// en-tête Access-Control-Allow-Origin: *).
//
// Pour trouver l'adresse :
//  1. la liste publique des vaisseaux (ship-matrix) donne le nom officiel,
//     le constructeur et la page de chaque vaisseau ;
//  2. la page du vaisseau donne son identifiant de boutique (shipSlug) ;
//  3. la requête GetShip de l'API du site donne le fichier du modèle (.ctm).

// ErrNoModel : RSI n'a pas de modèle 3D pour ce vaisseau.
var ErrNoModel = errors.New("pas de modèle 3D pour ce vaisseau sur le site de RSI")

// RSISite est l'adresse du site officiel.
const RSISite = "https://robertsspaceindustries.com"

// getShipHash identifie la requête GetShip enregistrée par le site (requête
// « persistée »). Si RSI la change, la recherche échoue proprement et la page
// garde l'image.
const getShipHash = "94b8e045318ebcc91745a30b7a22ddc3736071cf887870e33e0a9093b27e5948"

// Model décrit le modèle 3D d'un vaisseau.
type Model struct {
	Name string `json:"name"`        // nom officiel (« Gladius »)
	CTM  string `json:"ctm"`         // adresse du fichier .ctm
	Page string `json:"page"`        // page du vaisseau sur le site de RSI
	V    int    `json:"v,omitempty"` // version de la recherche qui l'a trouvé
}

// modelCacheVersion change quand la recherche s'améliore : les adresses
// gardées par une version précédente (peut-être le mauvais vaisseau, par
// exemple Mk I au lieu de Mk II) sont alors recherchées à nouveau.
const modelCacheVersion = 2

// readModelCache lit l'adresse gardée pour une classe.
func readModelCache(p string) (Model, bool) {
	b, err := os.ReadFile(p)
	if err != nil {
		return Model{}, false
	}
	var m Model
	if json.Unmarshal(b, &m) != nil || m.CTM == "" || m.V != modelCacheVersion {
		return Model{}, false
	}
	return m, true
}

// RSIShip est une entrée de la liste des vaisseaux.
type RSIShip struct {
	Name  string `json:"name"`
	URL   string `json:"url"`
	Code  string `json:"code"` // constructeur : AEGS, RSI, DRAK...
	Stats Stats  `json:"stats"`
}

// Stats sont les caractéristiques officielles d'un vaisseau (fiche du
// ship-matrix de RSI). Une valeur nulle veut dire « non publiée ».
type Stats struct {
	Name         string  `json:"name"`
	Manufacturer string  `json:"manufacturer,omitempty"`
	Focus        string  `json:"focus,omitempty"`  // rôle : Light Fighter...
	Type         string  `json:"type,omitempty"`   // Combat, Transport...
	Size         string  `json:"size,omitempty"`   // Small, Medium...
	Status       string  `json:"status,omitempty"` // flight-ready...
	Length       float64 `json:"length,omitempty"` // m
	Beam         float64 `json:"beam,omitempty"`   // m
	Height       float64 `json:"height,omitempty"` // m
	Mass         float64 `json:"mass,omitempty"`   // kg
	Cargo        float64 `json:"cargo,omitempty"`  // SCU
	MinCrew      int     `json:"min_crew,omitempty"`
	MaxCrew      int     `json:"max_crew,omitempty"`
	SCMSpeed     float64 `json:"scm_speed,omitempty"` // m/s
	MaxSpeed     float64 `json:"max_speed,omitempty"` // m/s (postcombustion)
	Weapons      []Mount `json:"weapons,omitempty"`   // armes fixes
	Turrets      []Mount `json:"turrets,omitempty"`   // tourelles
	Missiles     []Mount `json:"missiles,omitempty"`  // lance-missiles
	Page         string  `json:"page,omitempty"`      // fiche sur le site de RSI
}

// Mount compte les emplacements d'une même taille : 3 × S3.
type Mount struct {
	Size  int `json:"size"`
	Count int `json:"count"`
}

// rsiMount est un emplacement de la fiche RSI (compiled.RSIWeapon).
// RSI donne les nombres tantôt en nombre (2), tantôt en texte ("2"), tantôt null.
type rsiMount struct {
	Size     flexNum `json:"size"`
	Mounts   flexNum `json:"mounts"`
	Quantity flexNum `json:"quantity"`
}

// countMounts regroupe les emplacements par taille, de la plus grande à la plus petite.
func countMounts(in []rsiMount) []Mount {
	by := map[int]int{}
	for _, m := range in {
		size := int(m.Size)
		n := max(int(m.Mounts), 1) * max(int(m.Quantity), 1)
		by[size] += n
	}
	var out []Mount
	for size, n := range by {
		out = append(out, Mount{Size: size, Count: n})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Size > out[j].Size })
	return out
}

// Stats renvoie les caractéristiques officielles du vaisseau, tirées de la
// liste RSI (gardée une semaine sur le PC).
func (f *Finder) Stats(ctx context.Context, class, name string) (Stats, error) {
	if !ValidClass(class) {
		return Stats{}, ErrBadClass
	}
	key := "stats:" + class
	if f.recentlyFailed(key) {
		return Stats{}, ErrNoModel
	}
	f.modelMu.Lock()
	defer f.modelMu.Unlock()
	sctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 40*time.Second)
	defer cancel()
	list, err := f.rsiShips(sctx)
	if err == nil {
		if ship, ok := MatchRSIShip(list, class, name); ok {
			st := ship.Stats
			st.Name = ship.Name
			st.Page = RSISite + ship.URL
			return st, nil
		}
		err = ErrNoModel
	}
	f.markFailed(key, errors.Is(err, ErrNoModel))
	return Stats{}, err
}

func (f *Finder) rsi() string {
	if f.RSI != "" {
		return f.RSI
	}
	return RSISite
}

// Model renvoie le modèle 3D du vaisseau. L'adresse trouvée est gardée dans
// auto/<classe>.rsi.json ; le modèle lui-même n'est jamais téléchargé ici.
func (f *Finder) Model(ctx context.Context, class, name string) (Model, error) {
	if !ValidClass(class) {
		return Model{}, ErrBadClass
	}
	cache := filepath.Join(f.autoDir(), class+".rsi.json")
	if m, ok := readModelCache(cache); ok {
		return m, nil
	}
	if f.Offline {
		return Model{}, ErrNoModel
	}
	key := "rsi:" + class
	if f.recentlyFailed(key) {
		return Model{}, ErrNoModel
	}
	f.modelMu.Lock() // une recherche de modèle à la fois
	defer f.modelMu.Unlock()
	if m, ok := readModelCache(cache); ok { // trouvé pendant l'attente
		return m, nil
	}
	sctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 40*time.Second)
	defer cancel()
	m, err := f.findModel(sctx, class, name)
	if err != nil {
		// « RSI n'a pas de modèle » : nouvel essai dans 10 min ; site
		// injoignable : dans 30 s, pour afficher la 3D dès que possible.
		f.markFailed(key, errors.Is(err, ErrNoModel))
		return Model{}, err
	}
	m.V = modelCacheVersion
	if err := os.MkdirAll(f.autoDir(), 0o755); err == nil {
		b, _ := json.MarshalIndent(m, "", "  ")
		_ = os.WriteFile(cache, b, 0o644)
	}
	return m, nil
}

// findModel cherche le modèle : d'abord par la liste ship-matrix, sinon par
// la page RSI indiquée dans l'article du Star Citizen Wiki (vaisseau absent
// de la liste, ou page RSI sans modèle pour le vaisseau choisi).
func (f *Finder) findModel(ctx context.Context, class, name string) (Model, error) {
	list, err := f.rsiShips(ctx)
	var first error
	if err == nil {
		if ship, ok := MatchRSIShip(list, class, name); ok {
			m, err := f.modelFromPage(ctx, ship.Name, ship.URL)
			if err == nil {
				return m, nil
			}
			first = err
		} else {
			first = ErrNoModel
		}
	} else {
		first = err
	}
	title, path, werr := f.wikiPledgePath(ctx, class, name)
	if werr != nil {
		return Model{}, first
	}
	m, err := f.modelFromPage(ctx, title, path)
	if err != nil {
		if errors.Is(first, ErrNoModel) {
			return Model{}, err
		}
		return Model{}, first
	}
	return m, nil
}

// modelFromPage lit le modèle 3D à partir de la page RSI du vaisseau.
func (f *Finder) modelFromPage(ctx context.Context, shipName, shipURL string) (Model, error) {
	page := f.rsi() + shipURL
	html, err := f.get(ctx, page, 4<<20)
	if err != nil {
		return Model{}, err
	}
	slug := slugRe.FindSubmatch(html)
	if slug == nil {
		return Model{}, errors.New("page RSI : identifiant du vaisseau introuvable")
	}
	body, _ := json.Marshal([]any{map[string]any{
		"operationName": "GetShip",
		"variables": map[string]any{"storeFront": "pledge", "query": map[string]any{
			"ships": map[string]any{"slugs": []string{string(slug[1])}}}},
		"extensions": map[string]any{"persistedQuery": map[string]any{"version": 1, "sha256Hash": getShipHash}},
	}})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, f.rsi()+"/graphql", bytes.NewReader(body))
	if err != nil {
		return Model{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", userAgent)
	res, err := f.client().Do(req)
	if err != nil {
		return Model{}, err
	}
	defer res.Body.Close()
	rep, err := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if err != nil {
		return Model{}, err
	}
	if res.StatusCode != http.StatusOK {
		return Model{}, fmt.Errorf("API RSI : HTTP %d", res.StatusCode)
	}
	mm := ctmRe.FindSubmatch(rep)
	if mm == nil || len(mm[1]) == 0 {
		return Model{}, ErrNoModel
	}
	var path string
	if err := json.Unmarshal(append(append([]byte{'"'}, mm[1]...), '"'), &path); err != nil || !ctmPathRe.MatchString(path) {
		return Model{}, fmt.Errorf("API RSI : adresse de modèle refusée %q", mm[1])
	}
	if strings.HasPrefix(path, "/") {
		path = RSISite + path
	}
	return Model{Name: shipName, CTM: path, Page: RSISite + shipURL}, nil
}

var (
	slugRe = regexp.MustCompile(`shipSlug(?:&quot;|")\s*:\s*(?:&quot;|")([a-z0-9]{4,40})(?:&quot;|")`)
	ctmRe  = regexp.MustCompile(`"ctm"\s*:\s*"((?:[^"\\]|\\.)*)"`)
	// Deux formes connues : /media/<id>/source/<nom>.ctm sur le site, ou
	// https://media.robertsspaceindustries.com/<id>/source.ctm.
	ctmPathRe = regexp.MustCompile(`^(/media/[A-Za-z0-9]+/source/[A-Za-z0-9._-]+|https://media\.robertsspaceindustries\.com/[A-Za-z0-9]+/source)\.ctm$`)
)

const userAgent = "DRCTouch (tableau de bord local pour Star Citizen)"

func (f *Finder) get(ctx context.Context, u string, max int64) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	res, err := f.client().Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s : HTTP %d", u, res.StatusCode)
	}
	return io.ReadAll(io.LimitReader(res.Body, max))
}

// rsiShips renvoie la liste des vaisseaux, gardée une semaine dans
// rsi-vaisseaux-2.json (quelques centaines de Ko au lieu des 5 Mo d'origine ;
// « -2 » : la liste garde aussi les caractéristiques depuis la 0.12).
func (f *Finder) rsiShips(ctx context.Context) ([]RSIShip, error) {
	p := filepath.Join(f.Dir, "rsi-vaisseaux-2.json")
	if st, err := os.Stat(p); err == nil && time.Since(st.ModTime()) < 7*24*time.Hour {
		var list []RSIShip
		if b, err := os.ReadFile(p); err == nil && json.Unmarshal(b, &list) == nil && len(list) > 0 {
			return list, nil
		}
	}
	if f.Offline { // hors ligne : seulement la liste déjà gardée
		return nil, ErrNoModel
	}
	b, err := f.get(ctx, f.rsi()+"/ship-matrix/index", 32<<20)
	if err != nil {
		return nil, err
	}
	list, err := parseShipMatrix(b)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(f.Dir, 0o755); err == nil {
		out, _ := json.Marshal(list)
		_ = os.WriteFile(p, out, 0o644)
	}
	return list, nil
}

// matrixEntry est une entrée brute de la liste ship-matrix.
type matrixEntry struct {
	Name         string `json:"name"`
	URL          string `json:"url"`
	Manufacturer struct {
		Code string `json:"code"`
		Name string `json:"name"`
	} `json:"manufacturer"`
	Focus            string  `json:"focus"`
	Type             string  `json:"type"`
	Size             string  `json:"size"`
	ProductionStatus string  `json:"production_status"`
	Length           flexNum `json:"length"`
	Beam             flexNum `json:"beam"`
	Height           flexNum `json:"height"`
	Mass             flexNum `json:"mass"`
	Cargo            flexNum `json:"cargocapacity"`
	MinCrew          flexNum `json:"min_crew"`
	MaxCrew          flexNum `json:"max_crew"`
	SCMSpeed         flexNum `json:"scm_speed"`
	MaxSpeed         flexNum `json:"afterburner_speed"`
	Compiled         struct {
		Weapon struct {
			Weapons  []rsiMount `json:"weapons"`
			Turrets  []rsiMount `json:"turrets"`
			Missiles []rsiMount `json:"missiles"`
		} `json:"RSIWeapon"`
	} `json:"compiled"`
}

// parseShipMatrix lit la liste ship-matrix. Chaque vaisseau est lu à part :
// un champ inattendu (RSI change parfois un nombre en texte) ne fait perdre
// que les caractéristiques de ce vaisseau, jamais toute la liste, donc jamais
// les modèles 3D des autres.
func parseShipMatrix(b []byte) ([]RSIShip, error) {
	var raw struct {
		Data []json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(b, &raw); err != nil {
		return nil, fmt.Errorf("liste des vaisseaux RSI : %w", err)
	}
	var list []RSIShip
	for _, e := range raw.Data {
		var d matrixEntry
		if json.Unmarshal(e, &d) != nil {
			// Lecture minimale : le nom, la page et le constructeur suffisent
			// pour trouver le modèle 3D.
			var m struct {
				Name         string `json:"name"`
				URL          string `json:"url"`
				Manufacturer struct {
					Code string `json:"code"`
					Name string `json:"name"`
				} `json:"manufacturer"`
			}
			if json.Unmarshal(e, &m) != nil {
				continue
			}
			d = matrixEntry{Name: m.Name, URL: m.URL}
			d.Manufacturer.Code, d.Manufacturer.Name = m.Manufacturer.Code, m.Manufacturer.Name
		}
		if d.Name != "" && strings.HasPrefix(d.URL, "/pledge/ships/") {
			list = append(list, RSIShip{Name: d.Name, URL: d.URL, Code: d.Manufacturer.Code, Stats: Stats{
				Manufacturer: d.Manufacturer.Name, Focus: d.Focus, Type: d.Type, Size: d.Size, Status: d.ProductionStatus,
				Length: float64(d.Length), Beam: float64(d.Beam), Height: float64(d.Height), Mass: float64(d.Mass),
				Cargo: float64(d.Cargo), MinCrew: int(d.MinCrew), MaxCrew: int(d.MaxCrew),
				SCMSpeed: float64(d.SCMSpeed), MaxSpeed: float64(d.MaxSpeed),
				Weapons: countMounts(d.Compiled.Weapon.Weapons), Turrets: countMounts(d.Compiled.Weapon.Turrets),
				Missiles: countMounts(d.Compiled.Weapon.Missiles),
			}})
		}
	}
	if len(list) == 0 {
		return nil, errors.New("liste des vaisseaux RSI vide")
	}
	return list, nil
}

// flexNum lit un nombre que RSI donne parfois en texte ("21"), ou null.
type flexNum float64

func (n *flexNum) UnmarshalJSON(b []byte) error {
	t := strings.Trim(string(b), `"`)
	if t == "" || t == "null" {
		*n = 0
		return nil
	}
	v, err := strconv.ParseFloat(t, 64)
	if err != nil {
		*n = 0 // valeur illisible : « non publiée »
		return nil
	}
	*n = flexNum(v)
	return nil
}
