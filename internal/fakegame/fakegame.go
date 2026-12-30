// Package fakegame est un faux Star Citizen : un serveur gRPC qui implémente
// le même service de télémétrie, pour développer et tester DRCTouch sans
// lancer le jeu. Il rejoue un scénario de vol et répond aux actions.
package fakegame

import (
	"context"
	"fmt"
	"math"
	"net"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"

	"drctouch/internal/schema"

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
	// NoPassphrase simule un jeu qui n'a pas encore de phrase secrète :
	// chaque appel répond UNAVAILABLE, comme le vrai jeu.
	NoPassphrase bool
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

	mu       sync.Mutex
	calls    []Call
	last     map[string]time.Time
	holdEnd  map[string]time.Time
	state    map[string]bool // états basculés par les actions (train, feux…)
	failures []time.Time     // phrases refusées récentes
	blocked  time.Time       // fin du blocage après trop d'échecs
	streams  map[chan struct{}]struct{}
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
	{"v_ifcs_vector_decoupling_toggle", "spaceship_movement", false},
	{"v_ifcs_toggle_gforce_safety", "spaceship_movement", false},
	{"v_ifcs_gravity_compensation_toggle", "spaceship_movement", false},
	{"v_ifcs_speed_limiter_toggle", "spaceship_movement", false},
	{"v_ifcs_speed_limiter_up", "spaceship_movement", true},
	{"v_ifcs_speed_limiter_down", "spaceship_movement", true},
	{"v_toggle_qdrive_engagement", "spaceship_quantum", false},
	{"v_invoke_ping", "spaceship_radar", true},
	{"v_power_toggle", "spaceship_power", false},
	{"v_power_set_off", "spaceship_power", false},
	{"v_open_all_doors", "seat_general", false},
	{"v_eject", "seat_general", false},
	{"v_self_destruct", "spaceship_general", false},
	{"v_set_mining_mode", "seat_general", false},
	{"v_set_salvage_mode", "seat_general", false},
	{"v_set_scan_mode", "seat_general", false},
	{"v_set_flight_mode", "seat_general", false},
	{"v_set_guns_mode", "seat_general", false},
	{"v_set_quantum_mode", "seat_general", false},
	{"v_set_refuel_mode", "seat_general", false},
	{"v_operator_mode_cycle_forward", "seat_general", false},
	{"mobiglas", "player", false},
	{"toggle_flashlight", "player", false},
	{"emote_wave", "player_emotes", false},
}

// RateLimit est le délai minimal entre deux déclenchements d'une même action
// (documentation officielle du service).
const RateLimit = 200 * time.Millisecond

