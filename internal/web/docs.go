package web

import (
	"bytes"
	"html/template"
	"net/http"
	"sync"

	"drctouch/docs"
)

// Documentation intégrée à l'exe : /docs/ (sommaire), /docs/guide.md rendu en
// HTML, /docs/guide.md?format=md pour le Markdown brut, et ses captures.

// docRoutes ajoute la documentation à un serveur. back est l'adresse du lien
// « Retour » (vide : pas de lien).
func (s *Server) docRoutes(mux *http.ServeMux, back string) {
	page := s.checked(docPage(back))
	mux.HandleFunc("GET /docs/{$}", page)
	mux.HandleFunc("GET /docs/{name}", page)
	mux.HandleFunc("GET /docs/captures/{name}", s.checked(docCapture))
}

// docAssets garde ce qui a déjà été demandé : la documentation ne change pas
// tant que le programme tourne. Seuls ses fichiers y entrent, donc sa taille
// est bornée.
var docAssets sync.Map // clé → *asset

func docAsset(key string, build func() *asset) *asset {
	if a, ok := docAssets.Load(key); ok {
		return a.(*asset)
	}
	a := build()
	if a != nil {
		docAssets.Store(key, a)
	}
	return a
}

func docPage(back string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		name := r.PathValue("name")
		if name == "" {
			name = "index.md"
		}
		src, ok := docs.Source(name)
		if !ok {
			http.NotFound(w, r)
			return
		}
		if r.URL.Query().Get("format") == "md" {
			docAsset("md "+name, func() *asset { return newAsset(name, src) }).serve(w, r)
			return
		}
		a := docAsset("html "+back+" "+name, func() *asset { return renderDoc(name, src, back) })
		if a == nil {
			http.Error(w, "page illisible", http.StatusInternalServerError)
			return
		}
		a.serve(w, r)
	}
}

// renderDoc rend une page en HTML ; nil si elle est illisible.
func renderDoc(name string, src []byte, back string) *asset {
	body, ok := docs.HTML(name)
	if !ok {
		return nil
	}
	var b bytes.Buffer
	err := templates.ExecuteTemplate(&b, "docs.html", map[string]any{
		"Name":  name,
		"Title": docs.Title(src, name),
		"Pages": docs.Pages(),
		// Fichiers intégrés à l'exe, rendus sans HTML brut : contenu sûr.
		"Body": template.HTML(body),
		"Back": back,
	})
	if err != nil {
		return nil
	}
	return newAsset("page.html", b.Bytes())
}

// docCapture sert une capture d'écran de la documentation.
func docCapture(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	b, ok := docs.Capture(name)
	if !ok {
		http.NotFound(w, r)
		return
	}
	docAsset("png "+name, func() *asset { return newAsset(name, b) }).serve(w, r)
}
