// Package actions transforme un appui de bouton venu d'une page en action
// dans le jeu : action native (TriggerGameAction) ou touches simulées.
// Seuls les boutons déclarés dans actions.json peuvent agir : la page envoie
// un identifiant de bouton, jamais une touche ni un nom d'action libre.
package actions

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"grotouch/internal/game"
)

// Protection d'un bouton dangereux.
const (
	ProtectNone    = ""        // un appui suffit
	ProtectHold    = "hold"    // appui long (HoldMs, 1500 ms par défaut)
	ProtectConfirm = "confirm" // appui long puis deuxième appui de confirmation
)

// Mode d'un bouton.
const (
	ModePress = ""     // appui bref
	ModeHold  = "hold" // touche tenue tant que le doigt reste sur le bouton
)

// Statuts renvoyés à la page en plus de ceux du jeu (OK, RATE_LIMITED…).
const (
	StatusKeysSent        = "KEYS_SENT"
	StatusUnknownButton   = "UNKNOWN_BUTTON"
	StatusNotAllowed      = "NOT_ALLOWED"      // appareil en lecture seule
	StatusDebounced       = "DEBOUNCED"        // appui trop rapproché
	StatusHolding         = "HOLDING"          // appui long en cours
	StatusCancelled       = "CANCELLED"        // relâché trop tôt
	StatusConfirmRequired = "CONFIRM_REQUIRED" // deuxième appui attendu
	StatusConfirmExpired  = "CONFIRM_EXPIRED"
	StatusNotForeground   = "NOT_FOREGROUND"
	StatusUnavailable     = "UNAVAILABLE" // ni action native ni touche possible
	StatusError           = "ERROR"
	StatusReleased        = "RELEASED"
)

// Button décrit un bouton dans actions.json.
type Button struct {
	Label string `json:"label,omitempty"`
	// Native est le nom de l'action du jeu (TriggerGameAction).
	Native string `json:"native,omitempty"`
	// Keys est la combinaison de secours ("LAlt+N"), utilisée si l'action
	// native est indisponible ou absente.
	Keys string `json:"keys,omitempty"`
	// Prefer vaut "keys" pour forcer les touches même si l'action native existe.
	Prefer  string `json:"prefer,omitempty"`
	Mode    string `json:"mode,omitempty"`
	Protect string `json:"protect,omitempty"`
	// HoldMs est la durée d'appui exigée pour Protect = hold/confirm.
	HoldMs int `json:"hold_ms,omitempty"`
	// TapMs est la durée d'une frappe simple (60 ms par défaut).
	TapMs int `json:"tap_ms,omitempty"`

	keys []Key
}

// Result est la réponse envoyée à la page pour un appui.
type Result struct {
	Button  string `json:"button"`
	Status  string `json:"status"`
	Via     string `json:"via,omitempty"` // "native" ou "keys"
	Message string `json:"message,omitempty"`
	Token   string `json:"token,omitempty"` // pour CONFIRM_REQUIRED
}

// Game est la partie du client gRPC utile au moteur.
type Game interface {
	Trigger(ctx context.Context, action string, holdMs uint32) (game.TriggerResult, error)
}

// Options règle le moteur.
type Options struct {
	Debounce          time.Duration // 200 ms par défaut : le jeu refuse la même action à moins de 200 ms
	ConfirmWindow     time.Duration // 5 s par défaut
	MaxKeyHold        time.Duration // sécurité : relâche après 10 s
	RequireForeground bool          // touches seulement si le jeu est au premier plan
	Logger            *slog.Logger
	// Audit reçoit chaque action exécutée ou refusée (journal local).
	Audit func(device, button string, r Result)
}

// Engine exécute les appuis. Il est sûr en accès concurrent : chaque
// appareil l'appelle depuis sa propre tâche.
type Engine struct {
	opt     Options
	buttons map[string]*Button
	game    Game
	kb      Keyboard

	mu        sync.Mutex
	available map[string]bool // actions natives proposées par le jeu
	holdable  map[string]bool // actions natives qui acceptent hold_ms
	gameUp    bool
	lastPress map[string]time.Time
	pending   map[string]*pendingPress // device/button → appui en cours
	confirms  map[string]confirmToken  // jeton → bouton à confirmer
}

