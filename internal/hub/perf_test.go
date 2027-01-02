package hub

import (
	"testing"

	"drctouch/internal/perfhist"
	"drctouch/internal/state"
)

// Les courbes ne partent qu'à DIVERS : tout l'historique à son ouverture, puis les
// nouveaux points seulement.
func TestPerfHistoryOnPerfPageOnly(t *testing.T) {
	v := 30.0
	all, asked := []perfhist.Point{{&v}, {}}, 0
	r := newRecorder(Options{Link: func() (string, string) { return "", "" }, PerfHistory: func(n uint64) ([]perfhist.Point, uint64) {
		asked++
		return all[n:], uint64(len(all))
	}})
	r.publish(state.Values{"a": 1.0})
	const page = `{"seq":1,"t":"state","time_ms":7,"values":{"a":1}}`
	r.subscribe("deck", "a")
	r.want(t, "autre page", page)
	if asked != 0 {
		t.Fatalf("demandé %d fois hors de DIVERS", asked)
	}
	r.subscribe(PerfPage, "a")
	r.want(t, "ouverture", page, `{"first":true,"kept":300,"points":[[30,null,null,null],[null,null,null,null]],"t":"perf"}`)
	r.want(t, "rien de nouveau")
	all = append(all, perfhist.Point{nil, &v})
	r.want(t, "un point de plus", `{"first":false,"kept":300,"points":[[null,30,null,null]],"t":"perf"}`)
	r.subscribe("deck", "a")
	r.want(t, "page quittée", page)
	r.subscribe(PerfPage, "a")
	r.want(t, "retour", page, `{"first":true,"kept":300,"points":[[30,null,null,null],[null,null,null,null],[null,30,null,null]],"t":"perf"}`)
}

// Rien de gardé encore : l'appareil le sait tout de suite, et oublie ses anciens points.
func TestPerfHistoryEmpty(t *testing.T) {
	r := newRecorder(Options{Link: func() (string, string) { return "", "" }, PerfHistory: func(uint64) ([]perfhist.Point, uint64) { return nil, 0 }})
	r.subscribe(PerfPage, "a")
	got := r.take(t)
	if last := got[len(got)-1]; last != `{"first":true,"kept":300,"points":[],"t":"perf"}` {
		t.Fatalf("ouverture : %s", last)
	}
	r.want(t, "toujours rien")
}
