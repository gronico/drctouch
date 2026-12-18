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
	"strings"
	"time"
)

// Modèle 3D officiel du vaisseau, celui de la vue holographique des pages
// du site de RSI. GroTouch ne garde que son adresse : la tablette le charge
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
	Name string `json:"name"` // nom officiel (« Gladius »)
	CTM  string `json:"ctm"`  // adresse du fichier .ctm
	Page string `json:"page"` // page du vaisseau sur le site de RSI
}

// RSIShip est une entrée de la liste des vaisseaux.
type RSIShip struct {
	Name string `json:"name"`
	URL  string `json:"url"`
	Code string `json:"code"` // constructeur : AEGS, RSI, DRAK...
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
	if b, err := os.ReadFile(cache); err == nil {
		var m Model
		if json.Unmarshal(b, &m) == nil && m.CTM != "" {
			return m, nil
		}
	}
	if f.Offline {
		return Model{}, ErrNoModel
	}
	key := "rsi:" + class
	f.mu.Lock()
	if f.failed == nil {
		f.failed = map[string]time.Time{}
		f.flight = map[string]*call{}
	}
	if t, ok := f.failed[key]; ok && time.Since(t) < f.retry() {
		f.mu.Unlock()
		return Model{}, ErrNoModel
	}
	f.mu.Unlock()
	f.modelMu.Lock() // une recherche de modèle à la fois
	defer f.modelMu.Unlock()
	if b, err := os.ReadFile(cache); err == nil { // trouvé pendant l'attente
		var m Model
		if json.Unmarshal(b, &m) == nil && m.CTM != "" {
			return m, nil
		}
	}
	sctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 40*time.Second)
	defer cancel()
	m, err := f.findModel(sctx, class, name)
	if err != nil {
		f.mu.Lock()
		f.failed[key] = time.Now()
		f.mu.Unlock()
		return Model{}, err
	}
	if err := os.MkdirAll(f.autoDir(), 0o755); err == nil {
		b, _ := json.MarshalIndent(m, "", "  ")
		_ = os.WriteFile(cache, b, 0o644)
	}
	return m, nil
}

func (f *Finder) findModel(ctx context.Context, class, name string) (Model, error) {
	list, err := f.rsiShips(ctx)
	if err != nil {
		return Model{}, err
	}
	ship, ok := MatchRSIShip(list, class, name)
	if !ok {
		return Model{}, ErrNoModel
	}
	page := f.rsi() + ship.URL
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
	return Model{Name: ship.Name, CTM: path, Page: RSISite + ship.URL}, nil
}

var (
	slugRe = regexp.MustCompile(`shipSlug(?:&quot;|")\s*:\s*(?:&quot;|")([a-z0-9]{4,40})(?:&quot;|")`)
	ctmRe  = regexp.MustCompile(`"ctm"\s*:\s*"((?:[^"\\]|\\.)*)"`)
	// Deux formes connues : /media/<id>/source/<nom>.ctm sur le site, ou
	// https://media.robertsspaceindustries.com/<id>/source.ctm.
	ctmPathRe = regexp.MustCompile(`^(/media/[A-Za-z0-9]+/source/[A-Za-z0-9._-]+|https://media\.robertsspaceindustries\.com/[A-Za-z0-9]+/source)\.ctm$`)
)

const userAgent = "GroTouch (tableau de bord local pour Star Citizen)"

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
// rsi-vaisseaux.json (quelques dizaines de Ko au lieu des 5 Mo d'origine).
func (f *Finder) rsiShips(ctx context.Context) ([]RSIShip, error) {
	p := filepath.Join(f.Dir, "rsi-vaisseaux.json")
	if st, err := os.Stat(p); err == nil && time.Since(st.ModTime()) < 7*24*time.Hour {
		var list []RSIShip
		if b, err := os.ReadFile(p); err == nil && json.Unmarshal(b, &list) == nil && len(list) > 0 {
			return list, nil
		}
	}
	b, err := f.get(ctx, f.rsi()+"/ship-matrix/index", 32<<20)
	if err != nil {
		return nil, err
	}
	var raw struct {
		Data []struct {
			Name         string `json:"name"`
			URL          string `json:"url"`
			Manufacturer struct {
				Code string `json:"code"`
			} `json:"manufacturer"`
		} `json:"data"`
	}
	if err := json.Unmarshal(b, &raw); err != nil {
		return nil, fmt.Errorf("liste des vaisseaux RSI : %w", err)
	}
	var list []RSIShip
	for _, d := range raw.Data {
		if d.Name != "" && strings.HasPrefix(d.URL, "/pledge/ships/") {
			list = append(list, RSIShip{Name: d.Name, URL: d.URL, Code: d.Manufacturer.Code})
		}
	}
	if len(list) == 0 {
		return nil, errors.New("liste des vaisseaux RSI vide")
	}
	if err := os.MkdirAll(f.Dir, 0o755); err == nil {
		out, _ := json.Marshal(list)
		_ = os.WriteFile(p, out, 0o644)
	}
	return list, nil
}

// MatchRSIShip choisit le vaisseau de la liste RSI qui correspond au
// vaisseau du jeu : même constructeur (préfixe de la classe, AEGS_Gladius),
// tous les mots du nom officiel présents dans le nom du jeu ou la classe, et
// le plus de mots en commun (« Aurora Mk I MR » plutôt que « Aurora Mk II »).
func MatchRSIShip(list []RSIShip, class, name string) (RSIShip, bool) {
	have := words(name + " " + strings.ReplaceAll(class, "_", " "))
	code := ""
	if i := strings.IndexByte(class, '_'); i > 0 {
		code = strings.ToUpper(class[:i])
	}
	// Score : deux points par mot en commun, un de moins par mot du nom
	// officiel absent. Tous les mots présents passent devant tout le reste ;
	// sinon il faut au moins deux mots en commun (« Aurora MR » pour
	// « Aurora Mk I MR » quand le jeu ne donne que la classe).
	pick := func(sameMaker bool) (RSIShip, bool) {
		best, bestScore, bestFull := RSIShip{}, 0, false
		for _, s := range list {
			if sameMaker && !strings.EqualFold(s.Code, code) {
				continue
			}
			w := words(s.Name)
			common, missing := 0, 0
			for k := range w {
				if have[k] {
					common++
				} else {
					missing++
				}
			}
			full := common > 0 && missing == 0
			score := 2*common - missing
			if !full && (common < 2 || score <= 0) {
				continue
			}
			if full && !bestFull || full == bestFull && score > bestScore {
				best, bestScore, bestFull = s, score, full
			}
		}
		return best, bestScore > 0
	}
	if code != "" {
		if s, ok := pick(true); ok {
			return s, true
		}
	}
	return pick(false)
}
