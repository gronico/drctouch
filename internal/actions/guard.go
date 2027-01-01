package actions

import (
	"fmt"
	"sync"
	"time"
)

// Garde du mode opérateur (only_mode) et compte partagé (count_down).
//
// Certaines touches du jeu changent de sens selon le mode : G ajoute un missile en mode MISSILE, et change
// les cardans ailleurs. Un bouton à only_mode ne part donc que si le dernier état reçu du jeu est dans ce mode.

// strokeGap sépare deux frappes d'un même compte : le jeu doit voir chaque touche se lever.
const strokeGap = 60 * time.Millisecond

// GameState est la partie de l'état du jeu utile à la garde.
type GameState struct {
	Mode string // actor.state.operator_mode ; vide : inconnu
	Ship string // vehicle.class_name ; vide : inconnu
}

// CountDown décrit un bouton « moins » pour une valeur que les touches par défaut du jeu ne savent pas baisser : remise à un (Reset),
// puis autant de « plus » (Plus) qu'il faut. Les deux sont des boutons d'actions.json, au clavier.
type CountDown struct {
	Reset string `json:"reset"`
	Plus  string `json:"plus"`
}

// counter est le compte commun à un « moins », son « plus » et sa remise à un, pour tous les appareils.
type counter struct {
	reset, plus *Button

	seq  sync.Mutex // une suite de frappes à la fois ; pris avant mu
	last time.Time  // fin de la dernière frappe (sous seq)

	mu    sync.Mutex
	n     int    // valeur estimée, un au départ
	ship  string // vaisseau de ce compte
	visit int    // change avec le vaisseau : une suite commencée dans l'ancien s'arrête
}

// linkCounters relie chaque « moins » à ses deux boutons, déjà validés un par un.
func linkCounters(buttons map[string]*Button) ([]*counter, error) {
	for _, b := range buttons {
		b.count = nil // boutons déjà passés dans un autre moteur
	}
	var out []*counter
	for id, b := range buttons {
		if b.CountDown == nil {
			continue
		}
		if b.Native != "" || b.Keys != "" {
			return nil, fmt.Errorf("bouton %q : count_down remplace native et keys", id)
		}
		c := &counter{reset: buttons[b.CountDown.Reset], plus: buttons[b.CountDown.Plus], n: 1}
		if c.reset == c.plus {
			return nil, fmt.Errorf("bouton %q : count_down demande deux boutons différents, reset et plus", id)
		}
		for _, x := range []*Button{c.reset, c.plus} {
			if x == nil || x.keys == nil || x.Native != "" || x.Mode != ModePress || x.count != nil || x.OnlyMode != b.OnlyMode {
				return nil, fmt.Errorf("bouton %q : count_down demande deux boutons au clavier, à appui simple, avec le même only_mode", id)
			}
			x.count = c
		}
		b.count = c
		out = append(out, c)
	}
	return out, nil
}

// ShipChanged remet les comptes à un : le joueur est entré dans un vaisseau, ou en est sorti.
func (e *Engine) ShipChanged() {
	for _, c := range e.counters {
		c.mu.Lock()
		c.n, c.ship = 1, ""
		c.visit++
		c.mu.Unlock()
	}
}

// state lit le dernier état du jeu ; false s'il est absent ou trop vieux.
func (e *Engine) state() (GameState, bool) {
	if e.opt.State == nil {
		return GameState{}, false
	}
	return e.opt.State()
}

// checkMode applique only_mode : sans état récent, c'est non.
func (e *Engine) checkMode(button string, b *Button, via string) (Result, bool) {
	if b.OnlyMode == "" {
		return Result{}, true
	}
	st, ok := e.state()
	switch {
	case !ok || st.Mode == "":
		return Result{Button: button, Status: StatusWrongMode, Via: via, Message: "mode du jeu inconnu, il faut " + b.OnlyMode}, false
	case st.Mode != b.OnlyMode:
		return Result{Button: button, Status: StatusWrongMode, Via: via, Message: "le jeu est en mode " + st.Mode + ", il faut " + b.OnlyMode}, false
	}
	return Result{}, true
}

// stroke frappe une fois les touches de b pour l'appui sur button, après avoir vérifié le mode et le premier
// plan. sent : la touche a été enfoncée dans le jeu, même si la suite a échoué.
func (e *Engine) stroke(button string, b *Button) (r Result, sent bool) {
	if r, ok := e.checkMode(button, b, "keys"); !ok {
		return r, false
	}
	if r, ok := e.checkForeground(button); !ok {
		return r, false
	}
	keys, tap := e.keysOf(b)
	if err := e.kb.Down(keys); err != nil {
		return keyError(button, err), false
	}
	time.Sleep(tap)
	if err := e.kb.Up(keys); err != nil {
		return keyError(button, err), true
	}
	return Result{Button: button, Status: StatusKeysSent, Via: "keys"}, true
}

// countTap joue un appui sur « plus », la remise à un ou « moins », sans jamais mêler deux suites.
func (e *Engine) countTap(button string, b *Button) Result {
	c := b.count
	c.seq.Lock()
	defer c.seq.Unlock()
	n, visit := c.sync(e.state())
	steps := []*Button{b}
	if b.CountDown != nil {
		steps = []*Button{c.reset}
		for range max(1, n-1) - 1 {
			steps = append(steps, c.plus)
		}
	}
	var r Result
	for i, x := range steps {
		time.Sleep(time.Until(c.last.Add(strokeGap)))
		if _, now := c.sync(e.state()); now != visit {
			r = Result{Button: button, Status: StatusWrongMode, Via: "keys", Message: "le vaisseau a changé"}
		} else {
			var sent bool
			if r, sent = e.stroke(button, x); sent {
				c.last = time.Now()
				c.sent(x, visit)
			}
		}
		if r.Status != StatusKeysSent {
			if i > 0 {
				r.Message += fmt.Sprintf(" ; arrêté après %d frappes sur %d", i, len(steps))
			}
			break
		}
	}
	return r
}

// sync suit le vaisseau du dernier état, et renvoie le compte avec le numéro de ce passage à bord.
func (c *counter) sync(st GameState, ok bool) (n, visit int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if ok && st.Ship != "" && st.Ship != c.ship {
		if c.ship != "" {
			c.n = 1
			c.visit++
		}
		c.ship = st.Ship
	}
	return c.n, c.visit
}

// sent note une frappe partie, sauf si le vaisseau a changé entre-temps.
func (c *counter) sent(b *Button, visit int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	switch {
	case c.visit != visit:
	case b == c.reset:
		c.n = 1
	default:
		c.n++
	}
}
