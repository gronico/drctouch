// Package fakegame est un faux Star Citizen : un serveur gRPC qui implémente
// le même service de télémétrie, pour développer et tester GroTouch sans
// lancer le jeu. Il rejoue un scénario de vol et répond aux actions.
package fakegame

import (
	"context"
	"fmt"
	"math"
	"net"
	"strings"
	"sync"
	"time"

	"grotouch/internal/schema"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/types/dynamicpb"
)

// Options configure le faux jeu.
type Options struct {
	Passphrase string        // vide = pas d'authentification (comme en 4.10.3)
	Interval   time.Duration // délai entre deux trames, 50 ms par défaut (20/s)
	// Frames, si renseigné, remplace le scénario intégré : chaque appel
	// renvoie le JSON protobuf de la trame numéro i.
	Frames func(i int) string
	// Actions autorisées ; par défaut une petite liste réaliste.
	Actions []ActionDef
}

// ActionDef décrit une action acceptée par le faux jeu.
type ActionDef struct {
	Name     string
	Category string
	Holdable bool
}

// Call est un appel TriggerGameAction reçu, pour les vérifications des tests.
type Call struct {
	Action string
	HoldMs uint32
	At     time.Time
}

// Server est un faux jeu en cours d'exécution.
type Server struct {
	opt    Options
	schema *schema.Schema
	grpc   *grpc.Server
	lis    net.Listener

	mu    sync.Mutex
	calls []Call
	last  map[string]time.Time
	state map[string]bool // états basculés par les actions (train, feux…)
}

// DefaultActions est la liste d'actions du faux jeu (extrait de la liste 5.0).
var DefaultActions = []ActionDef{
	{"v_lights", "lights_controller", false},
	{"v_toggle_landing_system", "spaceship_movement", false},
	{"v_deploy_landing_system", "spaceship_movement", false},
	{"v_retract_landing_system", "spaceship_movement", false},
	{"v_flightready", "spaceship_general", false},
	{"v_master_mode_set_nav", "spaceship_movement", false},
	{"v_master_mode_set_scm", "spaceship_movement", false},
	{"v_ifcs_toggle_esp", "spaceship_movement", false},
	{"v_toggle_qdrive_engagement", "spaceship_quantum", false},
	{"v_invoke_ping", "spaceship_radar", true},
	{"v_power_toggle", "spaceship_power", false},
	{"v_power_set_off", "spaceship_power", false},
	{"v_open_all_doors", "seat_general", false},
	{"v_eject", "seat_general", false},
	{"v_self_destruct", "spaceship_general", false},
	{"v_set_mining_mode", "seat_general", false},
	{"mobiglas", "player", false},
	{"toggle_flashlight", "player", false},
	{"emote_wave", "player_emotes", false},
}

// Start lance le faux jeu sur addr ("127.0.0.1:0" pour un port libre).
func Start(addr string, opt Options) (*Server, error) {
	if opt.Interval == 0 {
		opt.Interval = 50 * time.Millisecond
	}
	if opt.Actions == nil {
		opt.Actions = DefaultActions
	}
	lis, err := net.Listen("tcp", addr)
	if err != nil {
		return nil, err
	}
	s := &Server{
		opt:    opt,
		schema: schema.MustEmbedded(),
		lis:    lis,
		last:   map[string]time.Time{},
		state:  map[string]bool{"gear": true, "lights": false, "power": true},
	}
	s.grpc = grpc.NewServer()
	s.grpc.RegisterService(&grpc.ServiceDesc{
		ServiceName: schema.ServiceName,
		HandlerType: (*any)(nil),
		Streams: []grpc.StreamDesc{{
			StreamName:    "TelemetryStream",
			ServerStreams: true,
			Handler:       s.handleStream,
		}},
		Methods: []grpc.MethodDesc{
			{MethodName: "TriggerGameAction", Handler: s.handleTrigger},
			{MethodName: "ListTriggerableActions", Handler: s.handleList},
		},
	}, s)
	go func() { _ = s.grpc.Serve(lis) }()
	return s, nil
}

// Addr renvoie l'adresse d'écoute réelle.
func (s *Server) Addr() string { return s.lis.Addr().String() }

// Stop arrête le faux jeu et coupe les flux en cours.
func (s *Server) Stop() { s.grpc.Stop() }

// Calls renvoie une copie des actions reçues.
func (s *Server) Calls() []Call {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]Call(nil), s.calls...)
}

func (s *Server) checkAuth(ctx context.Context) error {
	if s.opt.Passphrase == "" {
		return nil
	}
	md, _ := metadata.FromIncomingContext(ctx)
	for _, v := range md.Get("authorization") {
		if v == "Bearer "+s.opt.Passphrase {
			return nil
		}
	}
	return status.Error(codes.Unauthenticated, "Missing or wrong telemetry passphrase. Send 'authorization: Bearer <passphrase>'.")
}

