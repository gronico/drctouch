package actions

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"drctouch/internal/game"
)

// missiles est un moteur avec les boutons du mode MISSILES, et l'état du jeu qu'il lit.
type missiles struct {
	*Engine
	kb     *hookKB
	mu     sync.Mutex
	st     GameState
	known  bool
	audits []Result
}

// hookKB appelle after après chaque frappe complète, avec leur nombre depuis le début : le test y change l'état du jeu.
type hookKB struct {
	fakeKB
	taps  int
	after func(taps int)
}

func (k *hookKB) Up(keys []Key) error {
	err := k.fakeKB.Up(keys)
	k.taps++
	if k.after != nil {
		k.after(k.taps)
	}
	return err
}

func missileButtons() map[string]*Button {
	return map[string]*Button{
		"plus":  {Keys: "G", TapMs: 1, OnlyMode: "MISSILE"},
		"reset": {Keys: "LAlt+G", TapMs: 1, OnlyMode: "MISSILE"},
		"minus": {CountDown: &CountDown{Reset: "reset", Plus: "plus"}, OnlyMode: "MISSILE"},
		"type":  {Keys: "WheelUp", GameAction: "v_weapon_cycle_missile_fwd", TapMs: 1, OnlyMode: "MISSILE"},
		"decoy": {Keys: "H", TapMs: 1},
	}
}

func newMissiles(t *testing.T) *missiles {
	t.Helper()
	m := &missiles{kb: &hookKB{fakeKB: fakeKB{foreground: true}}, st: GameState{Mode: "MISSILE", Ship: "AEGS_Gladius"}, known: true}
	m.Engine = newEngineWith(t, &fakeGame{}, m.kb, Options{Debounce: -1, RequireForeground: true, // sans anti-rebond : il a ses propres tests
		State: func() (GameState, bool) { m.mu.Lock(); defer m.mu.Unlock(); return m.st, m.known },
		Audit: func(_, _ string, r Result) { m.mu.Lock(); defer m.mu.Unlock(); m.audits = append(m.audits, r) },
	}, missileButtons())
	return m
}

func (m *missiles) set(st GameState, known bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.st, m.known = st, known
}

func (m *missiles) press(button string) Result {
	return m.Press(context.Background(), "tab", button, nil)
}

// strokes renvoie les frappes parties depuis le dernier appel : « + » pour G, « 0 » pour LAlt+G, « M » pour un cran de molette.
func (m *missiles) strokes() string {
	log := strings.Join(m.kb.events(), ",") + ","
	m.kb.mu.Lock()
	m.kb.log = nil
	m.kb.mu.Unlock()
	return strings.TrimSuffix(strings.NewReplacer("down LAlt,down G,up G,up LAlt,", "0", "down G,up G,", "+", "down WheelUp,up WheelUp,", "M").Replace(log), ",")
}

func (m *missiles) count() int {
	c := m.buttons["minus"].count
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.n
}

// Hors du mode MISSILE, G change les cardans et la molette fait autre chose : rien ne part, et le refus est clair et au journal.
func TestOnlyModeGuard(t *testing.T) {
	m := newMissiles(t)
	guarded := []string{"minus", "plus", "reset", "type"}
	refused := func(why string, st GameState, known bool) {
		t.Helper()
		m.set(st, known)
		for _, b := range guarded {
			m.audits = nil
			r := m.press(b)
			if r.Status != StatusWrongMode || !strings.Contains(r.Message, "MISSILE") {
				t.Errorf("%s, %s : %+v", why, b, r)
			}
			if len(m.audits) != 1 || m.audits[0] != r {
				t.Errorf("%s, %s : journal %+v", why, b, m.audits)
			}
		}
		if got := m.strokes(); got != "" {
			t.Errorf("%s : frappes %q", why, got)
		}
	}
	for _, mode := range []string{"FLIGHT", "COMBAT", "TURRET", "SCANNING", "MINING", "SALVAGE", "QUANTUM_NAVIGATION", "REFUEL", "INACTIVE", "UNSPECIFIED", "missile"} {
		refused(mode, GameState{Mode: mode, Ship: "AEGS_Gladius"}, true)
	}
	refused("mode absent", GameState{Ship: "AEGS_Gladius"}, true)
	refused("état trop vieux", GameState{Mode: "MISSILE", Ship: "AEGS_Gladius"}, false)
	if m.count() != 1 {
		t.Errorf("compte = %d après des refus", m.count())
	}
	if r := m.press("decoy"); r.Status != StatusKeysSent {
		t.Errorf("leurre, sans garde : %+v", r)
	}
	m.strokes()

	m.set(GameState{Mode: "MISSILE", Ship: "AEGS_Gladius"}, true)
	for b, want := range map[string]string{"plus": "+", "reset": "0", "type": "M"} {
		if r := m.press(b); r.Status != StatusKeysSent {
			t.Errorf("%s en mode MISSILE : %+v", b, r)
		}
		if got := m.strokes(); got != want {
			t.Errorf("%s : frappes %q, attendu %q", b, got, want)
		}
	}
	// Le mode seul ne suffit pas : le jeu doit aussi être au premier plan.
	m.kb.foreground = false
	for _, b := range guarded {
		if r := m.press(b); r.Status != StatusNotForeground {
			t.Errorf("%s, jeu en arrière-plan : %+v", b, r)
		}
	}
	if got := m.strokes(); got != "" {
		t.Errorf("jeu en arrière-plan : frappes %q", got)
	}
}

