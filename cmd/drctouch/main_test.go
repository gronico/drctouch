package main

import (
	"bytes"
	"errors"
	"flag"
	"io"
	"net"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"drctouch/internal/app"
	"drctouch/internal/logbuf"
	"drctouch/internal/tray"
)

// Les options, dont -no-tray (tests de bout en bout) ; -h n'est pas une erreur.
func TestParseFlags(t *testing.T) {
	o, err := parseFlags([]string{"-fake", "-no-browser", "-no-tray", "-setup", "127.0.0.1:18080"}, io.Discard)
	if err != nil || !o.fake || !o.noBrowser || !o.noTray || o.setupAddr != "127.0.0.1:18080" {
		t.Fatalf("options %+v, %v", o, err)
	}
	var usage bytes.Buffer
	if _, err := parseFlags([]string{"-h"}, &usage); !errors.Is(err, flag.ErrHelp) || !strings.Contains(usage.String(), "-no-tray") {
		t.Fatalf("-h : %v, aide %q", err, usage.String())
	}
	if _, err := parseFlags([]string{"-inconnue"}, &usage); err == nil || errors.Is(err, flag.ErrHelp) {
		t.Fatalf("option inconnue acceptée : %v", err)
	}
}

// Rattachement à la console du terminal : seulement pour écrire un résultat.
func TestWantsConsole(t *testing.T) {
	for _, c := range []struct {
		args []string
		want bool
	}{
		{nil, false},
		{[]string{"-fake", "-v"}, false},
		{[]string{"-version"}, true},
		{[]string{"--check-deck"}, true},
		{[]string{"-data", "x", "-h"}, true},
		{[]string{"-help"}, true},
		{[]string{"-version=true"}, true},
	} {
		if got := wantsConsole(c.args); got != c.want {
			t.Errorf("wantsConsole(%q) = %v", c.args, got)
		}
	}
}

// Administration au démarrage : au premier lancement avec l'icône, toujours
// sans elle, jamais avec -no-browser.
func TestOpenAdminAtStart(t *testing.T) {
	for _, c := range []struct{ noBrowser, trayOK, firstRun, want bool }{
		{false, true, false, false},
		{false, true, true, true},
		{false, false, false, true},
		{true, false, true, false},
		{true, true, true, false},
	} {
		if got := openAdminAtStart(c.noBrowser, c.trayOK, c.firstRun); got != c.want {
			t.Errorf("openAdminAtStart(%v, %v, %v) = %v", c.noBrowser, c.trayOK, c.firstRun, got)
		}
	}
}

type failing struct{}

func (failing) Write([]byte) (int, error) { return 0, errors.New("pas de console") }

// Une sortie en panne (pas de console) n'empêche pas les autres de recevoir le journal.
func TestFanOut(t *testing.T) {
	var file bytes.Buffer
	logs := logbuf.New(10)
	n, err := fanOut{failing{}, logs, &file}.Write([]byte("ligne\n"))
	if n != 6 || err != nil || file.String() != "ligne\n" || len(logs.Snapshot()) != 1 {
		t.Fatalf("n=%d err=%v fichier=%q tampon=%q", n, err, file.String(), logs.Snapshot())
	}
}

// Adresses ouvertes par le menu de l'icône.
func TestCommandURL(t *testing.T) {
	a := &app.App{
		AdminKey:  "0123456789abcdef0123456789abcdef",
		SetupAddr: &net.TCPAddr{IP: net.IPv4zero, Port: 8080},
		HTTPSAddr: &net.TCPAddr{IP: net.IPv4zero, Port: 8443},
	}
	for id, want := range map[int]string{
		tray.CmdAdmin:   "http://localhost:8080/admin#k=0123456789abcdef0123456789abcdef",
		tray.CmdPair:    "http://localhost:8080/admin#k=0123456789abcdef0123456789abcdef&pair=control",
		tray.CmdDeck:    "https://localhost:8443/",
		tray.CmdSetup:   "http://localhost:8080/",
		tray.CmdHelp:    "http://localhost:8080/docs/",
		tray.CmdLogs:    "",
		tray.CmdDataDir: "",
	} {
		if got := commandURL(id, a); got != want {
			t.Errorf("commande %d : %q, attendu %q", id, got, want)
		}
	}
}

// Mode démo : -fake ajouté ou retiré, les autres options gardées.
func TestDemoArgs(t *testing.T) {
	for _, c := range []struct {
		args []string
		fake bool
		want []string
	}{
		{nil, true, []string{"-fake"}},
		{[]string{"-v", "-data", "D"}, true, []string{"-v", "-data", "D", "-fake"}},
		{[]string{"-fake", "-v"}, true, []string{"-v", "-fake"}},
		{[]string{"-v", "--fake=true", "-fake"}, false, []string{"-v"}},
		{[]string{"-data", "D"}, false, []string{"-data", "D"}},
	} {
		got := demoArgs(c.args, c.fake)
		if len(got) == 0 && len(c.want) == 0 {
			continue
		}
		if !reflect.DeepEqual(got, c.want) {
			t.Errorf("demoArgs(%q, %v) = %q", c.args, c.fake, got)
		}
	}
}

// Notification du jeu : seulement quand il passe de connecté à non connecté et inversement.
func TestLinkNotice(t *testing.T) {
	for _, c := range []struct{ prev, now, want string }{
		{"", "connected", "Jeu connecté"},
		{"", "no_game", ""},
		{"no_game", "connecting", ""},
		{"connecting", "connected", "Jeu connecté"},
		{"connected", "connected", ""},
		{"connected", "stalled", "Jeu déconnecté"},
		{"connected", "no_game", "Jeu déconnecté"},
	} {
		if got := linkNotice(c.prev, c.now); got != c.want {
			t.Errorf("linkNotice(%q, %q) = %q", c.prev, c.now, got)
		}
	}
}

// Réglages de l'icône : coupés par défaut, gardés d'un lancement à l'autre.
func TestPrefs(t *testing.T) {
	dir := t.TempDir()
	if p := loadPrefs(dir); p.NotifyGame {
		t.Fatal("notification du jeu active par défaut")
	}
	if err := savePrefs(dir, prefs{NotifyGame: true}); err != nil {
		t.Fatal(err)
	}
	if p := loadPrefs(dir); !p.NotifyGame {
		t.Fatal("réglage perdu")
	}
	os.WriteFile(filepath.Join(dir, prefsFile), []byte("{illisible"), 0o600)
	if p := loadPrefs(dir); p.NotifyGame {
		t.Fatal("fichier illisible : réglage inventé")
	}
}