func (s *Server) handleStream(_ any, st grpc.ServerStream) error {
	if err := s.checkAuth(st.Context()); err != nil {
		return err
	}
	req := dynamicpb.NewMessage(s.schema.StreamRequest)
	if err := st.RecvMsg(req); err != nil {
		return err
	}
	t := time.NewTicker(s.opt.Interval)
	defer t.Stop()
	for i := 0; ; i++ {
		m := dynamicpb.NewMessage(s.schema.StreamResponse)
		js := s.frameJSON(i)
		if err := protojson.Unmarshal([]byte(js), m); err != nil {
			return status.Errorf(codes.Internal, "trame %d invalide : %v", i, err)
		}
		if err := st.SendMsg(m); err != nil {
			return err
		}
		select {
		case <-st.Context().Done():
			return nil
		case <-t.C:
		}
	}
}

func (s *Server) handleTrigger(_ any, ctx context.Context, dec func(any) error, _ grpc.UnaryServerInterceptor) (any, error) {
	if err := s.checkAuth(ctx); err != nil {
		return nil, err
	}
	req := dynamicpb.NewMessage(s.schema.TriggerRequest)
	if err := dec(req); err != nil {
		return nil, err
	}
	f := req.Descriptor().Fields()
	name := req.Get(f.ByName("action_name")).String()
	var hold uint32
	if req.Has(f.ByName("hold_ms")) {
		hold = uint32(req.Get(f.ByName("hold_ms")).Uint())
	}
	statusName, msg := s.apply(name, hold)
	rep := dynamicpb.NewMessage(s.schema.TriggerReply)
	rf := rep.Descriptor().Fields()
	sfd := rf.ByName("status")
	ev := sfd.Enum().Values().ByName(protoreflect.Name("TRIGGER_GAME_ACTION_STATUS_" + statusName))
	rep.Set(sfd, protoreflect.ValueOfEnum(ev.Number()))
	if msg != "" {
		rep.Set(rf.ByName("message"), protoreflect.ValueOfString(msg))
	}
	return rep, nil
}

func (s *Server) apply(name string, hold uint32) (string, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	var def *ActionDef
	for i := range s.opt.Actions {
		if s.opt.Actions[i].Name == name {
			def = &s.opt.Actions[i]
		}
	}
	if def == nil {
		return "FILTERED", "action not in allow-list"
	}
	if hold > 0 && !def.Holdable {
		return "HOLD_NOT_ALLOWED", ""
	}
	if t, ok := s.last[name]; ok && now.Sub(t) < 100*time.Millisecond {
		return "RATE_LIMITED", ""
	}
	s.last[name] = now
	s.calls = append(s.calls, Call{Action: name, HoldMs: hold, At: now})
	switch name {
	case "v_toggle_landing_system":
		s.state["gear"] = !s.state["gear"]
	case "v_deploy_landing_system":
		s.state["gear"] = true
	case "v_retract_landing_system":
		s.state["gear"] = false
	case "v_lights":
		s.state["lights"] = !s.state["lights"]
	case "v_power_toggle":
		s.state["power"] = !s.state["power"]
	case "v_power_set_off":
		s.state["power"] = false
	}
	return "OK", ""
}

func (s *Server) handleList(_ any, ctx context.Context, dec func(any) error, _ grpc.UnaryServerInterceptor) (any, error) {
	if err := s.checkAuth(ctx); err != nil {
		return nil, err
	}
	if err := dec(dynamicpb.NewMessage(s.schema.ListRequest)); err != nil {
		return nil, err
	}
	var b strings.Builder
	b.WriteString(`{"actions":[`)
	for i, a := range s.opt.Actions {
		if i > 0 {
			b.WriteString(",")
		}
		fmt.Fprintf(&b, `{"actionName":%q,"category":%q,"holdable":%v}`, a.Name, a.Category, a.Holdable)
	}
	b.WriteString("]}")
	rep := dynamicpb.NewMessage(s.schema.ListReply)
	if err := protojson.Unmarshal([]byte(b.String()), rep); err != nil {
		return nil, err
	}
	return rep, nil
}

func (s *Server) frameJSON(i int) string {
	if s.opt.Frames != nil {
		return s.opt.Frames(i)
	}
	s.mu.Lock()
	gear, lights, power := s.state["gear"], s.state["lights"], s.state["power"]
	s.mu.Unlock()
	return Scenario(i, gear, lights, power)
}

