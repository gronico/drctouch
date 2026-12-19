package ships

import (
	"context"
	"os"
	"testing"
)

// TestLiveWiki interroge le vrai Star Citizen Wiki. Lancé seulement avec
// GROTOUCH_LIVE_WIKI=1 (réseau requis) : go test -run Live -v ./internal/ships/
func TestLiveWiki(t *testing.T) {
	if os.Getenv("GROTOUCH_LIVE_WIKI") == "" {
		t.Skip("GROTOUCH_LIVE_WIKI non défini")
	}
	f := &Finder{Dir: t.TempDir()}
	for _, c := range [][2]string{
		{"RSI_Aurora_MR", "RSI Aurora Mk I MR"},
		{"AEGS_Gladius", "Aegis Gladius"},
		{"DRAK_Cutlass_Black", "Drake Cutlass Black"},
		{"ANVL_Carrack", "Anvil Carrack"},
		{"MISC_Prospector", "MISC Prospector"},
		{"CRUS_Starfighter_Ion", "Crusader Ares Star Fighter Ion"},
		{"RSI_Constellation_Andromeda", "RSI Constellation Andromeda"},
		{"ORIG_300i", "Origin 300i"},
	} {
		img, err := f.Find(context.Background(), c[0], c[1])
		if err != nil {
			t.Errorf("%s : %v", c[0], err)
			continue
		}
		st, _ := os.Stat(img.Path)
		t.Logf("%s → %q (%d Ko) %s", c[0], img.Title, st.Size()/1024, img.URL)
	}
}

// TestLiveRSI cherche le modèle 3D de huit vaisseaux sur le vrai site de RSI.
// Seulement avec GROTOUCH_LIVE_RSI=1.
func TestLiveRSI(t *testing.T) {
	if os.Getenv("GROTOUCH_LIVE_RSI") == "" {
		t.Skip("GROTOUCH_LIVE_RSI non défini")
	}
	f := &Finder{Dir: t.TempDir()}
	found := 0
	for _, c := range [][2]string{
		{"AEGS_Gladius", "Aegis Gladius"},
		{"RSI_Aurora_MR", "RSI Aurora Mk I MR"},
		{"DRAK_Cutlass_Black", "Drake Cutlass Black"},
		{"ANVL_Carrack", "Anvil Carrack"},
		{"MISC_Prospector", "MISC Prospector"},
		{"CRUS_Starfighter_Ion", "Crusader Ares Star Fighter Ion"},
		{"RSI_Constellation_Andromeda", "RSI Constellation Andromeda"},
		{"ORIG_300i", "Origin 300i"},
		{"DRAK_Clipper", "Drake Clipper"},
	} {
		m, err := f.Model(context.Background(), c[0], c[1])
		if err != nil {
			t.Logf("%s : %v", c[0], err) // certains vaisseaux n'ont pas de modèle
			continue
		}
		found++
		t.Logf("%s → %q %s", c[0], m.Name, m.CTM)
	}
	if found < 6 {
		t.Fatalf("seulement %d modèles sur 8", found)
	}
}

// TestLiveCombat lit les données de jeu de quelques vaisseaux sur le vrai
// Star Citizen Wiki. Seulement avec GROTOUCH_LIVE_WIKI=1.
func TestLiveCombat(t *testing.T) {
	if os.Getenv("GROTOUCH_LIVE_WIKI") == "" {
		t.Skip("GROTOUCH_LIVE_WIKI non défini")
	}
	f := &Finder{Dir: t.TempDir()}
	for _, c := range [][2]string{
		{"DRAK_Clipper", "Drake Clipper"},
		{"AEGS_Gladius", "Aegis Gladius"},
		{"ANVL_Hornet_F7C_Mk2", "Anvil Hornet F7C Mk II"},
		{"RSI_Aurora_MR", "RSI Aurora Mk I MR"},
	} {
		v, err := f.Combat(context.Background(), c[0], c[1])
		if err != nil {
			t.Errorf("%s : %v", c[0], err)
			continue
		}
		if v.Hull <= 0 || v.Shield <= 0 {
			t.Errorf("%s : coque %v, boucliers %v", c[0], v.Hull, v.Shield)
		}
		t.Logf("%s → %q coque %.0f, boucliers %.0f, DPS pilote %.0f, résist. phys. %.0f %%", c[0], v.Title, v.Hull, v.Shield, v.PilotDPS, v.PhysicalResist)
	}
}
