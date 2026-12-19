// Package testnet relie les tests à leurs serveurs par une socket locale
// (AF_UNIX, disponible sous Windows 10 et Linux) au lieu de TCP.
//
// Un antivirus qui analyse le trafic web (AVG : Bouclier Web, analyse HTTPS)
// s'interpose sur les connexions TCP, même vers 127.0.0.1 : il présentait son
// propre certificat (« certificate signed by unknown authority ») et gardait
// ouvertes des connexions que le serveur avait coupées. Il ne voit pas les
// sockets locales : les tests ne dépendent plus de lui.
//
// Les connexions se présentent comme du TCP sur 127.0.0.1 (adresses locale et
// distante), pour que les contrôles d'adresse du serveur s'appliquent comme
// avec un vrai navigateur du PC.
package testnet

import (
	"context"
	"crypto/tls"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"sync/atomic"
)

// Ports fictifs : ils ne servent qu'à distinguer les serveurs et les clients ;
// aucune écoute TCP n'est ouverte.
var ports atomic.Int32

func init() { ports.Store(20000) }

// Listener écoute sur une socket locale et se présente comme 127.0.0.1:<port>.
type Listener struct {
	ln   net.Listener
	dir  string
	path string
	addr *net.TCPAddr
	once sync.Once
}

// Listen ouvre une socket locale dans un dossier temporaire court (la limite
// de longueur des chemins de socket est d'environ 100 caractères).
func Listen() (*Listener, error) {
	dir, err := os.MkdirTemp("", "gt")
	if err != nil {
		return nil, err
	}
	path := filepath.Join(dir, "s")
	ln, err := net.Listen("unix", path)
	if err != nil {
		os.RemoveAll(dir)
		return nil, fmt.Errorf("socket locale : %w", err)
	}
	return &Listener{ln: ln, dir: dir, path: path, addr: loopback()}, nil
}

func loopback() *net.TCPAddr {
	return &net.TCPAddr{IP: net.IPv4(127, 0, 0, 1), Port: int(ports.Add(1))}
}

// Accept renvoie la connexion suivante, vue du serveur.
func (l *Listener) Accept() (net.Conn, error) {
	c, err := l.ln.Accept()
	if err != nil {
		return nil, err
	}
	return &conn{Conn: c, local: l.addr, remote: loopback()}, nil
}

// Close ferme l'écoute et efface la socket.
func (l *Listener) Close() error {
	err := l.ln.Close()
	l.once.Do(func() { os.RemoveAll(l.dir) })
	return err
}

// Addr est l'adresse affichée du serveur : 127.0.0.1 et un port fictif.
func (l *Listener) Addr() net.Addr { return l.addr }

// Port est le port fictif du serveur, en texte.
func (l *Listener) Port() string { return strconv.Itoa(l.addr.Port) }

// DialContext ouvre une connexion vers ce serveur, quelle que soit l'adresse
// demandée.
func (l *Listener) DialContext(ctx context.Context, _, _ string) (net.Conn, error) {
	var d net.Dialer
	c, err := d.DialContext(ctx, "unix", l.path)
	if err != nil {
		return nil, err
	}
	return &conn{Conn: c, local: loopback(), remote: l.addr}, nil
}

// Dialer choisit le serveur d'après le port de l'adresse demandée (« localhost »
// et « 127.0.0.1 » mènent au même serveur, comme en TCP).
func Dialer(ls ...*Listener) func(ctx context.Context, network, addr string) (net.Conn, error) {
	return func(ctx context.Context, network, addr string) (net.Conn, error) {
		_, port, err := net.SplitHostPort(addr)
		if err != nil {
			return nil, err
		}
		for _, l := range ls {
			if l.Port() == port {
				return l.DialContext(ctx, network, addr)
			}
		}
		return nil, fmt.Errorf("testnet : aucun serveur sur %s", addr)
	}
}

// Transport est un transport HTTP vers ces serveurs ; tlsConf peut être nil
// (HTTP simple).
func Transport(tlsConf *tls.Config, ls ...*Listener) *http.Transport {
	return &http.Transport{DialContext: Dialer(ls...), TLSClientConfig: tlsConf}
}

// Server remplace l'écoute TCP d'un httptest.Server pas encore démarré par une
// socket locale. Après Start ou StartTLS, appeler UseClient pour que
// srv.Client() la joigne.
func Server(srv *httptest.Server) (*Listener, error) {
	l, err := Listen()
	if err != nil {
		return nil, err
	}
	srv.Listener.Close()
	srv.Listener = l
	return l, nil
}

// UseClient fait passer le client du serveur de test (srv.Client()) par la
// socket locale.
func UseClient(srv *httptest.Server, l *Listener) {
	if t, ok := srv.Client().Transport.(*http.Transport); ok {
		t.DialContext = l.DialContext
	}
}

type conn struct {
	net.Conn
	local, remote net.Addr
}

func (c *conn) LocalAddr() net.Addr  { return c.local }
func (c *conn) RemoteAddr() net.Addr { return c.remote }
