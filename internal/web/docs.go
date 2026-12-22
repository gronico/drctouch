package web

import (
	"html/template"
	"net/http"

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
			w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
			w.Write(src)
			return
		}
		body, ok := docs.HTML(name)
		if !ok {
			http.Error(w, "page illisible", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		templates.ExecuteTemplate(w, "docs.html", map[string]any{
			"Name":  name,
			"Title": docs.Title(src, name),
			"Pages": docs.Pages(),
			// Fichiers intégrés à l'exe, rendus sans HTML brut : contenu sûr.
			"Body": template.HTML(body),
			"Back": back,
		})
	}
}

// docCapture sert une capture d'écran de la documentation.
func docCapture(w http.ResponseWriter, r *http.Request) {
	b, ok := docs.Capture(r.PathValue("name"))
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Write(b)
}
