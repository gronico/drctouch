//go:build windows

package audio

import (
	"bytes"
	"image/png"
	"os"
	"path/filepath"
	"testing"
)

// Lecture seule du vrai son de Windows : le test ne change aucun volume. Sur
// une machine sans sortie audio (CI GitHub), il s'arrête après l'ouverture.
func TestWindowsBackendReads(t *testing.T) {
	b, err := System()
	if err != nil {
		t.Skip("son de Windows indisponible :", err)
	}
	defer b.Close()
	raw, err := b.Read()
	if err != nil {
		t.Fatal(err)
	}
	if raw.Output == nil {
		t.Skip("aucune sortie audio sur cette machine")
	}
	if raw.Output.ID == "" || raw.Output.Volume < 0 || raw.Output.Volume > 1 {
		t.Errorf("sortie : %+v", raw.Output)
	}
	found := false
	for _, o := range raw.Outputs {
		found = found || o.ID == raw.Output.ID
	}
	if !found {
		t.Errorf("la sortie par défaut %q manque dans la liste %+v", raw.Output.ID, raw.Outputs)
	}
	for _, s := range raw.Sessions {
		if s.Key == "" || s.Volume < 0 || s.Volume > 1 {
			t.Errorf("session : %+v", s)
		}
		t.Logf("session %s : %q (%s) volume %.2f muet %v active %v", AppID(s), AppName(AppID(s), s), s.Exe, s.Volume, s.Muted, s.Active)
	}
	// Deuxième lecture : les sessions gardées sont reprises sans fuite.
	if _, err := b.Read(); err != nil {
		t.Fatal(err)
	}
	if _, err := b.Peaks(); err != nil {
		t.Fatal(err)
	}
}

func TestWindowsIconAndDescription(t *testing.T) {
	explorer := filepath.Join(os.Getenv("WINDIR"), "explorer.exe")
	if _, err := os.Stat(explorer); err != nil {
		t.Skip("explorer.exe introuvable")
	}
	b := &winBackend{}
	png1, err := b.Icon(explorer)
	if err != nil {
		t.Fatal(err)
	}
	img, err := png.Decode(bytes.NewReader(png1))
	if err != nil {
		t.Fatal(err)
	}
	if img.Bounds().Dx() != IconSize {
		t.Errorf("taille %v", img.Bounds())
	}
	if d := fileDescription(explorer); d == "" {
		t.Error("description de explorer.exe vide")
	}
	if _, err := b.Icon(`C:\n-existe\pas.exe`); err == nil {
		t.Error("icône d'un exe absent")
	}
	if exe, alive := processExe(uint32(os.Getpid())); !alive || exe == "" {
		t.Errorf("processus courant : %q %v", exe, alive)
	}
}
