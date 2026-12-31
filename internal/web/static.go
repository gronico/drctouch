package web

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"io/fs"
	"net/http"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed static
var staticFS embed.FS

// asset est un fichier prêt à servir : sa version compressée et ses ETag sont
// calculés une fois. Les fichiers intégrés à l'exe n'ont pas de date : sans
// ETag, le navigateur les retéléchargerait à chaque ouverture de la page.
type asset struct {
	body, gz    []byte // gz vaut nil si la compression n'apporte rien
	etag, gzTag string
	ctype       string
}

// contentTypes fixe le type de chaque extension : celui de Go passe par le
// registre de Windows, où .js est parfois text/plain (script alors refusé à
// cause de nosniff) et où .mp4 manque souvent.
var contentTypes = map[string]string{
	".css":         "text/css; charset=utf-8",
	".html":        "text/html; charset=utf-8",
	".ico":         "image/x-icon",
	".js":          "text/javascript; charset=utf-8",
	".json":        "application/json; charset=utf-8",
	".md":          "text/markdown; charset=utf-8",
	".mp4":         "video/mp4", // vidéo muette de l'écran toujours allumé (wake-core.js)
	".png":         "image/png",
	".svg":         "image/svg+xml",
	".txt":         "text/plain; charset=utf-8",
	".webp":        "image/webp", // interrupteurs des marques (bascule-core.js)
	".webmanifest": "application/manifest+json",
	".woff2":       "font/woff2", // polices des thèmes (polices.css)
}

func contentType(name string, body []byte) string {
	if t, ok := contentTypes[path.Ext(name)]; ok {
		return t
	}
	return http.DetectContentType(body)
}

// compressible : le texte (SVG et JSON compris) ; les images et la vidéo le
// sont déjà.
func compressible(ctype string) bool {
	return strings.HasPrefix(ctype, "text/") || strings.HasPrefix(ctype, "image/svg") ||
		strings.HasPrefix(ctype, "application/json") || strings.HasPrefix(ctype, "application/manifest")
}

// newAsset prépare un fichier. Chaque forme a son ETag : une copie compressée
// et une copie en clair ne sont pas le même contenu.
func newAsset(name string, body []byte) *asset {
	sum := sha256.Sum256(body)
	tag := hex.EncodeToString(sum[:12])
	a := &asset{body: body, etag: strconv.Quote(tag), gzTag: strconv.Quote(tag + "-gz"), ctype: contentType(name, body)}
	if compressible(a.ctype) {
		var b bytes.Buffer
		zw, _ := gzip.NewWriterLevel(&b, gzip.BestCompression)
		zw.Write(body)
		zw.Close()
		if b.Len() < len(body) {
			a.gz = b.Bytes()
		}
	}
	return a
}

// serve répond 304 si le navigateur a déjà ce contenu, sinon le fichier,
// compressé s'il l'accepte. Une demande par morceaux (Range, comme Safari
// pour la vidéo) reçoit toujours la version en clair.
func (a *asset) serve(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Content-Type", a.ctype)
	body, tag := a.body, a.etag
	if a.gz != nil {
		h.Add("Vary", "Accept-Encoding")
		if r.Header.Get("Range") == "" && acceptsGzip(r) {
			body, tag = a.gz, a.gzTag
			h.Set("Content-Encoding", "gzip")
		}
	}
	h.Set("ETag", tag)
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(body))
}

// acceptsGzip lit Accept-Encoding ; « gzip;q=0 » est un refus.
func acceptsGzip(r *http.Request) bool {
	for _, v := range r.Header.Values("Accept-Encoding") {
		for part := range strings.SplitSeq(v, ",") {
			name, params, _ := strings.Cut(part, ";")
			if !strings.EqualFold(strings.TrimSpace(name), "gzip") {
				continue
			}
			q, ok := strings.CutPrefix(strings.ReplaceAll(params, " ", ""), "q=")
			if !ok {
				return true
			}
			f, err := strconv.ParseFloat(q, 64)
			return err == nil && f > 0
		}
	}
	return false
}

// staticAssets prépare tous les fichiers de static/, une fois par programme.
// La clé est le chemin de l'adresse, sans « / » au début.
var staticAssets = sync.OnceValue(func() map[string]*asset {
	out := map[string]*asset{}
	_ = fs.WalkDir(staticFS, "static", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		b, err := staticFS.ReadFile(p)
		if err != nil {
			return err
		}
		out[strings.TrimPrefix(p, "static/")] = newAsset(p, b)
		return nil
	})
	return out
})

// staticFiles sert la page des tablettes et ses fichiers. Ce qui n'est pas un
// fichier (dossier, /index.html à rediriger, adresse inconnue) garde les
// réponses habituelles de http.FileServer.
func (s *Server) staticFiles() http.HandlerFunc {
	sub, _ := fs.Sub(staticFS, "static")
	other := http.FileServer(http.FS(sub))
	assets := staticAssets()
	return s.checked(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			assets["index.html"].serve(w, r)
			return
		}
		name := strings.TrimPrefix(r.URL.Path, "/")
		if a := assets[name]; a != nil && name != "index.html" {
			a.serve(w, r)
			return
		}
		other.ServeHTTP(w, r)
	})
}

// staticFile sert un seul fichier de static/, pour le serveur d'installation.
// cacheControl remplace la règle générale (no-cache) s'il est donné.
func staticFile(name, cacheControl string) http.HandlerFunc {
	a := staticAssets()[name]
	return func(w http.ResponseWriter, r *http.Request) {
		if cacheControl != "" {
			w.Header().Set("Cache-Control", cacheControl)
		}
		a.serve(w, r)
	}
}
