// Package app assemble les morceaux de DRCTouch : configuration, client du
// jeu, moteur d'actions, hub WebSocket et serveurs HTTP(S).
//
// app.go donne le déroulé, start.go les étapes du démarrage, serve.go les
// serveurs de la page, actions.go ce que DRCTouch sait des actions du jeu.
package app

import (
	"context"
	"fmt"
	"log/slog"
	"net"
	"slices"
	"sync"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/audio"
	"drctouch/internal/certs"
	"drctouch/internal/config"
	"drctouch/internal/game"
	"drctouch/internal/hub"
	"drctouch/internal/schema"
	"drctouch/internal/secret"
	"drctouch/internal/security"
	"drctouch/internal/state"
)

// Version est remplacée à la compilation (-ldflags "-X drctouch/internal/app.Version=…").
var Version = "dev"

// Options règle le démarrage.
type Options struct {
	DataDir string
	// Fake démarre un faux jeu intégré (développement, démonstration).
	Fake bool
	// HTTPSAddr / SetupAddr remplacent les ports configurés ("127.0.0.1:0" en test).
	HTTPSAddr string
	SetupAddr string
	// HTTPSListener / SetupListener remplacent l'écoute TCP (tests : sockets
	// locales, que l'analyse web d'un antivirus ne voit pas).
	HTTPSListener net.Listener
	SetupListener net.Listener
	Box           secret.Box
	Keyboard      actions.Keyboard
	Logger        *slog.Logger
	// Ready est appelé quand les serveurs écoutent.
	Ready func(*App)
	// OnLink est appelé à chaque changement de liaison avec le jeu (game.Link :
	// "connected", "no_game"…), pour l'icône de notification.
	OnLink func(link string)
}

// withDefaults complète les options laissées vides.
func (o Options) withDefaults() (Options, error) {
	if o.Logger == nil {
		o.Logger = slog.Default()
	}
	if o.Box == nil {
		o.Box = secret.System()
	}
	if o.Keyboard == nil {
		o.Keyboard = actions.NewSystemKeyboard()
	}
	if o.DataDir == "" {
		d, err := config.DefaultDir()
		if err != nil {
			return o, err
		}
		o.DataDir = d
	}
	return o, nil
}

// App est DRCTouch en fonctionnement.
type App struct {
	Config   *config.Store
	Registry *security.Registry
	Certs    *certs.Manager
	Store    *state.Store
	Game     *game.Client
	Engine   *actions.Engine
	Hub      *hub.Hub
	Audio    *audio.Mixer
	AdminKey string
	Schema   *schema.Schema

	HTTPSAddr net.Addr
	SetupAddr net.Addr

	opt     Options
	log     *slog.Logger
	started time.Time
	journal *journal
	// configButtons compte les boutons d'actions.json (sans ceux de la page Diagnostic).
	configButtons int
	nativeActions []actions.NativeAction // boutons de la page Diagnostic
	httpsLn       net.Listener
	setupLn       net.Listener
	stops         []func() // voir onStop

	mu          sync.Mutex
	gameActions []game.Action // dernière liste reçue du jeu
}

// Run démarre DRCTouch et bloque jusqu'à l'annulation de ctx.
func Run(ctx context.Context, opt Options) error {
	opt, err := opt.withDefaults()
	if err != nil {
		return err
	}
	a := &App{opt: opt, log: opt.Logger, started: time.Now(), AdminKey: LoadAdminKey(opt.DataDir)}
	a.log.Info("DRCTouch démarre", "version", Version)
	defer a.stop()
	// Chaque étape s'appuie sur les précédentes.
	for _, start := range []func(context.Context) error{
		a.openData,
		a.openGame,
		a.openEngine,
		a.openSound,
		a.openHub,
		a.listen,
	} {
		if err := start(ctx); err != nil {
			return err
		}
	}
	return a.serve(ctx)
}

// onStop garde de quoi arrêter ce qu'une étape vient de lancer.
func (a *App) onStop(f func()) { a.stops = append(a.stops, f) }

// stop arrête tout, dans l'ordre inverse du démarrage. Un démarrage
// interrompu n'arrête que ce qu'il avait lancé.
func (a *App) stop() {
	for _, f := range slices.Backward(a.stops) {
		f()
	}
	a.stops = nil
}

// AdminURL renvoie l'adresse de l'administration, clé comprise.
func (a *App) AdminURL() string {
	_, port, _ := net.SplitHostPort(a.SetupAddr.String())
	return fmt.Sprintf("http://localhost:%s/admin#k=%s", port, a.AdminKey)
}

// LocalURL renvoie l'adresse de path sur ce PC : serveur HTTPS (Deck,
// https=true) ou serveur d'installation (http, port 8080 par défaut).
func (a *App) LocalURL(https bool, path string) string {
	scheme, addr := "http", a.SetupAddr
	if https {
		scheme, addr = "https", a.HTTPSAddr
	}
	_, port, _ := net.SplitHostPort(addr.String())
	return fmt.Sprintf("%s://localhost:%s%s", scheme, port, path)
}

// TabletURL renvoie l'adresse à taper sur une tablette (HTTPS, première
// adresse IP du PC).
func (a *App) TabletURL() string { return a.urls("https", a.HTTPSAddr)[0] }

// ConnectedDevices compte les appareils connectés (un appareil ouvert dans
// deux onglets compte une fois).
func (a *App) ConnectedDevices() int {
	seen := map[string]bool{}
	for _, c := range a.Hub.Clients() {
		seen[c.Device] = true
	}
	return len(seen)
}

// Link renvoie l'état de la liaison avec le jeu (game.Link).
func (a *App) Link() string {
	l, _ := a.Game.Link()
	return string(l)
}