// Sans moyen de lire l'état, un bouton gardé ne part jamais ; la garde vaut aussi pour une action native.
func TestOnlyModeWithoutState(t *testing.T) {
	g, kb := &fakeGame{}, &fakeKB{foreground: true}
	e := newEngineWith(t, g, kb, Options{}, map[string]*Button{"g": {Keys: "G", OnlyMode: "MISSILE"}, "feux": {Native: "v_lights", Keys: "L", OnlyMode: "FLIGHT"}})
	for _, b := range []string{"g", "feux"} {
		if r := e.Press(context.Background(), "tab", b, nil); r.Status != StatusWrongMode {
			t.Errorf("%s : %+v", b, r)
		}
	}
	if len(g.calls) != 0 || len(kb.events()) != 0 {
		t.Errorf("jeu %v, frappes %v", g.calls, kb.events())
	}
}

// MOINS : remise à un, puis PLUS jusqu'au nombre voulu.
func TestCountDownSequences(t *testing.T) {
	m := newMissiles(t)
	for _, c := range []struct {
		from int
		want string
		left int
	}{{1, "0", 1}, {2, "0", 1}, {3, "0+", 2}, {4, "0++", 3}} {
		m.press("reset")
		for range c.from - 1 {
			m.press("plus")
		}
		if m.count() != c.from {
			t.Fatalf("compte = %d, attendu %d", m.count(), c.from)
		}
		m.strokes()
		if r := m.press("minus"); r.Status != StatusKeysSent {
			t.Fatalf("MOINS à %d : %+v", c.from, r)
		}
		if got := m.strokes(); got != c.want || m.count() != c.left {
			t.Errorf("MOINS à %d : frappes %q, compte %d ; attendu %q, %d", c.from, got, m.count(), c.want, c.left)
		}
	}
}

// Le compte est commun à tous les appareils.
func TestCountSharedByDevices(t *testing.T) {
	m := newMissiles(t)
	for _, device := range []string{"tablette", "téléphone"} {
		if r := m.Press(context.Background(), device, "plus", nil); r.Status != StatusKeysSent {
			t.Fatalf("%s : %+v", device, r)
		}
		time.Sleep(time.Millisecond)
	}
	m.strokes()
	m.press("minus")
	if got := m.strokes(); got != "0+" || m.count() != 2 {
		t.Errorf("frappes %q, compte %d", got, m.count())
	}
}

// Une suite s'arrête dès que le mode, le premier plan, le clavier ou le vaisseau manque ; le compte dit ce qui est vraiment parti.
func TestCountDownStopsMidway(t *testing.T) {
	ship := "AEGS_Gladius"
	cases := map[string]struct {
		after, count int // frappes parties avant l'incident, puis compte attendu
		status       string
		incident     func(m *missiles)
	}{
		"mode quitté après RAZ":        {1, 1, StatusWrongMode, func(m *missiles) { m.set(GameState{Mode: "COMBAT", Ship: ship}, true) }},
		"mode quitté après un PLUS":    {2, 2, StatusWrongMode, func(m *missiles) { m.set(GameState{Mode: "COMBAT", Ship: ship}, true) }},
		"plus d'état":                  {2, 2, StatusWrongMode, func(m *missiles) { m.set(GameState{}, false) }},
		"jeu en arrière-plan":          {2, 2, StatusNotForeground, func(m *missiles) { m.kb.foreground = false }},
		"clavier refusé":               {2, 2, StatusError, func(m *missiles) { m.kb.err = errors.New("refusé") }},
		"autre vaisseau":               {2, 1, StatusWrongMode, func(m *missiles) { m.set(GameState{Mode: "MISSILE", Ship: "ANVL_Arrow"}, true) }},
		"sorti du vaisseau et remonté": {2, 1, StatusWrongMode, func(m *missiles) { m.ShipChanged() }},
	}
	for name, c := range cases {
		m := newMissiles(t)
		for range 3 {
			m.press("plus")
		}
		m.strokes()
		m.kb.taps, m.kb.after = 0, func(taps int) {
			if taps == c.after {
				c.incident(m)
			}
		}
		r := m.press("minus") // de 4 à 3 : trois frappes
		if r.Status != c.status || !strings.Contains(r.Message, "sur 3") {
			t.Errorf("%s : %+v", name, r)
		}
		if got := m.strokes(); len(got) != c.after || m.count() != c.count {
			t.Errorf("%s : frappes %q, compte %d ; attendu %d frappes, compte %d", name, got, m.count(), c.after, c.count)
		}
	}
}

