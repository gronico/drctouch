package state

import (
	"testing"

	"drctouch/internal/schema"

	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/types/dynamicpb"
)

var sch = schema.MustEmbedded()

func frame(t testing.TB, js string) *dynamicpb.Message {
	t.Helper()
	m := dynamicpb.NewMessage(sch.StreamResponse)
	if err := protojson.Unmarshal([]byte(js), m); err != nil {
		t.Fatalf("JSON de test invalide : %v", err)
	}
	return m
}

const seatedFrame = `{
  "header": {"sequence": "12", "gameTimeUnixMs": "1766063000000"},
  "vehicle": {"state": {
    "className": "RSI_Aurora_MR",
    "type": "VEHICLE_TYPE_SPACESHIP",
    "lightsEnabled": true,
    "flight": {
      "state": {"isLanded": true, "gear": "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED"},
      "instruments": {"speed": 0.1234567, "hydrogenFuel": 0.75, "gMeter": {"current": 1, "max": 7.07}}
    },
    "shields": {"level": 1, "faces": [1, 0.5]},
    "masterMode": {"mode": "VEHICLE_MASTER_MODE_SCM"},
    "quantumTravel": {"state": "QUANTUM_TRAVEL_STATE_IDLE"}
  }},
  "weapons": {"presetIndex": 1, "weapons": [{"name": "gun_1", "isPowered": true}]},
  "events": {"events": [{"type": "GAME_EVENT_TYPE_ACTOR_ENTER_SEAT"}]},
  "actor": {"state": {"locomotion": "ACTOR_LOCOMOTION_STATE_SEATED", "uecBalance": "12843556", "playerName": "Gro"}}
}`

func TestFlatten(t *testing.T) {
	v := Flatten(frame(t, seatedFrame), DefaultMapping)
	cases := map[string]any{
		"vehicle.class_name":                     "RSI_Aurora_MR",
		"vehicle.type":                           "SPACESHIP",
		"vehicle.lights_enabled":                 true,
		"vehicle.flight.state.is_landed":         true,
		"vehicle.flight.state.gear":              "DEPLOYED",
		"vehicle.flight.instruments.speed":       0.1235,
		"vehicle.flight.instruments.g_meter.max": 7.07,
		"vehicle.master_mode.mode":               "SCM",
		"actor.state.locomotion":                 "SEATED",
		"actor.state.uec_balance":                int64(12843556),
		"actor.state.player_name":                "Gro",
		"weapons.preset_index":                   int64(1),
		"header.sequence":                        int64(12),
	}
	for path, want := range cases {
		got, ok := v[path]
		if !ok {
			t.Errorf("%s absent", path)
			continue
		}
		if !equal(got, want) {
			t.Errorf("%s = %#v, attendu %#v", path, got, want)
		}
	}
	faces, ok := v["vehicle.shields.faces"].([]any)
	if !ok || len(faces) != 2 || faces[1] != 0.5 {
		t.Errorf("faces = %#v", v["vehicle.shields.faces"])
	}
	ws, ok := v["weapons.weapons"].([]any)
	if !ok || len(ws) != 1 || ws[0].(map[string]any)["name"] != "gun_1" {
		t.Errorf("weapons = %#v", v["weapons.weapons"])
	}
	for k := range v {
		if k == "events" || len(k) > 7 && k[:7] == "events." {
			t.Errorf("les événements ne doivent pas être dans l'état : %s", k)
		}
	}
}

func TestFlattenGameOmitsZero(t *testing.T) {
	v := Flatten(frame(t, `{"actor": {"state": {"locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT"}}}`), DefaultMapping)
	if _, ok := v["vehicle"]; ok {
		t.Error("pas de vehicle à pied")
	}
	if len(v) != 1 {
		t.Errorf("état inattendu : %#v", v)
	}
}

func TestGameEvents(t *testing.T) {
	ev := GameEvents(frame(t, seatedFrame), 42)
	if len(ev) != 1 || ev[0].Type != "ACTOR_ENTER_SEAT" || ev[0].TimeMs != 42 || ev[0].Source != "game" {
		t.Fatalf("événements = %#v", ev)
	}
}

