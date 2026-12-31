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

type fakeGame struct {
	mu    sync.Mutex
	calls []string
	holds []uint32
	err   error
	reply string
}

func (f *fakeGame) Trigger(_ context.Context, a string, h uint32) (game.TriggerResult, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, a)
	f.holds = append(f.holds, h)
	if f.err != nil {
		return game.TriggerResult{}, f.err
	}
	st := f.reply
	if st == "" {
		st = "OK"
	}
	return game.TriggerResult{Status: st}, nil
}

type fakeKB struct {
	mu         sync.Mutex
	log        []string
	foreground bool
	err        error
}

func (k *fakeKB) Down(keys []Key) error {
	k.mu.Lock()
	defer k.mu.Unlock()
	if k.err != nil {
		return k.err
	}
	for _, x := range keys {
		k.log = append(k.log, "down "+x.Name)
	}
	return nil
}

func (k *fakeKB) Up(keys []Key) error {
	k.mu.Lock()
	defer k.mu.Unlock()
	for _, x := range reversed(keys) {
		k.log = append(k.log, "up "+x.Name)
	}
	return nil
}

func (k *fakeKB) GameForeground() (bool, error) { return k.foreground, nil }

func (k *fakeKB) events() []string {
	k.mu.Lock()
	defer k.mu.Unlock()
	return append([]string(nil), k.log...)
}

func newEngine(t *testing.T, buttons map[string]*Button) (*Engine, *fakeGame, *fakeKB) {
	t.Helper()
	g := &fakeGame{}
	kb := &fakeKB{foreground: true}
	e, err := NewEngine(buttons, g, kb, Options{Debounce: 20 * time.Millisecond, RequireForeground: true})
	if err != nil {
		t.Fatal(err)
	}
	e.SetGameActions(true, []game.Action{{Name: "v_lights"}, {Name: "v_eject"}, {Name: "v_invoke_ping", Holdable: true}, {Name: "v_self_destruct"}})
	return e, g, kb
}

func collect() (func(Result), func() []Result) {
	var mu sync.Mutex
	var rs []Result
	return func(r Result) { mu.Lock(); rs = append(rs, r); mu.Unlock() },
		func() []Result { mu.Lock(); defer mu.Unlock(); return append([]Result(nil), rs...) }
}

func TestNativePreferred(t *testing.T) {
	e, g, kb := newEngine(t, map[string]*Button{"lights": {Native: "v_lights", Keys: "L"}})
	r := e.Press(context.Background(), "tab", "lights", nil)
	if r.Status != "OK" || r.Via != "native" {
		t.Fatalf("résultat = %#v", r)
	}
	if len(g.calls) != 1 || len(kb.events()) != 0 {
		t.Errorf("jeu %v, clavier %v", g.calls, kb.events())
	}
}

func TestFallbackToKeysWhenNativeMissing(t *testing.T) {
	e, g, kb := newEngine(t, map[string]*Button{"missile": {Native: "v_launch_missile", Keys: "LAlt+G"}})
	r := e.Press(context.Background(), "tab", "missile", nil)
	if r.Status != StatusKeysSent || r.Via != "keys" {
		t.Fatalf("résultat = %#v", r)
	}
	want := []string{"down LAlt", "down G", "up G", "up LAlt"}
	if got := kb.events(); len(got) != 4 || got[0] != want[0] || got[3] != want[3] || got[1] != want[1] || got[2] != want[2] {
		t.Errorf("frappes = %v, attendu %v", got, want)
	}
	if len(g.calls) != 0 {
		t.Error("le jeu ne doit pas être appelé")
	}
}

func TestFallbackToKeysWhenGameDown(t *testing.T) {
	e, _, kb := newEngine(t, map[string]*Button{"lights": {Native: "v_lights", Keys: "L"}})
	e.SetGameActions(false, nil)
	if r := e.Press(context.Background(), "tab", "lights", nil); r.Via != "keys" {
		t.Fatalf("résultat = %#v", r)
	}
	if len(kb.events()) != 2 {
		t.Error("frappe attendue")
	}
}

func TestFallbackToKeysOnGameError(t *testing.T) {
	e, g, kb := newEngine(t, map[string]*Button{"lights": {Native: "v_lights", Keys: "L"}})
	g.err = errors.New("délai dépassé")
	if r := e.Press(context.Background(), "tab", "lights", nil); r.Status != StatusKeysSent {
		t.Fatalf("résultat = %#v", r)
	}
	if len(kb.events()) != 2 {
		t.Error("frappe de secours attendue")
	}
}

