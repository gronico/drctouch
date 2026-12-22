// Package certs crée et tient à jour l'autorité de certification locale de
// DRCTouch et le certificat HTTPS du serveur. L'autorité ne peut signer que
// des noms locaux (adresses privées, *.local) grâce à des contraintes de nom :
// même volée, elle ne permettrait pas d'imiter un site Internet.
package certs

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"net"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"sync"
	"time"

	"drctouch/internal/secret"
)

// Durées de validité. Apple refuse les certificats serveur de plus de 825 jours.
const (
	caValidity     = 10 * 365 * 24 * time.Hour
	serverValidity = 397 * 24 * time.Hour
	renewBefore    = 30 * 24 * time.Hour
)

// PrivateNets sont les seules adresses que l'autorité peut certifier.
var PrivateNets = mustCIDRs("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8", "169.254.0.0/16", "fc00::/7", "fe80::/10", "::1/128")

// PermittedDomains sont les seuls noms DNS que l'autorité peut certifier.
var PermittedDomains = []string{"local", "localhost"}

// Manager garde l'autorité et le certificat serveur dans un dossier.
type Manager struct {
	dir    string
	box    secret.Box
	caCert *x509.Certificate
	caKey  *ecdsa.PrivateKey
	caDER  []byte

	mu      sync.Mutex // certificat serveur : chaque connexion TLS le demande
	server  *tls.Certificate
	names   []string
	ips     []net.IP
	expires time.Time
}

// Open charge l'autorité depuis dir, ou la crée au premier lancement.
func Open(dir string, box secret.Box) (*Manager, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	m := &Manager{dir: dir, box: box}
	if err := m.loadCA(); err != nil {
		if !errors.Is(err, os.ErrNotExist) {
			return nil, fmt.Errorf("autorité DRCTouch illisible : %w", err)
		}
		if err := m.createCA(); err != nil {
			return nil, err
		}
	}
	return m, nil
}

// CADER renvoie le certificat de l'autorité (format DER), à installer sur les tablettes.
func (m *Manager) CADER() []byte { return m.caDER }

// CAPEM renvoie le certificat de l'autorité au format PEM.
func (m *Manager) CAPEM() []byte {
	return pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: m.caDER})
}

// CAFingerprint renvoie l'empreinte SHA-256 de l'autorité, affichée pour vérification.
func (m *Manager) CAFingerprint() string { return fingerprint(m.caDER) }

// ServerCert renvoie un certificat valable pour ces noms et adresses, en le
// recréant si la liste a changé (nouvelle adresse IP du PC) ou s'il expire bientôt.
// Plusieurs connexions peuvent l'appeler en même temps.
func (m *Manager) ServerCert(names []string, ips []net.IP) (*tls.Certificate, error) {
	names = slices.Clone(names)
	sort.Strings(names)
	ips = sortedIPs(ips)
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.server != nil && slices.Equal(names, m.names) && equalIPs(ips, m.ips) && time.Until(m.expires) > renewBefore {
		return m.server, nil
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	now := time.Now()
	tmpl := &x509.Certificate{
		SerialNumber: serial(),
		Subject:      pkix.Name{CommonName: "DRCTouch", Organization: []string{"DRCTouch"}},
		NotBefore:    now.Add(-time.Hour),
		NotAfter:     now.Add(serverValidity),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		DNSNames:     names,
		IPAddresses:  ips,
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, m.caCert, &key.PublicKey, m.caKey)
	if err != nil {
		return nil, fmt.Errorf("création du certificat serveur : %w", err)
	}
	m.server = &tls.Certificate{Certificate: [][]byte{der, m.caDER}, PrivateKey: key}
	m.names, m.ips, m.expires = names, ips, tmpl.NotAfter
	return m.server, nil
}

func (m *Manager) createCA() error {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return err
	}
	now := time.Now()
	host, _ := os.Hostname()
	tmpl := &x509.Certificate{
		SerialNumber:                serial(),
		Subject:                     pkix.Name{CommonName: "DRCTouch local CA " + host, Organization: []string{"DRCTouch"}},
		NotBefore:                   now.Add(-time.Hour),
		NotAfter:                    now.Add(caValidity),
		KeyUsage:                    x509.KeyUsageCertSign | x509.KeyUsageCRLSign,
		BasicConstraintsValid:       true,
		IsCA:                        true,
		MaxPathLenZero:              true,
		PermittedDNSDomainsCritical: true,
		PermittedDNSDomains:         PermittedDomains,
		PermittedIPRanges:           PrivateNets,
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		return fmt.Errorf("création de l'autorité : %w", err)
	}
	keyDER, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		return err
	}
	sealed, err := m.box.Seal(keyDER)
	if err != nil {
		return fmt.Errorf("protection de la clé : %w", err)
	}
	if err := os.WriteFile(filepath.Join(m.dir, "ca-key.bin"), sealed, 0o600); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(m.dir, "ca.crt"), der, 0o644); err != nil {
		return err
	}
	return m.loadCA()
}

