// Package ships trouve l'image du vaisseau piloté.
//
// Ordre de recherche, pour un nom de classe (vehicle.class_name, par exemple
// RSI_Aurora_MR) :
//
//  1. une image déposée par le joueur dans le dossier : <classe>.jpg, .png ou .webp ;
//  2. une image déjà téléchargée, dans le sous-dossier auto/ ;
//  3. sinon, l'image principale de la page du vaisseau sur le Star Citizen Wiki
//     (starcitizen.tools), cherchée avec le nom affiché (vehicle.name), puis
//     enregistrée dans auto/ pour les fois suivantes.
//
// Les images ne sont pas embarquées dans l'exe : elles restent la propriété de
// leurs auteurs et ne sont copiées que sur le PC du joueur.
package ships

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

// WikiAPI est l'adresse de l'API MediaWiki du Star Citizen Wiki.
const WikiAPI = "https://starcitizen.tools/api.php"

// MaxImageBytes borne la taille d'une image téléchargée.
const MaxImageBytes = 8 << 20

// ErrNotFound : aucune image pour ce vaisseau.
var ErrNotFound = errors.New("pas d'image pour ce vaisseau")

// ErrBadClass : nom de classe refusé (caractères hors [A-Za-z0-9_-]).
var ErrBadClass = errors.New("nom de classe invalide")

var classRe = regexp.MustCompile(`^[A-Za-z0-9_-]{1,80}$`)

var exts = []string{".jpg", ".jpeg", ".png", ".webp"}

// Image décrit une image trouvée.
type Image struct {
	Path   string `json:"-"`
	Source string `json:"source"`          // "joueur" ou "wiki"
	Title  string `json:"title,omitempty"` // titre de la page du wiki
	Page   string `json:"page,omitempty"`  // adresse de la page du wiki
	URL    string `json:"url,omitempty"`   // adresse de l'image d'origine
}

// Finder cherche et garde les images.
type Finder struct {
	Dir     string        // dossier des images (…\DRCTouch\vaisseaux)
	API     string        // API MediaWiki ; WikiAPI si vide
	Client  *http.Client  // client HTTP ; délai de 15 s si nil
	Retry   time.Duration // délai avant de rechercher à nouveau après un échec ; 10 min si nul
	Offline bool          // n'interroge jamais Internet
	RSI     string        // site de RSI ; RSISite si vide (tests)

	modelMu sync.Mutex // une recherche sur le site de RSI à la fois
	wikiMu  sync.Mutex // une recherche de données de jeu sur le wiki à la fois

	mu     sync.Mutex
	failed map[string]time.Time // images : date du dernier échec
	until  map[string]time.Time // modèles, fiches, données de jeu : pas de nouvel essai avant
	flight map[string]*call
}

type call struct {
	done chan struct{}
	img  Image
	err  error
}

// ValidClass dit si le nom de classe est accepté.
func ValidClass(class string) bool { return classRe.MatchString(class) }

// Find renvoie l'image du vaisseau. name est le nom affiché ; il peut être
// vide, la classe sert alors de nom.
func (f *Finder) Find(ctx context.Context, class, name string) (Image, error) {
	if !ValidClass(class) {
		return Image{}, ErrBadClass
	}
	if p := firstExisting(filepath.Join(f.Dir, class)); p != "" {
		return Image{Path: p, Source: "joueur"}, nil
	}
	if img, ok := f.cached(class); ok {
		return img, nil
	}
	if f.Offline {
		return Image{}, ErrNotFound
	}
	f.mu.Lock()
	if f.failed == nil {
		f.failed = map[string]time.Time{}
		f.flight = map[string]*call{}
	}
	if t, ok := f.failed[class]; ok && time.Since(t) < f.retry() {
		f.mu.Unlock()
		return Image{}, ErrNotFound
	}
	if c, ok := f.flight[class]; ok { // une seule recherche à la fois par vaisseau
		f.mu.Unlock()
		select {
		case <-c.done:
			return c.img, c.err
		case <-ctx.Done():
			return Image{}, ctx.Err()
		}
	}
	c := &call{done: make(chan struct{})}
	f.flight[class] = c
	f.mu.Unlock()

	// La recherche continue même si le navigateur abandonne : l'image servira
	// à la prochaine demande.
	sctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
	c.img, c.err = f.fetch(sctx, class, name)
	cancel()

	f.mu.Lock()
	delete(f.flight, class)
	if c.err != nil {
		f.failed[class] = time.Now()
	}
	f.mu.Unlock()
	close(c.done)
	return c.img, c.err
}

