package security

import (
	"errors"
	"net"
	"net/http"
	"net/url"
	"strings"

	"drctouch/internal/certs"
)

// CheckRequest refuse une requête qui ne vient pas du réseau local ou dont
// les en-têtes Host / Origin ne désignent pas DRCTouch. Cela bloque une page
// web malveillante ouverte sur le PC (rebinding DNS, requêtes croisées).
func CheckRequest(r *http.Request) error {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	ip := net.ParseIP(host)
	if ip == nil || !certs.IsPrivate(ip) {
		return errors.New("adresse hors du réseau local")
	}
	if !AllowedHost(r.Host) {
		return errors.New("en-tête Host refusé")
	}
	if o := r.Header.Get("Origin"); o != "" {
		u, err := url.Parse(o)
		if err != nil || !strings.EqualFold(u.Host, r.Host) {
			return errors.New("origine refusée")
		}
	}
	return nil
}

// AllowedHost accepte une adresse IP privée, localhost ou un nom en .local.
func AllowedHost(hostport string) bool {
	h := hostport
	if hh, _, err := net.SplitHostPort(hostport); err == nil {
		h = hh
	}
	h = strings.TrimSuffix(strings.ToLower(strings.Trim(h, "[]")), ".")
	if ip := net.ParseIP(h); ip != nil {
		return certs.IsPrivate(ip)
	}
	return h == "localhost" || strings.HasSuffix(h, ".local")
}
