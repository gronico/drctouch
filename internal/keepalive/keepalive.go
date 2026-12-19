// Package keepalive empêche le personnage de rester inactif pendant une
// longue attente, pour que le jeu ne se mette ni en pause ni en veille.
//
// Toutes les deux à trois minutes (délai tiré au hasard), il joue un geste
// tiré au hasard : allumer puis éteindre la lampe, s'accroupir puis se
// relever, ou les deux dans un ordre au hasard, avec des pauses variables.
package keepalive

import (
	"context"
	"math/rand/v2"
	"sync"
	"time"
)

// Gesture est un geste : un bouton de actions.json appuyé deux fois (allumer
// puis éteindre, s'accroupir puis se relever).
type Gesture struct {
	Button string
}

// DefaultGestures : la lampe et l'accroupissement.
var DefaultGestures = []Gesture{{"flashlight"}, {"crouch"}}

// Status décrit l'état, pour les tablettes.
type Status struct {
	On     bool      `json:"on"`
	Next   time.Time `json:"next"`             // prochain geste
	Last   time.Time `json:"last"`             // dernier geste
	Result string    `json:"result,omitempty"` // résultat du dernier appui (OK, NOT_FOREGROUND...)
}

// Runner répète des gestes tant qu'il est allumé.
type Runner struct {
	// Délai entre deux gestes, tiré entre Min et Max (2 et 3 min par défaut).
	Min, Max time.Duration
	// Pause entre deux appuis, tirée entre PauseMin et PauseMax (0,8 et 2 s).
	PauseMin, PauseMax time.Duration
	Gestures           []Gesture // DefaultGestures par défaut
	// Fixed, s'il est donné, remplace les gestes : ces boutons, dans cet
	// ordre, à chaque cycle (ping radar automatique).
	Fixed []string
	// Rand renvoie un nombre dans [0, 1) ; math/rand par défaut (tests).
	Rand func() float64
	// Press appuie sur un bouton de actions.json et renvoie son statut.
	Press func(ctx context.Context, button string) string

	mu     sync.Mutex
	st     Status
	cancel context.CancelFunc
	done   chan struct{}
}

func (r *Runner) rnd() float64 {
	if r.Rand != nil {
		return r.Rand()
	}
	return rand.Float64()
}

func between(x float64, lo, hi time.Duration) time.Duration {
	if hi < lo {
		hi = lo
	}
	return lo + time.Duration(x*float64(hi-lo))
}

// period tire le délai avant le prochain geste.
func (r *Runner) period() time.Duration {
	lo, hi := r.Min, r.Max
	if lo <= 0 {
		lo, hi = 2*time.Minute, 3*time.Minute
	}
	return between(r.rnd(), lo, hi)
}

func (r *Runner) pause() time.Duration {
	lo, hi := r.PauseMin, r.PauseMax
	if lo <= 0 && hi <= 0 {
		lo, hi = 800*time.Millisecond, 2*time.Second
	}
	return between(r.rnd(), lo, hi)
}

// Plan tire les appuis d'un cycle : un geste seul, ou tous dans un ordre au
// hasard. Chaque geste est fait de deux appuis du même bouton.
func (r *Runner) Plan() []string {
	if r.Fixed != nil {
		return r.Fixed
	}
	g := r.Gestures
	if g == nil {
		g = DefaultGestures
	}
	if len(g) == 0 {
		return nil
	}
	var chosen []Gesture
	n := len(g) + 1 // un geste précis, ou tous
	k := int(r.rnd() * float64(n))
	if k < len(g) {
		chosen = []Gesture{g[k]}
	} else {
		chosen = append(chosen, g...)
		for i := len(chosen) - 1; i > 0; i-- { // ordre au hasard
			j := int(r.rnd() * float64(i+1))
			chosen[i], chosen[j] = chosen[j], chosen[i]
		}
	}
	var out []string
	for _, c := range chosen {
		out = append(out, c.Button, c.Button)
	}
	return out
}

// Status renvoie l'état actuel.
func (r *Runner) Status() Status {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.st
}

// Set allume ou éteint. Allumé, un premier geste part tout de suite.
func (r *Runner) Set(on bool) {
	r.mu.Lock()
	if on == r.st.On {
		r.mu.Unlock()
		return
	}
	if !on {
		cancel, done := r.cancel, r.done
		r.st = Status{Last: r.st.Last, Result: r.st.Result}
		r.cancel, r.done = nil, nil
		r.mu.Unlock()
		cancel()
		<-done
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	r.cancel, r.done = cancel, make(chan struct{})
	r.st.On, r.st.Next = true, time.Now()
	done := r.done
	r.mu.Unlock()
	go r.loop(ctx, done)
}

// Stop éteint (arrêt de GroTouch).
func (r *Runner) Stop() { r.Set(false) }

func (r *Runner) loop(ctx context.Context, done chan struct{}) {
	defer close(done)
	t := time.NewTimer(0)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
		res := r.cycle(ctx, r.Plan())
		wait := r.period()
		r.mu.Lock()
		r.st.Last, r.st.Result = time.Now(), res
		r.st.Next = time.Now().Add(wait)
		r.mu.Unlock()
		t.Reset(wait)
	}
}

// cycle joue les appuis avec une pause au hasard entre chacun ; renvoie le
// premier statut qui n'est pas un succès.
func (r *Runner) cycle(ctx context.Context, buttons []string) string {
	worst := "OK"
	// Arrêt au milieu d'un geste (lampe allumée, personnage accroupi) : on
	// joue tout de suite le second appui pour remettre le personnage comme avant.
	paired := r.Fixed == nil
	finish := func(i int) {
		if paired && i%2 == 0 && i+1 < len(buttons) {
			c, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			r.Press(c, buttons[i+1])
		}
	}
	for i, b := range buttons {
		if ctx.Err() != nil {
			return worst
		}
		res := r.Press(ctx, b)
		if worst == "OK" && res != "OK" && res != "KEYS_SENT" {
			worst = res
		}
		if i < len(buttons)-1 {
			select {
			case <-ctx.Done():
				finish(i)
				return worst
			case <-time.After(r.pause()):
			}
		}
	}
	return worst
}