type pendingPress struct {
	device, button string
	start          time.Time
	timer          *time.Timer
	keysDown       []Key
	done           bool
}

type confirmToken struct {
	device, button string
	expires        time.Time
}

// NewEngine valide les boutons et prépare le moteur.
func NewEngine(buttons map[string]*Button, g Game, kb Keyboard, opt Options) (*Engine, error) {
	if opt.Debounce == 0 {
		opt.Debounce = 200 * time.Millisecond
	}
	if opt.ConfirmWindow == 0 {
		opt.ConfirmWindow = 5 * time.Second
	}
	if opt.MaxKeyHold == 0 {
		opt.MaxKeyHold = 10 * time.Second
	}
	if opt.Logger == nil {
		opt.Logger = slog.Default()
	}
	for id, b := range buttons {
		if b.Native == "" && b.Keys == "" {
			return nil, fmt.Errorf("bouton %q : ni action native ni touches", id)
		}
		if b.Keys != "" {
			k, err := ParseKeys(b.Keys)
			if err != nil {
				return nil, fmt.Errorf("bouton %q : %w", id, err)
			}
			b.keys = k
		}
		switch b.Protect {
		case ProtectNone, ProtectHold, ProtectConfirm:
		default:
			return nil, fmt.Errorf("bouton %q : protection %q inconnue", id, b.Protect)
		}
		switch b.Mode {
		case ModePress, ModeHold:
		default:
			return nil, fmt.Errorf("bouton %q : mode %q inconnu", id, b.Mode)
		}
		if b.Mode == ModeHold && b.Protect != ProtectNone {
			return nil, fmt.Errorf("bouton %q : un bouton maintenu ne peut pas être protégé", id)
		}
		if b.Protect != ProtectNone && b.HoldMs == 0 {
			b.HoldMs = 1500
		}
		if b.TapMs == 0 {
			b.TapMs = 60
		}
	}
	return &Engine{
		opt: opt, buttons: buttons, game: g, kb: kb,
		available: map[string]bool{},
		holdable:  map[string]bool{},
		lastPress: map[string]time.Time{},
		pending:   map[string]*pendingPress{},
		confirms:  map[string]confirmToken{},
	}, nil
}

// Buttons renvoie la configuration des boutons (pour la page).
func (e *Engine) Buttons() map[string]*Button { return e.buttons }

// SetGameActions met à jour la liste des actions natives proposées par le jeu
// (ListTriggerableActions) et indique si le jeu est joignable.
func (e *Engine) SetGameActions(up bool, acts []game.Action) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.gameUp = up
	if acts != nil {
		e.available = make(map[string]bool, len(acts))
		e.holdable = make(map[string]bool)
		for _, a := range acts {
			e.available[a.Name] = true
			if a.Holdable {
				e.holdable[a.Name] = true
			}
		}
	}
}

// MaxNativeHoldMs est la durée maximale d'un appui long natif accepté par le jeu.
const MaxNativeHoldMs = 10000

func (e *Engine) isHoldable(action string) bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.holdable[action]
}

// route choisit la voie d'un bouton : "native", "keys" ou "".
func (e *Engine) route(b *Button) string {
	e.mu.Lock()
	nativeOK := b.Native != "" && e.gameUp && e.available[b.Native]
	e.mu.Unlock()
	switch {
	case b.Prefer == "keys" && b.keys != nil:
		return "keys"
	case nativeOK:
		return "native"
	case b.keys != nil:
		return "keys"
	}
	return ""
}

func key(device, button string) string { return device + "\x00" + button }

func (e *Engine) audit(device, button string, r Result) Result {
	if e.opt.Audit != nil {
		e.opt.Audit(device, button, r)
	}
	return r
}

