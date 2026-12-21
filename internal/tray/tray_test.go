package tray

import (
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
	m := Menu(State{Version: "0.6.0", Link: "connected", AutostartOK: true})
	want := []string{"DRCTouch 0.6.0 · Jeu connecté", "---", "Admin", "Logs", "---", "Ouvrir", "Système", "---", "Quitter"}
	if got := labels(m); !reflect.DeepEqual(got, want) {
		t.Fatalf("menu %q", got)
	}
	if got := labels(m[5].Sub); !reflect.DeepEqual(got, []string{"Deck sur ce PC", "Connecter une tablette", "Dossier des données", "Aide"}) {
		t.Fatalf("Ouvrir %q", got)
	}
	if got := labels(m[6].Sub); !reflect.DeepEqual(got, []string{"Démarrer avec Windows", "Redémarrer DRCTouch"}) {
		t.Fatalf("Système %q", got)
	}
	// Chaque commande apparaît une fois ; la ligne d'état n'en a pas.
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
	if m[0].ID != 0 || !m[0].Disabled {
		t.Fatalf("ligne d'état cliquable : %+v", m[0])
	}
}

// Admin est l'entrée en gras, celle du double-clic.
func TestDefaultCmd(t *testing.T) {
	m := Menu(State{})
	if !m[2].Default || DefaultCmd(m) != CmdAdmin {
		t.Fatalf("entrée par défaut : %d", DefaultCmd(m))
	}
	if DefaultCmd([]Item{{Label: "x", Sub: []Item{{ID: 7, Label: "y", Default: true}}}}) != 7 {
		t.Fatal("entrée par défaut d'un sous-menu non trouvée")
	}
	if DefaultCmd(nil) != 0 {
		t.Fatal("menu vide")
	}
}

// Case « Démarrer avec Windows » : cochée selon l'état, grisée si impossible.
func TestAutostartCheckbox(t *testing.T) {
	box := func(st State) Item { return Menu(st)[6].Sub[0] }
	if b := box(State{Autostart: true, AutostartOK: true}); !b.Checkable || !b.Checked || b.Disabled {
		t.Fatalf("active : %+v", b)
	}
	if b := box(State{AutostartOK: true}); b.Checked || b.Disabled {
		t.Fatalf("coupée : %+v", b)
	}
	if b := box(State{}); !b.Disabled {
		t.Fatalf("indisponible mais cliquable : %+v", b)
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
