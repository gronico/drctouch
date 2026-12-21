// Package web sert la page des tablettes (HTTPS), la page d'installation du
// certificat (HTTP, sans données sensibles) et l'administration, accessible
// seulement depuis le PC lui-même.
package web

import (
	"bytes"
	"compress/gzip"
	"crypto/subtle"
	"drctouch/internal/ships"
	"embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"io/fs"
	"net"
	"net/http"
	"strings"
	"time"

	"drctouch/docs"
	"drctouch/internal/security"

	qrcode "github.com/skip2/go-qrcode"
)

//go:embed static
var staticFS embed.FS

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
	// deckGz est deck.json compressé une fois pour toutes (≈ 120 Ko → 12 Ko).
	deckGz []byte
}

// New crée les gestionnaires.
func New(d Deps) *Server {
	s := &Server{d: d}
	if len(d.Deck) > 0 {
		var b bytes.Buffer
		zw, _ := gzip.NewWriterLevel(&b, gzip.BestCompression)
		zw.Write(d.Deck)
		zw.Close()
		s.deckGz = b.Bytes()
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

// HTTPSHandler sert la page des appareils, le WebSocket et l'appairage.
func (s *Server) HTTPSHandler() http.Handler {
	mux := http.NewServeMux()
	static, _ := fs.Sub(staticFS, "static")
	files := http.FileServer(http.FS(static))
	mux.Handle("GET /", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !s.check(w, r) {
			return
		}
		// Vidéo muette de l'écran toujours allumé (wake-core.js) : Go ne connaît
		// pas .mp4 de lui-même, et Windows ne l'a pas toujours dans le registre.
		if strings.HasSuffix(r.URL.Path, ".mp4") {
			w.Header().Set("Content-Type", "video/mp4")
		}
		files.ServeHTTP(w, r)
	}))
	mux.HandleFunc("GET /docs/{$}", s.docs("/"))
	mux.HandleFunc("GET /docs/{name}", s.docs("/"))
	mux.HandleFunc("GET /docs/captures/{name}", s.docCapture)
	mux.Handle("GET /ws", s.d.WS)
	mux.HandleFunc("POST /api/pair", s.pair)
	mux.HandleFunc("GET /api/deck", s.deck)
	mux.HandleFunc("GET /api/son/icone/{id}", s.audioIcon)
	mux.HandleFunc("GET /api/vaisseau/image", s.shipImage)
	mux.HandleFunc("GET /api/vaisseau/info", s.shipInfo)
	mux.HandleFunc("GET /api/vaisseau/modele", s.shipModel)
	mux.HandleFunc("GET /api/vaisseau/stats", s.shipStats)
	mux.HandleFunc("GET /api/vaisseau/combat", s.shipCombat)
	mux.HandleFunc("GET /ca.crt", s.caCert)
	return secureHeaders(mux)
}

// SetupHandler sert, en HTTP, la page d'installation du certificat et
// l'administration (cette dernière seulement depuis le PC).
func (s *Server) SetupHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", s.setupPage)
	mux.HandleFunc("GET /ca.crt", s.caCert)
	mux.HandleFunc("GET /admin", s.adminOnly(s.adminPage))
	mux.HandleFunc("GET /admin.js", s.adminOnly(func(w http.ResponseWriter, r *http.Request) {
		b, _ := staticFS.ReadFile("static/admin.js")
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		w.Write(b)
	}))
	mux.HandleFunc("GET /style.css", func(w http.ResponseWriter, r *http.Request) {
		b, _ := staticFS.ReadFile("static/style.css")
		w.Header().Set("Content-Type", "text/css; charset=utf-8")
		w.Write(b)
	})
	// Icône du site (blason Dark Red Crew, scripts/icone) : onglet du navigateur
	// pour l'installation, l'administration et la documentation.
	for _, name := range []string{"icon-32.png", "favicon.ico"} {
		mux.HandleFunc("GET /"+name, func(w http.ResponseWriter, r *http.Request) {
			b, _ := staticFS.ReadFile("static/" + name)
			w.Header().Set("Content-Type", iconType(name))
			w.Header().Set("Cache-Control", "max-age=86400")
			w.Write(b)
		})
	}
	mux.HandleFunc("GET /docs/{$}", s.docs(""))
	mux.HandleFunc("GET /docs/{name}", s.docs(""))
	mux.HandleFunc("GET /docs/captures/{name}", s.docCapture)
	mux.HandleFunc("GET /admin/api/status", s.adminAPI(s.apiStatus))
	mux.HandleFunc("POST /admin/api/pairing", s.adminAPI(s.apiPairing))
	mux.HandleFunc("POST /admin/api/devices/{id}/revoke", s.adminAPI(s.apiRevoke))
	mux.HandleFunc("POST /admin/api/devices/{id}/role", s.adminAPI(s.apiRole))
	mux.HandleFunc("POST /admin/api/passphrase", s.adminAPI(s.apiPassphrase))
	mux.HandleFunc("POST /admin/api/channel", s.adminAPI(s.apiChannel))
	mux.HandleFunc("POST /admin/api/usercfg", s.adminAPI(s.apiUserCfg))
	return secureHeaders(mux)
}