// Scenario produit la trame i d'un vol simulé : un Aurora en vol stationnaire
// au-dessus d'une station, vitesse et cap qui varient, boucliers pleins.
func Scenario(i int, gear, lights, power bool) string {
	t := float64(i) / 20
	speed := 40 + 30*math.Sin(t/3)
	heading := math.Mod(t*6, 360)
	alt := 120 + 20*math.Sin(t/5)
	gearState := "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED"
	if gear {
		gearState = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED"
	}
	shield := 0.0
	ann := "ANNUNCIATOR_STATE_OFF"
	if power {
		shield = 0.85 + 0.15*math.Sin(t/2)
		ann = "ANNUNCIATOR_STATE_NOMINAL"
	}
	return fmt.Sprintf(`{
  "header": {"sequence": "%d", "gameTimeUnixMs": "%d"},
  "vehicle": {"state": {
    "name": "RSI_Aurora_MR_1001", "className": "RSI_Aurora_MR", "manufacturer": "Roberts Space Industries",
    "type": "VEHICLE_TYPE_SPACESHIP", "lightsEnabled": %v,
    "doors": {"openState": "DOOR_OPEN_STATE_CLOSED", "lockState": "DOOR_LOCK_STATE_LOCKED"},
    "annunciators": {"pwr": %q, "wpn": %q, "thr": %q, "shld": %q, "cool": %q, "qdrv": %q, "radr": %q, "prox": "ANNUNCIATOR_STATE_NOMINAL", "hit": "ANNUNCIATOR_STATE_NOMINAL", "misl": "ANNUNCIATOR_STATE_NOMINAL"},
    "flight": {
      "state": {"gear": %q},
      "settings": {"ifcsCoupled": {"enabled": true}, "ifcsEsp": {"enabled": true, "active": true}, "ifcsGSafe": {"enabled": true}},
      "instruments": {"speed": %.3f, "hydrogenFuel": 0.82, "quantumFuel": 0.64, "gMeter": {"current": 1.1, "max": 7.07},
        "boost": {"reserves": 0.9}, "altitude": %.2f, "radarAltitude": %.2f, "verticalSpeedIndicator": %.2f, "heading": %.2f}
    },
    "power": {"powerplants": %v, "engines": %v, "weapons": %v, "coolers": %v, "lifeSupport": true, "sensors": %v, "shieldGenerators": %v, "shieldEmitters": %v},
    "shields": {"level": %.3f, "faces": [%.3f, %.3f, %.3f, %.3f]},
    "health": 0.97,
    "masterMode": {"mode": "VEHICLE_MASTER_MODE_SCM", "spooled": true},
    "quantumTravel": {"state": "QUANTUM_TRAVEL_STATE_IDLE"}
  }},
  "weapons": {"presetIndex": 1, "presetName": "Groupe 1",
    "weapons": [{"name": "BEHR_LaserCannon_S2_1", "isPowered": %v, "readyToFire": %v, "containedInPreset": true},
                {"name": "BEHR_LaserCannon_S2_2", "isPowered": %v, "readyToFire": %v, "containedInPreset": true}],
    "countermeasures": [{"type": "COUNTERMEASURE_TYPE_DECOY", "amount": 24}, {"type": "COUNTERMEASURE_TYPE_NOISE", "amount": 2}]},
  "actor": {
    "vitals": {"health": {"current": 100, "max": 100}, "oxygen": {"current": 1, "max": 1}, "hunger": {"current": 72, "max": 100},
      "thirst": {"current": 64, "max": 100}, "bodyTemperature": {"current": 36.5, "max": 100}, "heartRate": %.1f, "gravity": 1, "pressure": 1},
    "state": {"locomotion": "ACTOR_LOCOMOTION_STATE_SEATED", "crewRole": "ACTOR_CREW_ROLE_PILOT", "seatName": "pilot_seat",
      "uecBalance": "1284355", "operatorMode": "ACTOR_OPERATOR_MODE_FLIGHT", "playerName": "Testeur",
      "location": {"hierarchy": [{"id": "stanton", "displayName": "Stanton"}, {"id": "crusader", "displayName": "Crusader"}], "armisticeZone": false}},
    "environment": {"externalTemperature": -12, "breathableAtmosphere": false}
  },
  "game": {"state": "GAME_STATE_IN_GAME", "gameMode": "PU"}
}`,
		i, time.Now().UnixMilli(), lights,
		annOr(power, ann), annOr(power, ann), annOr(power, ann), annOr(power, ann), annOr(power, ann), annOr(power, ann), annOr(power, ann),
		gearState, speed, alt, alt-4, 3*math.Cos(t/5), heading,
		power, power, power, power, power, power, power,
		shield, shield, shield*0.9, shield*0.95, shield,
		power, power, power, power,
		72+5*math.Sin(t),
	)
}

func annOr(power bool, s string) string {
	if !power {
		return "ANNUNCIATOR_STATE_OFF"
	}
	return s
}
