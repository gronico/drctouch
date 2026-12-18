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