func (f *Finder) retry() time.Duration {
	if f.Retry > 0 {
		return f.Retry
	}
	return 10 * time.Minute
}

func (f *Finder) client() *http.Client {
	if f.Client != nil {
		return f.Client
	}
	return &http.Client{Timeout: 15 * time.Second}
}

func (f *Finder) autoDir() string { return filepath.Join(f.Dir, "auto") }

func firstExisting(base string) string {
	for _, e := range exts {
		if st, err := os.Stat(base + e); err == nil && st.Mode().IsRegular() && st.Size() > 0 {
			return base + e
		}
	}
	return ""
}

func (f *Finder) cached(class string) (Image, bool) {
	p := firstExisting(filepath.Join(f.autoDir(), class))
	if p == "" {
		return Image{}, false
	}
	img := Image{Source: "wiki"}
	if b, err := os.ReadFile(filepath.Join(f.autoDir(), class+".json")); err == nil {
		_ = json.Unmarshal(b, &img)
	}
	img.Path = p
	return img, true
}

// Info renvoie l'origine de l'image déjà trouvée, sans rien télécharger.
func (f *Finder) Info(class string) (Image, bool) {
	if !ValidClass(class) {
		return Image{}, false
	}
	if p := firstExisting(filepath.Join(f.Dir, class)); p != "" {
		return Image{Path: p, Source: "joueur"}, true
	}
	return f.cached(class)
}

// SearchTerms renvoie les recherches à essayer, de la plus précise à la plus large.
func SearchTerms(class, name string) []string {
	var out []string
	add := func(s string) {
		s = strings.Join(strings.Fields(s), " ")
		if s == "" {
			return
		}
		for _, o := range out {
			if strings.EqualFold(o, s) {
				return
			}
		}
		out = append(out, s)
	}
	if name != "" && name != class {
		add(name)
		// « RSI Aurora Mk I MR » : la page du wiki s'appelle « Aurora Mk I MR ».
		if i := strings.IndexByte(name, ' '); i > 0 && i <= 5 && strings.ToUpper(name[:i]) == name[:i] {
			add(name[i+1:])
		}
	}
	// RSI_Aurora_MR → « Aurora MR » (le premier mot est le constructeur).
	parts := strings.Split(class, "_")
	if len(parts) > 1 {
		add(strings.Join(parts[1:], " "))
	} else {
		add(class)
	}
	return out
}

type wikiPage struct {
	Title     string   `json:"title"`
	Index     int      `json:"index"`
	Missing   bool     `json:"missing"`
	Original  *wikiImg `json:"original"`
	Thumbnail *wikiImg `json:"thumbnail"`
	FullURL   string   `json:"fullurl"`
}

type wikiImg struct {
	Source string `json:"source"`
}

func (p wikiPage) image() string {
	// La vignette (1280 px de large) suffit pour une tablette et pèse bien
	// moins que l'original (souvent plus de 8 Mo en 4K).
	if p.Thumbnail != nil && p.Thumbnail.Source != "" {
		return p.Thumbnail.Source
	}
	if p.Original != nil {
		return p.Original.Source
	}
	return ""
}

type wikiReply struct {
	Query struct {
		Pages []wikiPage `json:"pages"`
	} `json:"query"`
}

func words(s string) map[string]bool {
	out := map[string]bool{}
	for _, w := range strings.FieldsFunc(strings.ToLower(s), func(r rune) bool {
		return !('a' <= r && r <= 'z' || '0' <= r && r <= '9')
	}) {
		out[w] = true
	}
	return out
}

// Matches dit si un titre de page trouvé par la recherche correspond au
// vaisseau cherché : au moins deux mots en commun, ou tous les mots du titre
// s'il est plus court (« Gladius », « 300i »). Écarte les pages hors sujet
// que la recherche plein texte renvoie parfois en premier.
func Matches(title, term string) bool {
	tw, qw := words(title), words(term)
	common := 0
	for w := range tw {
		if qw[w] {
			common++
		}
	}
	need := 2
	if len(tw) < need {
		need = len(tw)
	}
	return need > 0 && common >= need
}

func (f *Finder) query(ctx context.Context, api string, q url.Values) ([]wikiPage, error) {
	q.Set("action", "query")
	q.Set("format", "json")
	q.Set("formatversion", "2")
	q.Set("prop", "pageimages|info")
	q.Set("piprop", "thumbnail|original")
	q.Set("pithumbsize", "1280")
	q.Set("inprop", "url")
	var rep wikiReply
	if err := f.getJSON(ctx, api+"?"+q.Encode(), &rep); err != nil {
		return nil, err
	}
	return rep.Query.Pages, nil
}

