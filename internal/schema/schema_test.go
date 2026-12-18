package schema

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func TestLoadEmbedded(t *testing.T) {
	s, err := Load(context.Background(), "")
	if err != nil {
		t.Fatal(err)
	}
	if s.Source != "intégré" {
		t.Errorf("source = %q", s.Source)
	}
	for _, f := range []string{"header", "vehicle", "weapons", "events", "actor", "force_feedback", "turret", "game"} {
		if s.StreamResponse.Fields().ByName(protoName(f)) == nil {
			t.Errorf("champ %s absent de TelemetryStreamResponse", f)
		}
	}
	if s.TriggerRequest.Fields().ByName("hold_ms") == nil {
		t.Error("hold_ms absent de TriggerGameActionRequest")
	}
}

func TestLoadOverrideFallsBackWhenEmpty(t *testing.T) {
	s, err := Load(context.Background(), t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if s.Source != "intégré" {
		t.Errorf("un dossier vide doit garder le schéma intégré, source = %q", s.Source)
	}
}

func TestLoadOverride(t *testing.T) {
	dir := t.TempDir()
	dst := filepath.Join(dir, "sc", "game", "telemetry", "v1")
	if err := os.MkdirAll(dst, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"api.proto", "types.proto"} {
		b, err := embedded.ReadFile("proto/sc/game/telemetry/v1/" + name)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dst, name), b, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	s, err := Load(context.Background(), dir)
	if err != nil {
		t.Fatal(err)
	}
	if s.Source != dir {
		t.Errorf("source = %q, attendu %q", s.Source, dir)
	}
}

func TestLoadOverrideInvalid(t *testing.T) {
	dir := t.TempDir()
	dst := filepath.Join(dir, "sc", "game", "telemetry", "v1")
	if err := os.MkdirAll(dst, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dst, "api.proto"), []byte("pas du protobuf"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := Load(context.Background(), dir); err == nil {
		t.Fatal("un schéma invalide doit renvoyer une erreur")
	}
}
