package web

import (
	"errors"
	"net/http"
	"strings"

	"drctouch/internal/security"
)

// Adresses lues par la page des appareils, en dehors du WebSocket.

func (s *Server) pair(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Code string `json:"code"`
		Name string `json:"name"`
	}
	if err := readJSON(w, r, 4096, &req); err != nil {
		fail(w, http.StatusBadRequest, "requête invalide")
		return
	}
	d, token, err := s.d.Registry.Pair(strings.TrimSpace(req.Code), strings.TrimSpace(req.Name))
	if err != nil {
		code := http.StatusUnauthorized
		if errors.Is(err, security.ErrTooManyTries) {
			code = http.StatusTooManyRequests
		}
		fail(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"token": token, "device": map[string]string{"id": d.ID, "name": d.Name, "role": d.Role}})
}

// apiDeck sert deck.json, les profils du mode Deck (touches et molettes façon
// Stream Deck). Rien de secret : ce sont les profils publics de StarDeck,
// adaptés.
func (s *Server) apiDeck(w http.ResponseWriter, r *http.Request) {
	if s.deck == nil {
		http.NotFound(w, r)
		return
	}
	s.deck.serve(w, r)
}

// audioIcon sert l'icône d'une application de l'onglet Son (PNG tiré de son
// exe). Rien de secret ; gardée une heure par le navigateur.
func (s *Server) audioIcon(w http.ResponseWriter, r *http.Request) {
	if s.d.AudioIcon == nil {
		http.NotFound(w, r)
		return
	}
	png, err := s.d.AudioIcon(r.PathValue("id"))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "image/png")
	h.Set("Cache-Control", "private, max-age=3600")
	w.Write(png)
}
