package main

import (
	"io"
	"log/slog"
	"reflect"
	"testing"

	"drctouch/internal/tray"
)

// testMenu crée un menu sans icône ; quits compte les arrêts demandés.
func testMenu(t *testing.T, args ...string) (m *trayMenu, quits *int) {
	t.Helper()
	quits = new(int)
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	return newTrayMenu(options{dataDir: t.TempDir()}, args, logger, new(slog.LevelVar), func() { *quits++ }), quits
}

// Quitter arrête DRCTouch ; Redémarrer et le mode démo l'arrêtent puis le
// relancent, avec les mêmes options ou avec -fake en plus.
func TestMenuQuitAndRestart(t *testing.T) {
	for _, c := range []struct {
		id      int
		restart bool
		next    []string
	}{
		{tray.CmdQuit, false, []string{"-v"}},
		{tray.CmdRestart, true, []string{"-v"}},
		{tray.CmdDemo, true, []string{"-v", "-fake"}},
	} {
		m, quits := testMenu(t, "-v")
		m.command(c.id)
		if *quits != 1 || m.restart.Load() != c.restart || !reflect.DeepEqual(m.nextArgs(), c.next) {
			t.Errorf("commande %d : %d arrêts, relance %v avec %q", c.id, *quits, m.restart.Load(), m.nextArgs())
		}
	}
}

// Les deux cases du menu : le journal détaillé et la notification du jeu,
// gardée pour le lancement suivant.
func TestMenuCheckboxes(t *testing.T) {
	m, _ := testMenu(t)
	for _, on := range []bool{true, false} {
		m.command(tray.CmdVerbose)
		m.command(tray.CmdNotifyGame)
		if m.verbose() != on || (m.level.Level() == slog.LevelDebug) != on {
			t.Errorf("journal détaillé : %v, attendu %v", m.level.Level(), on)
		}
		if m.notifyGame() != on || loadPrefs(m.o.dataDir).NotifyGame != on {
			t.Errorf("notification du jeu : %v, attendu %v, aussi dans icone.json", m.notifyGame(), on)
		}
	}
}

// Sans icône et avant la fin du démarrage, les commandes et la liaison avec
// le jeu ne font rien planter.
func TestMenuWithoutIcon(t *testing.T) {
	m, quits := testMenu(t)
	for _, id := range []int{tray.CmdAdmin, tray.CmdPair, tray.CmdCopyURL, tray.CmdActionsLog} {
		m.command(id)
	}
	m.onLink("connected")
	m.onLink("no_game")
	if m.link.Load() != "no_game" || *quits != 0 || m.restart.Load() {
		t.Errorf("liaison %v, %d arrêts", m.link.Load(), *quits)
	}
}
