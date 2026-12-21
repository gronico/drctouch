package config

import (
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// CheckDefault classe un deck.json comme installDefault, sans le modifier :
// absent, à jour, ancienne version connue, ou modifié à la main.
func TestCheckDefault(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "deck.json")
	check := func(want DefaultState) DefaultStatus {
		t.Helper()
		st, err := CheckDefault(dir, "deck.json")
		if err != nil {
			t.Fatal(err)
		}
		if st.State != want {
			t.Fatalf("état %d, attendu %d", st.State, want)
		}
		if st.Path != p {
			t.Fatalf("chemin %s", st.Path)
		}
		return st
	}
	if st := check(DefaultMissing); st.Sum != "" {
		t.Fatal("empreinte d'un fichier absent")
	}
	if _, err := os.Stat(p); err == nil {
		t.Fatal("le contrôle ne doit pas créer le fichier")
	}

	cur, _ := defaults.ReadFile("defaults/deck.json")
	os.WriteFile(p, cur, 0o644)
	if st := check(DefaultCurrent); st.Glyphs == 0 {
		t.Fatal("icônes non comptées")
	}

	// Ancienne version connue : un contenu dont l'empreinte est dans previousDefaults.
	old := []byte(`{"ancien":true}`)
	sum := sha256.Sum256(old)
	saved := previousDefaults["deck.json"]
	previousDefaults["deck.json"] = append(slices.Clone(saved), hex.EncodeToString(sum[:]))
	t.Cleanup(func() { previousDefaults["deck.json"] = saved })
	os.WriteFile(p, old, 0o644)
	if st := check(DefaultPrevious); st.Glyphs != 0 || st.Sum != hex.EncodeToString(sum[:]) {
		t.Fatalf("ancienne version : %+v", st)
	}

	mod := append(slices.Clone(cur), ' ')
	os.WriteFile(p, mod, 0o644)
	check(DefaultModified)
	if now, _ := os.ReadFile(p); string(now) != string(mod) {
		t.Fatal("le contrôle ne doit pas modifier le fichier")
	}
}

// Le deck.json intégré a ses icônes, et son empreinte n'est pas déjà dans
// previousDefaults (sinon il serait réécrit à chaque démarrage).
func TestDefaultDeckGlyphsAndNotPrevious(t *testing.T) {
	b, _ := defaults.ReadFile("defaults/deck.json")
	if !strings.Contains(string(b), `"glyph"`) {
		t.Fatal("deck.json par défaut sans aucun glyph")
	}
	sum := sha256.Sum256(b)
	if slices.Contains(previousDefaults["deck.json"], hex.EncodeToString(sum[:])) {
		t.Fatalf("l'empreinte du deck.json actuel (%x) est dans previousDefaults", sum)
	}
}

// Le dossier de contrôle est l'ancien GroTouch tant qu'il n'a pas été renommé,
// et rien n'est renommé.
func TestDataDirNoMigrate(t *testing.T) {
	base := t.TempDir()
	t.Setenv("APPDATA", base)
	t.Setenv("XDG_CONFIG_HOME", base)
	t.Setenv("HOME", base)
	ucd, err := os.UserConfigDir()
	if err != nil {
		t.Skip(err)
	}
	if got, _ := DataDirNoMigrate(); got != filepath.Join(ucd, "DRCTouch") {
		t.Fatalf("sans dossier : %s", got)
	}
	old := filepath.Join(ucd, "GroTouch")
	os.MkdirAll(old, 0o700)
	if got, _ := DataDirNoMigrate(); got != old {
		t.Fatalf("ancien dossier seul : %s", got)
	}
	if _, err := os.Stat(old); err != nil {
		t.Fatal("l'ancien dossier ne doit pas être renommé")
	}
	os.MkdirAll(filepath.Join(ucd, "DRCTouch"), 0o700)
	if got, _ := DataDirNoMigrate(); got != filepath.Join(ucd, "DRCTouch") {
		t.Fatalf("les deux dossiers : %s", got)
	}
}
