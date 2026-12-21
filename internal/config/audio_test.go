package config

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"drctouch/internal/audio"
	"drctouch/internal/secret"
)

// Onglet Son : applications mises en premier (audio_priority).
func TestAudioPriority(t *testing.T) {
	// Nouveau config.json : la liste par défaut y est écrite, pour être modifiée.
	dir := t.TempDir()
	s, err := Open(dir, secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	if p := s.Settings().AudioPriority; !slices.Equal(p, audio.DefaultPriority) || p[0] != "StarCitizen" || p[1] != "Discord" {
		t.Fatalf("liste par défaut : %v", p)
	}
	b, _ := os.ReadFile(filepath.Join(dir, "config.json"))
	if !strings.Contains(string(b), `"audio_priority"`) || !strings.Contains(string(b), `"StarCitizen"`) {
		t.Fatalf("config.json : %s", b)
	}
	// Changer les réglages ne touche pas à la liste par défaut partagée.
	s.Update(func(st *Settings) { st.AudioPriority[0] = "autre" })
	if audio.DefaultPriority[0] != "StarCitizen" {
		t.Fatal("la liste par défaut du paquet audio a été modifiée")
	}

	cases := map[string][]string{
		// config.json d'avant l'onglet Son : la liste par défaut.
		`{"version":1,"channel":"LIVE"}`: audio.DefaultPriority,
		// Liste personnalisée, ou vide (tout par ordre alphabétique).
		`{"version":1,"audio_priority":["Spotify","Discord"]}`: {"Spotify", "Discord"},
		`{"version":1,"audio_priority":[]}`:                    {},
	}
	for in, want := range cases {
		dir := t.TempDir()
		os.WriteFile(filepath.Join(dir, "config.json"), []byte(in), 0o600)
		s, err := Open(dir, secret.Plain{})
		if err != nil {
			t.Fatal(err)
		}
		if got := s.Settings().AudioPriority; !slices.Equal(got, want) || got == nil {
			t.Errorf("%s : %v, attendu %v", in, got, want)
		}
	}
}
