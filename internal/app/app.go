// Package app assemble les morceaux de DRCTouch : configuration, client du
// jeu, moteur d'actions, hub WebSocket et serveurs HTTP(S).
package app

import (
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/audio"
	"drctouch/internal/certs"
	"drctouch/internal/config"
	"drctouch/internal/fakegame"
	"drctouch/internal/game"
	"drctouch/internal/hub"
	"drctouch/internal/keepalive"
	"drctouch/internal/schema"
	"drctouch/internal/secret"
	"drctouch/internal/security"
	"drctouch/internal/ships"
	"drctouch/internal/state"
	"drctouch/internal/web"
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

	log         *slog.Logger
	started     time.Time
	mu          sync.Mutex
	gameActions []game.Action
	// configButtons compte les boutons d'actions.json (sans ceux de l'onglet Debug).
	configButtons int
	auditFile     *os.File
	// keepAlive : Keep Alive (anti-AFK), allumé depuis une tablette ou l'icône.
	keepAlive *keepalive.Runner
}

// Run démarre DRCTouch et bloque jusqu'à l'annulation de ctx.
func Run(ctx context.Context, opt Options) error {
	if opt.Logger == nil {
		opt.Logger = slog.Default()
	}
	if opt.Box == nil {
		opt.Box = secret.System()
	}
	if opt.Keyboard == nil {
		opt.Keyboard = actions.NewSystemKeyboard()
	}
	if opt.DataDir == "" {
		d, err := config.DefaultDir()
		if err != nil {
			return err
		}
		opt.DataDir = d
	}
	log := opt.Logger
	a := &App{log: log, started: time.Now(), AdminKey: LoadAdminKey(opt.DataDir)}
	log.Info("DRCTouch démarre", "version", Version)

	var err error
	if a.Config, err = config.Open(opt.DataDir, opt.Box); err != nil {
		return err
	}
	st := a.Config.Settings()
	if a.Registry, err = security.OpenRegistry(opt.DataDir); err != nil {
		return err
	}
	if a.Certs, err = certs.Open(filepath.Join(opt.DataDir, "tls"), opt.Box); err != nil {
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
	a.auditFile, _ = os.OpenFile(filepath.Join(opt.DataDir, "journal-actions.jsonl"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	defer func() {
		if a.auditFile != nil {
			a.auditFile.Close()
		}
	}()

	gameAddr := a.Config.GameAddress()
	root, channel := a.Config.Install()
	log.Info("service de télémétrie du jeu", "adresse", gameAddr, "installation", root, "canal", channel)
	passphrase := func() string { p, _ := a.Config.Passphrase(); return p }
	if opt.Fake {
		fg, err := fakegame.Start("127.0.0.1:0", fakegame.Options{Passphrase: "faux-jeu-drcTouch"})
		if err != nil {
			return err
		}
		defer fg.Stop()
		gameAddr = fg.Addr()
		passphrase = func() string { return "faux-jeu-drcTouch" }
		log.Info("faux jeu démarré", "adresse", gameAddr)
	}

	a.Store = state.NewStore()
	if a.Game, err = game.New(game.Options{Address: gameAddr, Passphrase: passphrase, Mapping: state.DefaultMapping, Logger: log}, a.Schema, a.Store); err != nil {
		return err
	}
	defer a.Game.Close()

	buttons, err := a.Config.Buttons()
	if err != nil {
		return err
	}
	a.configButtons = len(buttons)
	// Onglet Debug : un bouton de plus par action native connue (liste
	// officielle de CIG et dernière liste reçue du jeu).
	nativeActs := debugActions(a.Config.Dir)
	buttons = actions.WithDebugButtons(buttons, nativeActs)
	telemetryPaths := state.SchemaPaths(a.Schema.StreamResponse, state.DefaultMapping)
	if a.Engine, err = actions.NewEngine(buttons, a.Game, opt.Keyboard, actions.Options{
		RequireForeground: st.RequireForeground && !opt.Fake,
		Logger:            log,
		Audit:             a.audit,
	}); err != nil {
		return err
	}
	a.Game.OnLink(func(l game.Link, msg string) {
		log.Info("liaison avec le jeu", "état", l, "détail", msg)
		if opt.OnLink != nil {
			opt.OnLink(string(l))
		}
		if l == game.LinkConnected {
			go a.refreshActions(ctx)
		} else {
			a.Engine.SetGameActions(false, nil)
		}
	})

	layout, err := a.Config.Layout()
	if err != nil {
		return err
	}
	// Mode Deck (touches et molettes façon Stream Deck) : servi sur /api/deck.
	// Un deck.json illisible n'empêche pas DRCTouch de démarrer.
	deck, err := a.Config.Deck()
	if err != nil {
		log.Warn("deck.json ignoré", "erreur", err)
		deck = nil
	}
	// Automatismes pilotés depuis les tablettes ; les appuis passent par le
	// moteur comme les autres.
	//   keepalive : lampe et/ou accroupi au hasard toutes les 2 à 3 minutes ;
	//   autoping  : ping radar toutes les 3 secondes (appui long sur Ping radar).
	press := func(device string) func(context.Context, string) string {
		return func(ctx context.Context, button string) string {
			return string(a.Engine.Press(ctx, device, button, true, nil).Status)
		}
	}
	ka := &keepalive.Runner{Press: press("keepalive")}
	ap := &keepalive.Runner{Min: 3 * time.Second, Max: 3 * time.Second, Fixed: []string{"ping"}, Press: press("autoping")}
	a.keepAlive = ka
	defer ka.Stop()
	defer ap.Stop()
	mode := func(name string, r *keepalive.Runner) hub.Mode {
		return hub.Mode{Status: func() any { return r.Status() }, Set: func(on bool) {
			log.Info("automatisme", "nom", name, "actif", on)
			r.Set(on)
		}}
	}
	// Onglet Son : mélangeur de volume du PC (Windows). Avec le faux jeu, un
	// son imaginaire, toujours le même (tests, captures de la documentation).
	var sound audio.Backend
	if opt.Fake {
		sound = audio.NewFake()
	} else if b, err := audio.System(); err == nil {
		sound = b
	} else {
		log.Warn("réglage du son indisponible", "erreur", err)
	}
	a.Audio = audio.NewMixer(sound, audio.Options{Logger: log, Priority: func() []string {
		if p := a.Config.Settings().AudioPriority; p != nil {
			return p
		}
		return audio.DefaultPriority
	}})
	audioCtx, stopAudio := context.WithCancel(ctx)
	defer stopAudio()
	go a.Audio.Run(audioCtx)

	a.Hub = hub.New(a.Store, a.Engine, a.Registry, hub.Options{
		Interval: time.Duration(st.IntervalMs) * time.Millisecond,
		Audio:    a.Audio,
		Logger:   log,
		Modes:    map[string]hub.Mode{"keepalive": mode("keepalive", ka), "autoping": mode("autoping", ap)},
		Link:     func() (string, string) { l, m := a.Game.Link(); return string(l), m },
		Hello: func(security.Device) map[string]any {
			return map[string]any{"version": Version, "buttons": a.Engine.Buttons(), "layout": json.RawMessage(layout),
				"debug": a.debugHello(nativeActs, telemetryPaths)}
		},
	})

	httpsAddr := opt.HTTPSAddr
	if httpsAddr == "" {
		httpsAddr = ":" + strconv.Itoa(st.HTTPSPort)
	}
	setupAddr := opt.SetupAddr
	if setupAddr == "" {
		setupAddr = ":" + strconv.Itoa(st.SetupPort)
	}
	httpsLn := opt.HTTPSListener
	if httpsLn == nil {
		if httpsLn, err = net.Listen("tcp", httpsAddr); err != nil {
			return fmt.Errorf("port HTTPS %s occupé ? %w", httpsAddr, err)
		}
	}
	setupLn := opt.SetupListener
	if setupLn == nil {
		if setupLn, err = net.Listen("tcp", setupAddr); err != nil {
			httpsLn.Close()
			return fmt.Errorf("port %s occupé ? %w", setupAddr, err)
		}
	}
	a.HTTPSAddr, a.SetupAddr = httpsLn.Addr(), setupLn.Addr()

	srv := web.New(web.Deps{
		Deck:          deck,
		AudioIcon:     a.Audio.Icon,
		Ships:         &ships.Finder{Dir: filepath.Join(a.Config.Dir, "vaisseaux"), Offline: os.Getenv("DRCTOUCH_HORS_LIGNE") == "1"},
		Registry:      a.Registry,
		WS:            a.Hub,
		CADER:         a.Certs.CADER,
		Status:        a.status,
		HTTPSURLs:     func() []string { return a.urls("https", a.HTTPSAddr) },
		SetupURLs:     func() []string { return a.urls("http", a.SetupAddr) },
		SetPassphrase: a.Config.SetPassphrase,
		SetChannel:    func(c string) error { return a.Config.Update(func(s *config.Settings) { s.Channel = c }) },
		FixUserCfg:    a.fixUserCfg,
		Disconnect:    func(id string) { a.Hub.Disconnect(id) },
		AdminKey:      a.AdminKey,
	})
	tlsConf := &tls.Config{
		MinVersion: tls.VersionTLS12,
		GetCertificate: func(*tls.ClientHelloInfo) (*tls.Certificate, error) {
			ips := append(certs.LocalIPs(), net.ParseIP("127.0.0.1"))
			return a.Certs.ServerCert([]string{"drctouch.local", "localhost"}, ips)
		},
	}
	httpsSrv := &http.Server{Handler: srv.HTTPSHandler(), TLSConfig: tlsConf, ReadHeaderTimeout: 10 * time.Second, ErrorLog: slogStd(log)}
	setupSrv := &http.Server{Handler: srv.SetupHandler(), ReadHeaderTimeout: 10 * time.Second, ErrorLog: slogStd(log)}

	errc := make(chan error, 3)
	go func() { errc <- ignoreClosed(httpsSrv.ServeTLS(httpsLn, "", "")) }()
	go func() { errc <- ignoreClosed(setupSrv.Serve(setupLn)) }()
	gameCtx, stopGame := context.WithCancel(ctx)
	defer stopGame()
	go a.Game.Run(gameCtx)

	for _, u := range a.urls("https", a.HTTPSAddr) {
		log.Info("page des tablettes", "adresse", u)
	}
	log.Info("administration", "adresse", a.AdminURL())
	saveAdminURL(opt.DataDir, a.AdminURL())
	defer removeAdminURL(opt.DataDir)
	if opt.Ready != nil {
		opt.Ready(a)
	}

	saveTick := time.NewTicker(time.Minute)
	defer saveTick.Stop()
	for {
		select {
		case <-ctx.Done():
			shut, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			httpsSrv.Shutdown(shut)
			setupSrv.Shutdown(shut)
			cancel()
			a.Registry.Save()
			return nil
		case err := <-errc:
			if err != nil {
				return err
			}
		case <-saveTick.C:
			a.Registry.Save()
		}
	}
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

// KeepAlive dit si le Keep Alive (anti-AFK) est en marche.
func (a *App) KeepAlive() bool { return a.keepAlive != nil && a.keepAlive.Status().On }

// SetKeepAlive allume ou coupe le Keep Alive depuis le PC ; les tablettes
// voient le nouvel état comme s'il venait de l'une d'elles.
func (a *App) SetKeepAlive(on bool) {
	if a.keepAlive == nil {
		return
	}
	a.log.Info("automatisme", "nom", "keepalive", "actif", on, "depuis", "icône de notification")
	a.keepAlive.Set(on)
}

// Link renvoie l'état de la liaison avec le jeu (game.Link).
func (a *App) Link() string {
	l, _ := a.Game.Link()
	return string(l)
}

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
	_ = os.WriteFile(filepath.Join(a.Config.Dir, "actions-du-jeu.json"), b, 0o644)
}

// debugActions renvoie les actions natives connues sans le jeu : la liste
// officielle de CIG, plus celles de la dernière liste reçue du jeu
// (actions-du-jeu.json) qui n'y figurent pas. Un patch qui ajoute des
// actions les fait donc apparaître dans l'onglet Debug au démarrage suivant.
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
	if b, err := os.ReadFile(filepath.Join(dir, "actions-du-jeu.json")); err == nil {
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

func (a *App) audit(device, button string, r actions.Result) {
	if a.auditFile == nil {
		return
	}
	b, _ := json.Marshal(map[string]any{"t": time.Now().Format(time.RFC3339Nano), "device": device, "button": button, "status": r.Status, "via": r.Via, "message": r.Message})
	a.mu.Lock()
	a.auditFile.Write(append(b, '\n'))
	a.mu.Unlock()
}

func (a *App) status() web.Status {
	l, msg := a.Game.Link()
	_, src := a.Config.Passphrase()
	a.mu.Lock()
	n := len(a.gameActions)
	a.mu.Unlock()
	return web.Status{
		Version: Version, Link: string(l), LinkMessage: msg, PassphraseSource: src,
		Channel: channelShown(a.Config), SchemaSource: a.Schema.Source,
		GameActions: n, Buttons: a.configButtons,
		URLs: a.urls("https", a.HTTPSAddr), SetupURLs: a.urls("http", a.SetupAddr),
		CAFingerprint: a.Certs.CAFingerprint(), Clients: a.Hub.Clients(), Devices: a.Registry.Devices(),
		Started: a.started, DataDir: a.Config.Dir,
	}
}

// channelShown renvoie le canal réellement utilisé (détecté), sinon celui configuré.
func channelShown(c *config.Store) string {
	if _, ch := c.Install(); ch != "" {
		return ch
	}
	return c.Settings().Channel
}

func (a *App) fixUserCfg() ([]string, error) {
	if root, channel := a.Config.Install(); root != "" {
		return config.EnsureUserCfg(root, channel)
	}
	return nil, errors.New("dossier Star Citizen introuvable : renseigne star_citizen_dir dans config.json")
}

// urls renvoie une adresse par IP locale (ou localhost à défaut).
func (a *App) urls(scheme string, addr net.Addr) []string {
	_, port, _ := net.SplitHostPort(addr.String())
	var out []string
	for _, ip := range certs.LocalIPs() {
		out = append(out, fmt.Sprintf("%s://%s:%s/", scheme, ip, port))
	}
	if len(out) == 0 {
		out = append(out, fmt.Sprintf("%s://localhost:%s/", scheme, port))
	}
	return out
}

func ignoreClosed(err error) error {
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}

func randomHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
