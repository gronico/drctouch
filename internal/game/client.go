// Package game parle au service gRPC de télémétrie de Star Citizen : lecture
// du flux en continu, liste des actions autorisées et déclenchement d'actions.
package game

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"grotouch/internal/schema"
	"grotouch/internal/state"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/types/dynamicpb"
)

// DefaultAddress est l'adresse par défaut du service de télémétrie du jeu.
const DefaultAddress = "127.0.0.1:2942"

// Link décrit l'état de la liaison avec le jeu, affiché sur les pages.
type Link string

const (
	LinkConnecting Link = "connecting" // tentative de connexion
	LinkConnected  Link = "connected"  // flux reçu
	LinkNoGame     Link = "no_game"    // jeu absent ou télémétrie désactivée
	LinkBadSecret  Link = "bad_secret" // phrase secrète refusée
	LinkError      Link = "error"      // autre erreur
)

// Action est une action que le jeu accepte via TriggerGameAction.
type Action struct {
	Name     string `json:"name"`
	Category string `json:"category"`
	Holdable bool   `json:"holdable"`
}

// TriggerResult est la réponse du jeu à TriggerGameAction.
type TriggerResult struct {
	Status  string `json:"status"` // OK, RATE_LIMITED, MAP_INACTIVE, FILTERED…
	Message string `json:"message,omitempty"`
}

// Options configure le client.
type Options struct {
	Address    string
	Passphrase func() string // lue à chaque connexion : elle peut changer
	Mapping    state.Mapping
	// Délais de reconnexion : d'abord MinBackoff, puis doublé jusqu'à MaxBackoff.
	MinBackoff time.Duration
	MaxBackoff time.Duration
	// CallTimeout borne chaque appel TriggerGameAction ou ListTriggerableActions.
	CallTimeout time.Duration
	Logger      *slog.Logger
}

// Client maintient une seule connexion au jeu, partagée par tous les appareils.
type Client struct {
	opt    Options
	schema *schema.Schema
	store  *state.Store
	conn   *grpc.ClientConn

	mu     sync.RWMutex
	link   Link
	err    string
	onLink func(Link, string)
}

// New prépare un client ; la connexion réelle se fait dans Run.
func New(opt Options, sch *schema.Schema, store *state.Store) (*Client, error) {
	if opt.Address == "" {
		opt.Address = DefaultAddress
	}
	if opt.MinBackoff == 0 {
		opt.MinBackoff = 2 * time.Second
	}
	if opt.MaxBackoff == 0 {
		opt.MaxBackoff = 10 * time.Second
	}
	if opt.CallTimeout == 0 {
		opt.CallTimeout = 500 * time.Millisecond
	}
	if opt.Logger == nil {
		opt.Logger = slog.Default()
	}
	if opt.Passphrase == nil {
		opt.Passphrase = func() string { return "" }
	}
	conn, err := grpc.NewClient(opt.Address, grpc.WithTransportCredentials(insecure.NewCredentials()))
	if err != nil {
		return nil, err
	}
	return &Client{opt: opt, schema: sch, store: store, conn: conn, link: LinkConnecting}, nil
}

// Close ferme la connexion.
func (c *Client) Close() error { return c.conn.Close() }

// OnLink enregistre une fonction appelée à chaque changement de liaison.
func (c *Client) OnLink(f func(Link, string)) {
	c.mu.Lock()
	c.onLink = f
	c.mu.Unlock()
}

// Link renvoie l'état de la liaison et le dernier message d'erreur.
func (c *Client) Link() (Link, string) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.link, c.err
}

func (c *Client) setLink(l Link, msg string) {
	c.mu.Lock()
	changed := c.link != l || c.err != msg
	c.link, c.err = l, msg
	f := c.onLink
	c.mu.Unlock()
	if changed && f != nil {
		f(l, msg)
	}
}

func (c *Client) authCtx(ctx context.Context) context.Context {
	if p := c.opt.Passphrase(); p != "" {
		return metadata.AppendToOutgoingContext(ctx, "authorization", "Bearer "+p)
	}
	return ctx
}

// Run lit le flux jusqu'à l'annulation de ctx, en se reconnectant tout seul.
func (c *Client) Run(ctx context.Context) {
	backoff := c.opt.MinBackoff
	for ctx.Err() == nil {
		c.setLink(LinkConnecting, "")
		received, err := c.streamOnce(ctx)
		if ctx.Err() != nil {
			return
		}
		if received {
			backoff = c.opt.MinBackoff
		}
		c.setLink(classify(err))
		c.opt.Logger.Info("flux de télémétrie interrompu", "erreur", err, "nouvel essai dans", backoff)
		// Le jeu n'est plus là : on vide l'état pour ne pas afficher de vieilles valeurs.
		c.store.Publish(state.Values{}, time.Now().UnixMilli())
		select {
		case <-ctx.Done():
			return
		case <-time.After(backoff):
		}
		backoff = min(backoff*2, c.opt.MaxBackoff)
	}
}

