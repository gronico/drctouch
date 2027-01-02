package app

import (
	"context"
	"encoding/json"
	"path/filepath"
	"strings"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/audio"
	"drctouch/internal/certs"
	"drctouch/internal/config"
	"drctouch/internal/fakegame"
	"drctouch/internal/game"
	"drctouch/internal/gamemem"
	"drctouch/internal/hub"
	"drctouch/internal/keepalive"
	"drctouch/internal/perfhist"
	"drctouch/internal/schema"
	"drctouch/internal/security"
	"drctouch/internal/state"
)

// Les étapes du démarrage, dans l'ordre de Run.

const fakePassphrase = "faux-jeu-drcTouch"

// openData ouvre le dossier de données : réglages, appareils, certificats,
// schéma de la télémétrie et journal des actions.
func (a *App) openData(ctx context.Context) error {
	var err error
	if a.Config, err = config.Open(a.opt.DataDir, a.opt.Box); err != nil {
		return err
	}
	if a.Registry, err = security.OpenRegistry(a.opt.DataDir); err != nil {
		return err
	}
	if a.Certs, err = certs.Open(filepath.Join(a.opt.DataDir, "tls"), a.opt.Box); err != nil {
		return err
	}
	if a.Schema, err = schema.Load(ctx, a.Config.SchemaDir()); err != nil {
		// Un schéma déposé à la main mais invalide ne doit pas empêcher le
		// démarrage : on revient au schéma intégré en le signalant.
		a.log.Warn("schéma personnalisé ignoré, utilisation du schéma intégré", "erreur", err)
		if a.Schema, err = schema.Load(ctx, ""); err != nil {
			return err
		}
	}
	a.journal = openJournal(filepath.Join(a.opt.DataDir, journalFile))
	a.onStop(a.journal.close)
	return nil
}

// openGame prépare le client du jeu (ou du faux jeu). Il ne se connecte
// qu'avec Game.Run, une fois les serveurs prêts.
func (a *App) openGame(context.Context) error {
	addr := a.Config.GameAddress()
	root, channel := a.Config.Install()
	a.log.Info("service de télémétrie du jeu", "adresse", addr, "installation", root, "canal", channel)
	passphrase := func() string { p, _ := a.Config.Passphrase(); return p }
	if a.opt.Fake {
		fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{Passphrase: fakePassphrase})
		if err != nil {
			return err
		}
		a.onStop(fg.Stop)
		addr = fg.Addr()
		passphrase = func() string { return fakePassphrase }
		a.log.Info("faux jeu démarré", "adresse", addr)
	}
	a.Store = state.NewStore()
	var err error
	if a.Game, err = game.New(game.Options{Address: addr, Passphrase: passphrase, Mapping: state.DefaultMapping, Logger: a.log}, a.Schema, a.Store); err != nil {
		return err
	}
	a.onStop(func() { a.Game.Close() })
	return nil
}

// openEngine prépare les boutons et le moteur qui les exécute.
func (a *App) openEngine(ctx context.Context) error {
	buttons, err := a.Config.Buttons()
	if err != nil {
		return err
	}
	a.configButtons = len(buttons)
	// Page Diagnostic : un bouton de plus par action native connue.
	a.nativeActions = debugActions(a.Config.Dir)
	if a.Engine, err = actions.NewEngine(actions.WithDebugButtons(buttons, a.nativeActions), a.Game, a.opt.Keyboard, actions.Options{
		RequireForeground: a.Config.Settings().RequireForeground && !a.opt.Fake,
		Logger:            a.log,
		State:             a.gameState,
		Audit:             a.journal.add,
	}); err != nil {
		return err
	}
	a.watchShip()
	a.startGameKeys(ctx, buttons)
	a.Game.OnLink(func(l game.Link, msg string) {
		a.log.Info("liaison avec le jeu", "état", l, "détail", msg)
		if a.opt.OnLink != nil {
			a.opt.OnLink(string(l))
		}
		if l == game.LinkConnected {
			go a.refreshActions(ctx)
		} else {
			a.Engine.SetGameActions(false, nil)
		}
	})
	return nil
}

// stateFresh : au-delà, le dernier état reçu du jeu ne dit plus dans quel mode il est. Il arrive plusieurs fois par seconde.
const stateFresh = 3 * time.Second

// gameState donne au moteur le mode opérateur et le vaisseau (only_mode, count_down).
func (a *App) gameState() (actions.GameState, bool) {
	s := a.Store.Current()
	if time.Since(s.Received) > stateFresh {
		return actions.GameState{}, false
	}
	mode, _ := s.Values["actor.state.operator_mode"].(string)
	ship, _ := s.Values["vehicle.class_name"].(string)
	return actions.GameState{Mode: mode, Ship: ship}, mode != ""
}

