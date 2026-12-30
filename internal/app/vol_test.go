package app

import (
	"math"
	"testing"
	"time"
)

// Mesures de vol de la page PILOTE.
var flightPaths = []string{
	"vehicle.flight.instruments.speed", "vehicle.flight.instruments.boost.reserves",
	"vehicle.flight.instruments.altitude", "vehicle.flight.instruments.radar_altitude",
	"vehicle.flight.instruments.heading", "vehicle.flight.instruments.vertical_speed_indicator", "vehicle.flight.instruments.g_meter.current",
	"vehicle.flight.instruments.hydrogen_fuel", "vehicle.flight.instruments.quantum_fuel",
	"vehicle.shields.faces", "vehicle.health",
}

// PILOTE de bout en bout avec le faux jeu : un abonnement aux seuls chemins de
// ses mesures reçoit toutes les valeurs.
func TestFlightInstruments(t *testing.T) {
	h := start(t)
	c := h.dial(h.pairDevice("Tablette vol"))
	c.until("hello", isType("hello"))
	c.send(map[string]any{"t": "subscribe", "page": "deck", "paths": flightPaths})
	got := map[string]any{}
	c.until("mesures de vol", func(m map[string]any) bool {
		v, _ := m["values"].(map[string]any)
		for _, p := range flightPaths {
			if x, ok := v[p]; ok {
				got[p] = x
			}
		}
		return len(got) == len(flightPaths)
	})
	num := func(p string) float64 { f, _ := got["vehicle.flight.instruments."+p].(float64); return f }
	if hd := num("heading"); hd < 0 || hd >= 360 {
		t.Errorf("cap hors de 0 à 360 : %v", hd)
	}
	if a, ra := num("altitude"), num("radar_altitude"); math.Abs(a-ra-4) > 0.011 {
		t.Errorf("altitude %v et altitude radar %v du faux jeu (4 m d'écart attendus)", a, ra)
	}
	if vs := num("vertical_speed_indicator"); math.Abs(vs) > 3.01 {
		t.Errorf("vitesse verticale du faux jeu : %v", vs)
	}
	if g := num("g_meter.current"); math.Abs(g-1.1) > 1e-9 {
		t.Errorf("G du faux jeu : %v", g)
	}
	if h, q, b := num("hydrogen_fuel"), num("quantum_fuel"), num("boost.reserves"); h != 0.82 || q != 0.64 || b != 0.9 {
		t.Errorf("hydrogène %v, quantique %v, boost %v", h, q, b)
	}
	if f, _ := got["vehicle.shields.faces"].([]any); len(f) != 4 {
		t.Errorf("faces des boucliers : %v", got["vehicle.shields.faces"])
	}
	if hull, _ := got["vehicle.health"].(float64); hull != 0.97 {
		t.Errorf("coque : %v", got["vehicle.health"])
	}
}

// Performance : abonné aux seules mesures de vol, la
// tablette reçoit le cap (qui change à chaque trame) avec la même latence que
// la page entière.
func TestFlightInstrumentsLatency(t *testing.T) {
	if testing.Short() {
		t.Skip("test de performance")
	}
	h := start(t)
	c := h.dial(h.pairDevice("Mesure vol"))
	c.until("hello", isType("hello"))
	c.send(map[string]any{"t": "subscribe", "page": "deck", "paths": flightPaths})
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
	t.Logf("latence jeu → blocs de la page Vol : moyenne %v, pire %v (sur %d envois)", avg, worst, n)
	if avg > 150*time.Millisecond || worst > 400*time.Millisecond {
		t.Errorf("latence trop élevée : moyenne %v, pire %v", avg, worst)
	}
}
