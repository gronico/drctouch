package keepalive

import (
	"context"
	"reflect"
	"strings"
	"sync"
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

func TestResultReported(t *testing.T) {
	rec := &recorder{res: "NOT_FOREGROUND"}
	r := fast(rec, time.Hour)
	r.Set(true)
	defer r.Stop()
	wait(t, func() bool { return r.Status().Result == "NOT_FOREGROUND" }, "résultat")
	if st := r.Status(); time.Until(st.Next) < 59*time.Minute {
		t.Fatalf("prochain geste = %v", st.Next)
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

// Gestes tirés au hasard : lampe seule, accroupi seul, ou les deux dans un
// ordre au hasard ; chacun de ces cas sort régulièrement.
func TestPlanIsRandom(t *testing.T) {
	r := &Runner{}
	seen := map[string]int{}
	for i := 0; i < 3000; i++ {
		p := r.Plan()
		seen[strings.Join(p, ",")]++
	}
	want := []string{
		"flashlight,flashlight", "crouch,crouch",
		"flashlight,flashlight,crouch,crouch", "crouch,crouch,flashlight,flashlight",
	}
	if len(seen) != len(want) {
		t.Fatalf("combinaisons = %v", seen)
	}
	for _, w := range want {
		if seen[w] < 300 {
			t.Errorf("%s : %d fois sur 3000", w, seen[w])
		}
	}
	// Tirages fixés : 0 → premier geste seul, 0,99 → tous.
	if p := (&Runner{Rand: func() float64 { return 0 }}).Plan(); !reflect.DeepEqual(p, []string{"flashlight", "flashlight"}) {
		t.Errorf("tirage 0 : %v", p)
	}
	if p := (&Runner{Rand: func() float64 { return 0.99 }}).Plan(); len(p) != 4 {
		t.Errorf("tirage 0,99 : %v", p)
	}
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
