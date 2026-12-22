package app

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"drctouch/internal/schema"
	"drctouch/internal/state"
)

// Page Diagnostic, de bout en bout avec le faux jeu : le hello porte tous les
// chemins du schéma et toutes les actions natives, chacune avec son bouton ;
// l'abonnement à tout reçoit toutes les parties de l'état ; un bouton
// « sdk: » déclenche l'action native et une action dangereuse reste protégée.
func TestDebugTab(t *testing.T) {
	dir := t.TempDir()
	// Dernière liste reçue du jeu, avec une action qui n'est pas (encore)
	// dans la liste officielle : elle doit apparaître au démarrage.
	if err := os.WriteFile(filepath.Join(dir, "actions-du-jeu.json"),
		[]byte(`{"actions":[{"name":"v_action_du_patch","category":"spaceship_general","holdable":true}]}`), 0o644); err != nil {
		t.Fatal(err)
	}
	h := startIn(t, dir)
	c := h.dial(h.pairDevice("control", "Tablette debug"))
	hello := c.until("hello", isType("hello"))
	dbg, ok := hello["debug"].(map[string]any)
	if !ok {
		t.Fatalf("hello sans partie debug : %v", hello)
	}
	buttons := hello["buttons"].(map[string]any)

	tel, _ := dbg["telemetry"].([]any)
	if len(tel) < 150 {
		t.Fatalf("%d chemins de télémétrie seulement", len(tel))
	}
	paths := map[string]bool{}
	for _, x := range tel {
		paths[x.(map[string]any)["path"].(string)] = true
	}
	for _, p := range []string{"vehicle.flight.instruments.speed", "actor.vitals.health.current", "game.debug.fps", "weapons.weapons", "force_feedback.gunfire"} {
		if !paths[p] {
			t.Errorf("chemin %q absent de la page Diagnostic", p)
		}
	}

	acts, _ := dbg["actions"].([]any)
	if len(acts) < 190 {
		t.Fatalf("%d actions natives seulement", len(acts))
	}
	var patch bool
	for _, x := range acts {
		a := x.(map[string]any)
		id, _ := a["button"].(string)
		if !strings.HasPrefix(id, "sdk:") || buttons[id] == nil {
			t.Fatalf("action %v sans bouton dans hello.buttons", a)
		}
		if a["name"] == "v_action_du_patch" {
			patch = true
			if buttons[id].(map[string]any)["mode"] != "hold" {
				t.Errorf("action maintenable du patch : %v", buttons[id])
			}
		}
	}
	if !patch {
		t.Error("l'action de la dernière liste du jeu n'est pas proposée")
	}
	if sd := buttons["sdk:v_self_destruct"].(map[string]any); sd["protect"] != "confirm" {
		t.Errorf("autodestruction non protégée dans la page Diagnostic : %v", sd)
	}
	if m, _ := dbg["modes"].([]any); len(m) != 2 {
		t.Errorf("automatismes : %v", dbg["modes"])
	}

	// Abonnement à tout : vaisseau, personnage, jeu et armes arrivent.
	c.until("jeu connecté", func(m map[string]any) bool { return m["t"] == "link" && m["game"] == "connected" })
	c.send(map[string]any{"t": "subscribe", "page": "diag", "paths": []string{""}})
	got := map[string]bool{}
	c.until("toutes les parties de l'état", func(m map[string]any) bool {
		v, _ := m["values"].(map[string]any)
		for k := range v {
			got[strings.SplitN(k, ".", 2)[0]] = true
		}
		return got["vehicle"] && got["actor"] && got["game"] && got["weapons"]
	})

	// Le compteur de l'administration ne compte que les boutons d'actions.json.
	_, st := h.do("GET", h.setup+"/admin/api/status", nil, h.app.AdminKey)
	if n := st["status"].(map[string]any)["buttons"].(float64); int(n) != h.app.configButtons || int(n) >= len(buttons) {
		t.Errorf("boutons comptés : %v (actions.json : %d, avec ceux de Diagnostic : %d)", n, h.app.configButtons, len(buttons))
	}

	// Bouton « sdk: » : action native, l'état suit.
	waitActions(t, h)
	c.send(map[string]any{"t": "press", "button": "sdk:v_retract_landing_system", "id": 1})
	r := c.until("résultat", func(m map[string]any) bool { return m["t"] == "result" && m["id"] == 1.0 })
	if r["status"] != "OK" || r["via"] != "native" {
		t.Fatalf("sdk:v_retract_landing_system : %v", r)
	}
	c.until("train rentré", func(m map[string]any) bool {
		v, _ := m["values"].(map[string]any)
		return v["vehicle.flight.state.gear"] == "RETRACTED"
	})
	// Action dangereuse : un appui ne suffit pas.
	c.send(map[string]any{"t": "press", "button": "sdk:v_self_destruct", "id": 2})
	r = c.until("autodestruction", func(m map[string]any) bool { return m["t"] == "result" && m["id"] == 2.0 })
	if r["status"] != "HOLDING" {
		t.Fatalf("autodestruction : %v", r)
	}
	c.send(map[string]any{"t": "release", "button": "sdk:v_self_destruct"})
	c.until("annulé", func(m map[string]any) bool { return m["t"] == "result" && m["status"] == "CANCELLED" })
	if ev := h.kb.events(); len(ev) != 0 {
		t.Errorf("touches envoyées par un bouton sdk : %v", ev)
	}
}

func waitActions(t *testing.T, h *harness) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for {
		_, st := h.do("GET", h.setup+"/admin/api/status", nil, h.app.AdminKey)
		if n, _ := st["status"].(map[string]any)["game_actions"].(float64); n > 0 {
			return
		}
		if time.Now().After(deadline) {
			t.Fatal("actions natives jamais chargées")
		}
		time.Sleep(50 * time.Millisecond)
	}
}

// Le hello est envoyé à chaque connexion : la partie debug doit rester légère.
func BenchmarkDebugHello(b *testing.B) {
	a := &App{}
	acts := debugActions(b.TempDir())
	paths := state.SchemaPaths(schema.MustEmbedded().StreamResponse, state.DefaultMapping)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		if _, err := json.Marshal(a.debugHello(acts, paths)); err != nil {
			b.Fatal(err)
		}
	}
}

// Taille de la partie debug du hello : envoyée à chaque appareil qui se
// connecte, même s'il n'ouvre pas l'onglet.
func TestDebugHelloSize(t *testing.T) {
	a := &App{}
	b, _ := json.Marshal(a.debugHello(debugActions(t.TempDir()), state.SchemaPaths(schema.MustEmbedded().StreamResponse, state.DefaultMapping)))
	if len(b) > 120_000 {
		t.Errorf("partie debug du hello : %d octets", len(b))
	}
	t.Logf("partie debug du hello : %d octets", len(b))
}
