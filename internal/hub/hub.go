// Package hub relie les pages ouvertes sur les appareils au reste du
// serveur, par WebSocket. Chaque appareil a sa propre tâche et ne reçoit que
// les chemins de la page qu'il affiche : un appareil lent ou figé ne ralentit
// jamais les autres ni la lecture du jeu.
package hub

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"sort"
	"sync"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/perfhist"
	"drctouch/internal/security"
	"drctouch/internal/state"

	"github.com/coder/websocket"
)

// AudioPage est l'identifiant de la page Son : seuls les appareils qui
// l'affichent reçoivent l'état du son et ses niveaux.
const AudioPage = "son"

// AudioSource est le mélangeur de volume du PC (audio.Mixer).
type AudioSource interface {
	// Snapshot renvoie l'état (JSON) et sa version, qui change avec lui.
	Snapshot() (uint64, json.RawMessage)
	// Levels renvoie les niveaux des vumètres (JSON), nil si aucun.
	Levels() json.RawMessage
	// Watch signale une page Son ouverte, jusqu'à l'appel de stop.
	Watch() (stop func())
	// Apply met une commande en file, sans bloquer.
	Apply(raw []byte) error
}

// Authenticator retrouve un appareil à partir de son jeton.
type Authenticator interface {
	Authenticate(token string) (security.Device, error)
}

// LinkFunc renvoie l'état de la liaison avec le jeu.
type LinkFunc func() (status, message string)

// Options configure le hub.
type Options struct {
	Interval     time.Duration // envoi des changements, 100 ms par défaut (10/s)
	WriteTimeout time.Duration // au-delà, l'appareil est jugé perdu (5 s)
	AuthTimeout  time.Duration // délai pour envoyer le jeton (5 s)
	// Hello renvoie le contenu du message d'accueil pour un appareil
	// (version, boutons, disposition des pages).
	Hello func(security.Device) map[string]any
	Link  LinkFunc
	// Modes : automatismes allumés ou éteints depuis les appareils (Keep
	// Alive, ping radar automatique). Leur état est envoyé à tous les
	// appareils quand il change.
	Modes map[string]Mode
	// Audio est le mélangeur de volume (onglet Son) ; nil = pas d'onglet Son.
	Audio AudioSource
	// GameMemory donne la mémoire vive du jeu en octets, 0 si elle est inconnue ;
	// demandée pour la page DIVERS seulement. nil = rien n'est envoyé.
	GameMemory func() uint64
	// PerfHistory donne les points des courbes de performance ajoutés après les n
	// premiers, et leur nouveau total (perfhist.History.Since) ; demandée pour la page
	// DIVERS seulement. nil = rien n'est envoyé.
	PerfHistory func(n uint64) ([]perfhist.Point, uint64)
	// SetTheme garde le thème choisi sur un appareil ; nil = rien n'est gardé.
	SetTheme func(device string, t security.Theme) error
	Logger   *slog.Logger
	// SkipRequestCheck désactive CheckRequest (tests uniquement).
	SkipRequestCheck bool
}

// PerfPage est la page du Deck qui montre les performances (DIVERS, makeDeckPage dans deck.js), la seule
// qui reçoit la mémoire du jeu et les courbes.
const PerfPage = "divers"

// Mode est un automatisme : son état et de quoi l'allumer ou l'éteindre.
type Mode struct {
	// Status est relu à chaque envoi et comparé au précédent : il doit
	// renvoyer une nouvelle valeur, pas une map ou un pointeur modifié ensuite.
	Status func() any
	Set    func(on bool)
}

// ClientInfo décrit un appareil connecté, pour la page Diagnostic.
type ClientInfo struct {
	Device    string    `json:"device"`
	Name      string    `json:"name"`
	Page      string    `json:"page"`
	Since     time.Time `json:"since"`
	LatencyMs int64     `json:"latency_ms"`
}

// Hub accepte les connexions WebSocket.
type Hub struct {
	opt    Options
	store  *state.Store
	engine *actions.Engine
	auth   Authenticator

	mu       sync.Mutex
	clients  map[*client]struct{}
	switches map[string]*modeSwitch // réglages des automatismes, par nom (modes.go)
}