// Press traite l'appui d'un bouton. Pour un bouton protégé ou maintenu, le
// résultat final arrive par notify (relâchement, fin d'appui long).
func (e *Engine) Press(ctx context.Context, device, button string, canAct bool, notify func(Result)) Result {
	b, ok := e.buttons[button]
	if !ok {
		return e.audit(device, button, Result{Button: button, Status: StatusUnknownButton})
	}
	if !canAct {
		return e.audit(device, button, Result{Button: button, Status: StatusNotAllowed})
	}
	now := time.Now()
	k := key(device, button)
	e.mu.Lock()
	// La limite de 200 ms vient du jeu et ne vaut que pour les actions
	// natives : un bouton « touches seulement » (plus, moins…) peut être
	// tapé plus vite, juste assez espacé pour que les frappes ne se mêlent pas.
	debounce := e.opt.Debounce
	if b.Native == "" || b.Prefer == "keys" {
		debounce = min(debounce, time.Duration(b.TapMs+20)*time.Millisecond)
	}
	if t, ok := e.lastPress[button]; ok && now.Sub(t) < debounce {
		e.mu.Unlock()
		return Result{Button: button, Status: StatusDebounced}
	}
	e.lastPress[button] = now
	if old := e.pending[k]; old != nil && !old.done {
		e.mu.Unlock()
		return Result{Button: button, Status: StatusHolding}
	}
	e.mu.Unlock()

	switch {
	case b.Protect != ProtectNone:
		p := &pendingPress{device: device, button: button, start: now}
		e.mu.Lock()
		e.pending[k] = p
		p.timer = time.AfterFunc(time.Duration(b.HoldMs)*time.Millisecond, func() {
			e.mu.Lock()
			if p.done {
				e.mu.Unlock()
				return
			}
			p.done = true
			delete(e.pending, k)
			e.mu.Unlock()
			if b.Protect == ProtectConfirm {
				tok := newToken()
				e.mu.Lock()
				e.confirms[tok] = confirmToken{device: device, button: button, expires: time.Now().Add(e.opt.ConfirmWindow)}
				e.mu.Unlock()
				notify(Result{Button: button, Status: StatusConfirmRequired, Token: tok})
				return
			}
			notify(e.execute(context.Background(), device, button, b))
		})
		e.mu.Unlock()
		return Result{Button: button, Status: StatusHolding}

	case b.Mode == ModeHold:
		via := e.route(b)
		if via == "native" && !e.isHoldable(b.Native) {
			// Le jeu refuse hold_ms sur cette action : touches si possible,
			// sinon simple appui natif.
			if b.keys != nil {
				via = "keys"
			} else {
				return e.execute(ctx, device, button, b)
			}
		}
		p := &pendingPress{device: device, button: button, start: now}
		if via == "keys" {
			if r, ok := e.checkForeground(button); !ok {
				return e.audit(device, button, r)
			}
			if err := e.kb.Down(b.keys); err != nil {
				return e.audit(device, button, keyError(button, err))
			}
			p.keysDown = b.keys
			// Sécurité : on ne laisse jamais une touche enfoncée indéfiniment.
			p.timer = time.AfterFunc(e.opt.MaxKeyHold, func() { e.Release(device, button, notify) })
		} else if via == "" {
			return e.audit(device, button, Result{Button: button, Status: StatusUnavailable})
		}
		e.mu.Lock()
		e.pending[k] = p
		e.mu.Unlock()
		return Result{Button: button, Status: StatusHolding, Via: via}
	}
	return e.execute(ctx, device, button, b)
}

// Release traite le relâchement d'un bouton.
func (e *Engine) Release(device, button string, notify func(Result)) {
	k := key(device, button)
	e.mu.Lock()
	p := e.pending[k]
	if p == nil || p.done {
		e.mu.Unlock()
		return
	}
	p.done = true
	delete(e.pending, k)
	if p.timer != nil {
		p.timer.Stop()
	}
	e.mu.Unlock()
	b := e.buttons[button]
	if b.Protect != ProtectNone {
		notify(e.audit(device, button, Result{Button: button, Status: StatusCancelled}))
		return
	}
	if p.keysDown != nil {
		if err := e.kb.Up(p.keysDown); err != nil {
			notify(keyError(button, err))
			return
		}
		notify(Result{Button: button, Status: StatusReleased, Via: "keys"})
		return
	}
	// Action native maintenue : le jeu reçoit la durée réelle d'appui.
	held := uint32(time.Since(p.start).Milliseconds())
	notify(e.native(context.Background(), device, button, b, min(max(held, 50), MaxNativeHoldMs)))
}

