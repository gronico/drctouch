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

	"drctouch/internal/app"
	"drctouch/internal/config"
	"drctouch/internal/logbuf"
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
	if err := prepareDataDir(&o); err != nil {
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
	logPath := filepath.Join(o.dataDir, "drctouch.log")
	logger, closeLog := openLog(logPath, logs, &level)
	defer closeLog()
	slog.SetDefault(logger)

	// Premier lancement : pas encore de clé d'administration (créée par app.Run).
	_, keyErr := os.Stat(filepath.Join(o.dataDir, "admin.key"))
	firstRun := errors.Is(keyErr, os.ErrNotExist)

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	ctx, stop := signal.NotifyContext(ctx, os.Interrupt)
	defer stop()

	menu := newTrayMenu(o, args, logger, &level, cancel)
	if !o.noTray {
		menu.start(logs)
		defer menu.tray().Close()
	}

	err = app.Run(ctx, app.Options{
		DataDir:   o.dataDir,
		Fake:      o.fake,
		Logger:    logger,
		HTTPSAddr: o.httpsAddr,
		SetupAddr: o.setupAddr,
		OnLink:    menu.onLink,
		Ready: func(a *app.App) {
			menu.ready(a)
			fmt.Println()
			fmt.Println("DRCTouch est lancé. Administration :", a.AdminURL())
			hasIcon := menu.tray() != nil
			if !hasIcon {
				fmt.Println("Ctrl+C pour arrêter.")
			}
			if openAdminAtStart(o.noBrowser, hasIcon, firstRun) {
				openBrowser(a.AdminURL())
			}
		},
	})
	if err != nil {
		logger.Error("arrêt sur erreur", "erreur", err)
		fatalBox("DRCTouch n'a pas pu démarrer", fmt.Sprintf("%v\n\nJournal : %s", err, logPath))
		return 1
	}
	if menu.restart.Load() {
		menu.tray().Close() // l'icône du nouveau DRCTouch la remplace
		if err := relaunch(menu.nextArgs()); err != nil {
			logger.Error("redémarrage impossible", "erreur", err)
			fatalBox("DRCTouch n'a pas pu redémarrer", err.Error())
			return 1
		}
	}
	return 0
}

// prepareDataDir choisit le dossier de données (celui par défaut sans -data)
// et le crée.
func prepareDataDir(o *options) error {
	if o.dataDir == "" {
		d, err := config.DefaultDir()
		if err != nil {
			return err
		}
		o.dataDir = d
	}
	return os.MkdirAll(o.dataDir, 0o700)
}

// openLog ouvre le journal : la fenêtre « Logs » (logs), la sortie d'erreur
// si elle existe, et le fichier path s'il peut s'écrire. La fonction rendue
// ferme le fichier.
func openLog(path string, logs *logbuf.Buffer, level slog.Leveler) (*slog.Logger, func()) {
	out := fanOut{logs}
	if stderrUsable() {
		out = append(out, os.Stderr)
	}
	closeLog := func() {}
	if f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		closeLog = func() { f.Close() }
		out = append(out, f)
		// Sans console, un plantage de Go ne s'écrirait nulle part : sa cause et
		// sa pile vont à la fin de drctouch.log.
		crashToLog(f)
	}
	return slog.New(slog.NewTextHandler(out, &slog.HandlerOptions{Level: level})), closeLog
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

// crashToLog envoie le message et la pile d'un plantage de Go (panique non
// rattrapée, erreur fatale) dans le journal : sans console, ils seraient perdus.
func crashToLog(f *os.File) { _ = debug.SetCrashOutput(f, debug.CrashOptions{}) }