func TestPreferKeys(t *testing.T) {
	e, g, _ := newEngine(t, map[string]*Button{"lights": {Native: "v_lights", Keys: "L", Prefer: "keys"}})
	if r := e.Press(context.Background(), "tab", "lights", nil); r.Via != "keys" {
		t.Fatalf("résultat = %#v", r)
	}
	if len(g.calls) != 0 {
		t.Error("prefer=keys ne doit pas appeler le jeu")
	}
}

func TestNotForeground(t *testing.T) {
	e, _, kb := newEngine(t, map[string]*Button{"fire": {Keys: "Space"}})
	kb.foreground = false
	if r := e.Press(context.Background(), "tab", "fire", nil); r.Status != StatusNotForeground {
		t.Fatalf("résultat = %#v", r)
	}
	if len(kb.events()) != 0 {
		t.Error("aucune frappe hors du jeu")
	}
}

func TestUnknownButton(t *testing.T) {
	e, _, _ := newEngine(t, map[string]*Button{})
	if r := e.Press(context.Background(), "tab", "v_self_destruct", nil); r.Status != StatusUnknownButton {
		t.Fatalf("un nom d'action libre ne doit jamais passer : %#v", r)
	}
}

func TestDebounce(t *testing.T) {
	e, g, _ := newEngine(t, map[string]*Button{"lights": {Native: "v_lights"}})
	e.Press(context.Background(), "tab", "lights", nil)
	if r := e.Press(context.Background(), "phone", "lights", nil); r.Status != StatusDebounced {
		t.Fatalf("deuxième appui immédiat = %#v", r)
	}
	time.Sleep(30 * time.Millisecond)
	if r := e.Press(context.Background(), "tab", "lights", nil); r.Status != "OK" {
		t.Fatalf("appui après délai = %#v", r)
	}
	if len(g.calls) != 2 {
		t.Errorf("%d appels", len(g.calls))
	}
}

func TestHoldProtectionCancelled(t *testing.T) {
	e, g, _ := newEngine(t, map[string]*Button{"eject": {Native: "v_eject", Protect: ProtectHold, HoldMs: 80}})
	notify, results := collect()
	if r := e.Press(context.Background(), "tab", "eject", notify); r.Status != StatusHolding {
		t.Fatalf("résultat = %#v", r)
	}
	time.Sleep(20 * time.Millisecond)
	e.Release("tab", "eject", notify)
	time.Sleep(100 * time.Millisecond)
	if rs := results(); len(rs) != 1 || rs[0].Status != StatusCancelled {
		t.Fatalf("résultats = %#v", rs)
	}
	if len(g.calls) != 0 {
		t.Error("relâché trop tôt : rien ne doit partir")
	}
}

func TestHoldProtectionFires(t *testing.T) {
	e, g, _ := newEngine(t, map[string]*Button{"eject": {Native: "v_eject", Protect: ProtectHold, HoldMs: 40}})
	notify, results := collect()
	e.Press(context.Background(), "tab", "eject", notify)
	time.Sleep(90 * time.Millisecond)
	e.Release("tab", "eject", notify) // relâché après : sans effet
	if rs := results(); len(rs) != 1 || rs[0].Status != "OK" {
		t.Fatalf("résultats = %#v", rs)
	}
	if len(g.calls) != 1 || g.calls[0] != "v_eject" {
		t.Errorf("appels = %v", g.calls)
	}
}

