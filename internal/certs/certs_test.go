package certs

import (
	"crypto/tls"
	"crypto/x509"
	"net"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	"drctouch/internal/secret"
	"drctouch/internal/testnet"
)

func TestCAPersistsAndSignsLocalNames(t *testing.T) {
	dir := t.TempDir()
	m, err := Open(dir, secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	m2, err := Open(dir, secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	if m.CAFingerprint() != m2.CAFingerprint() {
		t.Fatal("l'autorité doit être réutilisée au redémarrage")
	}

	ip := net.ParseIP("192.168.1.42")
	cert, err := m2.ServerCert([]string{"drctouch.local", "localhost"}, []net.IP{ip, net.ParseIP("127.0.0.1")})
	if err != nil {
		t.Fatal(err)
	}
	leaf, err := x509.ParseCertificate(cert.Certificate[0])
	if err != nil {
		t.Fatal(err)
	}
	roots := x509.NewCertPool()
	ca, _ := x509.ParseCertificate(m.CADER())
	roots.AddCert(ca)
	for _, name := range []string{"drctouch.local", "192.168.1.42"} {
		if _, err := leaf.Verify(x509.VerifyOptions{Roots: roots, DNSName: name}); err != nil {
			t.Errorf("%s : %v", name, err)
		}
	}
	if leaf.NotAfter.Sub(leaf.NotBefore).Hours() > 825*24 {
		t.Error("Apple refuse plus de 825 jours")
	}
	same, _ := m2.ServerCert([]string{"localhost", "drctouch.local"}, []net.IP{net.ParseIP("127.0.0.1"), ip})
	if same != cert {
		t.Error("même liste : le certificat doit être réutilisé")
	}
	other, _ := m2.ServerCert([]string{"drctouch.local"}, []net.IP{net.ParseIP("192.168.1.50")})
	if other == cert {
		t.Error("nouvelle adresse : nouveau certificat attendu")
	}
}

func TestNameConstraintsBlockPublicNames(t *testing.T) {
	m, err := Open(t.TempDir(), secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	ca, _ := x509.ParseCertificate(m.CADER())
	if !ca.PermittedDNSDomainsCritical || len(ca.PermittedIPRanges) == 0 {
		t.Fatal("contraintes de nom absentes")
	}
	// Une feuille pour un site public, signée par l'autorité, doit être rejetée.
	cert, err := m.ServerCert([]string{"www.example.com"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	leaf, _ := x509.ParseCertificate(cert.Certificate[0])
	roots := x509.NewCertPool()
	roots.AddCert(ca)
	if _, err := leaf.Verify(x509.VerifyOptions{Roots: roots, DNSName: "www.example.com"}); err == nil {
		t.Fatal("l'autorité ne doit jamais valider un nom public")
	}
	cert, _ = m.ServerCert(nil, []net.IP{net.ParseIP("8.8.8.8")})
	leaf, _ = x509.ParseCertificate(cert.Certificate[0])
	if _, err := leaf.Verify(x509.VerifyOptions{Roots: roots, DNSName: "8.8.8.8"}); err == nil {
		t.Fatal("l'autorité ne doit jamais valider une adresse publique")
	}
}

func TestTLSHandshake(t *testing.T) {
	m, err := Open(t.TempDir(), secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	cert, err := m.ServerCert([]string{"localhost"}, []net.IP{net.ParseIP("127.0.0.1")})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.Write([]byte("ok")) }))
	// Socket locale plutôt que TCP : l'analyse HTTPS d'un antivirus (AVG)
	// remplaçait le certificat du serveur par le sien.
	ln, err := testnet.Server(srv)
	if err != nil {
		t.Fatal(err)
	}
	srv.TLS = &tls.Config{Certificates: []tls.Certificate{*cert}}
	srv.StartTLS()
	defer srv.Close()
	roots := x509.NewCertPool()
	roots.AppendCertsFromPEM(m.CAPEM())
	cl := &http.Client{Transport: testnet.Transport(&tls.Config{RootCAs: roots}, ln)}
	resp, err := cl.Get(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
}

func TestIsPrivate(t *testing.T) {
	for ip, want := range map[string]bool{"192.168.0.10": true, "10.1.2.3": true, "172.20.0.1": true, "172.32.0.1": false, "8.8.8.8": false, "127.0.0.1": true} {
		if IsPrivate(net.ParseIP(ip)) != want {
			t.Errorf("%s : attendu %v", ip, want)
		}
	}
}

// Au retour d'un réseau, toutes les tablettes se reconnectent en même temps :
// un seul certificat est créé, et toutes reçoivent le même. À lancer aussi
// avec -race.
func TestServerCertConcurrent(t *testing.T) {
	m, err := Open(t.TempDir(), secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	got := make([]*tls.Certificate, 16)
	var wg sync.WaitGroup
	for i := range got {
		wg.Add(1)
		go func() {
			defer wg.Done()
			c, err := m.ServerCert([]string{"localhost"}, []net.IP{net.ParseIP("127.0.0.1")})
			if err != nil {
				t.Error(err)
			}
			got[i] = c
		}()
	}
	wg.Wait()
	for i, c := range got {
		if c == nil || c != got[0] {
			t.Fatalf("connexion %d : certificat différent", i)
		}
	}
}
