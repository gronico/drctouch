package tray

import (
	"bytes"
	"log/slog"
	"reflect"
	"strings"
	"testing"
)

func labels(items []Item) []string {
	var out []string
	for _, it := range items {
		if it.Separator() {
			out = append(out, "---")
		} else {
			out = append(out, it.Label)
		}
	}
	return out
}

// Ordre et libellés du menu, sous-menus compris.
func TestMenuOrder(t *testing.T) {
	m := Menu(State{Version: "0.6.0", Link: "connected", Devices: 2, AutostartOK: true})
	want := []string{"DRCTouch 0.6.0 · Jeu connecté", "2 tablettes connectées", "---", "Admin", "Logs", "---",
		"Tablettes", "Ouvrir", "Système", "---", "Quitter"}
	if got := labels(m); !reflect.DeepEqual(got, want) {
		t.Fatalf("menu %q", got)
	}
	subs := map[string][]string{
		"Tablettes": {"Appairer un appareil…", "Connecter une tablette", "Copier l'adresse de la tablette"},
		"Ouvrir":    {"Deck sur ce PC", "Dossier des données", "Journal des actions", "Aide"},
		"Système":   {"Démarrer avec Windows", "Prévenir quand le jeu se déconnecte", "Journal détaillé", "Redémarrer DRCTouch", "Redémarrer en mode démo (faux jeu)", "Rechercher une mise à jour"},
	}
	for _, it := range m {
		if want, ok := subs[it.Label]; ok {
			if got := labels(it.Sub); !reflect.DeepEqual(got, want) {
				t.Errorf("%s : %q", it.Label, got)
			}
			delete(subs, it.Label)
		}
	}
	if len(subs) != 0 {
		t.Fatalf("sous-menus absents : %v", subs)
	}
	// Chaque commande apparaît une fois ; les lignes d'état n'en ont pas.
	seen := map[int]bool{}
	var walk func([]Item)
	walk = func(items []Item) {
		for _, it := range items {
			if it.ID != 0 {
				if seen[it.ID] {
					t.Errorf("commande %d en double", it.ID)
				}
				seen[it.ID] = true
			}
			walk(it.Sub)
		}
	}
	walk(m)
	for id := CmdAdmin; id <= CmdQuit; id++ {
		if !seen[id] {
			t.Errorf("commande %d absente du menu", id)
		}
	}
	for _, i := range []int{0, 1} {
		if m[i].ID != 0 || !m[i].Disabled {
			t.Fatalf("ligne d'état cliquable : %+v", m[i])
		}
	}
}

// find renvoie l'entrée de la commande id, dans les sous-menus compris.
func find(items []Item, id int) Item {
	for _, it := range items {
		if it.ID == id {
			return it
		}
		if f := find(it.Sub, id); f.ID != 0 {
			return f
		}
	}
	return Item{}
}

// Admin est l'entrée en gras, celle du double-clic.
func TestDefaultCmd(t *testing.T) {
	m := Menu(State{})
	if !find(m, CmdAdmin).Default || DefaultCmd(m) != CmdAdmin {
		t.Fatalf("entrée par défaut : %d", DefaultCmd(m))
	}
	if DefaultCmd([]Item{{Label: "x", Sub: []Item{{ID: 7, Label: "y", Default: true}}}}) != 7 {
		t.Fatal("entrée par défaut d'un sous-menu non trouvée")
	}
	if DefaultCmd(nil) != 0 {
		t.Fatal("menu vide")
	}
}

// Cases à cocher : cochées selon l'état, grisées quand le réglage est impossible.
func TestCheckboxes(t *testing.T) {
	all := State{Autostart: true, AutostartOK: true, NotifyGame: true, Verbose: true}
	for _, id := range []int{CmdAutostart, CmdNotifyGame, CmdVerbose} {
		if b := find(Menu(all), id); !b.Checkable || !b.Checked || b.Disabled {
			t.Errorf("commande %d active : %+v", id, b)
		}
		if b := find(Menu(State{AutostartOK: true}), id); !b.Checkable || b.Checked || b.Disabled {
			t.Errorf("commande %d coupée : %+v", id, b)
		}
	}
	// Démarrage avec Windows indisponible : grisé.
	if b := find(Menu(State{}), CmdAutostart); !b.Disabled {
		t.Errorf("Démarrer avec Windows cliquable alors qu'impossible : %+v", b)
	}
	// Plus de Keep Alive dans le menu (il reste sur les tablettes).
	var walk func([]Item)
	walk = func(items []Item) {
		for _, it := range items {
			if strings.Contains(it.Label, "Keep Alive") || strings.Contains(it.Label, "AFK") {
				t.Errorf("entrée anti-AFK encore là : %q", it.Label)
			}
			walk(it.Sub)
		}
	}
	walk(Menu(all))
	// Les autres entrées ne sont pas des cases.
	for _, id := range []int{CmdAdmin, CmdPair, CmdCopyURL, CmdRestart, CmdDemo, CmdUpdate, CmdQuit} {
		if find(Menu(all), id).Checkable {
			t.Errorf("commande %d en case à cocher", id)
		}
	}
}

