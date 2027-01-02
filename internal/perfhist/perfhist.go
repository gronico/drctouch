// Package perfhist garde les dernières minutes des performances, pour les courbes
// de la page DIVERS : le jeu n'envoie que la valeur du moment. Rien n'est écrit
// sur le disque, et les mesures continuent quand aucun appareil n'est connecté.
package perfhist

import (
	"context"
	"math"
	"strings"
	"sync"
	"time"

	"drctouch/internal/state"
)

const (
	// Every est le temps entre deux points.
	Every = 2 * time.Second
	// Kept est le nombre de points gardés : dix minutes.
	Kept = 300
	// Fresh : au-delà, le dernier état reçu du jeu ne compte plus.
	Fresh = 5 * time.Second
)

// Point réunit les mesures d'un instant, dans l'ordre de CURVES (perf-core.js) :
// FPS du serveur, FPS du jeu, ping, image la plus longue du serveur. nil :
// mesure inconnue.
type Point [4]*float64

// History garde les derniers points.
type History struct {
	store *state.Store
	now   func() time.Time

	mu     sync.Mutex
	points []Point
	total  uint64    // points ajoutés depuis le départ
	last   time.Time // heure du dernier point
}

// New prépare un historique vide, qui lira store.
func New(store *state.Store) *History { return &History{store: store, now: time.Now} }

// Run ajoute un point toutes les Every, jusqu'à la fin de ctx.
func (h *History) Run(ctx context.Context) {
	t := time.NewTicker(Every)
	defer t.Stop()
	h.sample()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			h.sample()
		}
	}
}

// Since renvoie les points ajoutés après les n premiers, et le nouveau total à
// redonner la fois suivante. Since(0) renvoie tout ce qui est gardé.
func (h *History) Since(n uint64) ([]Point, uint64) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if n >= h.total {
		return nil, h.total
	}
	fresh := min(h.total-n, uint64(len(h.points)))
	return append([]Point(nil), h.points[uint64(len(h.points))-fresh:]...), h.total
}

// sample ajoute le point du moment. PC sorti de veille : le temps sauté devient
// un trou, pour que chaque point reste à sa place dans le temps.
func (h *History) sample() {
	now := h.now()
	var p Point
	if snap := h.store.Current(); now.Sub(snap.Received) <= Fresh {
		p = read(snap.Values)
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if !h.last.IsZero() {
		// Round(0) : l'heure du PC, car l'horloge interne peut s'arrêter en veille.
		for missed := min(int(now.Round(0).Sub(h.last)/Every)-1, Kept); missed > 0; missed-- {
			h.add(Point{})
		}
	}
	h.last = now.Round(0)
	h.add(p)
}

func (h *History) add(p Point) {
	h.total++
	h.points = append(h.points, p)
	if over := len(h.points) - Kept; over > 0 {
		h.points = append(h.points[:0], h.points[over:]...)
	}
}

const debug = "game.debug."

// read prend les mesures dans l'état du jeu, avec les règles de perf-core.js : le
// jeu omet les zéros, donc une mesure absente d'un groupe présent vaut zéro ; mais
// une cadence du jeu ou une durée nulle n'est pas une mesure.
func read(v state.Values) Point {
	return Point{
		zero(v, "server.", "fps"),
		positive(v, "fps"),
		zero(v, "network.", "ping_ms"),
		positive(v, "server.max_frame_time_ms"),
	}
}

func number(v state.Values, name string) (float64, bool) {
	var f float64
	switch x := v[debug+name].(type) {
	case float64:
		f = x
	case int64:
		f = float64(x)
	default:
		return 0, false
	}
	// JSON ne sait pas écrire NaN ni l'infini.
	return f, !math.IsNaN(f) && !math.IsInf(f, 0)
}

func positive(v state.Values, name string) *float64 {
	if f, ok := number(v, name); ok && f > 0 {
		return &f
	}
	return nil
}

func zero(v state.Values, group, name string) *float64 {
	if _, sent := v[debug+group+name]; sent {
		if f, ok := number(v, group+name); ok {
			return &f
		}
		return nil
	}
	for k := range v {
		if strings.HasPrefix(k, debug+group) {
			return new(float64)
		}
	}
	return nil
}

// Demo remplit l'historique de dix minutes inventées, toujours les mêmes, avec deux
// ralentissements du serveur (faux jeu, captures de la documentation).
func (h *History) Demo() *History {
	h.mu.Lock()
	defer h.mu.Unlock()
	for i := range Kept {
		x := float64(i)
		dip := func(at, width float64) float64 { return math.Exp(-math.Pow((x-at)/width, 2)) }
		wave := math.Sin(x*1.7) * math.Cos(x*0.6)
		server, game := 28.6+0.5*wave-13*dip(120, 16)-21*dip(205, 11), 72.4+2*wave-12*dip(60, 20)
		ping, long := 38+3*wave+150*dip(207, 9), 48.9+3*wave+50*dip(120, 16)+125*dip(205, 11)
		h.add(Point{&server, &game, &ping, &long})
	}
	return h
}
