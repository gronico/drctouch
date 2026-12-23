// Package web sert la page des tablettes (HTTPS), la page d'installation du
// certificat (HTTP, sans données sensibles) et l'administration, accessible
// seulement depuis le PC lui-même.
package web

import (
	"embed"
	"encoding/json"
	"html/template"
	"log/slog"
	"net"
	"net/http"
	"time"

	"drctouch/internal/security"
	"drctouch/internal/ships"
)

//go:embed templates/*.html
var templatesFS embed.FS

var templates = template.Must(template.ParseFS(templatesFS, "templates/*.html"))

// Status décrit l'état du serveur pour l'administration.
type Status struct {
	Version          string    `json:"version"`
	Link             string    `json:"link"`
	LinkMessage      string    `json:"link_message"`
	PassphraseSource string    `json:"passphrase_source"`
	Channel          string    `json:"channel"`
	SchemaSource     string    `json:"schema_source"`
	GameActions      int       `json:"game_actions"`
	Buttons          int       `json:"buttons"`
	URLs             []string  `json:"urls"`
	SetupURLs        []string  `json:"setup_urls"`
	CAFingerprint    string    `json:"ca_fingerprint"`
	Clients          any       `json:"clients"`
	Devices          any       `json:"devices"`
	Started          time.Time `json:"started"`
	DataDir          string    `json:"data_dir"`
}

// Deps regroupe ce dont les pages ont besoin.
type Deps struct {
	Registry *security.Registry
	WS       http.Handler
	CADER    func() []byte
	Status   func() Status
	// HTTPSURLs et SetupURLs renvoient les adresses à afficher (une par IP).
	HTTPSURLs func() []string
	SetupURLs func() []string
	// Réglages modifiables depuis l'administration.
	SetPassphrase func(string) error
	SetChannel    func(string) error
	FixUserCfg    func() ([]string, error)
	// Disconnect coupe les connexions d'un appareil (révocation, changement de rôle).
	Disconnect func(deviceID string)
	// Deck est le contenu de deck.json (profils du mode Deck) ; nil = pas de mode Deck.
	Deck []byte
	// AudioIcon renvoie l'icône PNG d'une application de l'onglet Son ; nil
	// si l'onglet Son est absent.
	AudioIcon func(id string) ([]byte, error)
	// AudioCover renvoie la pochette du morceau en cours d'une application.
	AudioCover func(id string) ([]byte, error)
	// Ships trouve l'image du vaisseau piloté ; nil si absent.
	Ships *ships.Finder
	// AdminKey protège l'administration ; transmis dans l'adresse ouverte au démarrage.
	AdminKey string
	// LocalIPs liste les adresses du PC ; nil = cartes réseau réelles (tests).
	LocalIPs func() []net.IP
	// SkipRequestCheck désactive les contrôles réseau (tests uniquement).
	SkipRequestCheck bool
}

// Server regroupe les gestionnaires HTTP.
type Server struct {
	d Deps
	// deck est deck.json, compressé une fois pour toutes (≈ 120 Ko → 12 Ko) ;
	// nil sans mode Deck.
	deck *asset
}

// New crée les gestionnaires.
func New(d Deps) *Server {
	s := &Server{d: d}
	if len(d.Deck) > 0 {
		s.deck = newAsset("deck.json", d.Deck)
	}
	return s
}

func secureHeaders(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hd := w.Header()
		hd.Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; connect-src 'self' https://robertsspaceindustries.com https://media.robertsspaceindustries.com; worker-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'")
		hd.Set("X-Content-Type-Options", "nosniff")
		hd.Set("Referrer-Policy", "no-referrer")
		hd.Set("Cache-Control", "no-cache")
		h.ServeHTTP(w, r)
	})
}

func (s *Server) check(w http.ResponseWriter, r *http.Request) bool {
	if s.d.SkipRequestCheck {
		return true
	}
	if err := security.CheckRequest(r); err != nil {
		http.Error(w, err.Error(), http.StatusForbidden)
		return false
	}
	return true
}

