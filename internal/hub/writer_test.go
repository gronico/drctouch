package hub

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"drctouch/internal/security"
	"drctouch/internal/state"
)

// recorder est un appareil sans réseau : il garde les messages du writer, tels
// qu'ils seraient envoyés.
type recorder struct {
	w    *writer
	c    *client
	msgs []string
	fail error
}

func newRecorder(opt Options) *recorder {
	h := New(state.NewStore(), nil, nil, opt)
	c := &client{h: h, dev: security.Device{ID: "tab", Name: "Tablette"}, out: make(chan any, 4)}
	r := &recorder{c: c, w: newWriter(c)}
	r.w.out = func(_ context.Context, v any) error {
		b, err := json.Marshal(v)
		if err != nil {
			return err
		}
		r.msgs = append(r.msgs, string(b))
		return r.fail
	}
	return r
}

func (r *recorder) subscribe(page string, paths ...string) {
	r.c.sub.Store(&subscription{filter: state.PrefixFilter(paths), page: page, gen: r.c.subGen.Add(1)})
}

func (r *recorder) publish(v state.Values) { r.c.h.store.Publish(v, 7) }

// take fait un envoi et renvoie les messages partis.
func (r *recorder) take(t *testing.T) []string {
	t.Helper()
	r.msgs = nil
	if err := r.w.changes(t.Context()); err != nil {
		t.Fatal(err)
	}
	return r.msgs
}

