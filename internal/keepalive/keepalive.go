// Package keepalive empêche le personnage de rester inactif pendant une
// longue attente, pour que le jeu ne se mette ni en pause ni en veille.
//
// Toutes les deux à trois minutes, il joue un geste : allumer puis éteindre la
// lampe, ou s'accroupir puis se relever. Le geste, le délai et la pause sont
// tirés au hasard à chaque échéance ; jamais trois fois de suite le même geste.
// Après un geste refusé ou qui n'est pas parti, l'autre est essayé au bout de
// 10, 20 puis 40 s.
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
	// Gesture : bouton du dernier geste ; vide pour le ping.
	Gesture string `json:"gesture,omitempty"`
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
	// Hold, s'il renvoie vrai, saute le cycle : l'automatisme reste allumé et reprend au suivant.
	Hold func() bool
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

// maxSame : le même geste ne réussit jamais plus de deux fois de suite.
const maxSame = 2

// history retient ce qu'il faut des gestes passés pour tirer le suivant.
type history struct {
	last    string // dernier geste réussi
	same    int    // réussi tant de fois de suite
	refused string // geste refusé à l'instant, vide après une réussite
}

func (h *history) add(button string, ok bool) {
	if !ok {
		h.refused = button
		return
	}
	if button != h.last {
		h.last, h.same = button, 0
	}
	h.same++
	h.refused = ""
}

// pick tire le geste d'une échéance, à chances égales. Écarté : celui qui vient
// d'être refusé, sinon celui qui a déjà réussi deux fois de suite.
func (r *Runner) pick(h history) string {
	g := r.Gestures
	if g == nil {
		g = DefaultGestures
	}
	avoid := h.refused
	if avoid == "" && h.same >= maxSame {
		avoid = h.last
	}
	var choices []string
	for _, x := range g {
		if x.Button != avoid {
			choices = append(choices, x.Button)
		}
	}
	if len(choices) == 0 { // un seul geste possible
		choices = append(choices, avoid)
	}
	return choices[int(r.rnd()*float64(len(choices)))]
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
		r.st = Status{Last: r.st.Last, Result: r.st.Result, Gesture: r.st.Gesture}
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
	var h history
	gesture := ""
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
		if r.Hold != nil && r.Hold() {
			wait := r.period()
			r.mu.Lock()
			r.st.Next = time.Now().Add(wait)
			r.mu.Unlock()
			t.Reset(wait)
			continue
		}
		// Geste resté à moitié fait : on le termine, sans en tirer un autre.
		plan := r.Fixed
		if r.Fixed == nil && owed == "" {
			if gesture = r.pick(h); gesture != "" {
				plan = []string{gesture, gesture}
			}
		}
		var res string
		res, owed = r.cycle(ctx, owed, plan)
		if owed == "" && gesture != "" {
			h.add(gesture, done(res))
		}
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
		r.st.Gesture = gesture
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