// toggles associe les actions de bascule à l'état qu'elles inversent.
var toggles = map[string]string{
	"v_ifcs_vector_decoupling_toggle":    "coupled",
	"v_ifcs_toggle_esp":                  "esp",
	"v_ifcs_toggle_gforce_safety":        "gsafe",
	"v_ifcs_gravity_compensation_toggle": "gravity",
	"v_ifcs_speed_limiter_toggle":        "limiter",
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
		opt:     opt,
		schema:  schema.MustEmbedded(),
		lis:     lis,
		last:    map[string]time.Time{},
		holdEnd: map[string]time.Time{},
		state:   map[string]bool{"gear": true, "lights": false, "power": true, "coupled": true, "esp": true, "gsafe": true, "gravity": true},
		streams: map[chan struct{}]struct{}{},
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

// Nombre de phrases refusées en une seconde avant blocage (le vrai jeu ne
// publie pas son seuil ; il bloque « jusqu'à une seconde »).
const burstLimit = 5

func (s *Server) checkAuth(ctx context.Context) error {
	if s.opt.NoPassphrase {
		return status.Error(codes.Unavailable, "No telemetry passphrase set yet. Turn on Game Telemetry in the game options.")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.opt.Passphrase == "" {
		return nil
	}
	now := time.Now()
	if now.Before(s.blocked) {
		return status.Error(codes.ResourceExhausted, "Too many wrong passphrases. Try again later.")
	}
	md, _ := metadata.FromIncomingContext(ctx)
	for _, v := range md.Get("authorization") {
		if v == "Bearer "+s.opt.Passphrase {
			return nil
		}
	}
	recent := s.failures[:0]
	for _, t := range s.failures {
		if now.Sub(t) < time.Second {
			recent = append(recent, t)
		}
	}
	s.failures = append(recent, now)
	if len(s.failures) >= burstLimit {
		s.blocked = now.Add(time.Second)
		s.failures = nil
	}
	return status.Error(codes.Unauthenticated, "Missing or wrong telemetry passphrase. Send 'authorization: Bearer <passphrase>'.")
}

// SetPassphrase simule « Regenerate » dans le jeu : la phrase change et les
// flux ouverts se ferment avec UNAUTHENTICATED.
func (s *Server) SetPassphrase(p string) {
	s.mu.Lock()
	s.opt.Passphrase = p
	for ch := range s.streams {
		close(ch)
	}
	s.streams = map[chan struct{}]struct{}{}
	s.mu.Unlock()
}

func (s *Server) handleStream(_ any, st grpc.ServerStream) error {
	if err := s.checkAuth(st.Context()); err != nil {
		return err
	}
	req := dynamicpb.NewMessage(s.schema.StreamRequest)
	if err := st.RecvMsg(req); err != nil {
		return err
	}
	kicked := make(chan struct{})
	s.mu.Lock()
	s.streams[kicked] = struct{}{}
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		delete(s.streams, kicked)
		s.mu.Unlock()
	}()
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
		case <-kicked:
			return status.Error(codes.Unauthenticated, "Telemetry passphrase was regenerated.")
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
		return "UNKNOWN_ACTION", ""
	}
	if hold > 0 && !def.Holdable {
		return "HOLD_NOT_ALLOWED", ""
	}
	// Comme le vrai jeu : même action à moins de 200 ms, ou appui long de
	// la même action encore en cours.
	if t, ok := s.last[name]; ok && now.Sub(t) < RateLimit {
		return "RATE_LIMITED", ""
	}
	if now.Before(s.holdEnd[name]) {
		return "RATE_LIMITED", ""
	}
	if hold > 10000 {
		hold = 10000
	}
	s.last[name] = now
	s.holdEnd[name] = now.Add(time.Duration(hold) * time.Millisecond)
	s.calls = append(s.calls, Call{Action: name, HoldMs: hold, At: now})
	if k, ok := toggles[name]; ok {
		s.state[k] = !s.state[k]
	}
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
	case "v_master_mode_set_nav", "v_master_mode_set_scm":
		s.state["nav"] = name == "v_master_mode_set_nav"
	case "v_toggle_qdrive_engagement":
		// Saut quantique : alignement, voyage, puis on recommence jusqu'au prochain appui.
		s.state["quantum"] = !s.state["quantum"]
	case "v_set_mining_mode", "v_set_salvage_mode", "v_set_scan_mode", "v_set_flight_mode", "v_set_guns_mode", "v_set_quantum_mode", "v_set_refuel_mode":
		// Mode opérateur (le bloc MODE OP de BORD change selon lui).
		s.setOperatorMode(strings.TrimSuffix(strings.TrimPrefix(name, "v_set_"), "_mode"))
	case "v_operator_mode_cycle_forward":
		// Vol, minage, récupération, scan, puis vol ; canons, missiles, puis vol. Missiles n'a pas d'action directe, comme dans le jeu.
		next := "mining"
		for _, m := range operatorModes {
			if s.state["mode."+m.name] {
				next = m.next
			}
		}
		s.setOperatorMode(next)
	}
	return "OK", ""
}

// setOperatorMode allume un mode opérateur et éteint les autres.
func (s *Server) setOperatorMode(name string) {
	for _, m := range operatorModes {
		s.state["mode."+m.name] = m.name == name
	}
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
	st := make(map[string]bool, len(s.state))
	for k, v := range s.state {
		st[k] = v
	}
	s.mu.Unlock()
	return ScenarioState(i, st)
}

// ShipClass est la classe du vaisseau du faux jeu ; DRCTOUCH_FAUX_VAISSEAU
// la change (DRAK_Clipper...) pour essayer la page Vaisseau avec un autre
// vaisseau.
var ShipClass = shipClassFromEnv()

func shipClassFromEnv() string {
	if c := os.Getenv("DRCTOUCH_FAUX_VAISSEAU"); regexp.MustCompile(`^[A-Za-z0-9_-]{1,60}$`).MatchString(c) {
		return c
	}
	return "RSI_Aurora_MR"
}

// maker est le constructeur annoncé, d'après le début de la classe : ANVL_Hornet_F7C
// est un Anvil. Roberts Space Industries pour les autres.
func maker(class string) string {
	code, _, _ := strings.Cut(class, "_")
	switch code {
	case "AEGS":
		return "Aegis Dynamics"
	case "ANVL":
		return "Anvil Aerospace"
	case "BANU":
		return "Banu"
	case "GAMA":
		return "Gatac Manufacture"
	case "CRUS":
		return "Crusader Industries"
	case "MISC":
		return "Musashi Industrial & Starflight Concern"
	case "ESPR":
		return "Esperia"
	case "GRIN":
		return "Greycat Industrial"
	case "XNAA":
		return "Aopoa"
	case "VNCL":
		return "Vanduul"
	case "TMBL":
		return "Tumbril Land Systems"
	case "ARGO":
		return "Argo Astronautics"
	case "CNOU":
		return "Consolidated Outland"
	case "DRAK":
		return "Drake Interplanetary"
	case "KRIG":
		return "Kruger Intergalactic"
	case "MRAI":
		return "Mirai"
	case "ORIG":
		return "Origin Jumpworks"
	}
	return "Roberts Space Industries"
}