// Après une coupure, la page envoie le relâchement en retard puis le nouvel
// appui : la durée repart de zéro, l'action ne part jamais plus tôt.
func TestNewPressAfterLateReleaseCountsFromZero(t *testing.T) {
	const hold = 500 * time.Millisecond
	e, g, _ := newEngine(t, map[string]*Button{"eject": {Native: "v_eject", Protect: ProtectHold, HoldMs: int(hold / time.Millisecond)}})
	fired := make(chan time.Time, 2)
	notify := func(r Result) {
		if r.Status == "OK" {
			fired <- time.Now()
		}
	}
	e.Press(context.Background(), "tab", "eject", notify)
	time.Sleep(100 * time.Millisecond)
	if r := e.Press(context.Background(), "tab", "eject", notify); r.Status != StatusHolding {
		t.Fatalf("appui déjà en cours : %+v", r)
	}
	time.Sleep(50 * time.Millisecond)
	e.Release("tab", "eject", notify)
	start := time.Now()
	if r := e.Press(context.Background(), "tab", "eject", notify); r.Status != StatusHolding {
		t.Fatalf("nouvel appui : %+v", r)
	}
	select {
	case at := <-fired:
		if d := at.Sub(start); d < hold {
			t.Errorf("action partie %v après le nouvel appui, au moins %v attendues", d, hold)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("le nouvel appui n'a rien donné")
	}
	if len(g.calls) != 1 {
		t.Errorf("appels au jeu : %v", g.calls)
	}
}

// Trop proche du précédent, le nouvel appui est refusé, jamais raccourci.
func TestNewPressWithinDebounceDoesNothing(t *testing.T) {
	g := &fakeGame{}
	e, err := NewEngine(map[string]*Button{"eject": {Native: "v_eject", Protect: ProtectHold, HoldMs: 200}}, g, &fakeKB{foreground: true}, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	e.SetGameActions(true, []game.Action{{Name: "v_eject"}})
	out, _ := collect()
	e.Press(context.Background(), "tab", "eject", out)
	e.Release("tab", "eject", out)
	if r := e.Press(context.Background(), "tab", "eject", out); r.Status != StatusDebounced {
		t.Fatalf("nouvel appui : %+v", r)
	}
	time.Sleep(300 * time.Millisecond)
	g.mu.Lock()
	defer g.mu.Unlock()
	if len(g.calls) != 0 {
		t.Errorf("action partie : %v", g.calls)
	}
}

func TestConfirmProtection(t *testing.T) {
	e, g, _ := newEngine(t, map[string]*Button{"sd": {Native: "v_self_destruct", Protect: ProtectConfirm, HoldMs: 30}})
	notify, results := collect()
	e.Press(context.Background(), "tab", "sd", notify)
	time.Sleep(70 * time.Millisecond)
	rs := results()
	if len(rs) != 1 || rs[0].Status != StatusConfirmRequired || rs[0].Token == "" {
		t.Fatalf("résultats = %#v", rs)
	}
	if len(g.calls) != 0 {
		t.Fatal("rien avant la confirmation")
	}
	if r := e.Confirm(context.Background(), "phone", rs[0].Token); r.Status != StatusConfirmExpired {
		t.Fatalf("un autre appareil ne peut pas confirmer : %#v", r)
	}
	// Le jeton a été consommé par la tentative ci-dessus : nouvel essai complet.
	time.Sleep(30 * time.Millisecond)
	e.Press(context.Background(), "tab", "sd", notify)
	time.Sleep(70 * time.Millisecond)
	tok := results()[1].Token
	if r := e.Confirm(context.Background(), "tab", tok); r.Status != "OK" {
		t.Fatalf("confirmation = %#v", r)
	}
	if r := e.Confirm(context.Background(), "tab", tok); r.Status != StatusConfirmExpired {
		t.Fatalf("un jeton ne sert qu'une fois : %#v", r)
	}
	if len(g.calls) != 1 {
		t.Errorf("appels = %v", g.calls)
	}
}

func TestHoldModeKeys(t *testing.T) {
	e, _, kb := newEngine(t, map[string]*Button{"boost": {Keys: "LShift", Mode: ModeHold}})
	notify, results := collect()
	if r := e.Press(context.Background(), "tab", "boost", notify); r.Status != StatusHolding || r.Via != "keys" {
		t.Fatalf("résultat = %#v", r)
	}
	if got := kb.events(); len(got) != 1 || got[0] != "down LShift" {
		t.Fatalf("frappes = %v", got)
	}
	e.Release("tab", "boost", notify)
	if got := kb.events(); len(got) != 2 || got[1] != "up LShift" {
		t.Fatalf("frappes = %v", got)
	}
	if rs := results(); len(rs) != 1 || rs[0].Status != StatusReleased {
		t.Fatalf("résultats = %#v", rs)
	}
}

func TestHoldModeNativeSendsDuration(t *testing.T) {
	e, g, _ := newEngine(t, map[string]*Button{"ping": {Native: "v_invoke_ping", Mode: ModeHold}})
	notify, _ := collect()
	e.Press(context.Background(), "tab", "ping", notify)
	time.Sleep(120 * time.Millisecond)
	e.Release("tab", "ping", notify)
	if len(g.holds) != 1 || g.holds[0] < 100 || g.holds[0] > 1000 {
		t.Fatalf("durée envoyée = %v", g.holds)
	}
}

func TestReleaseAllOnDisconnect(t *testing.T) {
	e, _, kb := newEngine(t, map[string]*Button{"boost": {Keys: "LShift", Mode: ModeHold}})
	e.Press(context.Background(), "tab", "boost", func(Result) {})
	e.ReleaseAll("tab")
	if got := kb.events(); len(got) != 2 || got[1] != "up LShift" {
		t.Fatalf("une touche tenue doit être relâchée à la déconnexion : %v", got)
	}
}

func TestMaxKeyHold(t *testing.T) {
	g := &fakeGame{}
	kb := &fakeKB{foreground: true}
	e, err := NewEngine(map[string]*Button{"boost": {Keys: "LShift", Mode: ModeHold}}, g, kb, Options{MaxKeyHold: 40 * time.Millisecond})
	if err != nil {
		t.Fatal(err)
	}
	notify, results := collect()
	e.Press(context.Background(), "tab", "boost", notify)
	time.Sleep(90 * time.Millisecond)
	if got := kb.events(); len(got) != 2 {
		t.Fatalf("relâchement de sécurité attendu : %v", got)
	}
	if rs := results(); len(rs) != 1 || rs[0].Status != StatusReleased {
		t.Fatalf("résultats = %#v", rs)
	}
}

func TestInvalidConfig(t *testing.T) {
	cases := map[string]*Button{
		"vide":       {},
		"touche":     {Keys: "LAlt+Zorg"},
		"protection": {Native: "x", Protect: "jamais"},
		"mode":       {Native: "x", Mode: "turbo"},
		"maintenu":   {Keys: "A", Mode: ModeHold, Protect: ProtectHold},
	}
	for name, b := range cases {
		if _, err := NewEngine(map[string]*Button{name: b}, &fakeGame{}, &fakeKB{}, Options{}); err == nil {
			t.Errorf("%s : erreur attendue", name)
		}
	}
}

func TestParseKeys(t *testing.T) {
	cases := map[string][]string{
		"N":          {"N"},
		"lalt+n":     {"LAlt", "N"},
		"RCtrl+Num5": {"RCtrl", "Num5"},
		"F12":        {"F12"},
		"Shift+Up":   {"LShift", "Up"},
	}
	for in, want := range cases {
		got, err := ParseKeys(in)
		if err != nil {
			t.Errorf("%s : %v", in, err)
			continue
		}
		if len(got) != len(want) {
			t.Errorf("%s : %v", in, got)
			continue
		}
		for i := range want {
			if got[i].Name != want[i] {
				t.Errorf("%s : touche %d = %s, attendu %s", in, i, got[i].Name, want[i])
			}
		}
	}
	up, _ := ParseKeys("Up")
	if !up[0].Extended || up[0].Scan != 0x48 {
		t.Errorf("Up = %#v", up[0])
	}
	for _, bad := range []string{"", "A+", "Zorg"} {
		if _, err := ParseKeys(bad); err == nil {
			t.Errorf("%q : erreur attendue", bad)
		}
	}
}

func TestHoldModeNonHoldableAction(t *testing.T) {
	// v_lights n'accepte pas hold_ms : avec des touches, on tient la touche...
	e, g, kb := newEngine(t, map[string]*Button{
		"lights_k": {Native: "v_lights", Keys: "L", Mode: ModeHold},
		"eject_n":  {Native: "v_eject", Mode: ModeHold},
	})
	notify, _ := collect()
	if r := e.Press(context.Background(), "tab", "lights_k", notify); r.Via != "keys" {
		t.Fatalf("action non maintenable avec touches : %+v", r)
	}
	e.Release("tab", "lights_k", notify)
	if got := kb.events(); len(got) != 2 {
		t.Fatalf("touches : %v", got)
	}
	// ... sans touches, un simple appui natif, sans hold_ms.
	r := e.Press(context.Background(), "tab", "eject_n", notify)
	if r.Status != "OK" || len(g.holds) != 1 || g.holds[0] != 0 {
		t.Fatalf("appui natif simple attendu : %+v, maintiens %v", r, g.holds)
	}
}

func TestDefaultDebounceMatchesGameLimit(t *testing.T) {
	e, err := NewEngine(map[string]*Button{"x": {Native: "v_lights"}}, &fakeGame{}, &fakeKB{}, Options{})
	if err != nil {
		t.Fatal(err)
	}
	if e.opt.Debounce < 200*time.Millisecond {
		t.Fatalf("anti-rebond %v : le jeu refuse la même action à moins de 200 ms", e.opt.Debounce)
	}
}

func TestKeysOnlyButtonCanBeTappedFast(t *testing.T) {
	e, _, kb := newEngine(t, map[string]*Button{"shields_up": {Keys: "F7"}})
	e.opt.Debounce = 200 * time.Millisecond
	if r := e.Press(context.Background(), "tab", "shields_up", nil); r.Status != StatusKeysSent {
		t.Fatalf("premier appui : %+v", r)
	}
	time.Sleep(100 * time.Millisecond)
	if r := e.Press(context.Background(), "tab", "shields_up", nil); r.Status != StatusKeysSent {
		t.Fatalf("deuxième appui à 100 ms (touches seulement) : %+v", r)
	}
	if n := len(kb.events()); n != 4 {
		t.Fatalf("frappes : %d événements", n)
	}
}

// Touche choisie dans le jeu : elle remplace keys pour les seuls boutons qui nomment leur action.
func TestGameKeysReplaceKeys(t *testing.T) {
	e, _, kb := newEngine(t, map[string]*Button{
		"crouch": {Keys: "C", GameAction: "crouch"}, "other": {Keys: "C"}, "held": {Keys: "X", GameAction: "sprint", Mode: ModeHold}})
	combo, _ := ParseKeys("LAlt+N")
	ctrl, _ := ParseKeys("LCtrl")
	press := func(b string) string {
		n := len(kb.events())
		e.Press(context.Background(), "d", b, nil)
		e.Release("d", b, func(Result) {})
		return strings.Join(kb.events()[n:], ",")
	}
	if got := press("crouch"); got != "down C,up C" {
		t.Errorf("sans réglage du jeu : %s", got)
	}
	e.SetGameKeys(map[string]GameKey{"crouch": {Keys: combo}, "sprint": {Keys: ctrl}, "": {Keys: ctrl}})
	time.Sleep(100 * time.Millisecond) // anti-rebond
	if got := press("crouch"); got != "down LAlt,down N,up N,up LAlt" {
		t.Errorf("combinaison du jeu : %s", got)
	}
	if got := press("other"); got != "down C,up C" {
		t.Errorf("bouton sans game_action : %s", got)
	}
	if got := press("held"); got != "down LCtrl,up LCtrl" {
		t.Errorf("bouton maintenu : %s", got)
	}
	e.SetGameKeys(nil)
	time.Sleep(100 * time.Millisecond)
	if got := press("crouch"); got != "down C,up C" {
		t.Errorf("réglage retiré : %s", got)
	}
}

// Action à maintenir : la touche reste enfoncée 1,5 s, puis elle est toujours relâchée.
func TestGameKeyHeld(t *testing.T) {
	e, _, kb := newEngine(t, map[string]*Button{"crouch": {Keys: "C", GameAction: "crouch"}})
	ctrl, _ := ParseKeys("LCtrl")
	e.SetGameKeys(map[string]GameKey{"crouch": {Keys: ctrl, Hold: true}})
	start := time.Now()
	if r := e.Press(context.Background(), "d", "crouch", nil); r.Status != StatusKeysSent {
		t.Fatalf("statut %s", r.Status)
	}
	if d := time.Since(start); d < holdTap || strings.Join(kb.events(), ",") != "down LCtrl,up LCtrl" {
		t.Errorf("%v, %v", d, kb.events())
	}
}

func TestGameActionNeedsKeys(t *testing.T) {
	if _, err := NewEngine(map[string]*Button{"x": {Native: "v_x", GameAction: "x"}}, &fakeGame{}, &fakeKB{}, Options{}); err == nil {
		t.Error("game_action sans keys : erreur attendue")
	}
}

// Appui d'un automatisme (sans suite) sur un bouton maintenu ou protégé : la suite, qui arrive plus tard,
// ne fait pas planter le programme, et la touche est relâchée.
func TestPressWithoutNotify(t *testing.T) {
	kb := &fakeKB{}
	e, err := NewEngine(map[string]*Button{"held": {Keys: "C", Mode: ModeHold}, "long": {Keys: "X", Protect: ProtectHold, HoldMs: 20}},
		&fakeGame{}, kb, Options{MaxKeyHold: 20 * time.Millisecond})
	if err != nil {
		t.Fatal(err)
	}
	e.Press(context.Background(), "keepalive", "held", nil)
	e.Press(context.Background(), "keepalive", "long", nil)
	time.Sleep(300 * time.Millisecond)
	if got := strings.Join(kb.events(), ","); !strings.Contains(got, "down C") || !strings.Contains(got, "up C") || !strings.Contains(got, "up X") {
		t.Errorf("frappes : %s", got)
	}
	e.Press(context.Background(), "keepalive", "long", nil)
	e.Release("keepalive", "long", nil)
}
