// DRCTouch : serveur à lancer sur le PC de jeu. Il relaie la télémétrie de
// Star Citizen vers une page web (tablette, téléphone, autre PC) et
// transforme les appuis de boutons en actions dans le jeu.
//
// Sous Windows, DRCTouch.exe n'a pas de console : il se met dans la zone de
// notification (internal/tray), avec un menu (Admin, Logs, Ouvrir, Système,
// Quitter) et une fenêtre de journal en direct (internal/logbuf).
package main

import (
	"bytes"
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime/debug"
	"strings"
	"sync"
	"sync/atomic"

	"drctouch/internal/app"
	"drctouch/internal/autostart"
	"drctouch/internal/config"
	"drctouch/internal/logbuf"
	"drctouch/internal/tray"
	"drctouch/internal/update"
)

func main() { os.Exit(run(os.Args[1:])) }

// options de la ligne de commande.
type options struct {
	dataDir, httpsAddr, setupAddr string
	fake, noBrowser, noTray       bool
	verbose, version, checkDeck   bool
}

func parseFlags(args []string, out io.Writer) (options, error) {
	var o options
	fs := flag.NewFlagSet("DRCTouch", flag.ContinueOnError)
	fs.SetOutput(out)
	fs.StringVar(&o.dataDir, "data", "", "dossier de configuration (par défaut %APPDATA%\\DRCTouch)")
	fs.BoolVar(&o.fake, "fake", false, "démarrer un faux jeu intégré, pour essayer sans Star Citizen")
	fs.BoolVar(&o.noBrowser, "no-browser", false, "ne jamais ouvrir l'administration au démarrage")
	fs.BoolVar(&o.noTray, "no-tray", false, "pas d'icône dans la zone de notification (tests)")
	fs.BoolVar(&o.verbose, "v", false, "journal détaillé")
	fs.StringVar(&o.httpsAddr, "https", "", "adresse d'écoute HTTPS, par exemple :8443 (par défaut : config.json)")
	fs.StringVar(&o.setupAddr, "setup", "", "adresse d'écoute de la page d'installation, par exemple :8080 (par défaut : config.json)")
	fs.BoolVar(&o.version, "version", false, "afficher la version")
	fs.BoolVar(&o.checkDeck, "check-deck", false, "contrôler deck.json du dossier de données, sans le modifier, puis quitter (code 3 : ne sera pas mis à jour)")
	return o, fs.Parse(args)
}

// wantsConsole dit si les options demandent d'écrire un résultat (version,
// aide, contrôle du deck) : seulement alors DRCTouch se rattache à la
// console du terminal. Pas pour un lancement normal : fermer ce terminal
// arrêterait DRCTouch.
func wantsConsole(args []string) bool {
	for _, a := range args {
		switch strings.TrimLeft(strings.SplitN(a, "=", 2)[0], "-") {
		case "version", "check-deck", "h", "help":
			return true
		}
	}
	return false
}

// openAdminAtStart dit si l'administration s'ouvre dans le navigateur au
// démarrage : jamais avec -no-browser ; avec l'icône de notification,
// seulement au tout premier lancement (pas encore de clé d'administration) ;
// sans icône (autres systèmes, -no-tray), à chaque lancement comme avant.
func openAdminAtStart(noBrowser, trayOK, firstRun bool) bool {
	return !noBrowser && (!trayOK || firstRun)
}

// fanOut écrit dans chaque sortie en ignorant leurs erreurs (sortie d'erreur
// absente au double-clic, disque plein…) : une sortie en panne ne doit pas
// priver les autres du journal, contrairement à io.MultiWriter.
type fanOut []io.Writer

func (f fanOut) Write(p []byte) (int, error) {
	for _, w := range f {
		_, _ = w.Write(p)
	}
	return len(p), nil
}

