package hub

import (
	"context"
	"encoding/json"
	"sync/atomic"
	"time"

	"drctouch/internal/actions"
	"drctouch/internal/security"
	"drctouch/internal/state"

	"github.com/coder/websocket"
)

// Un appareil connecté : ce qu'il demande (lecture) et les envois ponctuels.
// Les données du jeu partent de writer.go.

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
	// Theme est le thème choisi sur l'appareil.
	Theme *security.Theme `json:"theme,omitempty"`
}

// client est un appareil connecté.
type client struct {
	h     *Hub
	conn  *websocket.Conn
	dev   security.Device
	act   *actions.Conn // appuis de cette connexion ; nil sans moteur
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
		c.receive(ctx, m)
	}
}

// receive traite un message de la page. Appelé dans l'ordre d'arrivée, il ne bloque pas.
func (c *client) receive(ctx context.Context, m inMsg) {
	switch m.T {
	case "subscribe":
		f := state.PrefixFilter(m.Paths)
		if f == nil {
			f = func(string) bool { return true }
		}
		c.sub.Store(&subscription{filter: f, page: m.Page, gen: c.subGen.Add(1)})
	case "press":
		if c.act == nil {
			return
		}
		// L'appui est enregistré ici, dans l'ordre des messages, puis
		// s'exécute dans sa propre tâche : un appel lent au jeu ne bloque
		// ni la lecture des messages ni les autres boutons, et un
		// relâchement trouve toujours l'appui qu'il termine.
		c.act.PressAsync(ctx, m.Button,
			func(r actions.Result) { c.send(resultMsg(r, m.ID)) }, c.notify)
	case "release":
		if c.act != nil {
			c.act.ReleaseAsync(m.Button, c.notify)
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
			return
		}
		c.h.setMode(m.Name, md, m.On)
	case "audio":
		a := c.h.opt.Audio
		if a == nil {
			return
		}
		// Apply ne bloque pas et garde l'ordre d'arrivée : en faisant
		// glisser un curseur, la dernière valeur l'emporte.
		if err := a.Apply(m.Audio); err != nil {
			c.send(map[string]any{"t": "result", "id": m.ID, "button": "son", "status": actions.StatusError, "message": err.Error()})
		}
	case "theme":
		if c.h.opt.SetTheme == nil || m.Theme == nil {
			return
		}
		// Rare et court : écrit ici, dans l'ordre des messages.
		if err := c.h.opt.SetTheme(c.dev.ID, *m.Theme); err != nil {
			c.h.opt.Logger.Warn("thème non enregistré", "appareil", c.dev.Name, "erreur", err)
			c.send(map[string]any{"t": "result", "id": m.ID, "button": "theme", "status": actions.StatusError, "message": err.Error()})
		}
	case "ping":
		c.send(map[string]any{"t": "pong", "ts": m.TS})
	case "latency":
		c.lat.Store(m.TS)
	}
}

// release rend ce que cette connexion tient encore, et rien de ce que le même
// appareil tient sur une autre.
func (c *client) release() {
	if c.act != nil {
		c.act.Close()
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
