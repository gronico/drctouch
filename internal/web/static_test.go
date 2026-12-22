package web

import (
	"bytes"
	"compress/gzip"
	"io"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// ask envoie une demande GET avec les en-têtes donnés (nom, valeur, …).
func ask(h http.Handler, target string, headers ...string) *httptest.ResponseRecorder {
	r := httptest.NewRequest("GET", target, nil)
	for i := 0; i+1 < len(headers); i += 2 {
		r.Header.Set(headers[i], headers[i+1])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func gunzip(t *testing.T, b []byte) []byte {
	t.Helper()
	zr, err := gzip.NewReader(bytes.NewReader(b))
	if err != nil {
		t.Fatal(err)
	}
	out, err := io.ReadAll(zr)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

// Chaque fichier de static/ est servi tel quel, en clair ou compressé, avec un
// ETag et un type connu.
func TestEveryStaticFileServed(t *testing.T) {
	h := deckServer(t, nil).HTTPSHandler()
	n := 0
	err := fs.WalkDir(staticFS, "static", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		n++
		want, _ := staticFS.ReadFile(p)
		target := "/" + strings.ReplaceAll(strings.TrimPrefix(p, "static/"), "+", "%2B")
		if target == "/index.html" {
			target = "/"
		}
		plain := ask(h, target)
		if plain.Code != 200 || !bytes.Equal(plain.Body.Bytes(), want) {
			t.Errorf("%s en clair : %d, %d octets au lieu de %d", target, plain.Code, plain.Body.Len(), len(want))
		}
		if plain.Header().Get("ETag") == "" || plain.Header().Get("Cache-Control") != "no-cache" {
			t.Errorf("%s : ETag %q, Cache-Control %q", target, plain.Header().Get("ETag"), plain.Header().Get("Cache-Control"))
		}
		if _, ok := contentTypes[p[strings.LastIndex(p, "."):]]; !ok {
			t.Errorf("%s : extension sans type connu dans contentTypes", p)
		}
		gz := ask(h, target, "Accept-Encoding", "gzip, deflate, br")
		body := gz.Body.Bytes()
		if gz.Header().Get("Content-Encoding") == "gzip" {
			if len(body) >= len(want) {
				t.Errorf("%s : la version compressée est plus lourde", target)
			}
			body = gunzip(t, body)
		}
		if gz.Code != 200 || !bytes.Equal(body, want) {
			t.Errorf("%s compressé : %d, contenu différent", target, gz.Code)
		}
		return nil
	})
	if err != nil || n < 50 {
		t.Fatalf("%d fichiers parcourus, erreur %v", n, err)
	}
}

func TestStaticContentTypes(t *testing.T) {
	h := deckServer(t, nil).HTTPSHandler()
	for target, want := range map[string]string{
		"/":                                   "text/html; charset=utf-8",
		"/app.js":                             "text/javascript; charset=utf-8",
		"/style.css":                          "text/css; charset=utf-8",
		"/manifest.webmanifest":               "application/manifest+json",
		"/favicon.ico":                        "image/x-icon",
		"/icon-32.png":                        "image/png",
		"/veille.mp4":                         "video/mp4",
		"/sc-icons/brand/stardeck_emblem.svg": "image/svg+xml",
	} {
		if got := ask(h, target).Header().Get("Content-Type"); got != want {
			t.Errorf("%s : %q, attendu %q", target, got, want)
		}
	}
	if got := contentType("sans-extension", []byte("\x89PNG\r\n\x1a\n")); got != "image/png" {
		t.Errorf("type deviné : %q", got)
	}
}

// Deuxième ouverture de la page : 304 sans contenu, pour les deux formes.
func TestStaticNotModified(t *testing.T) {
	h := deckServer(t, []byte(`{"decks":[],"pad":"`+strings.Repeat("x", 2000)+`"}`)).HTTPSHandler()
	for _, target := range []string{"/", "/app.js", "/style.css", "/icon-32.png", "/veille.mp4", "/api/deck"} {
		for _, enc := range []string{"", "gzip"} {
			first := ask(h, target, "Accept-Encoding", enc)
			tag := first.Header().Get("ETag")
			if first.Code != 200 || tag == "" {
				t.Fatalf("%s (%q) : %d, ETag %q", target, enc, first.Code, tag)
			}
			again := ask(h, target, "Accept-Encoding", enc, "If-None-Match", tag)
			if again.Code != http.StatusNotModified || again.Body.Len() != 0 || again.Header().Get("ETag") != tag {
				t.Errorf("%s (%q) : %d, %d octets, ETag %q", target, enc, again.Code, again.Body.Len(), again.Header().Get("ETag"))
			}
			if w := ask(h, target, "Accept-Encoding", enc, "If-None-Match", `"autre"`); w.Code != 200 || w.Body.Len() == 0 {
				t.Errorf("%s (%q), contenu changé : %d", target, enc, w.Code)
			}
		}
	}
}

func TestETagFollowsContent(t *testing.T) {
	a, b, c := newAsset("a.js", []byte("un")), newAsset("b.js", []byte("un")), newAsset("a.js", []byte("deux"))
	if a.etag != b.etag || a.etag == c.etag {
		t.Errorf("ETag : %s %s %s", a.etag, b.etag, c.etag)
	}
	if a.etag == a.gzTag {
		t.Error("la copie compressée doit avoir son propre ETag")
	}
	if a.gz != nil {
		t.Error("un fichier minuscule ne gagne rien à être compressé")
	}
	if newAsset("x.png", bytes.Repeat([]byte("a"), 5000)).gz != nil {
		t.Error("une image ne doit pas être recompressée")
	}
}

func TestStaticVary(t *testing.T) {
	h := deckServer(t, nil).HTTPSHandler()
	if v := ask(h, "/app.js").Header().Get("Vary"); v != "Accept-Encoding" {
		t.Errorf("app.js en clair : Vary %q", v)
	}
	if v := ask(h, "/icon-32.png").Header().Get("Vary"); v != "" {
		t.Errorf("icon-32.png : Vary %q", v)
	}
}

// Une demande par morceaux porte sur le fichier en clair, même si le
// navigateur accepte gzip.
func TestStaticRange(t *testing.T) {
	h := deckServer(t, nil).HTTPSHandler()
	for _, f := range []string{"veille.mp4", "app.js"} {
		want, _ := staticFS.ReadFile("static/" + f)
		w := ask(h, "/"+f, "Range", "bytes=10-19", "Accept-Encoding", "gzip")
		if w.Code != http.StatusPartialContent || !bytes.Equal(w.Body.Bytes(), want[10:20]) || w.Header().Get("Content-Encoding") != "" {
			t.Errorf("%s : %d %q %v", f, w.Code, w.Body, w.Header())
		}
	}
	if w := ask(h, "/veille.mp4", "Range", "bytes=99999999-"); w.Code != http.StatusRequestedRangeNotSatisfiable {
		t.Errorf("morceau hors du fichier : %d", w.Code)
	}
}

func TestAcceptsGzip(t *testing.T) {
	for v, want := range map[string]bool{
		"": false, "gzip": true, "GZIP": true, "br, gzip;q=0.8": true, "deflate, br": false,
		"gzip;q=0": false, "gzip; q=0.0": false, "gzip;q=n": false, "xgzip": false,
	} {
		r := httptest.NewRequest("GET", "/", nil)
		r.Header.Set("Accept-Encoding", v)
		if got := acceptsGzip(r); got != want {
			t.Errorf("%q : %v", v, got)
		}
	}
}

// Ce qui n'est pas un fichier garde les réponses de http.FileServer.
func TestStaticFallback(t *testing.T) {
	h := deckServer(t, nil).HTTPSHandler()
	if w := ask(h, "/index.html"); w.Code != http.StatusMovedPermanently {
		t.Errorf("/index.html : %d", w.Code)
	}
	for _, target := range []string{"/absent.js", "/server.go", "/static/app.js"} {
		if w := ask(h, target); w.Code != 404 {
			t.Errorf("%s : %d", target, w.Code)
		}
	}
}

// Contrôle réseau avant tout, même pour un contenu déjà connu du navigateur.
func TestStaticStillChecked(t *testing.T) {
	s, _ := newServer(t)
	r := httptest.NewRequest("GET", "/app.js", nil)
	r.RemoteAddr, r.Host = "8.8.8.8:5000", "192.168.1.10:8443"
	r.Header.Set("If-None-Match", staticAssets()["app.js"].etag)
	w := httptest.NewRecorder()
	s.HTTPSHandler().ServeHTTP(w, r)
	if w.Code != http.StatusForbidden || w.Header().Get("ETag") != "" {
		t.Errorf("adresse publique : %d", w.Code)
	}
}

// Serveur d'installation : mêmes fichiers, icônes gardées un jour.
func TestSetupStatic(t *testing.T) {
	h := deckServer(t, nil).SetupHandler()
	w := ask(h, "/style.css", "Accept-Encoding", "gzip")
	if w.Code != 200 || w.Header().Get("Content-Encoding") != "gzip" || w.Header().Get("Cache-Control") != "no-cache" {
		t.Errorf("style.css : %d %v", w.Code, w.Header())
	}
	if w := ask(h, "/icon-32.png"); w.Code != 200 || w.Header().Get("Cache-Control") != "max-age=86400" {
		t.Errorf("icon-32.png : %d %v", w.Code, w.Header())
	}
	if w := ask(h, "/app.js"); w.Code != 404 {
		t.Errorf("la page des tablettes ne doit pas être servie en HTTP : %d", w.Code)
	}
}

// pageFiles : ce que le navigateur demande à l'ouverture de la page.
var pageFiles = []string{"/", "/style.css", "/app.js", "/deck-core.js", "/deck.js", "/son.js", "/debug.js", "/api/deck"}

func benchPage(b *testing.B, h http.Handler, headers func(target string) []string) {
	b.ReportAllocs()
	total := 0
	for b.Loop() {
		total = 0
		for _, f := range pageFiles {
			total += ask(h, f, headers(f)...).Body.Len()
		}
	}
	b.ReportMetric(float64(total), "octets/page")
}

// Première ouverture de la page, puis suivantes (304), à comparer avec
// BenchmarkPageFileServer (fichiers servis comme avant, sans ETag ni gzip).
func BenchmarkPageFirst(b *testing.B) {
	h := deckServer(b, bytes.Repeat([]byte(`{"x":1},`), 15000)).HTTPSHandler()
	benchPage(b, h, func(string) []string { return []string{"Accept-Encoding", "gzip"} })
}

func BenchmarkPageAgain(b *testing.B) {
	h := deckServer(b, bytes.Repeat([]byte(`{"x":1},`), 15000)).HTTPSHandler()
	tags := map[string]string{}
	for _, f := range pageFiles {
		tags[f] = ask(h, f, "Accept-Encoding", "gzip").Header().Get("ETag")
	}
	benchPage(b, h, func(f string) []string { return []string{"Accept-Encoding", "gzip", "If-None-Match", tags[f]} })
}

func BenchmarkPageFileServer(b *testing.B) {
	sub, _ := fs.Sub(staticFS, "static")
	mux := http.NewServeMux()
	mux.Handle("GET /", http.FileServer(http.FS(sub)))
	deck := newAsset("deck.json", bytes.Repeat([]byte(`{"x":1},`), 15000))
	mux.HandleFunc("GET /api/deck", func(w http.ResponseWriter, _ *http.Request) { w.Write(deck.gz) })
	benchPage(b, mux, func(string) []string { return []string{"Accept-Encoding", "gzip"} })
}
