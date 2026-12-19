package config

import (
	"os"
	"slices"
	"testing"
)

// Les tests ne cherchent pas le jeu dans les dossiers d'installation
// standard : sur un PC où Star Citizen est installé, l'installation LIVE
// réelle passait avant les faux dossiers des tests.
func TestMain(m *testing.M) {
	installDrives = nil
	os.Exit(m.Run())
}

func TestStarCitizenDirs(t *testing.T) {
	if got := StarCitizenDirs(`X:\SC`); !slices.Equal(got, []string{`X:\SC`}) {
		t.Fatalf("tests : seul le dossier configuré, obtenu %v", got)
	}
	if got := StarCitizenDirs(""); len(got) != 0 {
		t.Fatalf("tests : aucun dossier sans réglage, obtenu %v", got)
	}
	old := installDrives
	t.Cleanup(func() { installDrives = old })
	installDrives = []string{"D:"}
	got := StarCitizenDirs(`X:\SC`)
	want := []string{`X:\SC`, `D:\Program Files\Roberts Space Industries\StarCitizen`,
		`D:\Roberts Space Industries\StarCitizen`, `D:\Games\Roberts Space Industries\StarCitizen`}
	if !slices.Equal(got, want) {
		t.Fatalf("dossiers : %v", got)
	}
}
