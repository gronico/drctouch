package ships

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

var jpeg = []byte("\xff\xd8\xff\xe0fausse image jpeg")

// fakeWiki imite l'API MediaWiki : une page « Aurora Mk I MR » avec image.
type fakeWiki struct {
	srv      *httptest.Server
	searches atomic.Int32
	images   atomic.Int32
	mu       sync.Mutex
	terms    []string
	delay    time.Duration
}

func newFakeWiki(t *testing.T) *fakeWiki {
	w := &fakeWiki{}
	w.srv = httptest.NewTLSServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api.php":
			w.searches.Add(1)
			term := r.URL.Query().Get("gsrsearch")
			w.mu.Lock()
			w.terms = append(w.terms, term)
			w.mu.Unlock()
			if r.URL.Query().Get("generator") != "search" || r.URL.Query().Get("piprop") != "original" {
				http.Error(rw, "mauvaise requête", 400)
				return
			}
			var pages []map[string]any
			switch term {
			case "Aurora Mk I MR", "RSI Aurora Mk I MR":
				pages = []map[string]any{
					{"title": "Aurora (sans image)", "index": 1},
					{"title": "Aurora Mk I MR", "index": 2, "fullurl": "https://starcitizen.tools/Aurora_Mk_I_MR",
						"original": map[string]any{"source": w.srv.URL + "/images/aurora.jpg"}},
					{"title": "Aurora Mk I LN", "index": 3, "original": map[string]any{"source": w.srv.URL + "/images/ln.jpg"}},
				}
			case "Gladius":
				pages = []map[string]any{{"title": "Gladius", "index": 1, "original": map[string]any{"source": w.srv.URL + "/images/texte.txt"}}}
			}
			json.NewEncoder(rw).Encode(map[string]any{"query": map[string]any{"pages": pages}})
		case "/images/aurora.jpg":
			w.images.Add(1)
			time.Sleep(w.delay)
			rw.Header().Set("Content-Type", "image/jpeg")
			rw.Write(jpeg)
		case "/images/texte.txt":
			rw.Header().Set("Content-Type", "text/html")
			rw.Write([]byte("<html>"))
		default:
			http.NotFound(rw, r)
		}
	}))
	t.Cleanup(w.srv.Close)
	return w
}

func (w *fakeWiki) finder(t *testing.T) *Finder {
	return &Finder{Dir: t.TempDir(), API: w.srv.URL + "/api.php", Client: w.srv.Client()}
}

func TestFindFromWikiThenCache(t *testing.T) {
	w := newFakeWiki(t)
	f := w.finder(t)
	img, err := f.Find(context.Background(), "RSI_Aurora_MR", "RSI Aurora Mk I MR")
	if err != nil {
		t.Fatal(err)
	}
	if img.Source != "wiki" || img.Title != "Aurora Mk I MR" || filepath.Base(img.Path) != "RSI_Aurora_MR.jpg" {
		t.Fatalf("image = %+v", img)
	}
	b, _ := os.ReadFile(img.Path)
	if string(b) != string(jpeg) {
		t.Fatal("contenu différent")
	}
	// Deuxième demande, et même après redémarrage (nouveau Finder) : pas de réseau.
	f2 := &Finder{Dir: f.Dir, Offline: true}
	img2, err := f2.Find(context.Background(), "RSI_Aurora_MR", "")
	if err != nil || img2.Title != "Aurora Mk I MR" || img2.Page == "" {
		t.Fatalf("cache : %+v %v", img2, err)
	}
	if n := w.images.Load(); n != 1 {
		t.Fatalf("%d téléchargements", n)
	}
}

func TestPlayerImageWins(t *testing.T) {
	w := newFakeWiki(t)
	f := w.finder(t)
	p := filepath.Join(f.Dir, "RSI_Aurora_MR.png")
	os.WriteFile(p, []byte("png du joueur"), 0o644)
	img, err := f.Find(context.Background(), "RSI_Aurora_MR", "RSI Aurora Mk I MR")
	if err != nil || img.Path != p || img.Source != "joueur" {
		t.Fatalf("%+v %v", img, err)
	}
	if w.searches.Load() != 0 {
		t.Fatal("le wiki ne doit pas être interrogé")
	}
}

