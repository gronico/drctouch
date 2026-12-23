package main

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"

	"drctouch/internal/app"
	"drctouch/internal/autostart"
	"drctouch/internal/logbuf"
	"drctouch/internal/tray"
	"drctouch/internal/update"
)

// trayMenu relie le menu de l'icône (internal/tray) au serveur : l'état
// affiché et l'effet de chaque commande. Sans icône (-no-tray, autres
// systèmes), tray() renvoie nil, que les méthodes de tray.Tray acceptent.
type trayMenu struct {
	o       options
	args    []string // options de ce lancement
	logger  *slog.Logger
	level   *slog.LevelVar
	quit    context.CancelFunc
	icon    atomic.Pointer[tray.Tray]
	running atomic.Pointer[app.App] // nil tant que DRCTouch démarre
	link    atomic.Value            // string : état de la liaison avec le jeu
	restart atomic.Bool             // relancer DRCTouch une fois arrêté
	next    atomic.Value            // []string : options du DRCTouch relancé

	prefsMu sync.Mutex
	prefs   prefs
}

func newTrayMenu(o options, args []string, logger *slog.Logger, level *slog.LevelVar, quit context.CancelFunc) *trayMenu {
	m := &trayMenu{o: o, args: args, logger: logger, level: level, quit: quit, prefs: loadPrefs(o.dataDir)}
	m.link.Store("")
	m.next.Store(args)
	return m
}

// start affiche l'icône ; en cas d'échec, DRCTouch continue sans elle.
func (m *trayMenu) start(logs *logbuf.Buffer) {
	ic, err := tray.Start(tray.Options{
		Tooltip:   tray.StatusLine(app.Version, ""),
		Logs:      logs,
		State:     m.state,
		OnCommand: m.command,
	})
	switch {
	case err == nil:
		m.icon.Store(ic)
	case !errors.Is(err, tray.ErrUnsupported):
		m.logger.Warn("icône de notification indisponible", "erreur", err)
	}
}

func (m *trayMenu) tray() *tray.Tray   { return m.icon.Load() }
func (m *trayMenu) nextArgs() []string { return m.next.Load().([]string) }
func (m *trayMenu) verbose() bool      { return m.level.Level() <= slog.LevelDebug }

func (m *trayMenu) notifyGame() bool {
	m.prefsMu.Lock()
	defer m.prefsMu.Unlock()
	return m.prefs.NotifyGame
}

// state donne l'état affiché par le menu, relu à chaque ouverture.
func (m *trayMenu) state() tray.State {
	on, err := autostart.Enabled()
	st := tray.State{Version: app.Version, Link: m.link.Load().(string), Autostart: on, AutostartOK: err == nil,
		NotifyGame: m.notifyGame(), Verbose: m.verbose(), Fake: m.o.fake}
	if a := m.running.Load(); a != nil {
		st.Devices = a.ConnectedDevices()
	}
	return st
}

// onLink suit la liaison avec le jeu : survol de l'icône et notification.
func (m *trayMenu) onLink(l string) {
	prev := m.link.Swap(l).(string)
	if msg := linkNotice(prev, l); msg != "" && m.notifyGame() {
		m.tray().Notify("Star Citizen", msg)
	}
	m.tray().SetTooltip(tray.StatusLine(app.Version, l))
}

// ready retient le serveur lancé, que les commandes du menu attendent.
func (m *trayMenu) ready(a *app.App) {
	m.running.Store(a)
	m.link.Store(a.Link())
	m.tray().SetTooltip(tray.StatusLine(app.Version, a.Link()))
	m.tray().Notify("DRCTouch est lancé", "Clic droit sur l'icône du blason : Admin, Logs, Quitter…")
}

// command exécute une commande du menu.
func (m *trayMenu) command(id int) {
	switch id {
	case tray.CmdQuit:
		m.logger.Info("arrêt demandé depuis l'icône de notification")
		m.quit()
	case tray.CmdRestart:
		m.restartWith(m.args)
	case tray.CmdDemo:
		m.restartWith(demoArgs(m.args, !m.o.fake))
	case tray.CmdNotifyGame:
		m.toggleNotifyGame()
	case tray.CmdVerbose:
		m.toggleVerbose()
	case tray.CmdActionsLog:
		m.openActionsLog()
	case tray.CmdUpdate:
		checkUpdate(m.logger, m.tray())
	case tray.CmdDataDir:
		openFolder(m.o.dataDir)
	case tray.CmdAutostart:
		toggleAutostart(m.logger, m.tray())
	default:
		m.serverCommand(id)
	}
}

