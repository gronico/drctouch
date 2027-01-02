package hub

import (
	"bytes"
	"context"
	"encoding/json"
	"reflect"
	"time"

	"drctouch/internal/perfhist"
	"drctouch/internal/state"
)

// writer envoie à un appareil ce qui a changé depuis son dernier envoi. Il
// n'est utilisé que par la tâche d'écriture de l'appareil : aucun verrou.
type writer struct {
	c *client
	// out envoie un message (c.write) ; il a fini de le lire quand il rend la main.
	out func(ctx context.Context, v any) error

	// État du jeu que l'appareil connaît pour sa page, instantané et
	// abonnement dont il vient. known vaut nil avant le premier envoi.
	known state.Values
	seq   uint64
	gen   uint64

	link  string
	modes map[string]sentMode
	now   func() time.Time // heure du PC, jointe à l'état d'un automatisme

	// Page Son ouverte : stopAudio n'est pas nil tant que les niveaux sont suivis.
	stopAudio func()
	audioVer  uint64
	levels    json.RawMessage

	// Page Diagnostic ouverte (diag) : dernière mémoire du jeu envoyée.
	diag   bool
	memory uint64

	// Page DIVERS ouverte (curves) : nombre de points des courbes déjà envoyés.
	curves bool
	points uint64
}

// sentMode est l'état d'un automatisme déjà envoyé, tel quel et en JSON.
type sentMode struct {
	state any
	json  []byte
}

func newWriter(c *client) *writer {
	return &writer{c: c, out: c.write, modes: map[string]sentMode{}, now: time.Now}
}

// run envoie l'accueil, puis les changements à chaque tic et les messages
// ponctuels dès qu'ils arrivent, jusqu'à la fin de la connexion.
func (w *writer) run(ctx context.Context) error {
	// Abonnement aux événements avant « hello » : un événement émis juste
	// après la connexion n'est pas perdu.
	events, unsub := w.c.h.store.Subscribe(64)
	defer unsub()
	defer w.closeAudio()
	if err := w.hello(ctx); err != nil {
		return err
	}
	tick := time.NewTicker(w.c.h.opt.Interval)
	defer tick.Stop()
	if err := w.changes(ctx); err != nil {
		return err
	}
	for {
		var err error
		select {
		case <-ctx.Done():
			return ctx.Err()
		case ev, ok := <-events:
			if !ok {
				return nil
			}
			err = w.out(ctx, map[string]any{"t": "event", "event": ev})
		case m := <-w.c.out:
			err = w.out(ctx, m)
		case <-tick.C:
			err = w.changes(ctx)
		}
		if err != nil {
			return err
		}
	}
}

func (w *writer) hello(ctx context.Context) error {
	m := map[string]any{}
	if w.c.h.opt.Hello != nil {
		m = w.c.h.opt.Hello(w.c.dev)
	}
	m["t"] = "hello"
	dev := map[string]any{"id": w.c.dev.ID, "name": w.c.dev.Name}
	if w.c.dev.Theme != nil {
		dev["theme"] = w.c.dev.Theme
	}
	m["device"] = dev
	return w.out(ctx, m)
}

// changes envoie tout ce qui a changé, dans un ordre fixe.
func (w *writer) changes(ctx context.Context) error {
	for _, send := range []func(context.Context) error{w.sendLink, w.sendModes, w.sendValues, w.sendMemory, w.sendPerf, w.sendAudio} {
		if err := send(ctx); err != nil {
			return err
		}
	}
	return nil
}

func (w *writer) sendLink(ctx context.Context) error {
	st, msg := w.c.h.opt.Link()
	if st+msg == w.link {
		return nil
	}
	w.link = st + msg
	return w.out(ctx, map[string]any{"t": "link", "game": st, "message": msg})
}