// New crée un hub.
func New(store *state.Store, engine *actions.Engine, auth Authenticator, opt Options) *Hub {
	if opt.Interval == 0 {
		opt.Interval = 100 * time.Millisecond
	}
	if opt.WriteTimeout == 0 {
		opt.WriteTimeout = 5 * time.Second
	}
	if opt.AuthTimeout == 0 {
		opt.AuthTimeout = 5 * time.Second
	}
	if opt.Logger == nil {
		opt.Logger = slog.Default()
	}
	if opt.Link == nil {
		opt.Link = func() (string, string) { return "unknown", "" }
	}
	return &Hub{opt: opt, store: store, engine: engine, auth: auth, clients: map[*client]struct{}{}, switches: map[string]*modeSwitch{}}
}

// Clients renvoie les appareils connectés.
func (h *Hub) Clients() []ClientInfo {
	h.mu.Lock()
	defer h.mu.Unlock()
	out := make([]ClientInfo, 0, len(h.clients))
	for c := range h.clients {
		out = append(out, c.info())
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Since.Before(out[j].Since) })
	return out
}

// ServeHTTP accepte une connexion WebSocket sur /ws.
func (h *Hub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if !h.opt.SkipRequestCheck {
		if err := security.CheckRequest(r); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
	}
	conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{
		// L'origine est déjà vérifiée par CheckRequest (même hôte uniquement).
		InsecureSkipVerify: h.opt.SkipRequestCheck,
		OriginPatterns:     []string{r.Host},
	})
	if err != nil {
		return
	}
	conn.SetReadLimit(64 << 10)
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	dev, err := h.authenticate(ctx, conn)
	if err != nil {
		conn.Close(4001, "appareil non appairé")
		return
	}
	// Aucune donnée n'est envoyée avant le premier abonnement : la page
	// annonce d'abord les chemins dont elle a besoin.
	c := &client{h: h, conn: conn, dev: dev, since: time.Now(), out: make(chan any, 64), cancel: cancel}
	if h.engine != nil {
		c.act = h.engine.Connect(dev.ID)
	}
	h.mu.Lock()
	h.clients[c] = struct{}{}
	h.mu.Unlock()
	readDone := make(chan struct{})
	defer func() {
		h.mu.Lock()
		delete(h.clients, c)
		h.mu.Unlock()
	}()

	go func() {
		defer close(readDone)
		defer cancel()
		c.readLoop(ctx)
	}()
	err = newWriter(c).run(ctx)
	// Touches rendues seulement quand la lecture est finie : un appui lu au
	// dernier moment resterait sinon enfoncé.
	cancel()
	<-readDone
	c.release()
	if err != nil && !errors.Is(err, context.Canceled) {
		h.opt.Logger.Debug("appareil déconnecté", "appareil", dev.Name, "raison", err)
	}
	conn.Close(websocket.StatusNormalClosure, "")
}

// Disconnect ferme toutes les connexions d'un appareil révoqué et rend tout ce
// qu'il tient. S'il se reconnecte avec son jeton, il est refusé.
func (h *Hub) Disconnect(deviceID string) int {
	h.mu.Lock()
	n := 0
	for c := range h.clients {
		if c.dev.ID == deviceID {
			c.cancel()
			n++
		}
	}
	h.mu.Unlock()
	// Hors du verrou : lever une touche peut attendre la fin de son appui.
	// Un appui lu juste après est rendu à la fermeture de sa connexion.
	if h.engine != nil {
		h.engine.ReleaseAll(deviceID)
	}
	return n
}

func (h *Hub) authenticate(ctx context.Context, conn *websocket.Conn) (security.Device, error) {
	actx, cancel := context.WithTimeout(ctx, h.opt.AuthTimeout)
	defer cancel()
	_, b, err := conn.Read(actx)
	if err != nil {
		return security.Device{}, err
	}
	var m inMsg
	if err := json.Unmarshal(b, &m); err != nil || m.T != "auth" {
		return security.Device{}, errors.New("message auth attendu")
	}
	return h.auth.Authenticate(m.Token)
}
