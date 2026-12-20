package config

import (
	"os"
	"path/filepath"
	"testing"
)

// Ancien nom de l'application : le dossier GroTouch est repris sous DRCTouch.
func TestMigrateOldDirRenames(t *testing.T) {
	base := t.TempDir()
	old := filepath.Join(base, "GroTouch")
	if err := os.MkdirAll(filepath.Join(old, "tls"), 0o700); err != nil {
		t.Fatal(err)
	}
	os.WriteFile(filepath.Join(old, "config.json"), []byte(`{"version":1}`), 0o600)
	os.WriteFile(filepath.Join(old, "grotouch.log"), []byte("ancien journal\n"), 0o600)
	dir, err := migrateOldDir(base)
	if err != nil {
		t.Fatal(err)
	}
	if dir != filepath.Join(base, "DRCTouch") {
		t.Fatalf("dossier = %s", dir)
	}
	if _, err := os.Stat(old); !os.IsNotExist(err) {
		t.Error("l'ancien dossier existe encore")
	}
	for _, f := range []string{"config.json", "tls", "drctouch.log"} {
		if _, err := os.Stat(filepath.Join(dir, f)); err != nil {
			t.Errorf("%s non repris", f)
		}
	}
}

func TestMigrateOldDirKeepsNew(t *testing.T) {
	base := t.TempDir()
	os.MkdirAll(filepath.Join(base, "GroTouch"), 0o700)
	os.MkdirAll(filepath.Join(base, "DRCTouch"), 0o700)
	dir, err := migrateOldDir(base)
	if err != nil || dir != filepath.Join(base, "DRCTouch") {
		t.Fatalf("dossier = %s, %v", dir, err)
	}
	if _, err := os.Stat(filepath.Join(base, "GroTouch")); err != nil {
		t.Error("l'ancien dossier ne doit pas être touché quand le nouveau existe")
	}
}

func TestMigrateOldDirNothing(t *testing.T) {
	base := t.TempDir()
	dir, err := migrateOldDir(base)
	if err != nil || dir != filepath.Join(base, "DRCTouch") {
		t.Fatalf("dossier = %s, %v", dir, err)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Error("le dossier est créé par Open, pas par migrateOldDir")
	}
}
