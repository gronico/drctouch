package security

import (
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestPairAuthenticateRevoke(t *testing.T) {
	dir := t.TempDir()
	r, err := OpenRegistry(dir)
	if err != nil {
		t.Fatal(err)
	}
	p := r.NewPairing(RoleControl)
	if len(p.Code) != 6 {
		t.Fatalf("code = %q", p.Code)
	}
	d, token, err := r.Pair(p.Code, "iPad salon")
	if err != nil {
		t.Fatal(err)
	}
	if !d.CanAct() || d.Name != "iPad salon" {
		t.Errorf("appareil = %#v", d)
	}
	if _, _, err := r.Pair(p.Code, "deuxième"); err != ErrBadCode {
		t.Error("un code ne sert qu'une fois")
	}

	// Le jeton survit à un redémarrage ; il n'est pas stocké en clair.
	r2, err := OpenRegistry(dir)
	if err != nil {
		t.Fatal(err)
	}
	got, err := r2.Authenticate(token)
	if err != nil || got.ID != d.ID {
		t.Fatalf("authentification après redémarrage : %v", err)
	}
	if got.TokenHash == token {
		t.Error("le jeton ne doit pas être stocké en clair")
	}
	if err := r2.Revoke(d.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := r2.Authenticate(token); err != ErrBadToken {
		t.Error("un appareil révoqué doit être refusé")
	}
}

func TestPairWithQRSecretAndReadRole(t *testing.T) {
	r, _ := OpenRegistry(t.TempDir())
	p := r.NewPairing(RoleRead)
	d, _, err := r.Pair(p.Secret, "")
	if err != nil {
		t.Fatal(err)
	}
	if d.CanAct() || d.Name != "Appareil" {
		t.Errorf("appareil = %#v", d)
	}
}

func TestPairExpiredAndBruteForce(t *testing.T) {
	r, _ := OpenRegistry(t.TempDir())
	r.codeTTL = 10 * time.Millisecond
	p := r.NewPairing(RoleControl)
	time.Sleep(20 * time.Millisecond)
	if _, _, err := r.Pair(p.Code, "x"); err != ErrBadCode {
		t.Fatal("code expiré accepté")
	}
	r.codeTTL = time.Minute
	p = r.NewPairing(RoleControl)
	for i := 0; i < 4; i++ {
		r.Pair("000000x", "x")
	}
	if _, _, err := r.Pair(p.Code, "x"); err != ErrTooManyTries {
		t.Fatalf("après 5 échecs, l'appairage doit être bloqué : %v", err)
	}
}

func TestSetRole(t *testing.T) {
	r, _ := OpenRegistry(t.TempDir())
	p := r.NewPairing(RoleControl)
	d, tok, _ := r.Pair(p.Code, "x")
	if err := r.SetRole(d.ID, RoleRead); err != nil {
		t.Fatal(err)
	}
	if got, _ := r.Authenticate(tok); got.CanAct() {
		t.Error("le rôle doit passer en lecture seule")
	}
	if r.SetRole(d.ID, "admin") == nil {
		t.Error("rôle inconnu accepté")
	}
}

func TestCheckRequest(t *testing.T) {
	cases := []struct {
		remote, host, origin string
		ok                   bool
	}{
		{"192.168.1.20:5000", "192.168.1.10:8443", "", true},
		{"192.168.1.20:5000", "192.168.1.10:8443", "https://192.168.1.10:8443", true},
		{"192.168.1.20:5000", "drctouch.local:8443", "https://drctouch.local:8443", true},
		{"192.168.1.20:5000", "192.168.1.10:8443", "https://evil.example", false},
		{"192.168.1.20:5000", "evil.example:8443", "", false},
		{"8.8.8.8:5000", "192.168.1.10:8443", "", false},
		{"127.0.0.1:5000", "localhost:8443", "", true},
		{"192.168.1.20:5000", "203.0.113.5:8443", "", false},
	}
	for _, c := range cases {
		req := httptest.NewRequest("GET", "/", nil)
		req.RemoteAddr = c.remote
		req.Host = c.host
		if c.origin != "" {
			req.Header.Set("Origin", c.origin)
		}
		if err := CheckRequest(req); (err == nil) != c.ok {
			t.Errorf("%+v : erreur = %v", c, err)
		}
	}
}

// Nom d'appareil limité à 40 caractères (et non 40 octets) : une lettre
// accentuée n'est jamais coupée en deux.
func TestPairNameLength(t *testing.T) {
	r, err := OpenRegistry(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{
		"":                            "Appareil",
		"iPad salon":                  "iPad salon",
		strings.Repeat("é", 40):       strings.Repeat("é", 40),
		"a" + strings.Repeat("é", 60): "a" + strings.Repeat("é", 39),
	} {
		d, _, err := r.Pair(r.NewPairing(RoleRead).Code, name)
		if err != nil {
			t.Fatal(err)
		}
		if d.Name != want {
			t.Errorf("%q : nom %q, attendu %q", name, d.Name, want)
		}
	}
}