func TestNotFoundIsRemembered(t *testing.T) {
	w := newFakeWiki(t)
	f := w.finder(t)
	for i := 0; i < 3; i++ {
		if _, err := f.Find(context.Background(), "XXXX_Inconnu", "Vaisseau inconnu"); err == nil {
			t.Fatal("image trouvée ?")
		}
	}
	first := w.searches.Load()
	if first == 0 || first > 2 {
		t.Fatalf("%d recherches pour le premier essai", first)
	}
	// Échecs gardés en mémoire : pas de nouvelle recherche avant le délai.
	if w.searches.Load() != first {
		t.Fatal("recherche répétée")
	}
	f.Retry = time.Nanosecond
	f.Find(context.Background(), "XXXX_Inconnu", "Vaisseau inconnu")
	if w.searches.Load() == first {
		t.Fatal("pas de nouvel essai après le délai")
	}
}

func TestRejectsNonImage(t *testing.T) {
	w := newFakeWiki(t)
	f := w.finder(t)
	if _, err := f.Find(context.Background(), "AEGS_Gladius", "Gladius"); err == nil {
		t.Fatal("une page HTML a été acceptée comme image")
	}
	ents, _ := os.ReadDir(filepath.Join(f.Dir, "auto"))
	for _, e := range ents {
		t.Errorf("fichier laissé : %s", e.Name())
	}
}

func TestBadClass(t *testing.T) {
	f := &Finder{Dir: t.TempDir(), Offline: true}
	for _, c := range []string{"", "../secret", `a\b`, "a b", "a/b", "é"} {
		if _, err := f.Find(context.Background(), c, ""); err != ErrBadClass {
			t.Errorf("%q : %v", c, err)
		}
	}
}

func TestOneDownloadForManyTablets(t *testing.T) {
	w := newFakeWiki(t)
	w.delay = 100 * time.Millisecond
	f := w.finder(t)
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := f.Find(context.Background(), "RSI_Aurora_MR", "RSI Aurora Mk I MR"); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	if n := w.images.Load(); n != 1 {
		t.Fatalf("%d téléchargements pour 20 demandes", n)
	}
}

func TestForget(t *testing.T) {
	w := newFakeWiki(t)
	f := w.finder(t)
	f.Find(context.Background(), "RSI_Aurora_MR", "RSI Aurora Mk I MR")
	f.Forget("RSI_Aurora_MR")
	if _, ok := f.Info("RSI_Aurora_MR"); ok {
		t.Fatal("image toujours là")
	}
	f.Find(context.Background(), "RSI_Aurora_MR", "RSI Aurora Mk I MR")
	if w.images.Load() != 2 {
		t.Fatal("pas de nouveau téléchargement")
	}
}

func TestSearchTerms(t *testing.T) {
	cases := []struct {
		class, name string
		want        []string
	}{
		{"RSI_Aurora_MR", "RSI Aurora Mk I MR", []string{"RSI Aurora Mk I MR", "Aurora Mk I MR", "Aurora MR"}},
		{"AEGS_Gladius", "Aegis Gladius", []string{"Aegis Gladius", "Gladius"}},
		{"AEGS_Gladius", "", []string{"Gladius"}},
		{"AEGS_Gladius", "AEGS_Gladius", []string{"Gladius"}},
		{"Ursa", "", []string{"Ursa"}},
	}
	for _, c := range cases {
		if got := SearchTerms(c.class, c.name); !reflect.DeepEqual(got, c.want) {
			t.Errorf("%s/%q : %q, attendu %q", c.class, c.name, got, c.want)
		}
	}
}

func BenchmarkFindCached(b *testing.B) {
	dir := b.TempDir()
	os.MkdirAll(filepath.Join(dir, "auto"), 0o755)
	os.WriteFile(filepath.Join(dir, "auto", "RSI_Aurora_MR.jpg"), jpeg, 0o644)
	f := &Finder{Dir: dir, Offline: true}
	for i := 0; i < b.N; i++ {
		if _, err := f.Find(context.Background(), "RSI_Aurora_MR", ""); err != nil {
			b.Fatal(err)
		}
	}
}