// checked ajoute le contrôle réseau (check) à un gestionnaire.
func (s *Server) checked(f http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.check(w, r) {
			f(w, r)
		}
	}
}

// HTTPSHandler sert la page des appareils, le WebSocket et l'appairage. Toutes
// ces adresses passent le contrôle réseau ; /ws a le sien (hub).
func (s *Server) HTTPSHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /", s.staticFiles())
	s.docRoutes(mux, "/")
	mux.Handle("GET /ws", s.d.WS)
	mux.HandleFunc("POST /api/pair", s.checked(s.pair))
	mux.HandleFunc("GET /api/deck", s.checked(s.apiDeck))
	mux.HandleFunc("GET /api/son/icone/{id}", s.checked(s.audioIcon))
	mux.HandleFunc("GET /api/son/pochette/{id}", s.checked(s.audioCover))
	mux.HandleFunc("GET /api/vaisseau/image", s.checked(s.shipImage))
	mux.HandleFunc("GET /api/vaisseau/info", s.checked(s.shipInfo))
	mux.HandleFunc("GET /api/vaisseau/modele", s.checked(shipData(s, (*ships.Finder).Model)))
	mux.HandleFunc("GET /api/vaisseau/stats", s.checked(shipData(s, (*ships.Finder).Stats)))
	mux.HandleFunc("GET /api/vaisseau/combat", s.checked(shipData(s, (*ships.Finder).Combat)))
	mux.HandleFunc("GET /ca.crt", s.checked(s.caCert))
	return secureHeaders(mux)
}

// SetupHandler sert, en HTTP, la page d'installation du certificat et
// l'administration (cette dernière seulement depuis le PC).
func (s *Server) SetupHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", s.checked(s.setupPage))
	mux.HandleFunc("GET /ca.crt", s.checked(s.caCert))
	mux.HandleFunc("GET /admin", s.adminOnly(s.adminPage))
	mux.HandleFunc("GET /admin.js", s.adminOnly(staticFile("admin.js", "")))
	mux.HandleFunc("GET /style.css", staticFile("style.css", ""))
	// Icône du site (blason Dark Red Crew, scripts/icone) et blason sans fond : onglet
	// du navigateur et titre de l'installation, de l'administration et de la documentation.
	for _, name := range []string{"icon-32.png", "favicon.ico", "blason.png"} {
		mux.HandleFunc("GET /"+name, staticFile(name, "max-age=86400"))
	}
	s.docRoutes(mux, "")
	mux.HandleFunc("GET /admin/api/status", s.adminAPI(s.apiStatus))
	mux.HandleFunc("POST /admin/api/pairing", s.adminAPI(s.apiPairing))
	mux.HandleFunc("POST /admin/api/devices/{id}/revoke", s.adminAPI(s.apiRevoke))
	mux.HandleFunc("POST /admin/api/passphrase", s.adminAPI(s.apiPassphrase))
	mux.HandleFunc("POST /admin/api/channel", s.adminAPI(s.apiChannel))
	mux.HandleFunc("POST /admin/api/usercfg", s.adminAPI(s.apiUserCfg))
	return secureHeaders(mux)
}

// readJSON lit le corps d'une demande, max octets au plus.
func readJSON(w http.ResponseWriter, r *http.Request, max int64, v any) error {
	return json.NewDecoder(http.MaxBytesReader(w, r.Body, max)).Decode(v)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Debug("réponse JSON incomplète", "erreur", err) // le plus souvent : appareil parti
	}
}

// fail répond par une erreur affichée telle quelle par la page.
func fail(w http.ResponseWriter, code int, message string) {
	writeJSON(w, code, map[string]string{"error": message})
}

// done répond que la demande est faite, sans rien d'autre à dire.
func done(w http.ResponseWriter) { writeJSON(w, http.StatusOK, map[string]bool{"ok": true}) }
