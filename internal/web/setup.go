package web

import (
	"net"
	"net/http"
	"strings"
)

// Page d'installation du certificat (HTTP).

func (s *Server) caCert(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/x-x509-ca-cert")
	w.Header().Set("Content-Disposition", `attachment; filename="DRCTouch.crt"`)
	w.Write(s.d.CADER())
}

func (s *Server) setupPage(w http.ResponseWriter, r *http.Request) {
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
