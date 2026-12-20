package app

import (
	"compress/gzip"
	"encoding/json"
	"io"
	"net/http"
	"testing"
	"time"
)

// Onglet Deck de bout en bout avec le faux jeu : /api/deck sert les profils
// importés de StarDeck ; chaque action qu'ils citent a son bouton « sdk: »
// dans le hello ; un interrupteur (train) agit dans le jeu et l'état suit ;
// les préfixes d'une page du Deck reçoivent leurs valeurs.
func TestDeckTab(t *testing.T) {
	h := start(t)
	req, _ := http.NewRequest("GET", h.https+"/api/deck", nil)
	req.Header.Set("Accept-Encoding", "gzip")
	resp, err := h.client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 || resp.Header.Get("Content-Encoding") != "gzip" {
		t.Fatalf("/api/deck : %d %v", resp.StatusCode, resp.Header)
	}
	zr, err := gzip.NewReader(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(zr)
	var deck struct {
		Fields map[string]struct{ Toggle string }
		Decks  []struct {
			ID    string
			Pages []struct {
				Name string
				Keys []struct {
					Kind, Field string
					GameAction  string `json:"game_action"`
				}
			}
		}
	}
	if err := json.Unmarshal(raw, &deck); err != nil || len(deck.Decks) != 9 {
		t.Fatalf("deck.json : %v, %d modèles", err, len(deck.Decks))
	}

	c := h.dial(h.pairDevice("control", "Tablette deck"))
	hello := c.until("hello", isType("hello"))
	if _, in := hello["deck"]; in {
		t.Error("deck.json ne doit pas alourdir le hello (servi à part sur /api/deck)")
	}
	buttons := hello["buttons"].(map[string]any)
	for _, m := range deck.Decks {
		for _, p := range m.Pages {
			for _, k := range p.Keys {
				a := k.GameAction
				if k.Kind == "state-toggle" {
					a = deck.Fields[k.Field].Toggle
				}
				if a != "" && buttons["sdk:"+a] == nil {
					t.Errorf("%s/%s : pas de bouton sdk:%s", m.ID, p.Name, a)
				}
			}
		}
	}

	// Page PILOT du XL : train (interrupteur), boucliers, voyants, place du joueur.
	c.until("jeu connecté", func(m map[string]any) bool { return m["t"] == "link" && m["game"] == "connected" })
	c.send(map[string]any{"t": "subscribe", "page": "deck", "paths": []string{"actor.state", "vehicle.flight.state.gear", "vehicle.shields", "vehicle.annunciators", "game"}})
	st := c.until("état du Deck", func(m map[string]any) bool {
		v, _ := m["values"].(map[string]any)
		return m["t"] == "state" && v["actor.state.crew_role"] == "PILOT" && v["vehicle.flight.state.gear"] != nil
	})
	v := st["values"].(map[string]any)
	for _, p := range []string{"actor.state.locomotion", "vehicle.shields.level", "vehicle.annunciators.hit", "game.state"} {
		if v[p] == nil {
			t.Errorf("%s absent de l'état du Deck", p)
		}
	}
	if _, other := v["vehicle.flight.instruments.speed"]; other {
		t.Error("la page du Deck reçoit des valeurs auxquelles elle ne s'est pas abonnée")
	}
	waitActions(t, h)
	before := v["vehicle.flight.state.gear"]
	c.send(map[string]any{"t": "press", "button": "sdk:v_toggle_landing_system", "id": 7})
	r := c.until("résultat", func(m map[string]any) bool { return m["t"] == "result" && m["id"] == 7.0 })
	if r["status"] != "OK" || r["via"] != "native" {
		t.Fatalf("interrupteur du train : %v", r)
	}
	c.until("train basculé", func(m map[string]any) bool {
		v, _ := m["values"].(map[string]any)
		g, ok := v["vehicle.flight.state.gear"]
		return ok && g != before
	})
}

// /api/deck répond vite : la page Deck s'affiche dès le premier clic.
func TestDeckAPILatency(t *testing.T) {
	h := start(t)
	best := time.Hour
	for i := 0; i < 5; i++ {
		req, _ := http.NewRequest("GET", h.https+"/api/deck", nil)
		req.Header.Set("Accept-Encoding", "gzip")
		t0 := time.Now()
		resp, err := h.client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		io.Copy(io.Discard, resp.Body)
		resp.Body.Close()
		best = min(best, time.Since(t0))
	}
	t.Logf("/api/deck : %v", best)
	if best > 100*time.Millisecond {
		t.Errorf("/api/deck trop lent : %v", best)
	}
}
