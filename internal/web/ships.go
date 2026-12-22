package web

import (
	"context"
	"net/http"

	"drctouch/internal/ships"
)

// Page Vaisseau : image, modèle 3D et caractéristiques du vaisseau piloté.

// shipQuery lit ?c=classe&n=nom affiché. ok faux : demande refusée, réponse
// 404 déjà envoyée.
func (s *Server) shipQuery(w http.ResponseWriter, r *http.Request) (class, name string, ok bool) {
	q := r.URL.Query()
	class, name = q.Get("c"), q.Get("n")
	if s.d.Ships == nil || !ships.ValidClass(class) || len(name) > 120 {
		http.NotFound(w, r)
		return "", "", false
	}
	return class, name, true
}

// shipImage sert l'image du vaisseau : ?c=classe&n=nom affiché.
// La première demande peut prendre quelques secondes (téléchargement depuis le wiki).
func (s *Server) shipImage(w http.ResponseWriter, r *http.Request) {
	class, name, ok := s.shipQuery(w, r)
	if !ok {
		return
	}
	img, err := s.d.Ships.Find(r.Context(), class, name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	http.ServeFile(w, r, img.Path)
}

// shipInfo dit d'où vient l'image (joueur ou wiki, page d'origine), sans rien télécharger.
func (s *Server) shipInfo(w http.ResponseWriter, r *http.Request) {
	class := r.URL.Query().Get("c")
	if s.d.Ships == nil {
		http.NotFound(w, r)
		return
	}
	img, ok := s.d.Ships.Info(class)
	if !ok {
		http.NotFound(w, r)
		return
	}
	writeJSON(w, http.StatusOK, img)
}

// shipData répond en JSON par ce que find trouve sur un vaisseau :
// ?c=classe&n=nom affiché. find est l'une des recherches de ships.Finder :
//   - Model : adresse du modèle 3D officiel (site de RSI), que la tablette
//     charge ensuite elle-même ;
//   - Stats : caractéristiques officielles (fiche RSI) ;
//   - Combat : données de jeu (Star Citizen Wiki : coque, boucliers,
//     résistances, DPS, voyage, signatures).
//
// 200 avec « error » quand il n'y a rien : pas une erreur de la page, elle
// affiche ce qu'elle a.
func shipData[T any](s *Server, find func(*ships.Finder, context.Context, string, string) (T, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		class, name, ok := s.shipQuery(w, r)
		if !ok {
			return
		}
		v, err := find(s.d.Ships, r.Context(), class, name)
		if err != nil {
			fail(w, http.StatusOK, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, v)
	}
}
