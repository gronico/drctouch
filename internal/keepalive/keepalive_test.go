package keepalive

import (
	"context"
	"math"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type recorder struct {
	mu    sync.Mutex
	calls []string
	res   string
}

func (r *recorder) press(_ context.Context, b string) string {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.calls = append(r.calls, b)
	if r.res != "" {
		return r.res
	}
	return "OK"
}

func (r *recorder) got() []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]string(nil), r.calls...)
}

func wait(t *testing.T, f func() bool, what string) {
	t.Helper()
	end := time.Now().Add(3 * time.Second)
	for time.Now().Before(end) {
		if f() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("délai dépassé : " + what)
}

// fast : délais courts pour les tests.
func fast(rec *recorder, period time.Duration) *Runner {
	return &Runner{Min: period, Max: period, PauseMin: time.Millisecond, PauseMax: time.Millisecond, Press: rec.press}
}

func TestRepeatsAndStops(t *testing.T) {
	rec := &recorder{}
	r := fast(rec, 60*time.Millisecond)
	r.Set(true)
	if !r.Status().On {
		t.Fatal("pas allumé")
	}
	// Premier geste tout de suite, d'autres ensuite.
	wait(t, func() bool { return len(rec.got()) >= 6 }, "plusieurs gestes")
	r.Set(false)
	st := r.Status()
	if st.On || st.Last.IsZero() || st.Result != "OK" {
		t.Fatalf("état après arrêt = %+v", st)
	}
	n := len(rec.got())
	time.Sleep(200 * time.Millisecond)
	if len(rec.got()) != n {
		t.Fatal("des appuis continuent après l'arrêt")
	}
	// Chaque geste = deux appuis du même bouton (allumer/éteindre, accroupi/debout).
	g := rec.got()
	if len(g)%2 != 0 {
		t.Fatalf("appuis impairs : %v", g)
	}
	for i := 0; i < len(g); i += 2 {
		if g[i] != g[i+1] || (g[i] != "flashlight" && g[i] != "crouch") {
			t.Fatalf("appuis = %v", g)
		}
	}
}

func TestStopDuringPause(t *testing.T) {
	rec := &recorder{}
	r := &Runner{Min: time.Hour, Max: time.Hour, PauseMin: time.Hour, PauseMax: time.Hour, Press: rec.press}
	r.Set(true)
	wait(t, func() bool { return len(rec.got()) == 1 }, "premier appui")
	start := time.Now()
	r.Set(false) // doit couper la pause d'une heure
	if time.Since(start) > time.Second {
		t.Fatal("arrêt trop lent")
	}
	// Le geste commencé est terminé tout de suite (lampe rallumée / éteinte, personnage relevé).
	if g := rec.got(); len(g) != 2 || g[0] != g[1] {
		t.Fatalf("appuis = %v", g)
	}
}

// Refus : dit tout de suite, premier nouvel essai au bout de 10 s.
func TestResultReported(t *testing.T) {
	rec := &recorder{res: "NOT_FOREGROUND"}
	r := fast(rec, time.Hour)
	r.Set(true)
	defer r.Stop()
	wait(t, func() bool { return r.Status().Result == "NOT_FOREGROUND" }, "résultat")
	st := r.Status()
	if d := time.Until(st.Next); !st.Retry || d < 8*time.Second || d > 10*time.Second {
		t.Fatalf("nouvel essai dans %v, attendu 10 s : %+v", d, st)
	}
	// Touche envoyée : pas un refus, mais pas non plus un accord du jeu.
	rec2 := &recorder{res: "KEYS_SENT"}
	r2 := fast(rec2, time.Hour)
	r2.Set(true)
	defer r2.Stop()
	wait(t, func() bool { return r2.Status().Result == "KEYS_SENT" }, "touche envoyée")
	if st := r2.Status(); st.Retry || time.Until(st.Next) < 59*time.Minute {
		t.Fatalf("rythme normal attendu : %+v", st)
	}
}

// Trois nouveaux essais, puis le rythme normal.
func TestRetriesThenNormalPace(t *testing.T) {
	rec := &recorder{res: "FILTERED"}
	r := fast(rec, time.Hour)
	r.Gestures = []Gesture{{"flashlight"}}
	r.Retries = []time.Duration{time.Millisecond, time.Millisecond, time.Millisecond}
	r.Set(true)
	defer r.Stop()
	wait(t, func() bool { st := r.Status(); return !st.Last.IsZero() && !st.Retry }, "fin des nouveaux essais")
	// Premier appui refusé : le second ne part pas, il allumerait la lampe.
	if g := rec.got(); len(g) != 4 {
		t.Fatalf("un seul appui par essai, quatre essais attendus : %v", g)
	}
	if st := r.Status(); time.Until(st.Next) < 59*time.Minute {
		t.Fatalf("rythme normal attendu : %+v", st)
	}
	if want := []time.Duration{10 * time.Second, 20 * time.Second, 40 * time.Second}; !reflect.DeepEqual(retryDelays, want) {
		t.Errorf("délais = %v", retryDelays)
	}
}

// script répond aux appuis dans l'ordre, puis OK.
func script(rec *recorder, answers ...string) func(context.Context, string) string {
	return func(ctx context.Context, b string) string {
		rec.press(ctx, b)
		if n := len(rec.got()); n <= len(answers) {
			return answers[n-1]
		}
		return "OK"
	}
}

// Second appui refusé (lampe restée allumée) : il repart seul, avant tout autre geste.
func TestOwedPressComesFirst(t *testing.T) {
	rec := &recorder{}
	r := &Runner{PauseMin: time.Millisecond, PauseMax: time.Millisecond}
	r.Press = script(rec, "OK", "FILTERED", "NOT_FOREGROUND")
	res, owed := r.cycle(context.Background(), "", []string{"flashlight", "flashlight", "crouch", "crouch"})
	if res != "FILTERED" || owed != "flashlight" || len(rec.got()) != 2 {
		t.Fatalf("%s, dû %q, appuis %v", res, owed, rec.got())
	}
	// Encore refusé : rien d'autre ne part.
	if res, owed = r.cycle(context.Background(), owed, []string{"crouch", "crouch"}); res != "NOT_FOREGROUND" || owed != "flashlight" || len(rec.got()) != 3 {
		t.Fatalf("%s, dû %q, appuis %v", res, owed, rec.got())
	}
	if res, owed = r.cycle(context.Background(), owed, []string{"crouch", "crouch"}); res != "OK" || owed != "" {
		t.Fatalf("%s, dû %q", res, owed)
	}
	if g := strings.Join(rec.got(), ","); g != "flashlight,flashlight,flashlight,flashlight,crouch,crouch" {
		t.Fatalf("appuis = %s", g)
	}
}

// Un geste refusé n'empêche pas l'autre ; le refus reste affiché.
func TestRefusedGestureSkipped(t *testing.T) {
	rec := &recorder{}
	r := &Runner{PauseMin: time.Millisecond, PauseMax: time.Millisecond}
	r.Press = script(rec, "FILTERED", "KEYS_SENT", "KEYS_SENT")
	res, owed := r.cycle(context.Background(), "", []string{"flashlight", "flashlight", "crouch", "crouch"})
	if g := strings.Join(rec.got(), ","); res != "FILTERED" || owed != "" || g != "flashlight,crouch,crouch" {
		t.Fatalf("%s, dû %q, appuis %s", res, owed, g)
	}
}

// Arrêt alors que le second appui a été refusé : une dernière tentative le joue.
func TestStopPlaysOwedPress(t *testing.T) {
	rec := &recorder{}
	r := fast(rec, time.Hour)
	r.Gestures = []Gesture{{"crouch"}}
	r.Press = script(rec, "KEYS_SENT", "NOT_FOREGROUND")
	r.Set(true)
	wait(t, func() bool { return r.Status().Retry }, "second appui refusé")
	r.Set(false)
	if g := rec.got(); len(g) != 3 {
		t.Fatalf("appuis = %v", g)
	}
}

func TestSetIsIdempotent(t *testing.T) {
	rec := &recorder{}
	r := fast(rec, time.Hour)
	r.Gestures = []Gesture{{"crouch"}}
	r.Set(true)
	r.Set(true)
	wait(t, func() bool { return len(rec.got()) == 2 }, "un geste")
	time.Sleep(50 * time.Millisecond)
	if len(rec.got()) != 2 {
		t.Fatal("deux boucles lancées")
	}
	r.Set(false)
	r.Set(false)
}

// Délai tiré entre 2 et 3 minutes, jamais en dehors, et bien varié.
func TestPeriodIsRandomBetween2And3Minutes(t *testing.T) {
	r := &Runner{}
	lo, hi := time.Hour, time.Duration(0)
	for i := 0; i < 2000; i++ {
		p := r.period()
		if p < 2*time.Minute || p >= 3*time.Minute {
			t.Fatalf("délai %v hors de [2 min, 3 min)", p)
		}
		lo, hi = min(lo, p), max(hi, p)
	}
	if hi-lo < 50*time.Second {
		t.Fatalf("délais trop peu variés : %v à %v", lo, hi)
	}
	for i := 0; i < 500; i++ {
		if p := r.pause(); p < 800*time.Millisecond || p > 2*time.Second {
			t.Fatalf("pause %v", p)
		}
	}
}

// Le geste est tiré à chaque échéance : une chance sur deux, jamais trois fois de suite le même,
// et la suite n'est pas la même d'un allumage à l'autre.
func TestGestureDrawnEachTime(t *testing.T) {
	draw := func(n int) (string, map[string]int) {
		r, h, seq, count := &Runner{}, history{}, "", map[string]int{}
		for range n {
			b := r.pick(h)
			h.add(b, true)
			seq += b[:1]
			count[b]++
		}
		return seq, count
	}
	seq, count := draw(4000)
	if strings.Contains(seq, "fff") || strings.Contains(seq, "ccc") {
		t.Error("le même geste trois fois de suite")
	}
	for _, two := range []string{"ff", "cc", "fc", "cf"} {
		if strings.Count(seq, two) < 200 {
			t.Errorf("%s trop rare : la suite n'est pas tirée au hasard", two)
		}
	}
	if count["flashlight"] < 1700 || count["crouch"] < 1700 {
		t.Errorf("gestes mal répartis : %v", count)
	}
	a, _ := draw(100)
	if b, _ := draw(100); a == b {
		t.Error("deux allumages donnent la même suite")
	}
}

// Dans la vraie boucle : un seul geste par échéance, tiré à ce moment-là et non à l'allumage.
func TestOneGesturePerTick(t *testing.T) {
	rec := &recorder{}
	r := fast(rec, 10*time.Millisecond)
	var x atomic.Uint64 // tirage, changé en cours de route
	r.Rand = func() float64 { return math.Float64frombits(x.Load()) }
	r.Press = func(ctx context.Context, b string) string {
		res := rec.press(ctx, b)
		if len(rec.got()) == 2 {
			x.Store(math.Float64bits(0.9)) // après le premier geste
		}
		return res
	}
	r.Set(true)
	wait(t, func() bool { return len(rec.got()) >= 8 }, "quatre gestes")
	r.Set(false)
	// 0 : lampe ; puis 0,9 : accroupi deux fois, et la lampe car jamais trois fois le même.
	if g := strings.Join(rec.got()[:8], ","); g != "flashlight,flashlight,crouch,crouch,crouch,crouch,flashlight,flashlight" {
		t.Fatalf("appuis = %s", g)
	}
	if b := r.Status().Gesture; b != "flashlight" && b != "crouch" {
		t.Errorf("dernier geste = %q", b)
	}
}

// Accroupi refusé (jeu à l'arrière-plan) : la lampe prend la suite sans attendre 2 à 3 minutes.
func TestRefusedGestureGoesToOther(t *testing.T) {
	rec := &recorder{}
	r := fast(rec, time.Hour)
	r.Rand = func() float64 { return 0.9 } // toujours l'accroupi, s'il est permis
	r.Retries = []time.Duration{time.Millisecond}
	r.Press = script(rec, "NOT_FOREGROUND")
	r.Set(true)
	defer r.Stop()
	wait(t, func() bool { return len(rec.got()) == 3 }, "lampe après l'accroupi refusé")
	if g := strings.Join(rec.got(), ","); g != "crouch,flashlight,flashlight" {
		t.Fatalf("appuis = %s", g)
	}
}

// Second appui refusé : le geste est terminé seul, sans en tirer un autre à la même échéance.
func TestOwedPressEndsGesture(t *testing.T) {
	rec := &recorder{}
	r := fast(rec, time.Hour)
	r.Retries = []time.Duration{time.Millisecond}
	r.Press = script(rec, "OK", "FILTERED")
	r.Set(true)
	defer r.Stop()
	wait(t, func() bool { return len(rec.got()) == 3 }, "geste terminé")
	time.Sleep(50 * time.Millisecond)
	if g := rec.got(); len(g) != 3 || g[0] != g[2] || r.Status().Gesture != g[0] {
		t.Fatalf("appuis = %v", g)
	}
}

// Énergie coupée : plus aucun appui, l'automatisme reste allumé et reprend ensuite.
func TestHoldSkipsCycles(t *testing.T) {
	rec := &recorder{}
	var hold atomic.Bool
	var asked atomic.Int32
	hold.Store(true)
	r := &Runner{Min: 5 * time.Millisecond, Max: 5 * time.Millisecond, Fixed: []string{"ping"}, Press: rec.press,
		Hold: func() bool { asked.Add(1); return hold.Load() }}
	r.Set(true)
	defer r.Stop()
	wait(t, func() bool { return asked.Load() >= 5 }, "cinq cycles sautés")
	if g := rec.got(); len(g) != 0 || !r.Status().On {
		t.Fatalf("appuis = %v, allumé = %v", g, r.Status().On)
	}
	hold.Store(false)
	wait(t, func() bool { return len(rec.got()) >= 2 }, "reprise des pings")
}

// Ping radar automatique : le même bouton à intervalle fixe.
func TestFixedPlan(t *testing.T) {
	rec := &recorder{}
	r := &Runner{Min: 30 * time.Millisecond, Max: 30 * time.Millisecond, Fixed: []string{"ping_tap"}, Press: rec.press}
	r.Set(true)
	wait(t, func() bool { return len(rec.got()) >= 3 }, "trois pings")
	r.Stop()
	for _, b := range rec.got() {
		if b != "ping_tap" {
			t.Fatalf("appuis = %v", rec.got())
		}
	}
}
