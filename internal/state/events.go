package state

import (
	"google.golang.org/protobuf/reflect/protoreflect"
)

// Event est un fait ponctuel envoyé aux pages (journal, alertes).
type Event struct {
	Type   string `json:"type"`
	Detail string `json:"detail,omitempty"`
	// TimeMs est l'heure du jeu (header.game_time_unix_ms) ou, à défaut,
	// l'heure de réception sur le PC.
	TimeMs int64 `json:"time_ms"`
	// Source vaut "game" pour un événement envoyé par le jeu et "derived"
	// pour un événement déduit par DRCTouch en comparant deux états.
	Source string `json:"source"`
}

// GameEvents extrait les événements envoyés par le jeu (events.events[].type).
func GameEvents(m protoreflect.Message, timeMs int64) []Event {
	fd := m.Descriptor().Fields().ByName("events")
	if fd == nil || !m.Has(fd) {
		return nil
	}
	frame := m.Get(fd).Message()
	lfd := frame.Descriptor().Fields().ByName("events")
	if lfd == nil {
		return nil
	}
	list := frame.Get(lfd).List()
	var out []Event
	for i := 0; i < list.Len(); i++ {
		ev := list.Get(i).Message()
		tfd := ev.Descriptor().Fields().ByName("type")
		if tfd == nil {
			continue
		}
		name := EnumName(tfd.Enum(), ev.Get(tfd).Enum())
		out = append(out, Event{Type: name, TimeMs: timeMs, Source: "game"})
	}
	return out
}

// Derive compare deux états successifs et en déduit des événements que le
// jeu n'envoie pas lui-même (le jeu 5.0 n'envoie que spawn, mort, siège…).
func Derive(prev, next Values, timeMs int64) []Event {
	if prev == nil {
		return nil
	}
	var out []Event
	add := func(t, detail string) {
		out = append(out, Event{Type: t, Detail: detail, TimeMs: timeMs, Source: "derived"})
	}

	_, hadVehicle := prev["vehicle"]
	_, hasVehicle := next["vehicle"]
	hadVehicle = hadVehicle || hasPrefix(prev, "vehicle.")
	hasVehicle = hasVehicle || hasPrefix(next, "vehicle.")
	switch {
	case !hadVehicle && hasVehicle:
		add("VEHICLE_ENTERED", str(next["vehicle.class_name"]))
	case hadVehicle && !hasVehicle:
		add("VEHICLE_LEFT", str(prev["vehicle.class_name"]))
	}

	if hadVehicle && hasVehicle {
		wasLanded := truthy(prev["vehicle.flight.state.is_landed"])
		isLanded := truthy(next["vehicle.flight.state.is_landed"])
		if wasLanded && !isLanded {
			add("TAKEOFF", "")
		}
		if !wasLanded && isLanded {
			add("LANDING", "")
		}
		if g := str(next["vehicle.flight.state.gear"]); g != str(prev["vehicle.flight.state.gear"]) && (g == "DEPLOYED" || g == "RETRACTED") {
			add("GEAR_"+g, "")
		}
		pq := str(prev["vehicle.quantum_travel.state"])
		nq := str(next["vehicle.quantum_travel.state"])
		if pq != "TRAVELING" && nq == "TRAVELING" {
			add("QUANTUM_STARTED", str(next["vehicle.quantum_travel.destination.display_name"]))
		}
		if pq == "TRAVELING" && nq != "TRAVELING" {
			add("QUANTUM_ARRIVED", str(prev["vehicle.quantum_travel.destination.display_name"]))
		}
		if num(prev["vehicle.shields.level"]) > 0 && num(next["vehicle.shields.level"]) == 0 && truthy(next["vehicle.power.shield_generators"]) {
			add("SHIELDS_DOWN", "")
		}
		if pm, nm := str(prev["vehicle.master_mode.mode"]), str(next["vehicle.master_mode.mode"]); pm != "" && nm != "" && pm != nm {
			add("MASTER_MODE", nm)
		}
	}

	if po, no := str(prev["actor.state.operator_mode"]), str(next["actor.state.operator_mode"]); po != no && no != "" {
		add("OPERATOR_MODE", no)
	}
	if pa, na := truthy(prev["actor.state.location.armistice_zone"]), truthy(next["actor.state.location.armistice_zone"]); pa != na {
		if na {
			add("ARMISTICE_ENTERED", "")
		} else {
			add("ARMISTICE_LEFT", "")
		}
	}
	return out
}

func hasPrefix(v Values, p string) bool {
	for k := range v {
		if len(k) > len(p) && k[:len(p)] == p {
			return true
		}
	}
	return false
}

func truthy(v any) bool {
	b, _ := v.(bool)
	return b
}

func str(v any) string {
	s, _ := v.(string)
	return s
}

func num(v any) float64 {
	switch x := v.(type) {
	case float64:
		return x
	case int64:
		return float64(x)
	}
	return 0
}