// docs sert la documentation : /docs/ (sommaire), /docs/guide.md rendu en
// HTML, /docs/guide.md?format=md pour le Markdown brut. back est l'adresse
// du lien « Retour » (vide : pas de lien).
func (s *Server) docs(back string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !s.check(w, r) {
			return
		}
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

// docCapture sert une capture d'écran intégrée à la documentation.
func (s *Server) docCapture(w http.ResponseWriter, r *http.Request) {
	if !s.check(w, r) {
		return
	}
	b, ok := docs.Capture(r.PathValue("name"))
	if !ok {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Cache-Control", "no-cache")
	w.Write(b)
}

func (s *Server) caCert(w http.ResponseWriter, r *http.Request) {
	if !s.check(w, r) {
		return
	}
	w.Header().Set("Content-Type", "application/x-x509-ca-cert")
	w.Header().Set("Content-Disposition", `attachment; filename="DRCTouch.crt"`)
	w.Write(s.d.CADER())
}

func (s *Server) setupPage(w http.ResponseWriter, r *http.Request) {
	if !s.check(w, r) {
		return
	}
	host := r.Host
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	https := ""
	for _, u := range s.d.HTTPSURLs() {
		if strings.Contains(u, "//"+host+":") {
			https = u
		}
	}
	if https == "" && len(s.d.HTTPSURLs()) > 0 {
		https = s.d.HTTPSURLs()[0]
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	templates.ExecuteTemplate(w, "setup.html", map[string]any{
		"HTTPS":       https,
		"Fingerprint": s.d.Status().CAFingerprint,
		"Admin":       s.adminLink(r),
	})
}

func (s *Server) pair(w http.ResponseWriter, r *http.Request) {
	if !s.check(w, r) {
		return
	}
	var req struct {
		Code string `json:"code"`
		Name string `json:"name"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "requête invalide"})
		return
	}
	d, token, err := s.d.Registry.Pair(strings.TrimSpace(req.Code), strings.TrimSpace(req.Name))
	if err != nil {
		code := http.StatusUnauthorized
		if errors.Is(err, security.ErrTooManyTries) {
			code = http.StatusTooManyRequests
		}
		writeJSON(w, code, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"token": token, "device": map[string]string{"id": d.ID, "name": d.Name, "role": d.Role}})
}

// ---------- Administration ----------

// adminLink renvoie le lien vers l'administration, clé comprise, quand la page
// est ouverte sur le PC lui-même ; "" depuis un autre appareil.
//
// La clé ne part que dans une page lue par un navigateur du PC : un site
// Internet ne peut pas lire cette page (pas de CORS, Host contrôlé par check).
func (s *Server) adminLink(r *http.Request) string {
	if !s.fromThisPC(r) {
		return ""
	}
	port := "8080"
	if a, ok := r.Context().Value(http.LocalAddrContextKey).(net.Addr); ok {
		if _, p, err := net.SplitHostPort(a.String()); err == nil {
			port = p
		}
	}
	return "http://localhost:" + port + "/admin#k=" + s.d.AdminKey
}

// fromThisPC : la requête vient d'un navigateur du PC (boucle locale, ou une
// des adresses de ses cartes réseau).
func (s *Server) fromThisPC(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return false
	}
	ip := net.ParseIP(host)
	if ip == nil {
		return false
	}
	if ip.IsLoopback() {
		return true
	}
	local := s.d.LocalIPs
	if local == nil {
		local = localIPs
	}
	for _, l := range local() {
		if l.Equal(ip) {
			return true
		}
	}
	return false
}

func localIPs() []net.IP {
	addrs, _ := net.InterfaceAddrs()
	var out []net.IP
	for _, a := range addrs {
		if n, ok := a.(*net.IPNet); ok {
			out = append(out, n.IP)
		}
	}
	return out
}

func isLoopback(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return false
	}
	ip := net.ParseIP(host)
	if ip == nil || !ip.IsLoopback() {
		return false
	}
	h := r.Host
	if hh, _, err := net.SplitHostPort(h); err == nil {
		h = hh
	}
	return h == "localhost" || h == "127.0.0.1" || h == "::1" || h == "[::1]"
}

func (s *Server) adminOnly(f http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !s.d.SkipRequestCheck && !isLoopback(r) {
			http.Error(w, "administration accessible seulement depuis le PC", http.StatusForbidden)
			return
		}
		f(w, r)
	}
}

func (s *Server) adminAPI(f http.HandlerFunc) http.HandlerFunc {
	return s.adminOnly(func(w http.ResponseWriter, r *http.Request) {
		if o := r.Header.Get("Origin"); o != "" && !strings.HasSuffix(o, "//"+r.Host) {
			http.Error(w, "origine refusée", http.StatusForbidden)
			return
		}
		if subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Admin-Key")), []byte(s.d.AdminKey)) != 1 {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "clé d'administration absente : rouvre l'administration depuis DRCTouch"})
			return
		}
		f(w, r)
	})
}

func (s *Server) adminPage(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	templates.ExecuteTemplate(w, "admin.html", nil)
}

func (s *Server) apiStatus(w http.ResponseWriter, _ *http.Request) {
	st := s.d.Status()
	resp := map[string]any{"status": st}
	if p, ok := s.d.Registry.CurrentPairing(); ok {
		resp["pairing"] = s.pairingView(p)
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) pairingView(p security.Pairing) map[string]any {
	urls := s.d.HTTPSURLs()
	setup := s.d.SetupURLs()
	view := map[string]any{"code": p.Code, "role": p.Role, "expires": p.Expires}
	if len(urls) > 0 {
		pairURL := urls[0] + "#pair=" + p.Secret
		view["pair_url"] = pairURL
		view["pair_qr"] = qrDataURI(pairURL)
	}
	if len(setup) > 0 {
		view["setup_url"] = setup[0]
		view["setup_qr"] = qrDataURI(setup[0])
	}
	return view
}

func (s *Server) apiPairing(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Role string `json:"role"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&req)
	p := s.d.Registry.NewPairing(req.Role)
	writeJSON(w, http.StatusOK, s.pairingView(p))
}

func (s *Server) apiRevoke(w http.ResponseWriter, r *http.Request) {
	if err := s.d.Registry.Revoke(r.PathValue("id")); err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
		return
	}
	s.disconnect(r.PathValue("id"))
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) disconnect(id string) {
	if s.d.Disconnect != nil {
		s.d.Disconnect(id)
	}
}

func (s *Server) apiRole(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Role string `json:"role"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&req)
	if err := s.d.Registry.SetRole(r.PathValue("id"), req.Role); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	s.disconnect(r.PathValue("id"))
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) apiPassphrase(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Passphrase string `json:"passphrase"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&req); err != nil || len(req.Passphrase) > 128 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "phrase invalide (128 caractères au plus)"})
		return
	}
	if err := s.d.SetPassphrase(strings.TrimSpace(req.Passphrase)); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) apiChannel(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Channel string `json:"channel"`
	}
	_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&req)
	if req.Channel != "LIVE" && req.Channel != "PTU" && req.Channel != "EPTU" && req.Channel != "TECH-PREVIEW" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "canal inconnu"})
		return
	}
	if err := s.d.SetChannel(req.Channel); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) apiUserCfg(w http.ResponseWriter, _ *http.Request) {
	added, err := s.d.FixUserCfg()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"added": added})
}

