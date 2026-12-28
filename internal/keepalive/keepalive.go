// Package keepalive empêche le personnage de rester inactif pendant une
// longue attente, pour que le jeu ne se mette ni en pause ni en veille.
//
// Toutes les deux à trois minutes (délai tiré au hasard), il joue un geste
// tiré au hasard : allumer puis éteindre la lampe, s'accroupir puis se
// relever, ou les deux dans un ordre au hasard, avec des pauses variables.
// Un geste refusé ou qui n'est pas parti est retenté au bout de 10, 20 puis 40 s.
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
	Result string    `json:"result,omitempty"` // résultat du dernier geste (OK, KEYS_SENT, NOT_FOREGROUND...)
	Retry  bool      `json:"retry,omitempty"`  // le prochain geste est un nouvel essai après un refus
}

// Runner répète des gestes tant qu'il est allumé.
type Runner struct {
	// Délai entre deux gestes, tiré entre Min et Max (2 et 3 min par défaut).
	Min, Max time.Duration
	// Retries : délais des nouveaux essais après un geste refusé (retryDelays par défaut).
	Retries []time.Duration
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

// retryDelays : après ces essais, le rythme normal reprend.
var retryDelays = []time.Duration{10 * time.Second, 20 * time.Second, 40 * time.Second}

// gap : le jeu refuse la même action à moins de 200 ms.
const gap = 250 * time.Millisecond

// done indique qu'un appui est parti : accepté par le jeu, ou touche envoyée.
func done(res string) bool { return res == "OK" || res == "KEYS_SENT" }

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

// Stop éteint (arrêt de DRCTouch).
func (r *Runner) Stop() { r.Set(false) }

func (r *Runner) loop(ctx context.Context, ended chan struct{}) {
	defer close(ended)
	t := time.NewTimer(0)
	defer t.Stop()
	retries := r.Retries
	if retries == nil {
		retries = retryDelays
	}
	if r.Fixed != nil {
		retries = nil // le ping revient déjà toutes les 3 secondes
	}
	tries, owed := 0, ""
	defer func() {
		if owed != "" {
			time.Sleep(gap)
			r.press(owed) // dernière chance de remettre le personnage comme avant
		}
	}()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
		var res string
		res, owed = r.cycle(ctx, owed, r.Plan())
		wait, retry := r.period(), false
		if done(res) || tries >= len(retries) {
			tries = 0
		} else {
			wait, retry = retries[tries], true
			tries++
		}
		r.mu.Lock()
		r.st.Last, r.st.Result, r.st.Retry = time.Now(), res, retry && ctx.Err() == nil
		r.st.Next = time.Now().Add(wait)
		r.mu.Unlock()
		t.Reset(wait)
	}
}

// press joue un appui jusqu'au bout : un arrêt au même moment ne le coupe pas, sinon on ne saurait
// plus si la lampe est allumée.
func (r *Runner) press(button string) string {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	return r.Press(ctx, button)
}

// cycle joue les appuis avec une pause au hasard entre chacun. owed est le second appui d'un geste
// précédent, refusé alors que le premier était passé : il part d'abord, et rien d'autre tant qu'il
// n'est pas passé. Un geste dont le premier appui est refusé est sauté : son second appui seul
// allumerait la lampe au lieu de l'éteindre. Renvoie le premier refus (sinon KEYS_SENT si une touche
// a été envoyée, ou OK), et l'appui encore dû.
func (r *Runner) cycle(ctx context.Context, owed string, buttons []string) (result, stillOwed string) {
	result = "OK"
	play := func(b string) bool {
		res := r.press(b)
		if !done(result) {
			return done(res)
		}
		if res != "OK" {
			result = res
		}
		return done(res)
	}
	// Pause entre deux appuis ; false si l'arrêt est demandé.
	pause := func() bool {
		select {
		case <-ctx.Done():
			return false
		case <-time.After(r.pause()):
			return true
		}
	}
	if owed != "" {
		if !play(owed) {
			return result, owed
		}
		if !pause() {
			return result, ""
		}
	}
	if r.Fixed != nil {
		for i, b := range buttons {
			if i > 0 && !pause() || ctx.Err() != nil {
				break
			}
			play(b)
		}
		return result, ""
	}
	for i := 0; i+1 < len(buttons); i += 2 {
		if i > 0 && !pause() || ctx.Err() != nil {
			break
		}
		if !play(buttons[i]) {
			continue
		}
		if !pause() { // même arrêté, on termine le geste : lampe éteinte, personnage debout
			time.Sleep(gap)
		}
		if !play(buttons[i+1]) {
			return result, buttons[i+1]
		}
	}
	return result, ""
}
