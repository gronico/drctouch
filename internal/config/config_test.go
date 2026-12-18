package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"grotouch/internal/actions"
	"grotouch/internal/secret"
)

func TestOpenWritesDefaults(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir, secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range []string{"config.json", "actions.json", "layout.json"} {
		if _, err := os.Stat(filepath.Join(dir, f)); err != nil {
			t.Errorf("%s non créé", f)
		}
	}
	if s.Settings().HTTPSPort != 8443 {
		t.Error("réglages par défaut attendus")
	}
	if err := s.Update(func(st *Settings) { st.Channel = "PTU" }); err != nil {
		t.Fatal(err)
	}
	s2, _ := Open(dir, secret.Plain{})
	if s2.Settings().Channel != "PTU" {
		t.Error("le réglage doit être enregistré")
	}
}

// Les fichiers par défaut doivent être valides : boutons acceptés par le
// moteur, et chaque bouton cité par une page doit exister.
func TestDefaultFilesAreConsistent(t *testing.T) {
	s, err := Open(t.TempDir(), secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	buttons, err := s.Buttons()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := actions.NewEngine(buttons, nil, nil, actions.Options{}); err != nil {
		t.Fatalf("actions.json refusé : %v", err)
	}
	raw, err := s.Layout()
	if err != nil {
		t.Fatal(err)
	}
	var layout struct {
		Pages []struct {
			ID      string
			Widgets []struct {
				Type   string
				Button string
				Path   string
			}
		}
	}
	if err := json.Unmarshal(raw, &layout); err != nil {
		t.Fatal(err)
	}
	if len(layout.Pages) < 5 {
		t.Fatalf("%d pages", len(layout.Pages))
	}
	for _, p := range layout.Pages {
		for _, w := range p.Widgets {
			if w.Type == "button" && buttons[w.Button] == nil {
				t.Errorf("page %s : bouton %q absent d'actions.json", p.ID, w.Button)
			}
		}
	}
	for id, b := range buttons {
		if strings.HasPrefix(b.Native, "v_self_destruct") && b.Protect != actions.ProtectConfirm {
			t.Errorf("%s : l'autodestruction doit demander une confirmation", id)
		}
		if b.Native == "v_eject" && b.Protect == actions.ProtectNone {
			t.Errorf("%s : l'éjection doit être protégée", id)
		}
	}
}

func TestPassphraseManualThenProfile(t *testing.T) {
	dir := t.TempDir()
	s, _ := Open(dir, secret.Plain{})
	root := t.TempDir()
	prof := ProfilePath(root, "PTU")
	os.MkdirAll(filepath.Dir(prof), 0o755)
	os.WriteFile(prof, []byte(`<Attributes Version="1"><Attr name="Foo" value="1"/><Attr name="GameTelemetryPassphrase" value="pilot-vanguard-missile"/></Attributes>`), 0o644)
	s.Update(func(st *Settings) { st.StarCitizenDir = root; st.Channel = "PTU" })

	if p, src := s.Passphrase(); p != "pilot-vanguard-missile" || !strings.Contains(src, "PTU") {
		t.Fatalf("détection : %q (%s)", p, src)
	}
	s.SetPassphrase("ma-phrase")
	if p, src := s.Passphrase(); p != "ma-phrase" || src != "saisie" {
		t.Fatalf("saisie : %q (%s)", p, src)
	}
	b, _ := os.ReadFile(filepath.Join(dir, "config.json"))
	if strings.Contains(string(b), "\"ma-phrase\"") {
		t.Error("la phrase ne doit pas apparaître telle quelle dans config.json")
	}
}

func TestEnsureUserCfg(t *testing.T) {
	root := t.TempDir()
	os.MkdirAll(filepath.Join(root, "LIVE"), 0o755)
	p := filepath.Join(root, "LIVE", "USER.cfg")
	os.WriteFile(p, []byte("r_displayInfo = 0\nserver.game.telemetry.enabled = 1"), 0o644)
	added, err := EnsureUserCfg(root, "LIVE")
	if err != nil {
		t.Fatal(err)
	}
	if len(added) != 1 || !strings.Contains(added[0], "trigger.actions") {
		t.Fatalf("ajouts = %v", added)
	}
	b, _ := os.ReadFile(p)
	if !strings.Contains(string(b), "r_displayInfo = 0") || !strings.Contains(string(b), "trigger.actions.enabled = 1") {
		t.Errorf("USER.cfg = %q", b)
	}
	if _, err := os.Stat(p + ".grotouch-sauvegarde"); err != nil {
		t.Error("sauvegarde attendue")
	}
	if again, _ := EnsureUserCfg(root, "LIVE"); len(again) != 0 {
		t.Error("rien à ajouter la deuxième fois")
	}
}
