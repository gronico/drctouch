// Package game parle au service gRPC de télémétrie de Star Citizen : lecture
// du flux en continu, liste des actions autorisées et déclenchement d'actions.
package game

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"

	"drctouch/internal/schema"
	"drctouch/internal/state"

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
	LinkBadSecret  Link = "bad_secret" // phrase secrète refusée ou régénérée dans le jeu
	LinkNoSecret   Link = "no_secret"  // le jeu n'a pas encore de phrase secrète
	LinkTooMany    Link = "too_many"   // trop d'essais refusés : le jeu bloque une seconde
	LinkStalled    Link = "stalled"    // plus aucune trame : flux figé, reconnexion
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
	// StallTimeout : sans nouvelle trame pendant ce délai, le flux est
	// considéré comme figé et rouvert (3 s par défaut ; le jeu en envoie 20 par seconde).
	StallTimeout time.Duration
	// SecretPoll : après un refus de la phrase secrète, intervalle de
	// vérification d'une nouvelle phrase (2 s par défaut). On ne réessaie pas
	// avec la même phrase : le jeu la refuserait encore et finirait par bloquer.
	SecretPoll time.Duration
	// SecretRetry : délai maximal avant de réessayer quand même la même phrase
	// (30 s par défaut), au cas où le joueur l'aurait remise dans le jeu.
	SecretRetry time.Duration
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
	if opt.StallTimeout == 0 {
		opt.StallTimeout = 3 * time.Second
	}
	if opt.SecretPoll == 0 {
		opt.SecretPoll = 2 * time.Second
	}
	if opt.SecretRetry == 0 {
		opt.SecretRetry = 30 * time.Second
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
		secret := c.opt.Passphrase()
		received, err := c.streamOnce(ctx)
		if ctx.Err() != nil {
			return
		}
		if received {
			backoff = c.opt.MinBackoff
		}
		link, msg := classify(err)
		c.setLink(link, msg)
		c.opt.Logger.Info("flux de télémétrie interrompu", "liaison", link, "erreur", err, "nouvel essai dans", backoff)
		// Le jeu n'est plus là : on vide l'état pour ne pas afficher de vieilles valeurs.
		c.store.Publish(state.Values{}, time.Now().UnixMilli())
		if link == LinkBadSecret {
			// Phrase refusée (ou régénérée dans le jeu) : attendre qu'elle change
			// dans le profil ou l'administration plutôt que d'insister.
			if !c.waitNewSecret(ctx, secret) {
				return
			}
			continue
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(backoff):
		}
		backoff = min(backoff*2, c.opt.MaxBackoff)
	}
}

// waitNewSecret attend une phrase secrète différente de old, ou SecretRetry.
func (c *Client) waitNewSecret(ctx context.Context, old string) bool {
	deadline := time.After(c.opt.SecretRetry)
	tick := time.NewTicker(c.opt.SecretPoll)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return false
		case <-deadline:
			return true
		case <-tick.C:
			if c.opt.Passphrase() != old {
				return true
			}
		}
	}
}

// errStalled signale un flux ouvert qui n'envoie plus rien.
var errStalled = errors.New("aucune trame reçue : flux figé")

func (c *Client) streamOnce(ctx context.Context) (bool, error) {
	ctx, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)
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
	// Chien de garde : sans trame pendant StallTimeout, on coupe et on rouvre.
	watchdog := time.AfterFunc(c.opt.StallTimeout, func() { cancel(errStalled) })
	defer watchdog.Stop()

	var prev state.Values
	var keep contractKeeper
	flat := state.NewFlattener(c.opt.Mapping)
	received := false
	for {
		m := dynamicpb.NewMessage(c.schema.StreamResponse)
		if err := st.RecvMsg(m); err != nil {
			if errors.Is(context.Cause(ctx), errStalled) {
				return received, errStalled
			}
			return received, err
		}
		watchdog.Reset(c.opt.StallTimeout)
		if !received {
			received = true
			c.setLink(LinkConnected, "")
		}
		timeMs := gameTime(m)
		v := flat.Flatten(m)
		keep.apply(v)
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

// Chemins du contrat suivi. Le jeu n'envoie details qu'une fois par
// revision : il faut garder la dernière copie tant que revision ne change pas.
const (
	contractPrefix   = "actor.state.tracked_contract"
	contractRevision = contractPrefix + ".revision"
	contractDetails  = contractPrefix + ".details"
)

type contractKeeper struct {
	revision any
	details  state.Values
}

func (k *contractKeeper) apply(v state.Values) {
	if !hasAnyPrefix(v, contractPrefix) {
		// Plus de contrat suivi : le message entier est absent.
		k.revision, k.details = nil, nil
		return
	}
	rev := v[contractRevision]
	got := state.Values{}
	for p, x := range v {
		if p == contractDetails || strings.HasPrefix(p, contractDetails+".") {
			got[p] = x
		}
	}
	if len(got) > 0 {
		k.revision, k.details = rev, got
		return
	}
	if k.details != nil && rev == k.revision {
		for p, x := range k.details {
			v[p] = x
		}
	}
}

func hasAnyPrefix(v state.Values, prefix string) bool {
	for p := range v {
		if strings.HasPrefix(p, prefix) {
			return true
		}
	}
	return false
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
	if errors.Is(err, errStalled) {
		return LinkStalled, err.Error()
	}
	s, ok := status.FromError(err)
	if !ok {
		return LinkError, err.Error()
	}
	switch s.Code() {
	case codes.Unauthenticated, codes.PermissionDenied:
		return LinkBadSecret, s.Message()
	case codes.ResourceExhausted:
		return LinkTooMany, s.Message()
	case codes.Unavailable:
		// Le jeu répond UNAVAILABLE quand il n'a pas encore de phrase secrète ;
		// gRPC renvoie le même code quand le jeu est absent. Le message les distingue.
		if m := strings.ToLower(s.Message()); strings.Contains(m, "passphrase") {
			return LinkNoSecret, s.Message()
		}
		return LinkNoGame, s.Message()
	case codes.DeadlineExceeded, codes.Canceled:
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