func (w *writer) sendModes(ctx context.Context) error {
	for name, md := range w.c.h.opt.Modes {
		st, last := md.Status(), w.modes[name]
		if last.json != nil && reflect.DeepEqual(st, last.state) {
			continue
		}
		// La comparaison en JSON décide : deux heures égales peuvent différer
		// en mémoire.
		b, _ := json.Marshal(st)
		w.modes[name] = sentMode{state: st, json: b}
		if last.json != nil && bytes.Equal(b, last.json) {
			continue
		}
		// now : la page en tire le temps qui reste, même si son horloge n'est pas à l'heure du PC.
		if err := w.out(ctx, map[string]any{"t": "mode", "name": name, "state": st, "now": w.now()}); err != nil {
			return err
		}
	}
	return nil
}

// sendValues envoie l'état de la page à chaque abonnement, puis seulement les
// valeurs qui changent.
func (w *writer) sendValues(ctx context.Context) error {
	sub := w.c.sub.Load()
	if sub == nil {
		return nil
	}
	snap := w.c.h.store.Current()
	if w.known == nil || sub.gen != w.gen {
		w.known, w.gen, w.seq = state.Select(snap.Values, sub.filter), sub.gen, snap.Seq
		return w.out(ctx, map[string]any{"t": "state", "seq": snap.Seq, "time_ms": snap.TimeMs, "values": w.known})
	}
	if snap.Seq == w.seq {
		return nil
	}
	w.seq = snap.Seq
	d := state.Diff(w.known, snap.Values, sub.filter)
	if len(d) == 0 {
		return nil
	}
	w.known.Apply(d)
	return w.out(ctx, map[string]any{"t": "delta", "seq": snap.Seq, "time_ms": snap.TimeMs, "values": d})
}

// sendMemory, sur la page DIVERS seulement : mémoire vive du jeu, à
// l'ouverture de la page puis quand elle change.
func (w *writer) sendMemory(ctx context.Context) error {
	if w.c.h.opt.GameMemory == nil {
		return nil
	}
	if sub := w.c.sub.Load(); sub == nil || sub.page != PerfPage {
		w.diag = false
		return nil
	}
	n := w.c.h.opt.GameMemory()
	if w.diag && n == w.memory {
		return nil
	}
	w.diag, w.memory = true, n
	return w.out(ctx, map[string]any{"t": "memory", "game": n})
}

// sendPerf, sur la page DIVERS seulement : toutes les courbes à l'ouverture de la
// page (first), puis les nouveaux points.
func (w *writer) sendPerf(ctx context.Context) error {
	if w.c.h.opt.PerfHistory == nil {
		return nil
	}
	if sub := w.c.sub.Load(); sub == nil || sub.page != PerfPage {
		w.curves, w.points = false, 0
		return nil
	}
	first := !w.curves
	points, total := w.c.h.opt.PerfHistory(w.points)
	if !first && len(points) == 0 {
		return nil
	}
	if points == nil {
		points = []perfhist.Point{} // [] en JSON, pas null
	}
	w.curves, w.points = true, total
	return w.out(ctx, map[string]any{"t": "perf", "first": first, "kept": perfhist.Kept, "points": points})
}

// sendAudio, sur la page Son seulement : état du mélangeur quand il change,
// niveaux à chaque envoi.
func (w *writer) sendAudio(ctx context.Context) error {
	a := w.c.h.opt.Audio
	if a == nil {
		return nil
	}
	if sub := w.c.sub.Load(); sub == nil || sub.page != AudioPage {
		w.closeAudio()
		return nil
	}
	if w.stopAudio == nil {
		w.stopAudio = a.Watch()
	}
	if v, st := a.Snapshot(); v != w.audioVer {
		w.audioVer = v
		if err := w.out(ctx, map[string]any{"t": "audio", "state": st}); err != nil {
			return err
		}
	}
	if lv := a.Levels(); lv != nil && !bytes.Equal(lv, w.levels) {
		w.levels = lv
		return w.out(ctx, map[string]any{"t": "levels", "levels": lv})
	}
	return nil
}

// closeAudio arrête de suivre les niveaux ; l'état sera renvoyé en entier au
// retour sur la page Son.
func (w *writer) closeAudio() {
	if w.stopAudio != nil {
		w.stopAudio()
		w.stopAudio, w.audioVer, w.levels = nil, 0, nil
	}
}