// Ligne des appareils et entrée du mode démo.
func TestDevicesLineAndDemo(t *testing.T) {
	for n, want := range map[int]string{0: "Aucune tablette connectée", 1: "1 tablette connectée", 3: "3 tablettes connectées", -1: "Aucune tablette connectée"} {
		if got := DevicesLine(n); got != want {
			t.Errorf("DevicesLine(%d) = %q", n, got)
		}
	}
	if got := find(Menu(State{Fake: true}), CmdDemo).Label; got != "Redémarrer en mode normal (vrai jeu)" {
		t.Errorf("en mode démo : %q", got)
	}
	if got := find(Menu(State{}), CmdDemo).Label; got != "Redémarrer en mode démo (faux jeu)" {
		t.Errorf("en mode normal : %q", got)
	}
}

// Ligne d'état (et infobulle) selon la liaison avec le jeu.
func TestStatusLine(t *testing.T) {
	for link, want := range map[string]string{
		"connected":  "DRCTouch 0.6.0 · Jeu connecté",
		"no_game":    "DRCTouch 0.6.0 · Jeu non détecté",
		"connecting": "DRCTouch 0.6.0 · Jeu non détecté",
		"bad_secret": "DRCTouch 0.6.0 · Jeu non détecté",
		"":           "DRCTouch 0.6.0 · démarrage…",
	} {
		if got := StatusLine("0.6.0", link); got != want {
			t.Errorf("StatusLine(%q) = %q", link, got)
		}
	}
	if got := StatusLine("", "connected"); got != "DRCTouch · Jeu connecté" {
		t.Errorf("sans version : %q", got)
	}
	// L'infobulle tient dans les 128 caractères de Windows, même avec une longue version.
	long := StatusLine("0.6.0-0e096b2-modifie", "connected")
	if n := len([]rune(long)); n >= 128 {
		t.Errorf("ligne d'état trop longue : %d", n)
	}
}

func TestEditText(t *testing.T) {
	if got := editText([]string{"a", "b"}, true); got != "a\r\nb\r\n" {
		t.Fatalf("%q", got)
	}
	if got := editText([]string{"a", "b"}, false); got != "a\r\nb" {
		t.Fatalf("%q", got)
	}
	if editText(nil, true) != "" {
		t.Fatal("vide")
	}
}

func TestTruncateUTF16(t *testing.T) {
	if got := truncateUTF16("abcdef", 4); got != "abc" {
		t.Fatalf("%q", got)
	}
	if got := truncateUTF16("é·x", 10); got != "é·x" {
		t.Fatalf("%q", got)
	}
	// Un caractère hors BMP compte pour deux unités : il ne doit pas être coupé en deux.
	if got := truncateUTF16("ab😀", 4); got != "ab" {
		t.Fatalf("%q", got)
	}
	if got := truncateUTF16(strings.Repeat("x", 200), 128); len(got) != 127 {
		t.Fatalf("longueur %d", len(got))
	}
}

// Une panique d'une commande du menu est écrite dans le journal, avec sa
// pile, au lieu d'arrêter DRCTouch.
func TestRecoverLogsPanic(t *testing.T) {
	var buf bytes.Buffer
	old := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&buf, nil)))
	defer slog.SetDefault(old)
	func() {
		defer Recover("commande du menu")
		panic("boum")
	}()
	s := buf.String()
	for _, want := range []string{"plantage rattrapé", "commande du menu", "boum", "tray_test.go"} {
		if !strings.Contains(s, want) {
			t.Errorf("journal sans %q : %s", want, s)
		}
	}
}
