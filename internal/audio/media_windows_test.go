//go:build windows

package audio

import "testing"

// Lecture seule des vrais lecteurs de Windows : aucune action n'est envoyée.
// Sans les contrôles multimédias (Windows Server de la CI), le test s'arrête.
func TestWindowsPlayersRead(t *testing.T) {
	b, err := SystemMedia()
	if err != nil {
		t.Skip("contrôles multimédias indisponibles :", err)
	}
	defer b.Close()
	if _, err := b.Players(); err != nil {
		t.Skip("contrôles multimédias indisponibles :", err)
	}
	// Deuxième lecture : les lecteurs de la première sont libérés.
	players, err := b.Players()
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range players {
		if p.Key == "" || p.Source == "" {
			t.Errorf("lecteur : %+v", p)
		}
		img, err := b.Cover(p.Key)
		t.Logf("%s : %q de %q, joue %v, pochette %d octets (%v)", p.Source, p.Title, p.Artist, p.Playing, len(img), err)
	}
	if _, err := b.Cover("inconnu"); err == nil {
		t.Error("pochette d'un lecteur inconnu")
	}
	if err := b.Control("inconnu", "play"); err == nil {
		t.Error("action sur un lecteur inconnu")
	}
}
