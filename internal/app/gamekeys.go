package app

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"slices"
	"strings"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/config"
)

// gameKeysEvery : délai entre deux coups d'œil à la date du fichier de touches du jeu.
const gameKeysEvery = 10 * time.Second

// startGameKeys suit les touches choisies par le joueur dans le jeu, pour les boutons qui nomment leur
// action (game_action). Le faux jeu n'a pas de touches : rien n'est lu.
func (a *App) startGameKeys(ctx context.Context, buttons map[string]*actions.Button) {
	var names []string
	for _, b := range buttons {
		if b.GameAction != "" && !slices.Contains(names, b.GameAction) {
			names = append(names, b.GameAction)
		}
	}
	if a.opt.Fake || len(names) == 0 {
		return
	}
	slices.Sort(names)
	ctx, cancel := context.WithCancel(ctx)
	a.onStop(cancel)
	check := a.gameKeysReader(names)
	check()
	go func() {
		t := time.NewTicker(gameKeysEvery)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
				check()
			}
		}
	}()
}

// gameKeysReader rend une fonction qui relit le fichier s'il a changé, ou si le canal du jeu a changé.
// Fichier absent ou illisible : les touches d'actions.json servent, et le journal le dit une fois.
func (a *App) gameKeysReader(names []string) func() {
	type version struct {
		path string
		mod  time.Time
		size int64
	}
	seen, first := version{}, true
	return func() {
		root, channel := a.Config.Install()
		now := version{}
		if root != "" {
			now.path = config.GameKeysPath(root, channel)
			if fi, err := os.Stat(now.path); err == nil {
				now.mod, now.size = fi.ModTime(), fi.Size()
			}
		}
		if now == seen && !first {
			return
		}
		seen, first = now, false
		if now.path == "" {
			a.Engine.SetGameKeys(nil)
			return
		}
		keys, notes, err := config.ReadGameKeys(now.path, names)
		a.Engine.SetGameKeys(keys)
		if errors.Is(err, fs.ErrNotExist) {
			a.log.Info("aucune touche changée dans le jeu, touches d'actions.json utilisées", "canal", channel)
			return
		}
		if err != nil {
			a.log.Warn("touches du jeu illisibles, touches d'actions.json utilisées", "erreur", err)
			return
		}
		for _, n := range notes {
			a.log.Warn("touche du jeu non reprise, touche d'actions.json utilisée", "action", n)
		}
		var list []string
		for _, n := range names {
			k, ok := keys[n]
			if !ok {
				continue
			}
			var parts []string
			for _, x := range k.Keys {
				parts = append(parts, x.Name)
			}
			txt := n + "=" + strings.Join(parts, "+")
			if k.Hold {
				txt += " (à maintenir)"
			}
			list = append(list, txt)
		}
		a.log.Info("touches choisies dans le jeu", "canal", channel, "touches", strings.Join(list, ", "))
	}
}
