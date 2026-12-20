package app

import (
	"net"
	"os"
	"path/filepath"
	"testing"
)

func TestAdminKeyKeptAcrossRestarts(t *testing.T) {
	dir := t.TempDir()
	k1 := LoadAdminKey(dir)
	if !keyRe.MatchString(k1) {
		t.Fatalf("clé %q", k1)
	}
	if k2 := LoadAdminKey(dir); k2 != k1 {
		t.Fatal("la clé change au redémarrage")
	}
	if st, _ := os.Stat(filepath.Join(dir, adminKeyFile)); st.Mode().Perm()&0o077 != 0 && os.PathSeparator == '/' {
		t.Errorf("droits %v", st.Mode())
	}
	// Fichier abîmé : nouvelle clé valide.
	os.WriteFile(filepath.Join(dir, adminKeyFile), []byte("pas une clé"), 0o600)
	if k3 := LoadAdminKey(dir); !keyRe.MatchString(k3) || k3 == k1 {
		t.Fatalf("clé %q", k3)
	}
}

func TestRunningAdminURL(t *testing.T) {
	dir := t.TempDir()
	if RunningAdminURL(dir) != "" {
		t.Fatal("rien ne tourne")
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	_, port, _ := net.SplitHostPort(ln.Addr().String())
	u := "http://localhost:" + port + "/admin#k=0123456789abcdef0123456789abcdef"
	saveAdminURL(dir, u)
	if got := RunningAdminURL(dir); got != u {
		t.Fatalf("adresse %q", got)
	}
	ln.Close()
	if RunningAdminURL(dir) != "" {
		t.Fatal("DRCTouch arrêté mais adresse renvoyée")
	}
	for _, bad := range []string{"https://exemple.com/admin", "http://localhost/admin", "file:///c:/x"} {
		saveAdminURL(dir, bad)
		if RunningAdminURL(dir) != "" {
			t.Errorf("%q accepté", bad)
		}
	}
	removeAdminURL(dir)
	if _, err := os.Stat(filepath.Join(dir, adminURLFile)); err == nil {
		t.Fatal("fichier non effacé")
	}
}