func (c *Client) streamOnce(ctx context.Context) (bool, error) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	desc := &grpc.StreamDesc{StreamName: "TelemetryStream", ServerStreams: true}
	st, err := c.conn.NewStream(c.authCtx(ctx), desc, schema.MethodStream)
	if err != nil {
		return false, err
	}
	if err := st.SendMsg(dynamicpb.NewMessage(c.schema.StreamRequest)); err != nil {
		return false, err
	}
	if err := st.CloseSend(); err != nil {
		return false, err
	}
	var prev state.Values
	received := false
	for {
		m := dynamicpb.NewMessage(c.schema.StreamResponse)
		if err := st.RecvMsg(m); err != nil {
			return received, err
		}
		if !received {
			received = true
			c.setLink(LinkConnected, "")
		}
		timeMs := gameTime(m)
		v := state.Flatten(m, c.opt.Mapping)
		c.store.Publish(v, timeMs)
		for _, ev := range state.GameEvents(m, timeMs) {
			c.store.Emit(ev)
		}
		for _, ev := range state.Derive(prev, v, timeMs) {
			c.store.Emit(ev)
		}
		prev = v
	}
}

// gameTime lit header.game_time_unix_ms (5.0) ou prend l'heure du PC (4.10.3).
func gameTime(m protoreflect.Message) int64 {
	if hfd := m.Descriptor().Fields().ByName("header"); hfd != nil && m.Has(hfd) {
		h := m.Get(hfd).Message()
		if tfd := h.Descriptor().Fields().ByName("game_time_unix_ms"); tfd != nil && h.Has(tfd) {
			return h.Get(tfd).Int()
		}
	}
	return time.Now().UnixMilli()
}

func classify(err error) (Link, string) {
	if err == nil {
		return LinkNoGame, ""
	}
	s, ok := status.FromError(err)
	if !ok {
		return LinkError, err.Error()
	}
	switch s.Code() {
	case codes.Unauthenticated, codes.PermissionDenied:
		return LinkBadSecret, s.Message()
	case codes.Unavailable, codes.DeadlineExceeded, codes.Canceled:
		return LinkNoGame, s.Message()
	}
	return LinkError, s.Message()
}

// ListActions demande au jeu la liste des actions qu'il accepte.
func (c *Client) ListActions(ctx context.Context) ([]Action, error) {
	ctx, cancel := context.WithTimeout(c.authCtx(ctx), 2*c.opt.CallTimeout)
	defer cancel()
	req := dynamicpb.NewMessage(c.schema.ListRequest)
	rep := dynamicpb.NewMessage(c.schema.ListReply)
	if err := c.conn.Invoke(ctx, schema.MethodListAction, req, rep); err != nil {
		return nil, err
	}
	fd := rep.Descriptor().Fields().ByName("actions")
	if fd == nil {
		return nil, errors.New("réponse ListTriggerableActions sans champ actions")
	}
	list := rep.Get(fd).List()
	out := make([]Action, 0, list.Len())
	for i := 0; i < list.Len(); i++ {
		v := state.Flatten(list.Get(i).Message(), nil)
		name, _ := v["action_name"].(string)
		cat, _ := v["category"].(string)
		hold, _ := v["holdable"].(bool)
		out = append(out, Action{Name: name, Category: cat, Holdable: hold})
	}
	return out, nil
}

// Trigger déclenche une action du jeu. holdMs = 0 pour un appui simple.
func (c *Client) Trigger(ctx context.Context, action string, holdMs uint32) (TriggerResult, error) {
	ctx, cancel := context.WithTimeout(c.authCtx(ctx), c.opt.CallTimeout)
	defer cancel()
	req := dynamicpb.NewMessage(c.schema.TriggerRequest)
	fields := req.Descriptor().Fields()
	req.Set(fields.ByName("action_name"), protoreflect.ValueOfString(action))
	if holdMs > 0 {
		req.Set(fields.ByName("hold_ms"), protoreflect.ValueOfUint32(holdMs))
	}
	rep := dynamicpb.NewMessage(c.schema.TriggerReply)
	if err := c.conn.Invoke(ctx, schema.MethodTrigger, req, rep); err != nil {
		return TriggerResult{}, fmt.Errorf("TriggerGameAction %s : %w", action, err)
	}
	v := state.Flatten(rep, nil)
	st, _ := v["status"].(string)
	if st == "" {
		st = "UNSPECIFIED"
	}
	msg, _ := v["message"].(string)
	return TriggerResult{Status: st, Message: msg}, nil
}
