package app

import (
	"crypto/rand"
	"encoding/hex"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// La clé d'administration est gardée dans le dossier de données (lisible par
// la seule session Windows du joueur) : elle reste la même d'un redémarrage
// ou d'une mise à jour à l'autre, et un onglet d'administration déjà ouvert
// continue de marcher.
const (
	adminKeyFile = "admin.key"
	adminURLFile = "administration.url"
)

var keyRe = regexp.MustCompile(`^[0-9a-f]{32}$`)

// LoadAdminKey lit la clé d'administration, ou en crée une.
func LoadAdminKey(dir string) string {
	p := filepath.Join(dir, adminKeyFile)
	if b, err := os.ReadFile(p); err == nil {
		if k := strings.TrimSpace(string(b)); keyRe.MatchString(k) {
			return k
		}
	}
	k := randomHex(16)
	_ = os.WriteFile(p, []byte(k+"\n"), 0o600)
	return k
}

// saveAdminURL écrit l'adresse de l'administration pour qu'un second
// lancement de DRCTouch.exe puisse la rouvrir.
func saveAdminURL(dir, u string) {
	_ = os.WriteFile(filepath.Join(dir, adminURLFile), []byte(u+"\n"), 0o600)
}

func removeAdminURL(dir string) { _ = os.Remove(filepath.Join(dir, adminURLFile)) }

// RunningAdminURL renvoie l'adresse de l'administration d'un DRCTouch qui
// tourne déjà avec ce dossier de données, ou "" s'il n'y en a pas.
func RunningAdminURL(dir string) string {
	b, err := os.ReadFile(filepath.Join(dir, adminURLFile))
	if err != nil {
		return ""
	}
	s := strings.TrimSpace(string(b))
	u, err := url.Parse(s)
	if err != nil || u.Scheme != "http" || u.Hostname() != "localhost" || u.Port() == "" {
		return ""
	}
	c, err := net.DialTimeout("tcp", net.JoinHostPort("127.0.0.1", u.Port()), 500*time.Millisecond)
	if err != nil {
		return "" // fichier laissé par un DRCTouch arrêté brutalement
	}
	c.Close()
	return s
}

func randomHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
