package app

import (
	"math"
	"testing"
	"time"
)

// flightItems lit, dans le hello, les mesures de la carte « Instruments de
// vol » de la page Vol : nom affiché → chemin de télémétrie.
func flightItems(t *testing.T, hello map[string]any) (labels, paths []string) {
	t.Helper()
	layout, _ := hello["layout"].(map[string]any)
	pages, _ := layout["pages"].([]any)
	for _, p := range pages {
		pg := p.(map[string]any)
		if pg["id"] != "vol" {
			continue
		}
		for _, w := range pg["widgets"].([]any) {
			wm := w.(map[string]any)
			if wm["label"] != "Instruments de vol" {
				continue
			}
			for _, it := range wm["items"].([]any) {
				im := it.(map[string]any)
				labels = append(labels, im["label"].(string))
				paths = append(paths, im["path"].(string))
			}
		}
	}
	if len(paths) == 0 {
		t.Fatal("pas de carte Instruments de vol dans le hello")
	}
	return labels, paths
}

// Page Vol de bout en bout avec le faux jeu : la carte Instruments de vol
// arrive dans le hello avec ses quatre mesures, et un abonnement à ces seuls
// chemins reçoit le cap, l'altitude radar, la vitesse verticale et le G.
func TestFlightInstruments(t *testing.T) {
	h := start(t)
	c := h.dial(h.pairDevice("control", "Tablette vol"))
	labels, paths := flightItems(t, c.until("hello", isType("hello")))
	want := []string{"Cap", "Alt. radar", "Vit. verticale", "G"}
	if len(labels) != len(want) {
		t.Fatalf("mesures : %v", labels)
	}
	for i := range want {
		if labels[i] != want[i] {
			t.Fatalf("mesures : %v, attendu %v", labels, want)
		}
	}
	c.send(map[string]any{"t": "subscribe", "page": "vol", "paths": paths})
	got := map[string]float64{}
	c.until("instruments de vol", func(m map[string]any) bool {
		v, _ := m["values"].(map[string]any)
		for _, p := range paths {
			if x, ok := v[p].(float64); ok {
				got[p] = x
			}
		}
		return len(got) == len(paths)
	})
	if hd := got["vehicle.flight.instruments.heading"]; hd < 0 || hd >= 360 {
		t.Errorf("cap hors de 0 à 360 : %v", hd)
	}
	if ra := got["vehicle.flight.instruments.radar_altitude"]; ra < 90 || ra > 140 {
		t.Errorf("altitude radar du faux jeu : %v", ra)
	}
	if vs := got["vehicle.flight.instruments.vertical_speed_indicator"]; math.Abs(vs) > 3.01 {
		t.Errorf("vitesse verticale du faux jeu : %v", vs)
	}
	if g := got["vehicle.flight.instruments.g_meter.current"]; math.Abs(g-1.1) > 1e-9 {
		t.Errorf("G du faux jeu : %v", g)
	}
}

// Performance : abonné aux seules mesures de la carte, la tablette reçoit le
// cap (qui change à chaque trame) avec la même latence que la page entière.
func TestFlightInstrumentsLatency(t *testing.T) {
	if testing.Short() {
		t.Skip("test de performance")
	}
	h := start(t)
	c := h.dial(h.pairDevice("control", "Mesure vol"))
	_, paths := flightItems(t, c.until("hello", isType("hello")))
	c.send(map[string]any{"t": "subscribe", "page": "vol", "paths": paths})
	var worst, total time.Duration
	n := 0
	for n < 30 {
		m := c.until("delta", isType("delta"))
		v, _ := m["values"].(map[string]any)
		ts, ok := m["time_ms"].(float64)
		if _, cap := v["vehicle.flight.instruments.heading"]; !ok || ts == 0 || !cap {
			continue
		}
		d := time.Since(time.UnixMilli(int64(ts)))
		total += d
		worst = max(worst, d)
		n++
	}
	avg := total / time.Duration(n)
	t.Logf("latence jeu → carte Instruments de vol : moyenne %v, pire %v (sur %d envois)", avg, worst, n)
	if avg > 150*time.Millisecond || worst > 400*time.Millisecond {
		t.Errorf("latence trop élevée : moyenne %v, pire %v", avg, worst)
	}
}