func (r *recorder) want(t *testing.T, step string, want ...string) {
	t.Helper()
	if got := r.take(t); strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Fatalf("%s :\n%s\nattendu :\n%s", step, strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}

func TestWriterSendsOnlyWhatChanged(t *testing.T) {
	r := newRecorder(Options{Link: func() (string, string) { return "connected", "ok" }})
	r.publish(state.Values{"a.x": 1.0, "a.y": "u", "b": true})
	r.want(t, "avant l'abonnement", `{"game":"connected","message":"ok","t":"link"}`)
	r.subscribe("p1", "a")
	r.want(t, "abonnement", `{"seq":1,"t":"state","time_ms":7,"values":{"a.x":1,"a.y":"u"}}`)
	r.want(t, "rien de nouveau")
	r.publish(state.Values{"a.x": 1.0, "a.y": "u", "b": false})
	r.want(t, "changement hors de la page")
	r.publish(state.Values{"a.x": 2.0, "b": false})
	r.want(t, "une valeur change, une disparaît", `{"seq":3,"t":"delta","time_ms":7,"values":{"a.x":2,"a.y":null}}`)
	r.publish(state.Values{"a.x": 2.0, "a.y": "v"})
	r.want(t, "la valeur disparue revient", `{"seq":4,"t":"delta","time_ms":7,"values":{"a.y":"v"}}`)
	r.subscribe("p2", "b")
	r.want(t, "autre page, sans nouvelle trame", `{"seq":4,"t":"state","time_ms":7,"values":{}}`)
	r.publish(state.Values{"a.x": 3.0, "b": true})
	r.want(t, "nouvelle page", `{"seq":5,"t":"delta","time_ms":7,"values":{"b":true}}`)
}

// L'état connu d'un appareil est mis à jour sur place : l'instantané publié,
// que les autres appareils lisent en même temps, ne doit pas bouger.
func TestWriterNeverChangesPublishedState(t *testing.T) {
	r := newRecorder(Options{})
	first, second := state.Values{"a": 1.0, "b": 2.0}, state.Values{"a": 5.0}
	r.subscribe("p")
	r.publish(first)
	r.take(t)
	r.publish(second)
	r.take(t)
	r.publish(state.Values{})
	r.want(t, "tout disparaît", `{"seq":3,"t":"delta","time_ms":7,"values":{"a":null}}`)
	if len(first) != 2 || first["a"] != 1.0 || len(second) != 1 || second["a"] != 5.0 {
		t.Errorf("états publiés modifiés : %v, %v", first, second)
	}
}

func TestWriterLinkSentOnChange(t *testing.T) {
	st, msg := "", ""
	r := newRecorder(Options{Link: func() (string, string) { return st, msg }})
	r.want(t, "état vide")
	st = "no_game"
	r.want(t, "jeu absent", `{"game":"no_game","message":"","t":"link"}`)
	r.want(t, "inchangé")
	msg = "raison"
	r.want(t, "message seul", `{"game":"no_game","message":"raison","t":"link"}`)
}

// Un automatisme est renvoyé quand son état change pour la page, pas quand
// seule sa forme en mémoire change. L'heure du PC l'accompagne, sans provoquer d'envoi.
func TestWriterModeSentOnChange(t *testing.T) {
	type status struct {
		On   bool      `json:"on"`
		Next time.Time `json:"next"`
	}
	at := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	cur, reads := status{Next: at}, 0
	r := newRecorder(Options{Modes: map[string]Mode{"keepalive": {Status: func() any { reads++; return cur }}}})
	r.w.now = func() time.Time { return at.Add(-time.Minute) }
	r.take(t) // liaison et premier état
	if len(r.msgs) != 2 || r.msgs[1] != `{"name":"keepalive","now":"2026-01-02T03:03:05Z","state":{"on":false,"next":"2026-01-02T03:04:05Z"},"t":"mode"}` {
		t.Fatalf("premier envoi : %q", r.msgs)
	}
	r.want(t, "inchangé")
	cur.Next = at.In(time.FixedZone("UTC", 0))
	r.want(t, "même heure, autre fuseau en mémoire")
	cur.On = true
	r.want(t, "allumé", `{"name":"keepalive","now":"2026-01-02T03:03:05Z","state":{"on":true,"next":"2026-01-02T03:04:05Z"},"t":"mode"}`)
	r.want(t, "inchangé de nouveau")
	if reads != 5 {
		t.Errorf("état lu %d fois pour 5 envois", reads)
	}
}

// Hors de la page Son, rien n'est envoyé ni mesuré ; au retour, l'état repart
// en entier.
func TestWriterAudioOnlyOnSonPage(t *testing.T) {
	a := &fakeAudio{version: 1, state: `{"v":1}`, levels: `[1]`}
	r := newRecorder(Options{Audio: a, Link: func() (string, string) { return "", "" }})
	r.want(t, "sans page")
	r.subscribe("p1", "aucun")
	r.want(t, "autre page", `{"seq":0,"t":"state","time_ms":0,"values":{}}`)
	if n := a.watchers.Load(); n != 0 {
		t.Fatalf("%d suivi des niveaux hors de la page Son", n)
	}
	r.subscribe(AudioPage, "audio")
	full := []string{`{"seq":0,"t":"state","time_ms":0,"values":{}}`, `{"state":{"v":1},"t":"audio"}`, `{"levels":[1],"t":"levels"}`}
	r.want(t, "page Son", full...)
	r.want(t, "inchangé")
	a.set(1, `{"v":1}`, `[2]`)
	r.want(t, "niveaux", `{"levels":[2],"t":"levels"}`)
	a.set(2, `{"v":2}`, "")
	r.want(t, "état, plus de niveaux", `{"state":{"v":2},"t":"audio"}`)
	if n := a.watchers.Load(); n != 1 {
		t.Fatalf("%d suivi des niveaux, 1 attendu", n)
	}
	r.subscribe("p1", "aucun")
	r.take(t)
	if n := a.watchers.Load(); n != 0 {
		t.Fatalf("%d suivi des niveaux après la page Son", n)
	}
	a.set(1, `{"v":1}`, `[1]`)
	r.subscribe(AudioPage, "audio")
	r.want(t, "retour sur la page Son", full...)
}

// L'accueil part en premier, et l'arrêt rend le suivi des niveaux.
func TestWriterRun(t *testing.T) {
	a := &fakeAudio{version: 1, state: `{}`}
	r := newRecorder(Options{Audio: a, Interval: time.Hour, Hello: func(security.Device) map[string]any { return map[string]any{"version": "test"} }})
	r.subscribe(AudioPage, "audio")
	r.c.send(map[string]any{"t": "pong"})
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	out := r.w.out
	r.w.out = func(c context.Context, v any) error {
		if m, _ := v.(map[string]any); m["t"] == "pong" {
			cancel()
		}
		return out(c, v)
	}
	if err := r.w.run(ctx); !errors.Is(err, context.Canceled) {
		t.Fatalf("fin = %v", err)
	}
	if len(r.msgs) != 5 || r.msgs[0] != `{"device":{"id":"tab","name":"Tablette"},"t":"hello","version":"test"}` || r.msgs[4] != `{"t":"pong"}` {
		t.Fatalf("messages = %q", r.msgs)
	}
	if n := a.watchers.Load(); n != 0 {
		t.Errorf("%d suivi des niveaux après la déconnexion", n)
	}
}

// Appareil perdu : la première erreur d'envoi arrête tout.
func TestWriterStopsOnError(t *testing.T) {
	r := newRecorder(Options{Interval: time.Hour})
	r.fail = errors.New("appareil perdu")
	if err := r.w.run(t.Context()); !errors.Is(err, r.fail) {
		t.Fatalf("fin = %v", err)
	}
	if len(r.msgs) != 1 {
		t.Errorf("%d messages après l'erreur : %q", len(r.msgs), r.msgs)
	}
}