func run(args []string) int {
	console := false
	if wantsConsole(args) {
		console = attachConsole()
	}
	var usage bytes.Buffer
	o, err := parseFlags(args, &usage)
	if err != nil {
		if console || attachConsole() {
			os.Stderr.Write(usage.Bytes())
		} else {
			fatalBox("DRCTouch : option inconnue", usage.String())
		}
		if errors.Is(err, flag.ErrHelp) {
			return 0
		}
		return 2
	}
	if o.version {
		fmt.Println("DRCTouch", app.Version)
		return 0
	}
	if o.checkDeck {
		return runCheckDeck(o.dataDir)
	}
	if o.dataDir == "" {
		d, err := config.DefaultDir()
		if err != nil {
			fatalBox("DRCTouch n'a pas pu démarrer", err.Error())
			return 1
		}
		o.dataDir = d
	}
	if err := os.MkdirAll(o.dataDir, 0o700); err != nil {
		fatalBox("DRCTouch n'a pas pu démarrer", err.Error())
		return 1
	}

	// DRCTouch tourne déjà (double-clic sur l'exe) : on rouvre son administration.
	if u := app.RunningAdminURL(o.dataDir); u != "" && !o.fake {
		fmt.Println("DRCTouch tourne déjà. Administration :", u)
		if !o.noBrowser {
			openBrowser(u)
		}
		return 0
	}

	// Niveau modifiable en marche : case « Journal détaillé » du menu.
	var level slog.LevelVar
	if o.verbose {
		level.Set(slog.LevelDebug)
	}
	logs := logbuf.New(logbuf.DefaultLines)
	out := fanOut{logs}
	if stderrUsable() {
		out = append(out, os.Stderr)
	}
	logPath := filepath.Join(o.dataDir, "drctouch.log")
	if f, err := os.OpenFile(logPath, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		defer f.Close()
		out = append(out, f)
		// Sans console, un plantage de Go ne s'écrirait nulle part : sa cause et
		// sa pile vont à la fin de drctouch.log.
		crashToLog(f)
	}
	logger := slog.New(slog.NewTextHandler(out, &slog.HandlerOptions{Level: &level}))
	slog.SetDefault(logger)

	// Premier lancement : pas encore de clé d'administration (créée par app.Run).
	_, keyErr := os.Stat(filepath.Join(o.dataDir, "admin.key"))
	firstRun := errors.Is(keyErr, os.ErrNotExist)

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	ctx, stop := signal.NotifyContext(ctx, os.Interrupt)
	defer stop()

	var (
		running atomic.Pointer[app.App]
		link    atomic.Value // string : état de la liaison avec le jeu
		restart atomic.Bool
		args2   atomic.Value // []string : options du DRCTouch relancé
		pr      = loadPrefs(o.dataDir)
		prMu    sync.Mutex
		icon    atomic.Pointer[tray.Tray]
	)
	link.Store("")
	args2.Store(args)
	notifyGame := func() bool { prMu.Lock(); defer prMu.Unlock(); return pr.NotifyGame }
	if !o.noTray {
		ic, err := tray.Start(tray.Options{
			Tooltip: tray.StatusLine(app.Version, ""),
			Logs:    logs,
			State: func() tray.State {
				on, err := autostart.Enabled()
				st := tray.State{Version: app.Version, Link: link.Load().(string), Autostart: on, AutostartOK: err == nil,
					NotifyGame: notifyGame(), Verbose: level.Level() <= slog.LevelDebug, Fake: o.fake}
				if a := running.Load(); a != nil {
					st.Devices = a.ConnectedDevices()
				}
				return st
			},
			OnCommand: func(id int) {
				ic := icon.Load()
				switch id {
				case tray.CmdQuit:
					logger.Info("arrêt demandé depuis l'icône de notification")
					cancel()
				case tray.CmdRestart, tray.CmdDemo:
					if id == tray.CmdDemo {
						args2.Store(demoArgs(args, !o.fake))
					}
					logger.Info("redémarrage demandé depuis l'icône de notification", "options", args2.Load())
					restart.Store(true)
					cancel()
				case tray.CmdNotifyGame:
					prMu.Lock()
					pr.NotifyGame = !pr.NotifyGame
					err := savePrefs(o.dataDir, pr)
					prMu.Unlock()
					if err != nil {
						logger.Error("réglage de l'icône non enregistré", "erreur", err)
					}
				case tray.CmdVerbose:
					if level.Level() <= slog.LevelDebug {
						level.Set(slog.LevelInfo)
					} else {
						level.Set(slog.LevelDebug)
					}
					logger.Info("journal détaillé", "actif", level.Level() <= slog.LevelDebug)
				case tray.CmdActionsLog:
					p := filepath.Join(o.dataDir, "journal-actions.jsonl")
					if _, err := os.Stat(p); err != nil {
						ic.Notify("DRCTouch", "Aucune action déclenchée pour l'instant.")
					} else {
						openFile(p)
					}
				case tray.CmdUpdate:
					checkUpdate(logger, ic)
				case tray.CmdDataDir:
					openFolder(o.dataDir)
				case tray.CmdAutostart:
					toggleAutostart(logger, ic)
				default:
					a := running.Load()
					switch {
					case a == nil:
					case id == tray.CmdCopyURL:
						u := a.TabletURL()
						if err := ic.CopyText(u); err != nil {
							ic.Notify("DRCTouch", "Copie impossible : "+err.Error())
						} else {
							ic.Notify("Adresse copiée", u)
						}
						return
					}
					if a == nil {
						if ic != nil {
							ic.Notify("DRCTouch", "DRCTouch démarre encore : réessaie dans un instant.")
						}
					} else if u := commandURL(id, a); u != "" {
						openBrowser(u)
					}
				}
			},
		})
		switch {
		case err == nil:
			icon.Store(ic)
			defer ic.Close()
		case !errors.Is(err, tray.ErrUnsupported):
			logger.Warn("icône de notification indisponible", "erreur", err)
		}
	}
	ic := icon.Load()

	err = app.Run(ctx, app.Options{
		DataDir:   o.dataDir,
		Fake:      o.fake,
		Logger:    logger,
		HTTPSAddr: o.httpsAddr,
		SetupAddr: o.setupAddr,
		OnLink: func(l string) {
			prev := link.Swap(l).(string)
			if msg := linkNotice(prev, l); msg != "" && ic != nil && notifyGame() {
				ic.Notify("Star Citizen", msg)
			}
			if ic != nil {
				ic.SetTooltip(tray.StatusLine(app.Version, l))
			}
		},
		Ready: func(a *app.App) {
			running.Store(a)
			link.Store(a.Link())
			fmt.Println()
			fmt.Println("DRCTouch est lancé. Administration :", a.AdminURL())
			if ic != nil {
				ic.SetTooltip(tray.StatusLine(app.Version, a.Link()))
				ic.Notify("DRCTouch est lancé", "Clic droit sur l'icône du blason : Admin, Logs, Quitter…")
			} else {
				fmt.Println("Ctrl+C pour arrêter.")
			}
			if openAdminAtStart(o.noBrowser, ic != nil, firstRun) {
				openBrowser(a.AdminURL())
			}
		},
	})
	if err != nil {
		logger.Error("arrêt sur erreur", "erreur", err)
		fatalBox("DRCTouch n'a pas pu démarrer", fmt.Sprintf("%v\n\nJournal : %s", err, logPath))
		return 1
	}
	if restart.Load() {
		if ic != nil {
			ic.Close() // l'icône du nouveau DRCTouch la remplace
		}
		if err := relaunch(args2.Load().([]string)); err != nil {
			logger.Error("redémarrage impossible", "erreur", err)
			fatalBox("DRCTouch n'a pas pu redémarrer", err.Error())
			return 1
		}
	}
	return 0
}

// commandURL renvoie l'adresse ouverte par une commande du menu.
func commandURL(id int, a *app.App) string {
	switch id {
	case tray.CmdAdmin:
		return a.AdminURL()
	case tray.CmdPair:
		return a.AdminURL() + "&pair=control"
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
		if ic != nil {
			ic.Notify("DRCTouch", "Lancement avec Windows : "+err.Error())
		}
		return
	}
	logger.Info("lancement avec Windows", "actif", !on, "exe", exe)
}

// relaunch démarre un nouveau DRCTouch avec les mêmes options, une fois les
// ports libérés par celui-ci (app.Run est terminé).
func relaunch(args []string) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	cmd := exec.Command(exe, args...)
	cmd.Dir = filepath.Dir(exe)
	return cmd.Start()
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

// crashToLog envoie le message et la pile d'un plantage de Go (panique non
// rattrapée, erreur fatale) dans le journal : sans console, ils seraient perdus.
func crashToLog(f *os.File) { _ = debug.SetCrashOutput(f, debug.CrashOptions{}) }
