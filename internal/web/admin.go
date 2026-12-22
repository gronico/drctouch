package web

import (
	"crypto/subtle"
	"encoding/base64"
	"net"
	"net/http"
	"strings"

	"drctouch/internal/security"

	qrcode "github.com/skip2/go-qrcode"
)

// Administration : seulement depuis le PC, avec la clé donnée au démarrage.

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
			fail(w, http.StatusUnauthorized, "clé d'administration absente : rouvre l'administration depuis DRCTouch")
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
	_ = readJSON(w, r, 1024, &req)
	p := s.d.Registry.NewPairing(req.Role)
	writeJSON(w, http.StatusOK, s.pairingView(p))
}

func (s *Server) apiRevoke(w http.ResponseWriter, r *http.Request) {
	if err := s.d.Registry.Revoke(r.PathValue("id")); err != nil {
		fail(w, http.StatusNotFound, err.Error())
		return
	}
	s.disconnect(r.PathValue("id"))
	done(w)
}

func (s *Server) apiRole(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Role string `json:"role"`
	}
	_ = readJSON(w, r, 1024, &req)
	if err := s.d.Registry.SetRole(r.PathValue("id"), req.Role); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	s.disconnect(r.PathValue("id"))
	done(w)
}

func (s *Server) disconnect(id string) {
	if s.d.Disconnect != nil {
		s.d.Disconnect(id)
	}
}

func (s *Server) apiPassphrase(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Passphrase string `json:"passphrase"`
	}
	if err := readJSON(w, r, 1024, &req); err != nil || len(req.Passphrase) > 128 {
		fail(w, http.StatusBadRequest, "phrase invalide (128 caractères au plus)")
		return
	}
	if err := s.d.SetPassphrase(strings.TrimSpace(req.Passphrase)); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	done(w)
}

func (s *Server) apiChannel(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Channel string `json:"channel"`
	}
	_ = readJSON(w, r, 1024, &req)
	if req.Channel != "LIVE" && req.Channel != "PTU" && req.Channel != "EPTU" && req.Channel != "TECH-PREVIEW" {
		fail(w, http.StatusBadRequest, "canal inconnu")
		return
	}
	if err := s.d.SetChannel(req.Channel); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	done(w)
}

func (s *Server) apiUserCfg(w http.ResponseWriter, _ *http.Request) {
	added, err := s.d.FixUserCfg()
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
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
