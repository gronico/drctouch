package testnet

import (
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestServerSeenFromLoopback(t *testing.T) {
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(r.RemoteAddr + " " + r.Context().Value(http.LocalAddrContextKey).(net.Addr).String()))
	}))
	ln, err := Server(srv)
	if err != nil {
		t.Fatal(err)
	}
	srv.Start()
	defer srv.Close()
	UseClient(srv, ln)
	if srv.URL != "http://127.0.0.1:"+ln.Port() {
		t.Fatalf("adresse du serveur : %s", srv.URL)
	}
	resp, err := srv.Client().Get(srv.URL + "/")
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	remote, local, _ := strings.Cut(string(b), " ")
	host, _, err := net.SplitHostPort(remote)
	if err != nil || !net.ParseIP(host).IsLoopback() {
		t.Fatalf("le serveur doit voir un client de 127.0.0.1 : %q", remote)
	}
	if local != "127.0.0.1:"+ln.Port() {
		t.Fatalf("adresse locale vue par le serveur : %q", local)
	}
}

func TestDialerByPort(t *testing.T) {
	a, err := Listen()
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	b, err := Listen()
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	if a.Port() == b.Port() {
		t.Fatal("deux serveurs, deux ports")
	}
	dial := Dialer(a, b)
	go func() {
		if c, err := b.Accept(); err == nil {
			c.Write([]byte("b"))
			c.Close()
		}
	}()
	c, err := dial(context.Background(), "tcp", "localhost:"+b.Port())
	if err != nil {
		t.Fatal(err)
	}
	// Lire l'octet attendu, sans attendre la fin de connexion : sous Windows,
	// la fermeture d'une socket locale par le serveur n'arrive pas toujours
	// au client (le test restait bloqué 10 min dans io.ReadAll).
	c.SetReadDeadline(time.Now().Add(5 * time.Second))
	got := make([]byte, 1)
	_, err = io.ReadFull(c, got)
	c.Close()
	if err != nil || string(got) != "b" {
		t.Fatalf("« localhost » doit mener au serveur du port : %q", got)
	}
	if _, err := dial(context.Background(), "tcp", "127.0.0.1:1"); err == nil {
		t.Fatal("port inconnu : erreur attendue")
	}
}

func TestCloseRemovesSocket(t *testing.T) {
	l, err := Listen()
	if err != nil {
		t.Fatal(err)
	}
	l.Close()
	if _, err := os.Stat(l.dir); !os.IsNotExist(err) {
		t.Fatalf("dossier de la socket encore là : %v", err)
	}
	if _, err := l.DialContext(context.Background(), "tcp", ""); err == nil {
		t.Fatal("serveur fermé : connexion refusée attendue")
	}
}
