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

	"drctouch/internal/game"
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
	StatusDebounced       = "DEBOUNCED"        // appui trop rapproché
	StatusHolding         = "HOLDING"          // appui long en cours
	StatusCancelled       = "CANCELLED"        // relâché trop tôt
	StatusConfirmRequired = "CONFIRM_REQUIRED" // deuxième appui attendu
	StatusConfirmExpired  = "CONFIRM_EXPIRED"
	StatusNotForeground   = "NOT_FOREGROUND"
	StatusUnavailable     = "UNAVAILABLE" // ni action native ni touche possible
	StatusError           = "ERROR"
	StatusReleased        = "RELEASED"
	StatusWrongMode       = "WRONG_MODE" // only_mode : le jeu est dans un autre mode, ou ne dit rien ; vaisseau changé en pleine suite
)

// Button décrit un bouton dans actions.json.
type Button struct {
	Label string `json:"label,omitempty"`
	// Native est le nom de l'action du jeu (TriggerGameAction).
	Native string `json:"native,omitempty"`
	// Keys est la combinaison de secours ("LAlt+N"), utilisée si l'action
	// native est indisponible ou absente.
	Keys string `json:"keys,omitempty"`
	// GameAction est le nom de l'action dans les réglages de touches du jeu : si le joueur y a choisi
	// une autre touche, elle remplace Keys (SetGameKeys).
	GameAction string `json:"game_action,omitempty"`
	// Prefer vaut "keys" pour forcer les touches même si l'action native existe.
	Prefer  string `json:"prefer,omitempty"`
	Mode    string `json:"mode,omitempty"`
	Protect string `json:"protect,omitempty"`
	// Danger donne au bouton l'aspect rouge d'un bouton protégé, sans exiger d'appui long.
	Danger bool `json:"danger,omitempty"`
	// HoldMs est la durée d'appui exigée pour Protect = hold/confirm.
	HoldMs int `json:"hold_ms,omitempty"`
	// TapMs est la durée d'une frappe simple (60 ms par défaut).
	TapMs int `json:"tap_ms,omitempty"`
	// OnlyMode est le seul mode opérateur du jeu (MISSILE…) où le bouton part ; refusé sans état récent.
	OnlyMode string `json:"only_mode,omitempty"`
	// CountDown fait du bouton le « moins » d'une valeur que les touches par défaut du jeu ne savent pas baisser.
	CountDown *CountDown `json:"count_down,omitempty"`

	keys  []Key
	count *counter // compte commun d'un « moins », de son « plus » et de sa remise à un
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
	// State donne le mode et le vaisseau du dernier état reçu ; false s'il est absent ou trop vieux.
	State func() (GameState, bool)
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

	counters []*counter // un par bouton « moins »

	mu        sync.Mutex
	available map[string]bool    // actions natives proposées par le jeu
	holdable  map[string]bool    // actions natives qui acceptent hold_ms
	gameKeys  map[string]GameKey // touches choisies dans le jeu, par nom d'action
	gameUp    bool
	lastPress map[string]time.Time
	pending   map[string]*pendingPress // device/button → appui en cours
	lanes     map[string]chan struct{} // device/button → fin du dernier appui tenu (touches rendues)
	confirms  map[string]confirmToken  // jeton → bouton à confirmer
	lastConn  uint64                   // numéro de la dernière connexion ouverte (Connect)
}

// confirmKept : temps pendant lequel une demande de confirmation expirée est encore reconnue.
const confirmKept = time.Minute

type confirmToken struct {
	device, button string
	conn           *Conn // connexion qui l'a demandé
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
		if b.Native == "" && b.Keys == "" && b.CountDown == nil {
			return nil, fmt.Errorf("bouton %q : ni action native ni touches", id)
		}
		if b.Keys != "" {
			k, err := ParseKeys(b.Keys)
			if err != nil {
				return nil, fmt.Errorf("bouton %q : %w", id, err)
			}
			b.keys = k
		}
		if b.GameAction != "" && b.keys == nil {
			return nil, fmt.Errorf("bouton %q : game_action demande aussi keys, la touche de secours", id)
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
		if b.Mode == ModeHold && (b.OnlyMode != "" || b.CountDown != nil) {
			return nil, fmt.Errorf("bouton %q : only_mode et count_down demandent un appui simple", id)
		}
		if b.Protect != ProtectNone && b.HoldMs == 0 {
			b.HoldMs = 1500
		}
		if b.TapMs == 0 {
			b.TapMs = 60
		}
	}
	counters, err := linkCounters(buttons)
	if err != nil {
		return nil, err
	}
	return &Engine{
		opt: opt, buttons: buttons, game: g, kb: kb, counters: counters,
		available: map[string]bool{},
		holdable:  map[string]bool{},
		lastPress: map[string]time.Time{},
		pending:   map[string]*pendingPress{},
		lanes:     map[string]chan struct{}{},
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

// GameKey est la touche choisie par le joueur dans le jeu pour une action.
type GameKey struct {
	Keys []Key
	Hold bool // action active tant que la touche est tenue, au lieu d'une bascule
}

// holdTap : durée d'une frappe pour une action à maintenir, assez longue pour qu'elle se voie.
const holdTap = 1500 * time.Millisecond

// SetGameKeys donne les touches choisies dans le jeu. Un bouton sans touche ici garde Keys.
func (e *Engine) SetGameKeys(keys map[string]GameKey) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.gameKeys = keys
}

// keysOf renvoie les touches d'un bouton et la durée d'une frappe.
func (e *Engine) keysOf(b *Button) ([]Key, time.Duration) {
	tap := time.Duration(b.TapMs) * time.Millisecond
	e.mu.Lock()
	k, ok := e.gameKeys[b.GameAction]
	e.mu.Unlock()
	if b.GameAction == "" || !ok {
		return b.keys, tap
	}
	if k.Hold {
		tap = max(tap, holdTap)
	}
	return k.Keys, tap
}

// MaxNativeHoldMs est la durée maximale d'un appui long natif accepté par le jeu.
const MaxNativeHoldMs = 10000

// route choisit la voie d'un bouton : "native", "keys" ou "".
func (e *Engine) route(b *Button) string {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.routeLocked(b)
}

// routeLocked est route, verrou déjà pris.
func (e *Engine) routeLocked(b *Button) string {
	nativeOK := b.Native != "" && e.gameUp && e.available[b.Native]
	switch {
	case b.CountDown != nil, b.Prefer == "keys" && b.keys != nil:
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
	if r, ok := e.checkMode(button, b, "native"); !ok {
		return e.audit(device, button, r)
	}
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
	if b.count != nil {
		return e.audit(device, button, e.countTap(button, b))
	}
	r, _ := e.stroke(button, b)
	return e.audit(device, button, r)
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
