package app

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"drctouch/internal/config"
)

// Star Citizen 5.0 est passé en LIVE. De bout en bout : un joueur qui avait
// réglé DRCTouch sur le PTU pour tester la 5.0 démarre la nouvelle version ;
// config.json repasse sur LIVE, le statut affiche LIVE, la phrase secrète est
// lue dans le profil LIVE (pas dans l'ancien profil PTU) et USER.cfg est
// écrit dans LIVE.
func TestPointsToLiveAfterPTU(t *testing.T) {
	dir, root := t.TempDir(), t.TempDir()
	for c, phrase := range map[string]string{"LIVE": "phrase-live", "PTU": "phrase-ptu"} {
		prof := config.ProfilePath(root, c)
		if err := os.MkdirAll(filepath.Dir(prof), 0o755); err != nil {
			t.Fatal(err)
		}
		os.WriteFile(prof, []byte(`<Attributes><Attr name="GameTelemetryPassphrase" value="`+phrase+`"/></Attributes>`), 0o644)
	}
	old, _ := json.Marshal(map[string]any{
		"game_address": "127.0.0.1:2942", "channel": "PTU", "star_citizen_dir": root,
		"https_port": 8443, "setup_port": 8080, "interval_ms": 100, "require_foreground": true,
	})
	if err := os.WriteFile(filepath.Join(dir, "config.json"), old, 0o600); err != nil {
		t.Fatal(err)
	}

	h := startIn(t, dir)
	if st := h.app.Config.Settings(); st.Channel != "LIVE" || st.Version != config.ConfigVersion {
		t.Fatalf("réglages après démarrage : canal %s, version %d", st.Channel, st.Version)
	}
	if c := channelShown(h.app.Config); c != "LIVE" {
		t.Fatalf("canal affiché : %s", c)
	}
	if p, src := h.app.Config.Passphrase(); p != "phrase-live" || src != "profil LIVE" {
		t.Fatalf("phrase : %q (%s)", p, src)
	}
	if _, err := h.app.fixUserCfg(); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(config.UserCfgPath(root, "LIVE")); err != nil {
		t.Fatal("USER.cfg doit être écrit dans LIVE")
	}
	if _, err := os.Stat(config.UserCfgPath(root, "PTU")); err == nil {
		t.Fatal("USER.cfg ne doit pas être écrit dans PTU")
	}
}