// Confirm exécute un bouton protégé après son deuxième appui.
func (e *Engine) Confirm(ctx context.Context, device, token string) Result {
	e.mu.Lock()
	c, ok := e.confirms[token]
	delete(e.confirms, token)
	e.mu.Unlock()
	if !ok || c.device != device {
		return Result{Status: StatusConfirmExpired}
	}
	if time.Now().After(c.expires) {
		return e.audit(device, c.button, Result{Button: c.button, Status: StatusConfirmExpired})
	}
	return e.execute(ctx, device, c.button, e.buttons[c.button])
}

// ReleaseAll relâche tout ce qu'un appareil tient encore (déconnexion).
func (e *Engine) ReleaseAll(device string) {
	e.mu.Lock()
	var buttons []string
	for _, p := range e.pending {
		if p.device == device {
			buttons = append(buttons, p.button)
		}
	}
	for tok, c := range e.confirms {
		if c.device == device {
			delete(e.confirms, tok)
		}
	}
	e.mu.Unlock()
	for _, b := range buttons {
		e.mu.Lock()
		p := e.pending[key(device, b)]
		e.mu.Unlock()
		if p == nil {
			continue
		}
		if p.keysDown != nil || e.buttons[b].Protect != ProtectNone {
			e.Release(device, b, func(Result) {})
		} else {
			// Action native maintenue interrompue : on n'envoie rien.
			e.mu.Lock()
			p.done = true
			delete(e.pending, key(device, b))
			e.mu.Unlock()
		}
	}
}

func (e *Engine) execute(ctx context.Context, device, button string, b *Button) Result {
	switch e.route(b) {
	case "native":
		return e.native(ctx, device, button, b, 0)
	case "keys":
		return e.tap(device, button, b)
	}
	return e.audit(device, button, Result{Button: button, Status: StatusUnavailable})
}

func (e *Engine) native(ctx context.Context, device, button string, b *Button, holdMs uint32) Result {
	res, err := e.game.Trigger(ctx, b.Native, holdMs)
	if err != nil {
		if b.keys != nil && b.Mode != ModeHold {
			// Le jeu ne répond pas : on retombe sur les touches.
			e.opt.Logger.Warn("action native en échec, touches utilisées", "bouton", button, "erreur", err)
			return e.tap(device, button, b)
		}
		return e.audit(device, button, Result{Button: button, Status: StatusError, Via: "native", Message: err.Error()})
	}
	return e.audit(device, button, Result{Button: button, Status: res.Status, Via: "native", Message: res.Message})
}

func (e *Engine) checkForeground(button string) (Result, bool) {
	if !e.opt.RequireForeground {
		return Result{}, true
	}
	ok, err := e.kb.GameForeground()
	if err != nil {
		return keyError(button, err), false
	}
	if !ok {
		return Result{Button: button, Status: StatusNotForeground, Via: "keys", Message: ErrNotForeground.Error()}, false
	}
	return Result{}, true
}

func (e *Engine) tap(device, button string, b *Button) Result {
	if r, ok := e.checkForeground(button); !ok {
		return e.audit(device, button, r)
	}
	if err := e.kb.Down(b.keys); err != nil {
		return e.audit(device, button, keyError(button, err))
	}
	time.Sleep(time.Duration(b.TapMs) * time.Millisecond)
	if err := e.kb.Up(b.keys); err != nil {
		return e.audit(device, button, keyError(button, err))
	}
	return e.audit(device, button, Result{Button: button, Status: StatusKeysSent, Via: "keys"})
}

func keyError(button string, err error) Result {
	st := StatusError
	if errors.Is(err, ErrUnsupported) {
		st = StatusUnavailable
	}
	return Result{Button: button, Status: st, Via: "keys", Message: err.Error()}
}

func newToken() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