func TestDiff(t *testing.T) {
	a := Values{"a": 1.0, "b": "x", "c": true, "l": []any{1.0}}
	b := Values{"a": 1.0, "b": "y", "d": int64(3), "l": []any{1.0}}
	d := Diff(a, b, nil)
	if len(d) != 3 || d["b"] != "y" || d["d"] != int64(3) {
		t.Fatalf("diff = %#v", d)
	}
	if v, ok := d["c"]; !ok || v != nil {
		t.Errorf("un chemin disparu doit valoir nil : %#v", d)
	}
}

func TestDiffWithFilter(t *testing.T) {
	a := Values{"vehicle.speed": 1.0, "actor.health": 50.0}
	b := Values{"vehicle.speed": 2.0, "actor.health": 40.0}
	d := Diff(a, b, PrefixFilter([]string{"vehicle"}))
	if len(d) != 1 || d["vehicle.speed"] != 2.0 {
		t.Fatalf("diff filtré = %#v", d)
	}
}

func TestPrefixFilter(t *testing.T) {
	f := PrefixFilter([]string{"vehicle.flight", "actor.state.uec_balance"})
	for path, want := range map[string]bool{
		"vehicle.flight":                   true,
		"vehicle.flight.instruments.speed": true,
		"vehicle.flightx":                  false,
		"vehicle.shields.level":            false,
		"actor.state.uec_balance":          true,
	} {
		if f(path) != want {
			t.Errorf("filtre(%s) = %v", path, !want)
		}
	}
	if PrefixFilter(nil) != nil {
		t.Error("une liste vide doit tout accepter (filtre nil)")
	}
}

func TestDerive(t *testing.T) {
	landed := Values{"vehicle.class_name": "M60", "vehicle.flight.state.is_landed": true, "vehicle.flight.state.gear": "DEPLOYED"}
	flying := Values{"vehicle.class_name": "M60", "vehicle.flight.state.gear": "RETRACTED"}
	types := func(ev []Event) []string {
		var s []string
		for _, e := range ev {
			s = append(s, e.Type)
		}
		return s
	}
	if got := types(Derive(landed, flying, 1)); len(got) != 2 || got[0] != "TAKEOFF" || got[1] != "GEAR_RETRACTED" {
		t.Errorf("décollage : %v", got)
	}
	if got := types(Derive(flying, landed, 1)); len(got) != 2 || got[0] != "LANDING" || got[1] != "GEAR_DEPLOYED" {
		t.Errorf("atterrissage : %v", got)
	}
	onFoot := Values{"actor.state.locomotion": "ON_FOOT"}
	if got := types(Derive(onFoot, landed, 1)); len(got) != 1 || got[0] != "VEHICLE_ENTERED" {
		t.Errorf("entrée : %v", got)
	}
	if got := types(Derive(landed, onFoot, 1)); len(got) != 1 || got[0] != "VEHICLE_LEFT" {
		t.Errorf("sortie : %v", got)
	}
	q1 := Values{"vehicle.quantum_travel.state": "ALIGNING"}
	q2 := Values{"vehicle.quantum_travel.state": "TRAVELING", "vehicle.quantum_travel.destination.display_name": "Hurston"}
	if ev := Derive(q1, q2, 1); len(ev) != 1 || ev[0].Type != "QUANTUM_STARTED" || ev[0].Detail != "Hurston" {
		t.Errorf("quantique : %#v", ev)
	}
	if Derive(nil, landed, 1) != nil {
		t.Error("pas d'événement sans état précédent")
	}
}

func BenchmarkFlatten(b *testing.B) {
	m := frame(b, seatedFrame)
	b.ReportAllocs()
	for b.Loop() {
		Flatten(m, DefaultMapping)
	}
}

func BenchmarkDiff(b *testing.B) {
	m := frame(b, seatedFrame)
	a := Flatten(m, DefaultMapping)
	c := Flatten(m, DefaultMapping)
	c["vehicle.flight.instruments.speed"] = 99.0
	b.ReportAllocs()
	for b.Loop() {
		Diff(a, c, nil)
	}
}
