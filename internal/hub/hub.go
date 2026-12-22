// Package hub relie les pages ouvertes sur les appareils au reste du
// serveur, par WebSocket. Chaque appareil a sa propre tâche et ne reçoit que
// les chemins de la page qu'il affiche : un appareil lent ou figé ne ralentit
// jamais les autres ni la lecture du jeu.
package hub

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"sort"
	"sync"
	"sync/atomic"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/security"
	"drctouch/internal/state"

	"github.com/coder/websocket"
)

// Messages venant de la page.
type inMsg struct {
	T      string   `json:"t"`
	Token  string   `json:"token,omitempty"`
	Paths  []string `json:"paths,omitempty"`
	Page   string   `json:"page,omitempty"`
	Button string   `json:"button,omitempty"`
	ID     int64    `json:"id,omitempty"`
	TS     int64    `json:"ts,omitempty"`
	On     bool     `json:"on,omitempty"`
	Name   string   `json:"name,omitempty"`
	// Audio est une commande de la page Son (voir audio.Command).
	Audio json.RawMessage `json:"audio,omitempty"`
}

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
	Audio  AudioSource
	Logger *slog.Logger
	// SkipRequestCheck désactive CheckRequest (tests uniquement).
	SkipRequestCheck bool
}

// Mode est un automatisme : son état et de quoi l'allumer ou l'éteindre.
type Mode struct {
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

	mu      sync.Mutex
	clients map[*client]struct{}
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
	return &Hub{opt: opt, store: store, engine: engine, auth: auth, clients: map[*client]struct{}{}}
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

type client struct {
	h     *Hub
	conn  *websocket.Conn
	dev   security.Device
	since time.Time
	// sub est remplacé d'un bloc à chaque « subscribe » : filtre, page et
	// numéro changent ensemble, sans fenêtre où l'écrivain verrait l'un sans l'autre.
	sub    atomic.Pointer[subscription]
	subGen atomic.Uint64
	lat    atomic.Int64
	out    chan any // résultats d'actions, réponses ping : envois ponctuels
	cancel context.CancelFunc
}

// subscription est l'abonnement courant d'un appareil.
type subscription struct {
	filter func(string) bool
	page   string
	gen    uint64
}

func (c *client) info() ClientInfo {
	p := ""
	if sp := c.sub.Load(); sp != nil {
		p = sp.page
	}
	return ClientInfo{Device: c.dev.ID, Name: c.dev.Name, Page: p, Since: c.since, LatencyMs: c.lat.Load()}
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
	err = c.writeLoop(ctx)
	// Touches rendues seulement quand la lecture est finie : un appui lu au
	// dernier moment resterait sinon enfoncé.
	cancel()
	<-readDone
	if h.engine != nil {
		h.engine.ReleaseAll(dev.ID)
	}
	if err != nil && !errors.Is(err, context.Canceled) {
		h.opt.Logger.Debug("appareil déconnecté", "appareil", dev.Name, "raison", err)
	}
	conn.Close(websocket.StatusNormalClosure, "")
}

// Disconnect ferme toutes les connexions d'un appareil (révocation ou
// changement de rôle). L'appareil se reconnecte avec son jeton : il est
// refusé s'il a été révoqué, ou reprend avec son nouveau rôle.
func (h *Hub) Disconnect(deviceID string) int {
	h.mu.Lock()
	defer h.mu.Unlock()
	n := 0
	for c := range h.clients {
		if c.dev.ID == deviceID {
			c.cancel()
			n++
		}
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

func (c *client) readLoop(ctx context.Context) {
	for {
		_, b, err := c.conn.Read(ctx)
		if err != nil {
			return
		}
		var m inMsg
		if json.Unmarshal(b, &m) != nil {
			continue
		}
		switch m.T {
		case "subscribe":
			f := state.PrefixFilter(m.Paths)
			if f == nil {
				f = func(string) bool { return true }
			}
			c.sub.Store(&subscription{filter: f, page: m.Page, gen: c.subGen.Add(1)})
		case "press":
			if c.h.engine == nil {
				continue
			}
			// L'appui est enregistré ici, dans l'ordre des messages, puis
			// s'exécute dans sa propre tâche : un appel lent au jeu ne bloque
			// ni la lecture des messages ni les autres boutons, et un
			// relâchement trouve toujours l'appui qu'il termine.
			c.h.engine.PressAsync(ctx, c.dev.ID, m.Button, c.dev.CanAct(),
				func(r actions.Result) { c.send(resultMsg(r, m.ID)) }, c.notify)
		case "release":
			if c.h.engine != nil {
				c.h.engine.ReleaseAsync(c.dev.ID, m.Button, c.notify)
			}
		case "confirm":
			if c.h.engine != nil {
				go func(m inMsg) {
					r := c.h.engine.Confirm(ctx, c.dev.ID, m.Token)
					c.send(resultMsg(r, m.ID))
				}(m)
			}
		case "mode":
			md, ok := c.h.opt.Modes[m.Name]
			if !ok {
				continue
			}
			if !c.dev.CanAct() {
				c.send(map[string]any{"t": "result", "id": m.ID, "button": m.Name, "status": actions.StatusNotAllowed})
				continue
			}
			go md.Set(m.On)
		case "audio":
			a := c.h.opt.Audio
			if a == nil {
				continue
			}
			if !c.dev.CanAct() {
				c.send(map[string]any{"t": "result", "id": m.ID, "button": "son", "status": actions.StatusNotAllowed})
				continue
			}
			// Apply ne bloque pas et garde l'ordre d'arrivée : en faisant
			// glisser un curseur, la dernière valeur l'emporte.
			if err := a.Apply(m.Audio); err != nil {
				c.send(map[string]any{"t": "result", "id": m.ID, "button": "son", "status": actions.StatusError, "message": err.Error()})
			}
		case "ping":
			c.send(map[string]any{"t": "pong", "ts": m.TS})
		case "latency":
			c.lat.Store(m.TS)
		}
	}
}

func (c *client) notify(r actions.Result) { c.send(resultMsg(r, 0)) }

// send met un message ponctuel en file ; si la file est pleine (appareil
// figé), le message est abandonné plutôt que de bloquer l'appelant.
func (c *client) send(m any) {
	select {
	case c.out <- m:
	default:
	}
}

func resultMsg(r actions.Result, id int64) map[string]any {
	return map[string]any{"t": "result", "id": id, "button": r.Button, "status": r.Status, "via": r.Via, "message": r.Message, "token": r.Token}
}

func (c *client) write(ctx context.Context, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	wctx, cancel := context.WithTimeout(ctx, c.h.opt.WriteTimeout)
	defer cancel()
	return c.conn.Write(wctx, websocket.MessageText, b)
}

func (c *client) writeLoop(ctx context.Context) error {
	// Abonnement aux événements avant « hello » : un événement émis juste
	// après la connexion n'est pas perdu.
	events, unsub := c.h.store.Subscribe(64)
	defer unsub()
	hello := map[string]any{}
	if c.h.opt.Hello != nil {
		hello = c.h.opt.Hello(c.dev)
	}
	hello["t"] = "hello"
	hello["device"] = map[string]any{"id": c.dev.ID, "name": c.dev.Name, "role": c.dev.Role}
	if err := c.write(ctx, hello); err != nil {
		return err
	}
	var sent state.Values
	var lastSeq, lastGen uint64
	lastLink := ""
	lastModes := map[string]string{}
	tick := time.NewTicker(c.h.opt.Interval)
	defer tick.Stop()
	flush := func() error {
		sp := c.sub.Load()
		if sp == nil {
			return nil
		}
		f := sp.filter
		snap := c.h.store.Current()
		// Premier envoi ou changement de page : état complet de la page.
		if sp.gen != lastGen || sent == nil {
			lastGen = sp.gen
			sent = state.Select(snap.Values, f)
			lastSeq = snap.Seq
			return c.write(ctx, map[string]any{"t": "state", "seq": snap.Seq, "time_ms": snap.TimeMs, "values": sent})
		}
		if snap.Seq == lastSeq {
			return nil
		}
		lastSeq = snap.Seq
		d := state.Diff(sent, snap.Values, f)
		if len(d) == 0 {
			return nil
		}
		next := make(state.Values, len(sent)+len(d))
		for k, v := range sent {
			next[k] = v
		}
		for k, v := range d {
			if v == nil {
				delete(next, k)
			} else {
				next[k] = v
			}
		}
		sent = next
		return c.write(ctx, map[string]any{"t": "delta", "seq": snap.Seq, "time_ms": snap.TimeMs, "values": d})
	}
	linkMsg := func() error {
		st, msg := c.h.opt.Link()
		if st+msg == lastLink {
			return nil
		}
		lastLink = st + msg
		return c.write(ctx, map[string]any{"t": "link", "game": st, "message": msg})
	}
	kaMsg := func() error {
		for name, md := range c.h.opt.Modes {
			st := md.Status()
			b, _ := json.Marshal(st)
			if string(b) == lastModes[name] {
				continue
			}
			lastModes[name] = string(b)
			if err := c.write(ctx, map[string]any{"t": "mode", "name": name, "state": st}); err != nil {
				return err
			}
		}
		return nil
	}
	// Page Son : état du mélangeur quand il change, niveaux à chaque envoi.
	var audioVer uint64
	var audioStop func()
	var lastLevels json.RawMessage
	defer func() {
		if audioStop != nil {
			audioStop()
		}
	}()
	audioMsg := func() error {
		a := c.h.opt.Audio
		if a == nil {
			return nil
		}
		sp := c.sub.Load()
		if sp == nil || sp.page != AudioPage {
			if audioStop != nil {
				audioStop()
				audioStop, audioVer, lastLevels = nil, 0, nil
			}
			return nil
		}
		if audioStop == nil {
			audioStop = a.Watch()
		}
		if v, st := a.Snapshot(); v != audioVer {
			audioVer = v
			if err := c.write(ctx, map[string]any{"t": "audio", "state": st}); err != nil {
				return err
			}
		}
		if lv := a.Levels(); lv != nil && !bytes.Equal(lv, lastLevels) {
			lastLevels = lv
			return c.write(ctx, map[string]any{"t": "levels", "levels": lv})
		}
		return nil
	}
	if err := linkMsg(); err != nil {
		return err
	}
	if err := kaMsg(); err != nil {
		return err
	}
	if err := flush(); err != nil {
		return err
	}
	if err := audioMsg(); err != nil {
		return err
	}
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case ev, ok := <-events:
			if !ok {
				return nil
			}
			if err := c.write(ctx, map[string]any{"t": "event", "event": ev}); err != nil {
				return err
			}
		case m := <-c.out:
			if err := c.write(ctx, m); err != nil {
				return err
			}
		case <-tick.C:
			if err := linkMsg(); err != nil {
				return err
			}
			if err := kaMsg(); err != nil {
				return err
			}
			if err := flush(); err != nil {
				return err
			}
			if err := audioMsg(); err != nil {
				return err
			}
		}
	}
}
