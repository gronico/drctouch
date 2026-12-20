package app

import (
	"math"
	"strings"
	"testing"
	"time"
)

// flightBlocks lit, dans le hello, les blocs de la page Vol qui regroupent
// des mesures (cartes groupées et zones) : nom du bloc → noms et chemins de
// ses mesures, dans l'ordre de la page.
func flightBlocks(t *testing.T, hello map[string]any) (order []string, labels, paths map[string][]string) {
	t.Helper()
	labels, paths = map[string][]string{}, map[string][]string{}
	layout, _ := hello["layout"].(map[string]any)
	pages, _ := layout["pages"].([]any)
	for _, p := range pages {
		pg := p.(map[string]any)
		if pg["id"] != "vol" {
			continue
		}
		for _, w := range pg["widgets"].([]any) {
			wm := w.(map[string]any)
			kids, _ := wm["items"].([]any)
			if wm["type"] == "panel" {
				kids, _ = wm["widgets"].([]any)
			}
			if len(kids) == 0 {
				continue
			}
			name := wm["label"].(string)
			order = append(order, name)
			for _, k := range kids {
				km := k.(map[string]any)
				labels[name] = append(labels[name], km["label"].(string))
				paths[name] = append(paths[name], km["path"].(string))
			}
		}
	}
	if len(order) == 0 {
		t.Fatal("pas de bloc de mesures sur la page Vol dans le hello")
	}
	return order, labels, paths
}

// Page Vol de bout en bout avec le faux jeu : les blocs Propulsion, Altitudes,
// Instruments de vol, Carburant et Défense arrivent dans le hello avec leurs
// mesures, et un abonnement à leurs seuls chemins reçoit toutes les valeurs.
func TestFlightInstruments(t *testing.T) {
	h := start(t)
	c := h.dial(h.pairDevice("control", "Tablette vol"))
	order, labels, paths := flightBlocks(t, c.until("hello", isType("hello")))
	want := map[string]string{
		"Propulsion":         "Vitesse,Boost",
		"Altitudes":          "Altitude,Alt. radar",
		"Instruments de vol": "Cap,Vit. verticale,G",
		"Carburant":          "Hydrogène,Quantique",
		"Défense":            "Boucliers,Coque",
	}
	if strings.Join(order, ",") != "Propulsion,Altitudes,Instruments de vol,Carburant,Défense" {
		t.Fatalf("blocs de la page Vol : %v", order)
	}
	all := []string{}
	for name, l := range want {
		if got := strings.Join(labels[name], ","); got != l {
			t.Errorf("bloc %s : %s, attendu %s", name, got, l)
		}
		all = append(all, paths[name]...)
	}
	c.send(map[string]any{"t": "subscribe", "page": "vol", "paths": all})
	got := map[string]any{}
	c.until("mesures de la page Vol", func(m map[string]any) bool {
		v, _ := m["values"].(map[string]any)
		for _, p := range all {
			if x, ok := v[p]; ok {
				got[p] = x
			}
		}
		return len(got) == len(all)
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

// Performance : abonné aux seules mesures des blocs de la page Vol, la
// tablette reçoit le cap (qui change à chaque trame) avec la même latence que
// la page entière.
func TestFlightInstrumentsLatency(t *testing.T) {
	if testing.Short() {
		t.Skip("test de performance")
	}
	h := start(t)
	c := h.dial(h.pairDevice("control", "Mesure vol"))
	_, _, byBlock := flightBlocks(t, c.until("hello", isType("hello")))
	paths := []string{}
	for _, p := range byBlock {
		paths = append(paths, p...)
	}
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
	t.Logf("latence jeu → blocs de la page Vol : moyenne %v, pire %v (sur %d envois)", avg, worst, n)
	if avg > 150*time.Millisecond || worst > 400*time.Millisecond {
		t.Errorf("latence trop élevée : moyenne %v, pire %v", avg, worst)
	}
}
