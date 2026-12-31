package app

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"drctouch/internal/certs"
	"drctouch/internal/config"
	"drctouch/internal/ships"
	"drctouch/internal/web"
)

// listen ouvre les deux ports : page des tablettes (HTTPS) et installation.
func (a *App) listen(context.Context) error {
	st := a.Config.Settings()
	var err error
	if a.httpsLn, err = openPort("port HTTPS", a.opt.HTTPSListener, a.opt.HTTPSAddr, st.HTTPSPort); err != nil {
		return err
	}
	if a.setupLn, err = openPort("port", a.opt.SetupListener, a.opt.SetupAddr, st.SetupPort); err != nil {
		a.httpsLn.Close()
		return err
	}
	a.HTTPSAddr, a.SetupAddr = a.httpsLn.Addr(), a.setupLn.Addr()
	return nil
}

// openPort écoute sur addr, ou sur le port configuré si addr est vide. ln,
// s'il est donné, est déjà ouvert (tests).
func openPort(what string, ln net.Listener, addr string, port int) (net.Listener, error) {
	if ln != nil {
		return ln, nil
	}
	if addr == "" {
		addr = ":" + strconv.Itoa(port)
	}
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		return nil, fmt.Errorf("%s %s occupé ? %w", what, addr, err)
	}
	return ln, nil
}

// serve lance les serveurs et la lecture du jeu, puis bloque jusqu'à
// l'annulation de ctx ou la panne d'un serveur.
func (a *App) serve(ctx context.Context) error {
	pages := web.New(a.webDeps())
	server := func(h http.Handler) *http.Server {
		return &http.Server{Handler: h, ReadHeaderTimeout: 10 * time.Second, ErrorLog: slogStd(a.log)}
	}
	httpsSrv, setupSrv := server(pages.HTTPSHandler()), server(pages.SetupHandler())
	httpsSrv.TLSConfig = a.tlsConfig()

	errc := make(chan error, 2)
	go func() { errc <- ignoreClosed(httpsSrv.ServeTLS(a.httpsLn, "", "")) }()
	go func() { errc <- ignoreClosed(setupSrv.Serve(a.setupLn)) }()
	gameCtx, stopGame := context.WithCancel(ctx)
	a.onStop(stopGame)
	go a.Game.Run(gameCtx)

	for _, u := range a.urls("https", a.HTTPSAddr) {
		a.log.Info("page des tablettes", "adresse", u)
	}
	a.log.Info("administration", "adresse", a.AdminURL())
	saveAdminURL(a.opt.DataDir, a.AdminURL())
	a.onStop(func() { removeAdminURL(a.opt.DataDir) })
	if a.opt.Ready != nil {
		a.opt.Ready(a)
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

// webDeps donne aux pages ce dont elles ont besoin.
func (a *App) webDeps() web.Deps {
	// Mode Deck (touches et molettes façon Stream Deck) : servi sur /api/deck.
	// Un deck.json illisible n'empêche pas DRCTouch de démarrer.
	deck, err := a.Config.Deck()
	if err != nil {
		a.log.Warn("deck.json ignoré", "erreur", err)
		deck = nil
	}
	return web.Deps{
		Deck:          deck,
		AudioIcon:     a.Audio.Icon,
		AudioCover:    a.Audio.Cover,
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
	}
}

// tlsConfig sert le certificat du PC, refait quand ses adresses changent.
func (a *App) tlsConfig() *tls.Config {
	return &tls.Config{
		MinVersion: tls.VersionTLS12,
		GetCertificate: func(*tls.ClientHelloInfo) (*tls.Certificate, error) {
			ips := append(certs.LocalIPs(), net.ParseIP("127.0.0.1"))
			return a.Certs.ServerCert([]string{"drctouch.local", "localhost"}, ips)
		},
	}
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