func qrDataURI(s string) string {
	png, err := qrcode.Encode(s, qrcode.Medium, 320)
	if err != nil {
		return ""
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(png)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		fmt.Println(err)
	}
}

// deck sert deck.json, les profils du mode Deck (touches et molettes façon
// Stream Deck). Rien de secret : ce sont les profils publics de StarDeck,
// adaptés. Compressé si le navigateur l'accepte (toujours le cas en pratique).
func (s *Server) deck(w http.ResponseWriter, r *http.Request) {
	if !s.check(w, r) {
		return
	}
	if len(s.d.Deck) == 0 {
		http.NotFound(w, r)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("Vary", "Accept-Encoding")
	if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
		h.Set("Content-Encoding", "gzip")
		w.Write(s.deckGz)
		return
	}
	w.Write(s.d.Deck)
}

// audioIcon sert l'icône d'une application de l'onglet Son (PNG tiré de son
// exe). Rien de secret ; gardée une heure par le navigateur.
func (s *Server) audioIcon(w http.ResponseWriter, r *http.Request) {
	if !s.check(w, r) {
		return
	}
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

// shipImage sert l'image du vaisseau : ?c=classe&n=nom affiché.
// La première demande peut prendre quelques secondes (téléchargement depuis le wiki).
func (s *Server) shipImage(w http.ResponseWriter, r *http.Request) {
	if !s.check(w, r) {
		return
	}
	class, name := r.URL.Query().Get("c"), r.URL.Query().Get("n")
	if s.d.Ships == nil || !ships.ValidClass(class) || len(name) > 120 {
		http.NotFound(w, r)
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
	if !s.check(w, r) {
		return
	}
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

// shipModel renvoie l'adresse du modèle 3D officiel (site de RSI) : ?c=classe&n=nom.
// La tablette charge ensuite le modèle elle-même depuis RSI.
func (s *Server) shipModel(w http.ResponseWriter, r *http.Request) {
	if !s.check(w, r) {
		return
	}
	class, name := r.URL.Query().Get("c"), r.URL.Query().Get("n")
	if s.d.Ships == nil || !ships.ValidClass(class) || len(name) > 120 {
		http.NotFound(w, r)
		return
	}
	m, err := s.d.Ships.Model(r.Context(), class, name)
	if err != nil {
		// 200 sans « ctm » : pas une erreur de la page, elle affiche l'image.
		writeJSON(w, http.StatusOK, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, m)
}

// shipStats renvoie les caractéristiques officielles du vaisseau (fiche RSI) :
// ?c=classe&n=nom. 200 avec « error » quand il n'y en a pas.
func (s *Server) shipStats(w http.ResponseWriter, r *http.Request) {
	if !s.check(w, r) {
		return
	}
	class, name := r.URL.Query().Get("c"), r.URL.Query().Get("n")
	if s.d.Ships == nil || !ships.ValidClass(class) || len(name) > 120 {
		http.NotFound(w, r)
		return
	}
	st, err := s.d.Ships.Stats(r.Context(), class, name)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, st)
}

// shipCombat renvoie les données de jeu du vaisseau (coque, boucliers,
// résistances, DPS, voyage, signatures ; Star Citizen Wiki) : ?c=classe&n=nom.
// 200 avec « error » quand il n'y en a pas.
func (s *Server) shipCombat(w http.ResponseWriter, r *http.Request) {
	if !s.check(w, r) {
		return
	}
	class, name := r.URL.Query().Get("c"), r.URL.Query().Get("n")
	if s.d.Ships == nil || !ships.ValidClass(class) || len(name) > 120 {
		http.NotFound(w, r)
		return
	}
	c, err := s.d.Ships.Combat(r.Context(), class, name)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, c)
}

// iconType : type MIME des icônes du site.
func iconType(name string) string {
	if strings.HasSuffix(name, ".ico") {
		return "image/x-icon"
	}
	return "image/png"
}
