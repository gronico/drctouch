package app

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/config"
	"drctouch/internal/game"
	"drctouch/internal/state"
)

const (
	journalFile     = "journal-actions.jsonl"
	gameActionsFile = "actions-du-jeu.json"
)

// refreshActions lit la liste des actions du jeu à chaque connexion, et la
// garde sur le disque pour le démarrage suivant (debugActions).
func (a *App) refreshActions(ctx context.Context) {
	acts, err := a.Game.ListActions(ctx)
	if err != nil {
		a.log.Warn("liste des actions du jeu indisponible", "erreur", err)
		a.Engine.SetGameActions(true, nil)
		return
	}
	a.mu.Lock()
	a.gameActions = acts
	a.mu.Unlock()
	a.Engine.SetGameActions(true, acts)
	a.log.Info("actions natives disponibles", "nombre", len(acts))
	b, _ := json.MarshalIndent(map[string]any{"date": time.Now(), "actions": acts}, "", "  ")
	_ = os.WriteFile(filepath.Join(a.Config.Dir, gameActionsFile), b, 0o644)
}

// debugActions renvoie les actions natives connues sans le jeu : la liste
// officielle de CIG, plus celles de la dernière liste reçue du jeu
// (actions-du-jeu.json) qui n'y figurent pas. Un patch qui ajoute des
// actions les fait donc apparaître dans la page Diagnostic au démarrage suivant.
func debugActions(dir string) []actions.NativeAction {
	var out []actions.NativeAction
	seen := map[string]bool{}
	add := func(name, cat string, hold bool) {
		if name == "" || seen[name] {
			return
		}
		seen[name] = true
		out = append(out, actions.NativeAction{Name: name, Category: cat, Holdable: hold})
	}
	for _, o := range config.OfficialActions() {
		add(o.Name, o.Category, o.Holdable)
	}
	if b, err := os.ReadFile(filepath.Join(dir, gameActionsFile)); err == nil {
		var f struct {
			Actions []game.Action `json:"actions"`
		}
		if json.Unmarshal(b, &f) == nil {
			for _, x := range f.Actions {
				add(x.Name, x.Category, x.Holdable)
			}
		}
	}
	return out
}

// debugHello est la partie « debug » du message hello : tout ce que l'onglet
// Debug affiche en plus de l'état (chemins du schéma, actions natives et
// celles que le jeu propose en ce moment, automatismes).
func (a *App) debugHello(acts []actions.NativeAction, paths []state.PathInfo) map[string]any {
	a.mu.Lock()
	live := make([]game.Action, len(a.gameActions))
	copy(live, a.gameActions)
	a.mu.Unlock()
	type act struct {
		actions.NativeAction
		Button string `json:"button"`
	}
	list := make([]act, len(acts))
	for i, x := range acts {
		list[i] = act{x, actions.DebugButtonID(x.Name)}
	}
	return map[string]any{
		"telemetry":    paths,
		"actions":      list,
		"game_actions": live,
		"modes":        []string{"keepalive", "autoping"},
	}
}

// journal est le journal des actions : une ligne JSON par action déclenchée.
type journal struct {
	mu sync.Mutex
	f  *os.File // nil si le fichier n'a pas pu être ouvert
}

// openJournal ouvre le journal, à la suite. Un fichier impossible à ouvrir
// n'empêche pas DRCTouch de marcher : rien n'est alors gardé.
func openJournal(path string) *journal {
	f, _ := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	return &journal{f: f}
}

func (j *journal) add(device, button string, r actions.Result) {
	b, _ := json.Marshal(map[string]any{"t": time.Now().Format(time.RFC3339Nano), "device": device, "button": button, "status": r.Status, "via": r.Via, "message": r.Message})
	j.mu.Lock()
	defer j.mu.Unlock()
	if j.f != nil {
		j.f.Write(append(b, '\n'))
	}
}

func (j *journal) close() {
	j.mu.Lock()
	defer j.mu.Unlock()
	if j.f != nil {
		j.f.Close()
		j.f = nil
	}
}
