// GroTouch : serveur à lancer sur le PC de jeu. Il relaie la télémétrie de
// Star Citizen vers une page web (tablette, téléphone, autre PC) et
// transforme les appuis de boutons en actions dans le jeu.
package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"

	"grotouch/internal/app"
	"grotouch/internal/config"
)

func main() {
	dataDir := flag.String("data", "", "dossier de configuration (par défaut %APPDATA%\\GroTouch)")
	fake := flag.Bool("fake", false, "démarrer un faux jeu intégré, pour essayer sans Star Citizen")
	noBrowser := flag.Bool("no-browser", false, "ne pas ouvrir l'administration au démarrage")
	verbose := flag.Bool("v", false, "journal détaillé")
	httpsAddr := flag.String("https", "", "adresse d'écoute HTTPS, par exemple :8443 (par défaut : config.json)")
	setupAddr := flag.String("setup", "", "adresse d'écoute de la page d'installation, par exemple :8080 (par défaut : config.json)")
	version := flag.Bool("version", false, "afficher la version")
	flag.Parse()
	if *version {
		fmt.Println("GroTouch", app.Version)
		return
	}
	if *dataDir == "" {
		d, err := config.DefaultDir()
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		*dataDir = d
	}
	if err := os.MkdirAll(*dataDir, 0o700); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}

	// GroTouch tourne déjà (double-clic sur l'exe) : on rouvre son administration.
	if u := app.RunningAdminURL(*dataDir); u != "" && !*fake {
		fmt.Println("GroTouch tourne déjà. Administration :", u)
		if !*noBrowser {
			openBrowser(u)
		}
		return
	}

	level := slog.LevelInfo
	if *verbose {
		level = slog.LevelDebug
	}
	var out io.Writer = os.Stderr
	if f, err := os.OpenFile(filepath.Join(*dataDir, "grotouch.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		defer f.Close()
		out = io.MultiWriter(os.Stderr, f)
	}
	logger := slog.New(slog.NewTextHandler(out, &slog.HandlerOptions{Level: level}))
	slog.SetDefault(logger)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	err := app.Run(ctx, app.Options{
		DataDir:   *dataDir,
		Fake:      *fake,
		Logger:    logger,
		HTTPSAddr: *httpsAddr,
		SetupAddr: *setupAddr,
		Ready: func(a *app.App) {
			fmt.Println()
			fmt.Println("GroTouch est lancé. Administration :", a.AdminURL())
			fmt.Println("Ctrl+C pour arrêter.")
			if !*noBrowser {
				openBrowser(a.AdminURL())
			}
		},
	})
	if err != nil {
		logger.Error("arrêt sur erreur", "erreur", err)
		os.Exit(1)
	}
}