// Scenario produit la trame i d'un vol simulé : un Aurora en vol stationnaire
// au-dessus d'une station, vitesse et cap qui varient, boucliers pleins.
func Scenario(i int, gear, lights, power bool) string {
	return ScenarioState(i, map[string]bool{"gear": gear, "lights": lights, "power": power, "coupled": true, "esp": true, "gsafe": true, "gravity": true})
}

// ContractRevisionFrames : le contrat simulé change de révision toutes les
// 400 trames (20 s). Comme le vrai jeu, details n'est envoyé que dans la
// première trame d'un flux et à chaque nouvelle révision.
const ContractRevisionFrames = 400

func contractJSON(i int) string {
	rev := 1 + i/ContractRevisionFrames
	if i%ContractRevisionFrames != 0 {
		return fmt.Sprintf(`{"revision": %d}`, rev)
	}
	done := rev % 6
	return fmt.Sprintf(`{"revision": %d, "details": {"contractId": "delivery_area18", "title": "Livraison vers Area18",
    "giverName": "Covalex", "currentObjective": {"text": "Livrer %d/5 caisses à Area18"}, "objectivesCompleted": %d, "objectivesTotal": 5}}`, rev, done, done)
}

func avail(on bool) string {
	return fmt.Sprintf(`{"enabled": true, "active": %v}`, on)
}