// Changer de vaisseau remet le compte à un, même si personne n'a appuyé entre-temps.
func TestCountForgottenWithShip(t *testing.T) {
	m := newMissiles(t)
	m.press("plus")
	m.press("plus")
	m.set(GameState{Mode: "MISSILE", Ship: "ANVL_Arrow"}, true)
	m.strokes()
	m.press("minus")
	if got := m.strokes(); got != "0" || m.count() != 1 {
		t.Errorf("autre vaisseau : frappes %q, compte %d", got, m.count())
	}
	m.press("plus")
	m.ShipChanged() // sorti, puis remonté dans un vaisseau du même modèle
	m.strokes()
	m.press("minus")
	if got := m.strokes(); got != "0" || m.count() != 1 {
		t.Errorf("même modèle : frappes %q, compte %d", got, m.count())
	}
}

// Appuis simultanés : jamais deux suites mêlées, et un compte juste à la fin.
func TestCountPressesNeverInterleave(t *testing.T) {
	m := newMissiles(t)
	for range 3 {
		m.press("plus")
	}
	m.strokes()
	out, results := statusChan()
	total := 0
	for _, b := range []string{"minus", "plus", "reset", "minus", "plus", "plus"} {
		m.PressAsync(context.Background(), "tab "+b, b, out, nil)
		time.Sleep(time.Millisecond) // l'anti-rebond ne regarde que le même bouton
		total++
	}
	for range total {
		if r := wait(t, results, "réponse"); r.Status != StatusKeysSent {
			t.Errorf("réponse : %+v", r)
		}
	}
	// Chaque RAZ ramène à un, chaque PLUS ajoute un : la dernière RAZ et ce qui la suit donnent le compte.
	got := m.strokes()
	if strings.Trim(got, "0+") != "" {
		t.Fatalf("frappes mêlées : %q", got)
	}
	if want := 1 + len(got) - 1 - strings.LastIndex(got, "0"); m.count() != want {
		t.Errorf("frappes %q : compte %d, attendu %d", got, m.count(), want)
	}
}

func TestInvalidGuardConfig(t *testing.T) {
	down := &CountDown{Reset: "reset", Plus: "plus"}
	for name, change := range map[string]func(map[string]*Button){
		"maintenu et gardé":  func(b map[string]*Button) { b["type"].Mode = ModeHold },
		"moins maintenu":     func(b map[string]*Button) { b["minus"].Mode = ModeHold },
		"moins avec touches": func(b map[string]*Button) { b["minus"].Keys = "G" },
		"plus absent":        func(b map[string]*Button) { delete(b, "plus") },
		"plus natif":         func(b map[string]*Button) { b["plus"].Native = "v_lights" },
		"deux fois le même":  func(b map[string]*Button) { b["minus"].CountDown = &CountDown{Reset: "plus", Plus: "plus"} },
		"autre garde":        func(b map[string]*Button) { b["reset"].OnlyMode = "" },
		"deux comptes":       func(b map[string]*Button) { b["encore"] = &Button{CountDown: down, OnlyMode: "MISSILE"} },
	} {
		b := missileButtons()
		change(b)
		if _, err := NewEngine(b, &fakeGame{}, &fakeKB{}, Options{}); err == nil {
			t.Errorf("%s : erreur attendue", name)
		}
	}
	if _, err := NewEngine(missileButtons(), &fakeGame{}, &fakeKB{}, Options{}); err != nil {
		t.Errorf("boutons livrés : %v", err)
	}
}

// TYPE SUIV : un cran de molette, une « touche » nommée ; la touche de clavier choisie dans le jeu la remplace, avec la même garde.
// Plus de clic droit : dans le jeu, c'est le zoom.
func TestMissileTypeKey(t *testing.T) {
	k, err := ParseKeys("wheelup")
	if err != nil || len(k) != 1 || k[0] != (Key{Name: "WheelUp", Wheel: true}) {
		t.Fatalf("WheelUp = %+v, %v", k, err)
	}
	if _, err := ParseKeys("MouseRight"); err == nil {
		t.Error("le clic droit n'est plus une touche connue")
	}
	m := newMissiles(t)
	m.SetGameActions(true, []game.Action{})
	if r := m.press("type"); r.Status != StatusKeysSent || r.Via != "keys" {
		t.Errorf("résultat : %+v", r)
	}
	wantEvents(t, m.kb, "down WheelUp", "up WheelUp")
	m.strokes()

	chosen, err := ParseKeys("RCtrl+1")
	if err != nil {
		t.Fatal(err)
	}
	m.SetGameKeys(map[string]GameKey{"v_weapon_cycle_missile_fwd": {Keys: chosen}})
	if r := m.press("type"); r.Status != StatusKeysSent {
		t.Errorf("touche choisie dans le jeu : %+v", r)
	}
	wantEvents(t, m.kb, "down RCtrl", "down 1", "up 1", "up RCtrl")
	m.strokes()
	m.set(GameState{Mode: "COMBAT", Ship: "AEGS_Gladius"}, true)
	if r := m.press("type"); r.Status != StatusWrongMode || m.strokes() != "" {
		t.Errorf("touche choisie, hors du mode : %+v", r)
	}
}
