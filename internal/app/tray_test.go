package app

import (
	"net"
	"strings"
	"testing"
)

// Adresses utilisées par le menu de l'icône de notification.
func TestTrayHelpers(t *testing.T) {
	a := &App{
		SetupAddr: &net.TCPAddr{IP: net.IPv4zero, Port: 8080},
		HTTPSAddr: &net.TCPAddr{IP: net.IPv4zero, Port: 8443},
	}
	if u := a.TabletURL(); !strings.HasPrefix(u, "https://") || !strings.HasSuffix(u, ":8443/") {
		t.Fatalf("adresse de la tablette %q", u)
	}
	if u := a.LocalURL(false, "/docs/"); u != "http://localhost:8080/docs/" {
		t.Fatalf("aide %q", u)
	}
}