func (f *Finder) fetch(ctx context.Context, class, name string) (Image, error) {
	api := f.API
	if api == "" {
		api = WikiAPI
	}
	terms := SearchTerms(class, name)
	var cands []wikiPage
	var lastErr error = ErrNotFound
	// 1. Pages dont le titre est exactement le nom (redirections suivies) :
	//    « Aurora MR » mène à « Aurora Mk I MR ».
	for _, term := range terms {
		pages, err := f.query(ctx, api, url.Values{"titles": {term}, "redirects": {"1"}})
		if err != nil {
			lastErr = err
			continue
		}
		for _, p := range pages {
			if !p.Missing && p.image() != "" {
				cands = append(cands, p)
			}
		}
		if len(cands) > 0 {
			break
		}
	}
	// 2. Sinon, la recherche du wiki, en gardant les titres qui correspondent.
	if len(cands) == 0 {
		for _, term := range terms {
			pages, err := f.query(ctx, api, url.Values{"generator": {"search"}, "gsrsearch": {term}, "gsrnamespace": {"0"}, "gsrlimit": {"5"}})
			if err != nil {
				lastErr = err
				continue
			}
			best := -1
			for i, p := range pages {
				if p.image() == "" || !Matches(p.Title, term) {
					continue
				}
				if best < 0 || p.Index < pages[best].Index {
					best = i
				}
			}
			if best >= 0 {
				cands = append(cands, pages[best])
				break
			}
		}
	}
	for _, p := range cands {
		img := Image{Source: "wiki", Title: p.Title, Page: p.FullURL, URL: p.image()}
		path, err := f.download(ctx, class, img.URL)
		if err != nil {
			lastErr = err
			continue
		}
		img.Path = path
		meta, _ := json.MarshalIndent(img, "", "  ")
		_ = os.WriteFile(filepath.Join(f.autoDir(), class+".json"), meta, 0o644)
		return img, nil
	}
	return Image{}, lastErr
}

func (f *Finder) getJSON(ctx context.Context, u string, v any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", userAgent)
	res, err := f.client().Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("wiki : HTTP %d", res.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(v)
}

func (f *Finder) download(ctx context.Context, class, src string) (string, error) {
	u, err := url.Parse(src)
	if err != nil || u.Scheme != "https" {
		return "", fmt.Errorf("adresse d'image refusée : %q", src)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, src, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", userAgent)
	res, err := f.client().Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return "", fmt.Errorf("image : HTTP %d", res.StatusCode)
	}
	ext := ""
	if mt, _, err := mime.ParseMediaType(res.Header.Get("Content-Type")); err == nil {
		switch mt {
		case "image/jpeg":
			ext = ".jpg"
		case "image/png":
			ext = ".png"
		case "image/webp":
			ext = ".webp"
		}
	}
	if ext == "" {
		return "", fmt.Errorf("image : type %q refusé", res.Header.Get("Content-Type"))
	}
	if err := os.MkdirAll(f.autoDir(), 0o755); err != nil {
		return "", err
	}
	tmp, err := os.CreateTemp(f.autoDir(), class+"-*.tmp")
	if err != nil {
		return "", err
	}
	n, err := io.Copy(tmp, io.LimitReader(res.Body, MaxImageBytes+1))
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err == nil && n > MaxImageBytes {
		err = errors.New("image trop grosse")
	}
	if err == nil && n == 0 {
		err = errors.New("image vide")
	}
	if err != nil {
		os.Remove(tmp.Name())
		return "", err
	}
	dst := filepath.Join(f.autoDir(), class+ext)
	for _, e := range exts { // une seule image par vaisseau
		if e != ext {
			os.Remove(filepath.Join(f.autoDir(), class+e))
		}
	}
	if err := os.Rename(tmp.Name(), dst); err != nil {
		os.Remove(tmp.Name())
		return "", err
	}
	return dst, nil
}

// Forget efface l'image téléchargée d'un vaisseau (pas celle du joueur) pour
// forcer une nouvelle recherche.
func (f *Finder) Forget(class string) {
	if !ValidClass(class) {
		return
	}
	for _, e := range append(exts, ".json") {
		os.Remove(filepath.Join(f.autoDir(), class+e))
	}
	f.mu.Lock()
	delete(f.failed, class)
	f.mu.Unlock()
}