// serverCommand exécute les commandes qui ont besoin du serveur lancé.
func (m *trayMenu) serverCommand(id int) {
	a := m.running.Load()
	switch {
	case a == nil:
		m.tray().Notify("DRCTouch", "DRCTouch démarre encore : réessaie dans un instant.")
	case id == tray.CmdCopyURL:
		m.copyURL(a.TabletURL())
	default:
		if u := commandURL(id, a); u != "" {
			openBrowser(u)
		}
	}
}

// restartWith arrête DRCTouch, que run relance ensuite avec ces options.
func (m *trayMenu) restartWith(args []string) {
	m.next.Store(args)
	m.logger.Info("redémarrage demandé depuis l'icône de notification", "options", args)
	m.restart.Store(true)
	m.quit()
}

func (m *trayMenu) toggleNotifyGame() {
	m.prefsMu.Lock()
	m.prefs.NotifyGame = !m.prefs.NotifyGame
	err := savePrefs(m.o.dataDir, m.prefs)
	m.prefsMu.Unlock()
	if err != nil {
		m.logger.Error("réglage de l'icône non enregistré", "erreur", err)
	}
}

func (m *trayMenu) toggleVerbose() {
	if m.verbose() {
		m.level.Set(slog.LevelInfo)
	} else {
		m.level.Set(slog.LevelDebug)
	}
	m.logger.Info("journal détaillé", "actif", m.verbose())
}

func (m *trayMenu) openActionsLog() {
	p := filepath.Join(m.o.dataDir, "journal-actions.jsonl")
	if _, err := os.Stat(p); err != nil {
		m.tray().Notify("DRCTouch", "Aucune action déclenchée pour l'instant.")
		return
	}
	openFile(p)
}

func (m *trayMenu) copyURL(u string) {
	if err := m.tray().CopyText(u); err != nil {
		m.tray().Notify("DRCTouch", "Copie impossible : "+err.Error())
		return
	}
	m.tray().Notify("Adresse copiée", u)
}

// commandURL renvoie l'adresse ouverte par une commande du menu.
func commandURL(id int, a *app.App) string {
	switch id {
	case tray.CmdAdmin:
		return a.AdminURL()
	case tray.CmdPair:
		return a.AdminURL() + "&pair=1"
	case tray.CmdDeck:
		return a.LocalURL(true, "/")
	case tray.CmdSetup:
		return a.LocalURL(false, "/")
	case tray.CmdHelp:
		return a.LocalURL(false, "/docs/")
	}
	return ""
}

// toggleAutostart inverse la case « Démarrer avec Windows ».
func toggleAutostart(logger *slog.Logger, ic *tray.Tray) {
	on, err := autostart.Enabled()
	exe, exeErr := os.Executable()
	if err == nil {
		err = exeErr
	}
	if err == nil {
		err = autostart.Set(!on, exe)
	}
	if err != nil {
		logger.Error("réglage du lancement avec Windows impossible", "erreur", err)
		ic.Notify("DRCTouch", "Lancement avec Windows : "+err.Error())
		return
	}
	logger.Info("lancement avec Windows", "actif", !on, "exe", exe)
}

// demoArgs renvoie les options du DRCTouch relancé, avec ou sans le faux jeu
// (« Redémarrer en mode démo » et retour).
func demoArgs(args []string, fake bool) []string {
	var out []string
	for _, a := range args {
		if name := strings.TrimLeft(strings.SplitN(a, "=", 2)[0], "-"); name == "fake" {
			continue
		}
		out = append(out, a)
	}
	if fake {
		out = append(out, "-fake")
	}
	return out
}

// linkNotice renvoie la notification d'un changement de liaison avec le jeu
// (case « Prévenir quand le jeu se déconnecte ») : seulement quand il passe
// de connecté à non connecté, pas à chaque essai de reconnexion.
func linkNotice(prev, now string) string {
	if prev == "connected" && now != "connected" {
		return "Jeu déconnecté"
	}
	return ""
}

// checkUpdate cherche une version plus récente sur GitHub et ouvre sa page.
func checkUpdate(logger *slog.Logger, ic *tray.Tray) {
	r, err := update.Latest(context.Background(), update.LatestURL)
	switch {
	case err != nil:
		logger.Warn("recherche de mise à jour impossible", "erreur", err)
		ic.Notify("Mise à jour", "Vérification impossible : "+err.Error())
	case update.Newer(app.Version, r.Tag):
		logger.Info("mise à jour disponible", "version", r.Tag, "page", r.Page)
		ic.Notify("Mise à jour disponible", "DRCTouch "+r.Tag+" : la page de la release s'ouvre dans le navigateur.")
		openBrowser(r.Page)
	default:
		ic.Notify("Mise à jour", "DRCTouch est à jour ("+app.Version+").")
	}
}
