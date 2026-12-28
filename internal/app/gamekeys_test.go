package app

import (
	"bytes"
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/config"
	"drctouch/internal/game"
	"drctouch/internal/secret"
)

type noGame struct{}

func (noGame) Trigger(context.Context, string, uint32) (game.TriggerResult, error) {
	return game.TriggerResult{Status: "OK"}, nil
}

// Le fichier de touches du jeu est relu quand il change, et seulement alors ; absent ou illisible, la
// touche d'actions.json sert. Rien n'est écrit dans le dossier du jeu.
func TestGameKeysFollowFile(t *testing.T) {
	root := t.TempDir()
	path := config.GameKeysPath(root, "LIVE")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	store, err := config.Open(t.TempDir(), secret.Plain{})
	if err != nil {
		t.Fatal(err)
	}
	if err := store.Update(func(s *config.Settings) { s.StarCitizenDir, s.Channel = root, "LIVE" }); err != nil {
		t.Fatal(err)
	}
	var logs bytes.Buffer
	log := slog.New(slog.NewTextHandler(&logs, nil))
	kb := &recKB{}
	eng, err := actions.NewEngine(map[string]*actions.Button{"crouch": {Keys: "C", GameAction: "crouch"}}, noGame{}, kb, actions.Options{Debounce: time.Nanosecond, Logger: log})
	if err != nil {
		t.Fatal(err)
	}
	a := &App{Config: store, Engine: eng, log: log}
	check := a.gameKeysReader([]string{"crouch"})
	step := func(what, content, want string) {
		t.Helper()
		if content != "" {
			if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
				t.Fatal(err)
			}
		}
		check()
		n := len(kb.events())
		eng.Press(context.Background(), "d", "crouch", nil)
		if got := strings.Join(kb.events()[n:], ","); got != want {
			t.Errorf("%s : %s, attendu %s", what, got, want)
		}
	}
	xml := func(key string) string {
		return `<ActionMaps><ActionProfiles><actionmap name="player"><action name="crouch"><rebind input="` + key + `"/></action></actionmap></ActionProfiles></ActionMaps>`
	}
	step("fichier absent", "", "down C,up C")
	step("touche choisie", xml("kb1_lctrl"), "down LCtrl,up LCtrl")
	n := logs.Len()
	step("rien de neuf", "", "down LCtrl,up LCtrl")
	if logs.Len() != n {
		t.Errorf("fichier inchangé relu : %s", logs.String()[n:])
	}
	step("touche changée", xml("kb1_x"), "down X,up X")
	step("touche inconnue", xml("kb1_touche_inconnue"), "down C,up C")
	step("fichier abîmé", "<ActionMaps><", "down C,up C")
	for _, want := range []string{"crouch=LCtrl", "touche du jeu non reprise", "illisibles"} {
		if !strings.Contains(logs.String(), want) {
			t.Errorf("journal sans %q : %s", want, logs.String())
		}
	}
}