// watchShip prévient le moteur quand le joueur entre dans un vaisseau ou en sort, même si personne n'appuie entre-temps.
func (a *App) watchShip() {
	events, stop := a.Store.Subscribe(64)
	a.onStop(stop)
	go func() {
		for ev := range events {
			if ev.Type == "VEHICLE_ENTERED" || ev.Type == "VEHICLE_LEFT" {
				a.Engine.ShipChanged()
			}
		}
	}()
}

// openSound prépare l'onglet Son : mélangeur de volume du PC (Windows). Avec
// le faux jeu, un son imaginaire, toujours le même (tests, captures de la
// documentation).
func (a *App) openSound(ctx context.Context) error {
	var sound audio.Backend
	if a.opt.Fake {
		sound = audio.NewFake()
	} else if b, err := audio.System(); err == nil {
		sound = b
	} else {
		a.log.Warn("réglage du son indisponible", "erreur", err)
	}
	a.Audio = audio.NewMixer(sound, audio.Options{Logger: a.log, Media: a.openMedia(), Priority: func() []string {
		if p := a.Config.Settings().AudioPriority; p != nil {
			return p
		}
		return audio.DefaultPriority
	}})
	ctx, cancel := context.WithCancel(ctx)
	a.onStop(cancel)
	go a.Audio.Run(ctx)
	return nil
}

// openMedia prépare les lecteurs de l'onglet Son (Spotify, Deezer,
// navigateurs…) ; nil s'ils sont indisponibles : les volumes marchent sans.
func (a *App) openMedia() audio.MediaBackend {
	if a.opt.Fake {
		return audio.NewFakeMedia()
	}
	b, err := audio.SystemMedia()
	if err != nil {
		a.log.Warn("contrôles multimédias indisponibles", "erreur", err)
		return nil
	}
	return b
}

// openHub prépare la liaison avec les tablettes : accueil, automatismes, son.
func (a *App) openHub(ctx context.Context) error {
	layout, err := a.Config.Layout()
	if err != nil {
		return err
	}
	paths := state.SchemaPaths(a.Schema.StreamResponse, state.DefaultMapping)
	memory := gamemem.New()
	if a.opt.Fake {
		memory = gamemem.Fixed(12_600_000_000)
	}
	// Courbes de DIVERS : mesurées dès le démarrage, même sans appareil connecté.
	curves := perfhist.New(a.Store)
	if a.opt.Fake {
		curves.Demo()
	}
	ctx, cancel := context.WithCancel(ctx)
	a.onStop(cancel)
	go curves.Run(ctx)
	a.Hub = hub.New(a.Store, a.Engine, a.Registry, hub.Options{
		Interval:    time.Duration(a.Config.Settings().IntervalMs) * time.Millisecond,
		Audio:       a.Audio,
		SetTheme:    a.Registry.SetTheme,
		GameMemory:  memory.Bytes,
		PerfHistory: curves.Since,
		Logger:      a.log,
		Modes:       a.modes(),
		Link:        func() (string, string) { l, m := a.Game.Link(); return string(l), m },
		Hello: func(security.Device) map[string]any {
			return map[string]any{"version": Version, "buttons": a.Engine.Buttons(), "layout": json.RawMessage(layout),
				"debug": a.debugHello(a.nativeActions, paths)}
		},
	})
	return nil
}

// powerOff dit si le jeu annonce les centrales du vaisseau éteintes. Le jeu omet une valeur fausse :
// elle manque alors que son groupe est là. Sans le groupe (à pied, pas connecté), on ne sait pas : faux.
func (a *App) powerOff() bool {
	const group = "vehicle.power"
	v := a.Store.Current().Values
	if on, ok := v[group+".powerplants"].(bool); ok {
		return !on
	}
	for k := range v {
		if k == group || strings.HasPrefix(k, group+".") {
			return true
		}
	}
	return false
}

// modes renvoie les automatismes pilotés depuis les tablettes. Leurs appuis
// passent par le moteur comme les autres.
//
//	keepalive : lampe ou accroupi, tiré au hasard toutes les 2 à 3 minutes, plus tôt après un refus ;
//	autoping  : ping radar toutes les 3 secondes (appui long sur Ping radar),
//	            en pause tant que l'énergie du vaisseau est coupée.
func (a *App) modes() map[string]hub.Mode {
	out := map[string]hub.Mode{}
	for name, r := range map[string]*keepalive.Runner{
		"keepalive": {},
		"autoping":  {Min: 3 * time.Second, Max: 3 * time.Second, Fixed: []string{"ping"}, Hold: a.powerOff},
	} {
		r.Press = func(ctx context.Context, button string) string {
			return string(a.Engine.Press(ctx, name, button, nil).Status)
		}
		a.onStop(r.Stop)
		out[name] = hub.Mode{Status: func() any { return r.Status() }, Set: func(on bool) {
			a.log.Info("automatisme", "nom", name, "actif", on)
			r.Set(on)
		}}
	}
	return out
}