func (m *Manager) loadCA() error {
	der, err := os.ReadFile(filepath.Join(m.dir, "ca.crt"))
	if err != nil {
		return err
	}
	sealed, err := os.ReadFile(filepath.Join(m.dir, "ca-key.bin"))
	if err != nil {
		return err
	}
	keyDER, err := m.box.Open(sealed)
	if err != nil {
		return fmt.Errorf("clé de l'autorité : %w", err)
	}
	cert, err := x509.ParseCertificate(der)
	if err != nil {
		return err
	}
	key, err := x509.ParseECPrivateKey(keyDER)
	if err != nil {
		return err
	}
	pub, ok := cert.PublicKey.(*ecdsa.PublicKey)
	if !ok || !pub.Equal(&key.PublicKey) {
		return errors.New("la clé ne correspond pas au certificat de l'autorité")
	}
	m.caCert, m.caKey, m.caDER = cert, key, der
	return nil
}

// LocalIPs renvoie les adresses IPv4 privées des cartes réseau actives,
// sans les cartes virtuelles évidentes (WSL, Hyper-V, VirtualBox, VPN…).
func LocalIPs() []net.IP {
	var out []net.IP
	ifaces, _ := net.Interfaces()
	for _, ifc := range ifaces {
		if ifc.Flags&net.FlagUp == 0 || ifc.Flags&net.FlagLoopback != 0 || isVirtual(ifc.Name) {
			continue
		}
		addrs, _ := ifc.Addrs()
		for _, a := range addrs {
			ipn, ok := a.(*net.IPNet)
			if !ok {
				continue
			}
			if ip4 := ipn.IP.To4(); ip4 != nil && IsPrivate(ip4) && !ip4.IsLinkLocalUnicast() {
				out = append(out, ip4)
			}
		}
	}
	return out
}

// IsPrivate indique si ip appartient à un réseau local.
func IsPrivate(ip net.IP) bool {
	for _, n := range PrivateNets {
		if n.Contains(ip) {
			return true
		}
	}
	return false
}

func isVirtual(name string) bool {
	n := bytes.ToLower([]byte(name))
	for _, v := range []string{"vethernet", "virtualbox", "vmware", "wsl", "hyper-v", "docker", "tailscale", "zerotier", "vpn", "tap", "tun"} {
		if bytes.Contains(n, []byte(v)) {
			return true
		}
	}
	return false
}

func serial() *big.Int {
	n, _ := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 120))
	return n
}

func mustCIDRs(cidrs ...string) []*net.IPNet {
	out := make([]*net.IPNet, 0, len(cidrs))
	for _, c := range cidrs {
		_, n, err := net.ParseCIDR(c)
		if err != nil {
			panic(err)
		}
		out = append(out, n)
	}
	return out
}

func sortedIPs(ips []net.IP) []net.IP {
	out := slices.Clone(ips)
	sort.Slice(out, func(i, j int) bool { return bytes.Compare(out[i].To16(), out[j].To16()) < 0 })
	return out
}

func equalIPs(a, b []net.IP) bool {
	return slices.EqualFunc(a, b, func(x, y net.IP) bool { return x.Equal(y) })
}