// ScenarioState produit la trame i à partir de l'état des bascules.
func ScenarioState(i int, st map[string]bool) string {
	gear, lights, power := st["gear"], st["lights"], st["power"]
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
    "name": "%s_1001", "className": "%s", "manufacturer": %q,
    "type": "VEHICLE_TYPE_SPACESHIP", "lightsEnabled": %v,
    "doors": {"openState": "DOOR_OPEN_STATE_CLOSED", "lockState": "DOOR_LOCK_STATE_LOCKED"},
    "annunciators": {"pwr": %q, "wpn": %q, "thr": %q, "shld": %q, "cool": %q, "qdrv": %q, "radr": %q, "prox": "ANNUNCIATOR_STATE_NOMINAL", "hit": "ANNUNCIATOR_STATE_NOMINAL", "misl": "ANNUNCIATOR_STATE_NOMINAL"},
    "flight": {
      "state": {"gear": %q},
      "settings": {"ifcsCoupled": %s, "ifcsEsp": %s, "ifcsGSafe": %s, "ifcsGravityCompensation": %s, "ifcsSpeedLimiter": %s, "ifcsProximityAssist": {"enabled": true}, "ifcsCore": {"enabled": true, "active": true}},
      "instruments": {"speed": %.3f, "hydrogenFuel": 0.82, "quantumFuel": 0.64, "gMeter": {"current": 1.1, "max": 7.07},
        "boost": {"reserves": 0.9}, "altitude": %.2f, "radarAltitude": %.2f, "verticalSpeedIndicator": %.2f, "heading": %.2f}
    },
    "power": {"powerplants": %v, "engines": %v, "weapons": %v, "coolers": %v, "lifeSupport": true, "sensors": %v, "shieldGenerators": %v, "shieldEmitters": %v},
    "shields": {"level": %.3f, "faces": [%.3f, %.3f, %.3f, %.3f]},
    "health": 0.97,
    "masterMode": {"mode": %q, "spooled": true},
    "quantumTravel": %s
  }},
  "weapons": {"presetIndex": 1, "presetName": "Groupe 1",
    "weapons": %s,
    "countermeasures": [{"type": "COUNTERMEASURE_TYPE_DECOY", "amount": 24}, {"type": "COUNTERMEASURE_TYPE_NOISE", "amount": 2}]},
  "actor": {
    "vitals": {"health": {"current": 100, "max": 100}, "oxygen": {"current": 1, "max": 1}, "hunger": {"current": 72, "max": 100},
      "thirst": {"current": 64, "max": 100}, "bodyTemperature": {"current": 36.5, "max": 100}, "heartRate": %.1f, "gravity": 1, "pressure": 1},
    "state": {"locomotion": "ACTOR_LOCOMOTION_STATE_SEATED", "crewRole": "ACTOR_CREW_ROLE_PILOT", "seatName": "pilot_seat",
      "uecBalance": "1284355", "operatorMode": %q, "playerName": "Testeur",
      "location": {"hierarchy": [{"id": "stanton", "displayName": "Stanton"}, {"id": "crusader", "displayName": "Crusader"}], "jurisdiction": {"id": "uee", "displayName": "UEE"}, "armisticeZone": false},
      "trackedContract": %s},
    "environment": {"externalTemperature": -12, "breathableAtmosphere": false}
  },
  "game": {"state": "GAME_STATE_IN_GAME", "gameMode": "PU", "debug": {
    "fps": 72.4, "frameTimeMs": 13.8, "mainThreadMs": 11.2, "renderThreadMs": 8.6, "gpuMs": 12.9,
    "vram": {"usedMb": 9870, "budgetMb": 15360},
    "network": {"pingMs": 38, "packetLossPercent": 0.2, "bitsPerSecondIn": 1240000, "bitsPerSecondOut": 96000},
    "server": {"fps": 28.6, "minFrameTimeMs": 31.2, "maxFrameTimeMs": 48.9, "hitchCount": 2},
    "universeTimeUnixMs": "%d", "shardId": "faux-shard-001", "shardName": "Faux shard 001"}}
}`,
		i, time.Now().UnixMilli(), ShipClass, ShipClass, maker(ShipClass), lights,
		annOr(power, ann), annOr(power, ann), annOr(power, ann), annOr(power, ann), annOr(power, ann), annOr(power, ann), annOr(power, ann),
		gearState, avail(st["coupled"]), avail(st["esp"]), avail(st["gsafe"]), avail(st["gravity"]), avail(st["limiter"]), speed, alt, alt-4, 3*math.Cos(t/5), heading,
		power, power, power, power, power, power, power,
		shield, shield, shield*0.9, shield*0.95, shield,
		masterMode(st), quantumJSON(i, st["quantum"]), weaponsJSON(power),
		72+5*math.Sin(t), operatorMode(st), contractJSON(i),
		time.Now().AddDate(965, 0, 0).UnixMilli(),
	)
}

// weaponsJSON : neuf armes de quatre modèles, dont deux jamais prêtes, sous les deux formes de nom (affiché et code).
func weaponsJSON(power bool) string {
	list := []string{}
	for _, w := range []struct {
		name         string
		count, ready int
	}{{"CF-227 Badger Laser Repeater", 4, 3}, {"BEHR_LaserCannon_S2_%d", 2, 2}, {"KLWE_LaserRepeater_S3_%d", 2, 2}, {"BEHR_LaserCannon_S3_%d", 1, 0}} {
		for i := range w.count {
			list = append(list, fmt.Sprintf(`{"name": %q, "isPowered": %v, "readyToFire": %v, "containedInPreset": true}`, strings.Replace(w.name, "%d", fmt.Sprint(i+1), 1), power, power && i < w.ready))
		}
	}
	return "[" + strings.Join(list, ", ") + "]"
}

// quantumJSON : moteur prêt, ou saut en boucle vers Hurston : 10 s d'alignement,
// puis 50 s de voyage.
func quantumJSON(i int, on bool) string {
	if !on {
		return `{"state": "QUANTUM_TRAVEL_STATE_IDLE"}`
	}
	const dest = `"destination": {"id": "hurston", "displayName": "Hurston"}`
	t := math.Mod(float64(i)/20, 60)
	if t < 10 {
		return fmt.Sprintf(`{"state": "QUANTUM_TRAVEL_STATE_ALIGNING", "spoolRatio": %.3f, "calibrationRatio": %.3f, %s}`, math.Min(1, t/6), t/10, dest)
	}
	left := 60 - t
	return fmt.Sprintf(`{"state": "QUANTUM_TRAVEL_STATE_TRAVELING", "spoolRatio": 1, "calibrationRatio": 1, %s, "etaSeconds": %.1f, "remainingDistanceM": %.0f}`, dest, left, left*4.4e8)
}

func masterMode(st map[string]bool) string {
	if st["nav"] {
		return "VEHICLE_MASTER_MODE_NAVIGATION"
	}
	return "VEHICLE_MASTER_MODE_SCM"
}

// operatorModes : les modes du faux jeu, et celui où mène « mode suivant ». Le mode en cours est dans l'état, sous « mode.<nom> » ; aucun : vol.
var operatorModes = []struct{ name, value, next string }{
	{"flight", "FLIGHT", "mining"}, {"mining", "MINING", "salvage"}, {"salvage", "SALVAGE", "scan"}, {"scan", "SCANNING", "flight"},
	{"guns", "COMBAT", "missile"}, {"missile", "MISSILE", "flight"},
	{"quantum", "QUANTUM_NAVIGATION", "flight"}, {"refuel", "REFUEL", "flight"},
}

func operatorMode(st map[string]bool) string {
	for _, m := range operatorModes {
		if st["mode."+m.name] {
			return "ACTOR_OPERATOR_MODE_" + m.value
		}
	}
	return "ACTOR_OPERATOR_MODE_FLIGHT"
}

func annOr(power bool, s string) string {
	if !power {
		return "ANNUNCIATOR_STATE_OFF"
	}
	return s
}
