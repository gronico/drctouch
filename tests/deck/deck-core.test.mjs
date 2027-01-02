// Tests unitaires et de performance du cœur du mode Deck (deck-core.js), sous Node :
//   node --test tests/deck/
// Les valeurs attendues des formats viennent des tests de StarDeck (format.rs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { presence } from "../aide/presence.mjs";

const require = createRequire(import.meta.url);
const D = require("../../internal/web/static/deck-core.js");
const deck = JSON.parse(readFileSync(new URL("../../internal/config/defaults/deck.json", import.meta.url)));
const F = deck.fields;
// Modèle à molettes d'un deck.json personnalisé (celui du Stream Deck + de StarDeck).
const plus = { id: "plus", label: "Perso", columns: 4, rows: 2, encoders: 4, pages: ["Flight", "On Foot", "Mining", "Salvage", "Scanning"].map((name) => ({ name, keys: [] })) };
const ctxOf = (values, optional = []) => ({ values, present: presence(values), optional: new Set(optional) });
const fmt = (id, values, surface = "key") => D.format(F[id], D.read(F[id], ctxOf(values)), surface);

test("format : nombres, unités, sentinelles (format.rs)", () => {
  assert.equal(fmt("uec", { "actor.state.uec_balance": 1234567 }), "1.23M");
  assert.equal(fmt("uec", { "actor.state.uec_balance": 1234567 }, "touch"), "1,234,567 aUEC");
  assert.equal(fmt("uec", { "actor.state.uec_balance": 842 }), "842");
  assert.equal(fmt("uec", { "actor.state.uec_balance": "1284355" }), "1.28M", "int64 en texte");
  assert.equal(fmt("speed", { "vehicle.flight.instruments.speed": 60 }), "60", "m/s comme le HUD du jeu, sans conversion");
  assert.equal(fmt("speed", { "vehicle.flight.instruments.speed": 219.6 }, "touch"), "220 m/s");
  assert.equal(fmt("speed", { "vehicle.flight.instruments.speed": 1234.4 }), "1234", "vitesse NAV en entier, comme le HUD");
  assert.equal(fmt("speed", { "vehicle.flight.instruments.speed": 1234.4 }, "touch"), "1234 m/s");
  assert.equal(fmt("speed", { "vehicle.flight.instruments.speed": 25300 }), "25k", "au-delà de 10 000 m/s : en milliers");
  assert.equal(fmt("speed", { "vehicle.flight.instruments.speed": 25300 }, "touch"), "25.3k");
  assert.equal(fmt("alt", { "vehicle.flight.instruments.altitude": 1e6 }), "—", "altitude dans l'espace");
  assert.equal(fmt("alt", { "vehicle.flight.instruments.altitude": 170000 }), "170k");
  assert.equal(fmt("alt", { "vehicle.flight.instruments.altitude": 170000 }, "touch"), "170.0k");
  assert.equal(fmt("alt", { "vehicle.flight.instruments.altitude": 523.4 }, "touch"), "523 m");
  assert.equal(fmt("vsi", { "vehicle.flight.instruments.vertical_speed_indicator": 0.03 }), "0.0", "zone morte");
  assert.equal(fmt("h2_fuel", { "vehicle.flight.instruments.hydrogen_fuel": 0.82 }), "82%");
  assert.equal(fmt("qt_eta", { "vehicle.quantum_travel.eta_seconds": 75.2 }), "1:16");
  assert.equal(fmt("qt_eta", { "vehicle.quantum_travel.eta_seconds": 3725 }), "1:02:05");
  assert.equal(fmt("qt_dist", { "vehicle.quantum_travel.remaining_distance_m": 12_345_000_000 }), "12.35Gm");
  assert.equal(fmt("qt_dist", { "vehicle.quantum_travel.remaining_distance_m": 12_345_000_000 }, "touch"), "12.35 Gm");
  assert.equal(fmt("health", { "actor.vitals.health.current": 87.5, "actor.vitals.health.max": 100 }), "87.5");
});

test("format : mots, niveaux, formes courtes", () => {
  assert.equal(fmt("master_mode", { "vehicle.master_mode.mode": "NAVIGATION" }), "NAV");
  assert.equal(fmt("master_mode", { "vehicle.master_mode.mode": "NAVIGATION" }, "touch"), "NAVIGATION");
  assert.equal(fmt("intoxication", { "actor.vitals.intoxication_level": 2 }), "INTOX");
  assert.equal(fmt("intoxication", { "actor.vitals.intoxication_level": 9 }, "touch"), "OVERDOSE");
  assert.equal(fmt("armistice_zone", { "actor.state.location.armistice_zone": true }), "ARMSTICE");
  assert.equal(fmt("qt_state", { "vehicle.quantum_travel.state": "TRAVELING" }), "EN ROUTE");
  assert.equal(fmt("qt_state", { "vehicle.quantum_travel.state": "ALIGNING" }), "ALIGN", "forme courte sur la touche");
  assert.equal(fmt("qt_state", { "vehicle.quantum_travel.state": "ALIGNING" }, "touch"), "ALIGNEMENT");
  assert.equal(fmt("crew_role", { "actor.state.crew_role": "GUNNER" }), "ARTILLEUR");
  assert.equal(fmt("operator_mode", { "actor.state.operator_mode": "QUANTUM_NAVIGATION" }), "QT");
  assert.equal(fmt("breathable", { "actor.environment.breathable_atmosphere": false, "actor.environment.gravity": 1 }, "touch"), "DANGEREUSE");
  assert.equal(fmt("boost_engaged", { "vehicle.flight.instruments.boost.engaged": true }), "ENGAGÉ");
  assert.equal(fmt("qt_state", { "vehicle.quantum_travel": {} }), "---", "énumération absente = zéro = ---");
  assert.equal(fmt("gear", {}), "—", "pas de vaisseau : pas de donnée");
});

test("lecture : absent = zéro si le groupe est là, inconnu sinon ; champs facultatifs", () => {
  assert.deepEqual(D.read(F.lights, ctxOf({ "vehicle.name": "x" })), { t: "bool", v: false });
  assert.equal(D.read(F.lights, ctxOf({ "actor.state.player_name": "x" })), null);
  assert.equal(D.read(F.alt, ctxOf({ "vehicle.flight.instruments.speed": 1 }, ["vehicle.flight.instruments.altitude"])), null);
  const avail = D.read(F.ifcs_esp, ctxOf({ "vehicle.flight.settings.ifcs_esp.enabled": true }));
  assert.deepEqual(avail, { t: "avail", enabled: true, v: false });
  assert.equal(D.format(F.ifcs_esp, D.read(F.ifcs_esp, ctxOf({ "vehicle.flight.settings.ifcs_core.enabled": true }))), "OFF");
});

test("valeurs calculées (extract.rs)", () => {
  const v = {
    "vehicle.shields.faces": [0.9, 0.5, 0.7, 0.2], "weapons.countermeasures": [{ type: "DECOY", amount: 24 }, { type: "NOISE", amount: 2 }],
    "weapons.weapons": [{ ready_to_fire: true }, { ready_to_fire: false }, {}], "weapons.preset_name": " ",
    "actor.state.location.hierarchy": [{ id: "stanton", display_name: "Stanton" }, { id: "crusader", display_name: "Crusader" }, { id: "orison", display_name: "Orison" }],
  };
  for (const k of ["powerplants", "engines", "weapons", "coolers", "life_support", "gravity_generators", "sensors", "shield_generators"]) v["vehicle.power." + k] = true;
  const c = ctxOf(v);
  assert.equal(fmt("shield_right", v), "20%");
  assert.equal(D.read(F.wpn_decoys, c).v, 24);
  assert.equal(D.read(F.wpn_ready_count, c).v, 1);
  assert.equal(D.read(F.wpn_total_count, c).v, 3);
  assert.equal(D.read(F.wpn_preset_name, c), null, "groupe vide = inconnu");
  assert.equal(D.read(F.location, c).v, "Orison");
  assert.equal(D.read(F.location_system, c).v, "Stanton");
  const power = (on) => D.toggleState(F.pwr_all, D.read(F.pwr_all, ctxOf({ "vehicle.power.powerplants": on, "vehicle.power.engines": true, "vehicle.power.gravity_generators": false })));
  assert.equal(power(true), "on", "énergie allumée, même sans générateur de gravité"); assert.equal(power(false), "off", "centrales coupées");
  assert.equal(D.toggleState(F.pwr_all, D.read(F.pwr_all, ctxOf({}))), "unknown", "le jeu n'en dit rien");
  assert.equal(D.read(F.light_amp, ctxOf({ "turret.light_amplification": true, "vehicle.flight.settings.flight_light_amplification": false })).v, true, "tourelle d'abord");
});

test("interrupteurs : états, inversion, réglage que le jeu omet = coupé", () => {
  const st = (id, values) => D.toggleState(F[id], D.read(F[id], ctxOf(values)));
  assert.equal(st("gear", { "vehicle.flight.state.gear": "DEPLOYED" }), "on");
  assert.equal(st("gear", { "vehicle.flight.state.gear": "DEPLOYING" }), "deploying");
  assert.equal(st("gear", { "vehicle.flight.state.gear": "RETRACTED" }), "off");
  assert.equal(st("doors_lock", { "vehicle.doors.lock_state": "LOCKED" }), "on");
  assert.equal(st("ifcs_coupled", { "vehicle.flight.settings.ifcs_coupled.enabled": true, "vehicle.flight.settings.ifcs_coupled.active": true }), "off", "DECOUPLE inversé");
  assert.equal(st("ifcs_coupled", { "vehicle.flight.settings.ifcs_coupled.enabled": true }), "on");
  for (const id of ["ifcs_coupled", "ifcs_g_safe", "ifcs_cruise", "ifcs_wind_comp", "ifcs_gravity_comp", "ifcs_stability"]) {
    assert.equal(st(id, { "vehicle.flight.settings.ifcs_core.enabled": true }), "off", id + " : omis par le jeu, jamais inversé");
    assert.equal(st(id, { [F[id].path + ".active"]: true }), "off", id + " : pas disponible");
    assert.equal(st(id, { "vehicle.name": "x" }), "unknown", id + " : aucun réglage reçu");
  }
  assert.equal(st("wpn_gimbal", { "weapons.settings.gimbals_locked": true }), "off", "cardans verrouillés = suivi coupé");
  assert.equal(st("gear", {}), "unknown");
});

test("seuils et jauges", () => {
  const lv = (id, values, s) => D.level(F[id], D.read(F[id], ctxOf(values)), s);
  assert.equal(lv("h2_fuel", { "vehicle.flight.instruments.hydrogen_fuel": 0.6 }), "");
  assert.equal(lv("h2_fuel", { "vehicle.flight.instruments.hydrogen_fuel": 0.5 }), "warning");
  assert.equal(lv("h2_fuel", { "vehicle.flight.instruments.hydrogen_fuel": 0.15 }), "danger");
  assert.equal(lv("health", { "actor.vitals.health.current": 8, "actor.vitals.health.max": 100 }), "critical");
  assert.equal(lv("body_temp", { "actor.vitals.body_temperature.current": 39.5, "actor.vitals.body_temperature.max": 100 }), "danger");
  assert.equal(lv("h2_fuel", { "vehicle.flight.instruments.hydrogen_fuel": 0.6 }, { low: { danger: 70 } }), "danger", "seuil de la touche");
  // Le corps : chaque seuil, juste au-dessus puis à la valeur.
  const body = (id, v, max = 100) => lv(id, { [F[id].path + ".current"]: v, [F[id].path + ".max"]: max });
  for (const id of ["hunger", "thirst"]) assert.deepEqual([36, 35, 21, 20, 11, 10, 0].map((v) => body(id, v)), ["", "warning", "warning", "danger", "danger", "critical", "critical"], id);
  assert.deepEqual([0.81, 0.8, 0.51, 0.5, 0.26, 0.25].map((v) => body("oxygen", v, 1)), ["", "warning", "warning", "danger", "danger", "critical"]);
  assert.deepEqual([51, 50, 26, 25, 11, 10].map((v) => body("health", v)), ["", "warning", "warning", "danger", "danger", "critical"]);
  assert.deepEqual([undefined, 1, 2, 3].map((v) => lv("intoxication", { "actor.vitals.gravity": 1, "actor.vitals.intoxication_level": v })), ["", "", "warning", "danger"]);
  const air = (values) => lv("breathable", values);
  assert.deepEqual([air({ "actor.environment.breathable_atmosphere": true }), air({ "actor.environment.external_temperature": 3 }), air({})], ["", "danger", ""], "faux est omis par le jeu ; sans son groupe, on ne sait pas");
  assert.equal(lv("heart_rate", { "actor.vitals.heart_rate": 200 }) + lv("gravity", { "actor.vitals.gravity": 9 }) + lv("pressure", { "actor.vitals.pressure": 0.001 }), "", "ni POULS, ni GRAV, ni PRESSION");
  assert.deepEqual(["72.0", "37.2", "1.00", "21.0%", "-12.0 °C", "—", "10"].map(D.trimZeros), ["72", "37.2", "1", "21%", "-12 °C", "—", "10"]);
  assert.equal(D.ratio(F.shields, D.read(F.shields, ctxOf({ "vehicle.shields.level": 0.4 }))), 0.4);
  assert.equal(D.ratio(F.health, D.read(F.health, ctxOf({ "actor.vitals.health.current": 50, "actor.vitals.health.max": 200 }))), 0.25);
  assert.equal(D.ratio(F.speed, D.read(F.speed, ctxOf({ "vehicle.flight.instruments.speed": 50 }))), null, "pas d'échelle");
  assert.equal(D.ratio(F.speed, D.read(F.speed, ctxOf({ "vehicle.flight.instruments.speed": 180 })), { range_min: "0", range_max: "360" }), 0.5, "échelle en m/s");
  assert.deepEqual(D.annunciator({ t: "enum", v: "MAJOR_FLASHING" }), { lamp: "major", flash: true });
  assert.deepEqual(D.annunciator(null), { lamp: "unknown", flash: false });
  for (const v of ["NOMINAL", "OFF", "MINOR_ON", "MAJOR_ON", "?"]) assert.ok(D.LAMP_FR[D.annunciator({ t: "enum", v }).lamp], v);
});

test("moteur quantique : état et texte", () => {
  assert.deepEqual(D.quantum("IDLE", true), { state: "idle", text: "PRÊT" });
  assert.deepEqual(D.quantum("ALIGNING", true), { state: "aligning", text: "ALIGN" });
  assert.deepEqual(D.quantum("TRAVELING", true), { state: "traveling", text: "EN ROUTE" });
  assert.deepEqual(D.quantum("COOLDOWN", true), { state: "cooldown", text: "REFROID" });
  assert.deepEqual(D.quantum("OFF", true), { state: "off", text: "OFF" });
  for (const absent of [undefined, null, "", "AUTRE", "toString"]) {
    assert.deepEqual(D.quantum(absent, true), { state: "off", text: "OFF" }, `${absent} dans un vaisseau`);
    assert.deepEqual(D.quantum(absent, false), { state: "unknown", text: "---" }, `${absent} à pied`);
  }
});

// Une couleur accrochée à un texte affiché (« READY », « PRÊT ») se perd à la première traduction :
// chaque état visé par style.css doit être un code calculé par deck-core.js ou deck.js.
test("couleurs des touches : style.css ne vise que des états qui existent", () => {
  const css = readFileSync(new URL("../../internal/web/static/style.css", import.meta.url), "utf8");
  const states = (sel, attr) => [...new Set([...css.matchAll(new RegExp(`${sel}\\[data-${attr}="([^"]+)"\\]`, "g"))].map((m) => m[1]))];
  const quantum = ["OFF", "IDLE", "ALIGNING", "TRAVELING", "COOLDOWN", undefined].map((s) => D.quantum(s, false).state);
  assert.deepEqual(states("\\.dk-qd", "state").sort(), ["aligning", "idle", "traveling"], "prêt, alignement et trajet ont chacun leur couleur");
  for (const s of states("\\.dk-qd", "state")) assert.ok(quantum.includes(s), `moteur quantique : ${s}`);
  const toggle = ["on", "off", "deploying", "retracting", "unknown"];
  for (const sel of ["\\.dk-toggle", "\\.dk-bascule"]) for (const s of states(sel, "state")) assert.ok(toggle.includes(s), `interrupteur : ${s}`);
  assert.match(css, /\.dk-lit \{ animation: dk-lit 1s steps\(1\) infinite; \} @keyframes dk-lit \{ 50% \{ opacity: 0; \} \}/, "interrupteur en mouvement : le voyant clignote");
  const lamps = ["NOMINAL", "OFF", "MINOR_ON", "MAJOR_ON", "?"].map((v) => D.annunciator({ t: "enum", v }).lamp);
  for (const s of states("\\.dk-ann", "lamp")) assert.ok(lamps.includes(s), `voyant : ${s}`);
  const levels = ["ok", "warn", "bad", "warning", "danger", "critical"]; // liaison (deck.js), puis seuils (DeckCore.level)
  for (const s of [...states("\\.dk-svg", "level"), ...states("\\.dk-status", "level"), ...states("\\.dk-pilot", "level")]) assert.ok(levels.includes(s), `niveau : ${s}`);
});

test("état de la façade : hors ligne, figée, en direct", () => {
  const t = 1_000_000;
  for (const link of ["offline", "no_game", "connecting", "bad_secret", "no_secret", "too_many", "error", "", undefined, null]) {
    assert.equal(D.faceState(link, t, t, 5), "offline", String(link));
    assert.equal(D.faceState(link, 0, t, 5), "offline", `${link}, rien reçu`);
  }
  assert.equal(D.faceState("stalled", t, t, 5), "stale", "le PC annonce un flux figé");
  assert.equal(D.faceState("connected", t, t, 5), "live");
  assert.equal(D.faceState("connected", t, t + 5000, 5), "live", "à la limite : pas encore figée");
  assert.equal(D.faceState("connected", t, t + 5001, 5), "stale", "le PC ne répond plus");
  assert.equal(D.faceState("connected", t, t + 9000, 10), "live", "délai de deck.json");
  assert.equal(D.faceState("connected", t, t + 5001), "stale", "5 s sans délai dans deck.json");
  assert.equal(D.faceState("connected", t, t + 2100, 1), "live", "délai trop court : le PC répond toutes les 2 s");
  assert.equal(D.faceState("connected", 0, t, 5), "live", "aucun message encore reçu : la page vient de s'ouvrir");
  // Retour en ligne : le message qui annonce la liaison suffit à quitter HORS LIGNE sans passer par FIGÉ.
  assert.equal(D.faceState("offline", t, t + 60_000, 5), "offline");
  assert.equal(D.faceState("connected", t + 60_100, t + 60_100, 5), "live");
});

const seat = (role, op, extra = {}) => ({ "actor.state.locomotion": "SEATED", "actor.state.crew_role": role, ...(op ? { "actor.state.operator_mode": op } : {}), ...extra });

test("place du joueur (context.rs)", () => {
  assert.deepEqual(D.place({ "actor.state.locomotion": "ON_FOOT" }), { regime: "on_foot", seat: null, operator: null });
  assert.equal(D.place({ "actor.state.locomotion": "EVA" }).regime, "eva");
  assert.equal(D.place({}).regime, "unknown");
  assert.equal(D.place(seat("PILOT", "FLIGHT", { "vehicle.flight.instruments.altitude": 120 })).regime, "vehicle_atmo");
  assert.equal(D.place(seat("PILOT", "FLIGHT", { "vehicle.flight.instruments.speed": 120 })).regime, "vehicle_space", "pas d'altitude = espace");
  assert.equal(D.place(seat("PILOT", null, { "vehicle.type": "GROUND", "vehicle.flight.instruments.speed": 3 })).regime, "vehicle_atmo");
  assert.equal(D.place(seat("PILOT", null), "vehicle_space").regime, "vehicle_space", "sans instruments : dernier régime");
  assert.deepEqual(D.place(seat("UNSPECIFIED", "MINING")), { regime: "vehicle_atmo", seat: null, operator: null });
});

test("place du joueur : même résultat avec les groupes déjà comptés par la page", () => {
  const { State } = require("../../internal/web/static/values-core.js");
  for (const values of [{}, { actor: {} }, { "actor.state.locomotion": "EVA" }, seat("PILOT", "FLIGHT"), seat("PILOT", null, { "vehicle.flight.instruments": {} }),
    seat("GUNNER", "TURRET", { "vehicle.flight.instruments.speed": 1 }), seat("CREW", "SCANNING", { "vehicle.flight.instruments.altitude": 5 })]) {
    const s = new State();
    s.replace(values);
    for (const last of [null, "vehicle_space"]) {
      assert.deepEqual(D.place(values, last, (g) => s.hasUnder(g)), D.place(values, last), JSON.stringify(values));
    }
  }
});

test("deck.json livré : Tablette et Mobile, rien d'autre", () => {
  assert.deepEqual(deck.decks.map((d) => d.id), ["tablette", "mobile"]);
  assert.equal(D.ownModels(deck.decks), false, "pas de choix du modèle à l'écran");
  assert.equal(D.ownModels([...deck.decks, plus]), true);
  assert.equal(D.ownModels([]), false);
});

test("règles de page (switching.rs) sur chaque modèle", () => {
  const R = deck.switch, big = deck.decks.find((d) => d.id === "tablette");
  const page = (m, values) => D.pickPage(m, D.resolve(R, D.place(values)));
  assert.equal(page(big, seat("PILOT", "FLIGHT", { "vehicle.flight.instruments.altitude": 1 })), "Flight");
  assert.equal(page(big, seat("PILOT", "FLIGHT", { "vehicle.flight.instruments.speed": 1 })), "Flight", "espace : même page que pilote");
  assert.equal(page(big, seat("CREW", null)), "Ship");
  assert.equal(page(big, seat("GUNNER", "TURRET")), "Ship", "artilleur : BORD, qui a les commandes d'armes");
  const own = { pages: [...big.pages, { name: "Ship Weapons", keys: [] }] };
  assert.equal(D.pickPage(own, D.resolve({ ...R, gunner: "Ship Weapons" }, D.place(seat("GUNNER", "TURRET")))), "Ship Weapons", "deck.json personnalisé avec une page ARMES");
  const mobile = deck.decks.find((d) => d.id === "mobile");
  assert.equal(page(mobile, seat("GUNNER", "TURRET")), "Ship", "sans WEP : SHIP");
  assert.equal(page(plus, seat("GUNNER", "TURRET")), null, "modèle sans WEP ni SHIP : on reste");
  assert.equal(page(big, { "actor.state.locomotion": "ON_FOOT" }), "On Foot");
  assert.equal(page(big, { "actor.state.locomotion": "EVA" }), "On Foot");
  for (const m of deck.decks) {
    assert.equal(page(m, seat("PILOT", "MINING")), "Ship", "BORD, et sa rangée Mode OP");
    assert.equal(page(m, seat("CREW", "SALVAGE")), "Ship", "sous-mode aussi depuis un siège d'équipage");
    assert.equal(page(m, seat("PILOT", "SCANNING")), "Ship");
    assert.equal(page(m, { "actor.state.locomotion": "ON_FOOT", "actor.state.operator_mode": "MINING" }), "On Foot", "à pied : le mode ne compte pas");
  }
  const before = { ...R, mining: "Mining", salvage: "Salvage", scanning: "Scanning" };
  for (const [op, name] of [["MINING", "Mining"], ["SALVAGE", "Salvage"], ["SCANNING", "Scanning"]]) {
    assert.equal(D.pickPage(plus, D.resolve(before, D.place(seat("PILOT", op)))), name, "deck.json personnalisé avec ses propres pages");
  }
  assert.equal(page(big, {}), null, "place inconnue : on ne change pas");
  assert.equal(D.pickPage(big, D.resolve({ ...R, submodes_from_crew: false }, D.place(seat("CREW", "SALVAGE")))), "Ship");
  assert.equal(D.pickPage(big, D.resolve({ ...R, gunner: "none" }, D.place(seat("GUNNER", null)))), null);
  for (const m of deck.decks) assert.ok(page(m, seat("PILOT", "FLIGHT")), `${m.id} : page pilote`);
});

test("rangée Mode OP de BORD : MODE OP, puis les touches du mode ; PILOTE ne change jamais", () => {
  const id = (k) => k.game_action || k.field || k.button || k.label || k.kind, tall = D.fold(deck.decks[1], true);
  const aim = Object.keys(D.ONLY_IN).join(" "), scan = "v_scanning_trigger_scan";
  const missiles = "missile_minus missile_plus missile_reset missile_type decoy noise"; // MISSILES : deux places vides avant les deux dernières
  const mining = "v_mining_use_consumable1 v_mining_use_consumable2 v_mining_use_consumable3 v_mining_use_permanent_modifier v_toggle_mining_laser_type v_jettison_volatile_cargo";
  const salvage = "v_salvage_cycle_modifiers_left v_salvage_focus_all_heads v_salvage_focus_fracture v_salvage_focus_disintegrate v_salvage_toggle_gimbal_mode v_salvage_cycle_modifiers_right"; // RÉCUP : sur Tablette, une place vide après la première et avant la dernière
  for (const m of [...deck.decks, tall]) {
    const p = m.pages.find((x) => x.name === "Ship"), flight = m.pages.find((x) => x.name === "Flight"), mobile = m.id === "mobile", folded = m === tall;
    const { columns, rows } = D.pageGrid(m, p), where = `${m.id} ${columns}×${rows}`, top = folded ? 2 : 1, noPower = ["v_toggle_docking_request", "v_target_hail"];
    assert.equal(where, folded ? "mobile 5×8" : mobile ? "mobile 9×4" : "tablette 9×5");
    // Sur Tablette, la rangée est un bloc : ses touches et ses modes sont les siens.
    const block = p.keys.find((k) => k.kind === "mode-tabs"), own = block ? { name: p.name, keys: block.keys, modes: block.modes } : p;
    assert.equal(!!block, m.id === "tablette", where); if (block) assert.deepEqual([block.x, block.y, block.w, p.modes], [0, 0, 8, undefined]);
    // Touches montrées de la rangée, dans l'ordre des places.
    const row = (op, seat = "pilot", off = false) => D.modeKeys(own, off ? "" : op).filter((k) => k.y < top && D.keyShown(k, op, seat, own, off)).sort((a, b) => a.y - b.y || a.x - b.x);
    const want = { MINING: mining + (mobile ? " " + scan : ""), SALVAGE: salvage, SCANNING: scan + " FOCUS", COMBAT: aim, "": aim, UNSPECIFIED: aim,
      TURRET: aim, FLIGHT: "", MISSILE: missiles, QUANTUM_NAVIGATION: "", REFUEL: "", INACTIVE: "", INCONNU: "", constructor: "" };
    for (const [op, keys] of Object.entries(want)) {
      const got = row(op), all = D.modeKeys(p, op);
      if (block) for (const off of [false, true]) for (const seat of ["pilot", "gunner"]) assert.equal(D.keyShown(block, op, seat, p, off), !off, `${where}, ${op} : le bloc reste en tourelle, et part sans énergie`);
      assert.equal(got.map(id).join(" "), ((block ? "" : "operator-mode ") + keys).trim(), `${where}, ${op}`);
      const place = (i) => (op === "MISSILE" && i >= got.length - 2 ? i + 2 : op === "SALVAGE" && !mobile ? [0, 2, 3, 4, 5, 7][i] : i);
      got.forEach((k, i) => assert.deepEqual([k.x, k.y], folded ? [place(i) % 5, Math.floor(place(i) / 5)] : [place(i), 0], `${where}, ${op} : ${id(k)} à sa place`));
      assert.equal(new Set(all.map((k) => k.x + "," + k.y)).size, all.length, `${where}, ${op} : deux touches à la même place`);
      for (const k of p.keys) if (k.y >= top) assert.ok(all.includes(k), `${where}, ${op} : ${id(k)} ne bouge pas`);
      assert.deepEqual(row(op, "pilot", true), [], `${where}, ${op} : rangée vide sans énergie`);
      assert.equal(new Set(D.modeKeys(own, op).map((k) => k.x + "," + k.y)).size, D.modeKeys(own, op).length);
      for (const k of p.keys) if (k.y >= top) assert.equal(D.keyShown(k, op, "pilot", p, true), !noPower.includes(k.game_action) && k.kind !== "weapon-rack", `${where} : ${id(k)}, seules la liste des armes, AMARRAGE et HÉLER partent sans énergie`);
      for (const a of noPower) assert.ok(p.keys.some((k) => k.game_action === a && D.keyShown(k, op, "pilot", p, false)), `${where}, ${op} : ${a} dans tous les modes`);
      assert.deepEqual(row(op, "gunner"), got, `${where}, ${op} : même rangée en tourelle`);
      assert.equal(D.modeKeys(flight, op), flight.keys, `${where}, ${op} : PILOTE ne change pas`);
      for (const k of flight.keys) assert.equal(D.keyShown(k, op, "pilot", flight, false), true, `${where}, ${op} : ${id(k)} reste sur PILOTE`);
    }
    assert.equal(D.zonePlaces(flight).size, 0);
    assert.ok(!flight.keys.some((k) => k.kind === "operator-mode"), where + " : MODE OP n'est plus sur PILOTE");
  }
  // Page sans zone, et mode qui ne remplit pas toutes les places : la touche de la page reste.
  const keys = [{ x: 0, y: 0, n: 1 }, { x: 1, y: 0, n: 2 }];
  assert.equal(D.modeKeys({ keys }, "MINING"), keys);
  assert.equal(D.zonePlaces({ keys }).size, 0);
  assert.deepEqual(D.modeKeys({ keys, modes: { MINING: [{ x: 1, y: 0, n: 3 }] } }, "MINING").map((k) => k.n), [1, 3]);
});

test("délais de changement : 1 s, 3 s pour atmosphère ↔ espace", () => {
  const t = new D.Tracker(deck.switch);
  const atmo = seat("PILOT", "FLIGHT", { "vehicle.flight.instruments.altitude": 100 });
  const space = seat("PILOT", "FLIGHT", { "vehicle.flight.instruments.speed": 100 });
  assert.equal(t.observe(atmo, 0), true, "première place retenue tout de suite");
  assert.equal(t.observe({ "actor.state.locomotion": "ON_FOOT" }, 100), false);
  assert.equal(t.observe(atmo, 500), false, "retour avant le délai : rien ne change");
  assert.equal(t.published.regime, "vehicle_atmo");
  assert.equal(t.observe(space, 1000), false);
  assert.equal(t.observe(space, 3500), false, "traversée de l'atmosphère : 3 s");
  assert.equal(t.observe(space, 4001), false, "même siège"); assert.equal(t.published.regime, "vehicle_space");
  assert.equal(t.observe({ "actor.state.locomotion": "ON_FOOT" }, 5000), false);
  assert.equal(t.observe({ "actor.state.locomotion": "ON_FOOT" }, 6000), true, "changement de place : 1 s");
});

test("place suivie : le mode opérateur seul, un siège vide ou l'atmosphère ne sont pas une nouvelle place", () => {
  const foot = { "actor.state.locomotion": "ON_FOOT" }, atmo = { "vehicle.flight.instruments.altitude": 100 }, space = { "vehicle.flight.instruments.speed": 100 };
  const follow = (rules) => { const t = new D.Tracker(rules); let now = 0; return [t, (v) => { now += 10000; t.observe(v, now); return t.observe(v, now + 4000); }]; };
  const [t, go] = follow(deck.switch);
  t.observe(seat("PILOT", "FLIGHT", atmo), 0);
  for (const op of ["MINING", "INACTIVE", "SCANNING", "GUNS"]) { assert.equal(go(seat("PILOT", op, atmo)), false, op); assert.equal(t.published.operator, op, "le mode est suivi"); }
  assert.equal(go(seat("PILOT", "GUNS", space)), false, "sortie de l'atmosphère"); assert.equal(t.published.regime, "vehicle_space");
  assert.equal(go(seat(null, "GUNS", space)), false, "siège vide"); assert.equal(go({}), false, "plus de valeurs"); assert.equal(go(seat("PILOT", "GUNS", space)), false, "même place au retour");
  for (const [v, why] of [[seat("CREW", "FLIGHT"), "équipage"], [seat("GUNNER", "TURRET"), "tourelle"], [foot, "levé"], [seat("PILOT", "FLIGHT"), "assis"], [{ "actor.state.locomotion": "EVA" }, "EVA"]]) assert.equal(go(v), true, why);
  const [own, goOwn] = follow({ ...deck.switch, space: "Espace" }); own.observe(seat("PILOT", "FLIGHT", atmo), 0);
  assert.equal(goOwn(seat("PILOT", "FLIGHT", space)), true, "deck.json personnalisé avec une page pour l'espace");
});

test("texte d'une touche : police réduite, puis coupé avec …", () => {
  assert.deepEqual(D.fitText("187", 30, 66), { text: "187", size: 30 });
  assert.deepEqual(D.fitText("DÉCOUPLÉ", 13, 56), { text: "DÉCOUPLÉ", size: 11 }, "police réduite, texte entier");
  const long = D.fitText("Livraison vers Area18", 10, 66);
  assert.equal(long.size, 8);
  assert.equal(long.text, "Livraison ve…");
  assert.ok(D.fitText("Livraison à New Babbage", 10, 50).text.endsWith("…"));
  assert.deepEqual(D.fitText("", 12, 66), { text: "", size: 12 });
  assert.deepEqual(D.fitText(null, 12, 66), { text: "", size: 12 });
  assert.deepEqual(D.fitText(undefined, 12, 66), { text: "", size: 12 });
  assert.deepEqual(D.fitText(0, 12, 66), { text: "0", size: 12 }, "zéro s'affiche");
  for (let n = 1; n < 60; n++) {
    const f = D.fitText("M".repeat(n), 20, 66);
    assert.ok([...f.text].length * f.size * 0.62 <= 66 + 1e-9, `${n} caractères : dans la touche`);
  }
});

test("molettes : boutons dessinés sauf sur la Tablette, dont les bandes prennent la place", () => {
  const model = (id) => deck.decks.find((d) => d.id === id);
  assert.equal(D.dialLayout(model("mobile")), null, "Mobile : pas de molettes");
  assert.equal(D.dialLayout(null), null);
  assert.deepEqual(D.dialLayout(plus), { knobs: true, low: false, strip: 1.35 }, "modèle personnalisé : quatre lignes tiennent dans une bande");
  const tablette = D.dialLayout(model("tablette"));
  assert.equal(tablette.knobs, false, "Tablette : ni flèches ni bouton de molette");
  assert.ok(tablette.strip > 1.35, "Tablette : bandes tactiles plus hautes");
  const units = (id) => D.faceUnits(model(id));
  assert.ok(Math.abs(units("tablette").down - (4 + 3 * 0.12 + 0.24 + 1.84)) < 1e-9);
  assert.ok(Math.abs(D.faceUnits(plus).down - (2 + 0.12 + 0.24 + 2.4)) < 1e-9);
  assert.ok(Math.abs(units("mobile").down - (3 + 2 * 0.12 + 0.24)) < 1e-9);
  assert.ok(Math.abs(units("tablette").across - (8 + 7 * 0.12 + 0.24)) < 1e-9);
});

test("une seule bande sur la page : basse, et la hauteur revient aux touches", () => {
  const m = { id: "tablette", columns: 8, rows: 4, encoders: 3 }, one = { dials: [{ at: 0, dial: "encoder-ship" }] }, two = { dials: [...one.dials, { at: 1, dial: "encoder-game" }] };
  assert.equal(D.dialLayout(m, one).low, true, "n'importe quelle bande, pas seulement PILOTE");
  assert.equal(D.dialLayout(m, two).low, false);
  assert.ok(D.faceUnits(m, two).down - D.faceUnits(m, one).down > 1);
  const tablette = deck.decks.find((x) => x.id === "tablette"), flight = tablette.pages.find((p) => p.name === "Flight");
  assert.deepEqual(D.dialLayout(tablette, flight), { knobs: false, low: false, strip: 0.37 }, "zone INSTRUMENTS : une ligne très fine");
  assert.deepEqual(D.dialLayout(plus, one), D.dialLayout(plus, two), "molettes à boutons : rien ne change");
});

test("choix gardé par l'appareil : effacé avec le deck.json livré, repris avec un deck.json personnalisé", () => {
  const kept = {}, storage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem: (k) => { delete kept[k]; } };
  for (const old of ["tablette", "plus-xl", "mobile", "plus", "xl", "galleon"]) {
    Object.assign(kept, { m: old, autre: "x" });
    assert.equal(D.savedModel(deck.decks, storage, "m"), "", `« ${old} » : l'appareil décide`);
    assert.deepEqual(kept, { autre: "x" }, "les autres réglages restent");
    delete kept.autre;
  }
  const own = [...deck.decks, plus];
  assert.equal(D.savedModel(own, storage, "m"), "", "rien de choisi");
  assert.deepEqual(kept, {});
  for (const [old, id] of [["plus-xl", "tablette"], ["tablette", "tablette"], ["xl", "xl"], ["plus", "plus"]]) {
    kept.m = old;
    assert.equal(D.savedModel(own, storage, "m"), id);
    assert.equal(kept.m, id, "réenregistré");
  }
});

test("grille et molettes propres à une page", () => {
  const m = { id: "tablette", columns: 8, rows: 4, encoders: 6 }, plain = { dials: [{ at: 0 }, { at: 1 }] }, own = { columns: 9, rows: 6 };
  assert.deepEqual(D.pageGrid(m, plain), { columns: 8, rows: 4 }, "sans grille propre : celle du modèle");
  assert.deepEqual(D.pageGrid(m, own), { columns: 9, rows: 6 });
  assert.deepEqual(D.faceUnits(m, plain), D.faceUnits(m), "page avec molettes : taille du modèle");
  assert.equal(D.dialLayout(m, own), null, "page sans molettes : pas de bandes");
  const u = D.faceUnits(m, own);
  assert.ok(Math.abs(u.across - (9 + 8 * 0.12 + 0.24)) < 1e-9 && Math.abs(u.down - (6 + 5 * 0.12 + 0.24)) < 1e-9, "place des bandes rendue aux touches");
});

test("modèle d'après l'appareil : Mobile sur un téléphone, Tablette sinon", () => {
  assert.equal(D.modelFor(deck.decks, true).id, "mobile");
  assert.equal(D.modelFor(deck.decks, false).id, "tablette");
  const own = (id, columns, rows, encoders) => ({ id, columns, rows, encoders, pages: [] });
  const small = own("neo", 4, 2), dials = own("plus", 4, 2, 4), xl = own("xl", 8, 4), tab = own("tablette", 8, 4, 6), mob = own("mobile", 5, 3);
  assert.equal(D.modelFor([dials, small, tab], true).id, "neo", "sans Mobile : le plus grand qui tient, sans molettes de préférence");
  assert.equal(D.modelFor([small, mob, xl], false).id, "xl", "sans Tablette : le plus proche");
  assert.equal(D.modelFor([small, mob], false).id, "mobile");
  assert.equal(D.modelFor([tab], true).id, "tablette", "un seul modèle");
  assert.equal(D.modelFor([], true), undefined, "aucun modèle : pas d'erreur");
});

test("repli de Mobile page debout : 3×9, chaque bloc de trois colonnes sous le précédent", () => {
  const mobile = deck.decks.find((d) => d.id === "mobile"), tall = D.fold(mobile, true);
  assert.equal(D.fold(mobile, false), mobile, "page couchée : rien ne change");
  assert.deepEqual([tall.columns, tall.rows, tall.id, tall.label], [3, 9, "mobile", "Mobile"]);
  assert.deepEqual([mobile.columns, mobile.rows], [9, 3], "le modèle d'origine n'est pas modifié");
  // Grille pleine : 27 places distinctes, dans l'ordre gauche, centre, droite.
  const full = { id: "m", columns: 9, rows: 3, fold: 3, pages: [{ name: "P", keys: Array.from({ length: 27 }, (_, i) => ({ x: i % 9, y: Math.floor(i / 9), n: i })) }] };
  const keys = D.fold(full, true).pages[0].keys, order = [];
  for (const k of keys) { assert.ok(k.x < 3 && k.y < 9, `${k.x},${k.y}`); order[k.y * 3 + k.x] = k.n; }
  assert.deepEqual(order, [0, 1, 2, 9, 10, 11, 18, 19, 20, 3, 4, 5, 12, 13, 14, 21, 22, 23, 6, 7, 8, 15, 16, 17, 24, 25, 26]);
  // Pages livrées : mêmes touches, aucune sur une autre, RETOUR toujours libre en haut à gauche.
  for (const [i, p] of tall.pages.entries()) {
    const at = new Set(p.keys.map((k) => k.x + "," + k.y));
    assert.equal(at.size, mobile.pages[i].keys.length, p.name);
    assert.deepEqual([p.cards, p.groups], [mobile.pages[i].cards, mobile.pages[i].groups], p.name + " : cartes et groupes gardés");
    if (p.cards) assert.deepEqual([D.gridRows(tall, p), ...p.keys.map((k) => k.x + "," + k.y)], [3, "0,0", "1,0", "2,0", "0,1", "0,2", "1,2", "2,2"], p.name + " : les cartes juste sous les touches");
    assert.deepEqual(D.pageGrid(tall, p), p.name === "Ship" ? { columns: 5, rows: 8 } : { columns: 3, rows: 9 }, p.name); // BORD, avec sa rangée Mode OP : deux blocs de cinq colonnes
    if (p.folder) assert.ok(!at.has("0,0"), `${p.name} : RETOUR`);
  }
  // Sans le champ fold (deck.json d'avant) : comme avant ; page à grille propre : repliée aussi.
  const tablette = deck.decks.find((d) => d.id === "tablette");
  assert.equal(D.fold(tablette, true), tablette);
  assert.equal(D.fold(undefined, true), undefined);
  const odd = D.fold({ columns: 4, rows: 2, fold: 3, pages: [{ name: "P", columns: 7, rows: 2, keys: [{ x: 6, y: 1 }] }] }, true);
  assert.deepEqual(odd.pages[0], { name: "P", columns: 3, rows: 6, keys: [{ x: 0, y: 5 }] });
});

test("page gardée d'un modèle à l'autre : la même, sinon celle d'où vient le dossier, sinon la première", () => {
  const model = (id) => deck.decks.find((d) => d.id === id), page = (id, name) => D.pageOf(deck.decks, model(id), name).name;
  for (const p of model("tablette").pages) assert.equal(page("mobile", p.name), p.name);
  assert.equal(page("mobile", "Settings"), "Settings");
  assert.equal(page("tablette", "Settings"), "Ship", "RÉGLAGES n'est que sur Mobile : BORD");
  for (const id of ["tablette", "mobile"]) {
    assert.equal(page(id, "Social"), "On Foot", "SOCIAL, retirée mais gardée par l'appareil");
    for (const gone of ["Emotes", "Signal", "Happy", "Hostile", "Mood"]) assert.equal(page(id, gone), "On Foot", gone + ", sous les touches d'À PIED");
    assert.equal(page(id, "VR"), "Misc", "VR, sur DIVERS");
    for (const gone of ["Mining", "Salvage", "Scanning"]) assert.equal(page(id, gone), "Ship", gone + ", réunie avec BORD");
  }
  assert.equal(D.pageOf([plus], plus, "Mining").name, "Mining", "deck.json personnalisé qui l'a encore");
  assert.equal(page("tablette", "Inconnue"), "Flight");
  assert.equal(page("mobile", ""), "Flight", "aucune page gardée");
});

test("onglet allumé : la page, ou celle d'où vient le dossier, même imbriqué", () => {
  const tab = (id, name) => { const m = deck.decks.find((d) => d.id === id); return D.tabOf(m, m.pages.find((p) => p.name === name)); };
  const own = { pages: [{ name: "A" }, { name: "B", folder: true, parent: "A" }, { name: "C", folder: true, parent: "B" }] };
  assert.equal(D.tabOf(own, own.pages[2]), "A", "dossier dans un dossier (deck.json personnalisé)");
  for (const id of ["tablette", "mobile"]) assert.equal(tab(id, "Misc"), "Misc", "DIVERS a son onglet");
  assert.equal(tab("mobile", "Settings"), "Ship");
  assert.equal(tab("mobile", "Flight"), "Flight");
  const loop = { pages: [{ name: "A", folder: true, parent: "B" }, { name: "B", folder: true, parent: "A" }] };
  assert.ok(D.tabOf(loop, loop.pages[0]), "deck.json personnalisé en boucle : pas de blocage");
});

test("groupes d'émotes et cartes : les rangées dessinées et la place des touches", () => {
  for (const m of deck.decks) for (const portrait of m.fold ? [false, true] : [false]) {
    const model = D.fold(m, portrait), foot = model.pages.find((p) => p.name === "On Foot"), misc = model.pages.find((p) => p.name === "Misc"), size = D.pageGrid(model, foot);
    const top = D.keyRows(foot);
    assert.equal(top, Math.max(...foot.keys.map((k) => k.y + (k.h || 1))));
    assert.equal(top, m.id === "tablette" ? 3 : size.rows, "sous les onglets des émotes");
    assert.equal(D.gridRows(model, foot), size.rows, "À PIED garde sa grille");
    assert.ok(D.gridRows(model, misc) < D.pageGrid(model, misc).rows, "DIVERS : les cartes suivent ses touches");
    assert.deepEqual(foot.groups.map((g) => g.name + " " + g.keys.length), ["Signal 11", "Happy 9", "Hostile 6", "Mood 8"]);
    for (const g of foot.groups) {
      const keys = D.groupKeys(foot, size.columns, g);
      assert.deepEqual(keys.map((k) => k.x + "," + k.y), g.keys.map((_, i) => i % size.columns + "," + (top + Math.floor(i / size.columns))), g.name);
      if (m.id === "tablette") assert.ok(keys.at(-1).y < size.rows, g.name + " : dans l'écran, sans défiler");
      assert.equal(g.keys[0].x, undefined, "deck.json n'est pas modifié");
    }
  }
  assert.equal(D.keyRows({ keys: [] }), 1); assert.equal(D.keyRows({ keys: [{ y: 1, h: 2 }] }), 3, "touche haute");
});

test("performance : une page entière lue et mise en forme en moins de 2 ms", () => {
  const values = {};
  for (const f of Object.values(F)) if (f.path) values[f.path] = f.kind === "Bool" ? true : f.kind === "Enum" ? "ON" : 12.5;
  const big = deck.decks.find((d) => d.id === "tablette");
  const keys = big.pages.flatMap((p) => [...p.keys, ...Object.values(p.modes || {}).flat()]).filter((k) => k.field);
  let best = Infinity;
  for (let r = 0; r < 20; r++) {
    const t0 = performance.now();
    const c = ctxOf(values);
    for (const k of keys.slice(0, 32)) {
      const raw = D.read(F[k.field], c);
      D.format(F[k.field], raw, "key"); D.level(F[k.field], raw); D.ratio(F[k.field], raw);
    }
    best = Math.min(best, performance.now() - t0);
  }
  assert.ok(best < 2, `une page : ${best.toFixed(3)} ms`);
});

test("performance : 10 000 mises en forme en moins de 50 ms", () => {
  const ids = Object.keys(F).filter((id) => F[id].path && F[id].kind === "Scalar");
  const t0 = performance.now();
  for (let i = 0; i < 10000; i++) { const f = F[ids[i % ids.length]]; D.format(f, { t: "num", v: i * 1.37 }, i % 2 ? "key" : "touch"); }
  const ms = performance.now() - t0;
  assert.ok(ms < 50, `${ms.toFixed(1)} ms`);
});

test("libellés en français (scripts/stardeck-fr.json appliqué à deck.json)", () => {
  const fr = JSON.parse(readFileSync(new URL("../../scripts/stardeck-fr.json", import.meta.url)));
  for (const [id, f] of Object.entries(F)) {
    assert.ok(fr.fields[id], `valeur ${id} sans traduction`);
    assert.equal(f.label, fr.fields[id].label, `libellé de ${id}`);
    assert.equal(f.long, fr.fields[id].long, `nom long de ${id}`);
  }
  for (const [name, a] of Object.entries(deck.actions)) {
    assert.equal(a.label, fr.actions[name], `action ${name}`);
    assert.ok(Object.values(fr.categories).includes(a.category), `catégorie ${a.category}`);
  }
  for (const m of deck.decks) for (const p of m.pages) for (const x of [p, ...(p.groups || [])]) assert.equal(x.label, fr.pages[x.name], `page ou groupe ${x.name}`);
  // Un libellé de touche tient sur la touche (fitText réduit la police au-delà).
  for (const t of [...Object.values(fr.actions), ...Object.values(fr.fields).map((x) => x.label)]) assert.ok(t.length <= 10, `libellé trop long : ${t}`);
});

// Icônes de CIG : copie de tools/sc-icons de StarDeck dans internal/web/static/sc-icons.
const ICONS = new URL("../../internal/web/static/sc-icons/", import.meta.url);
const iconFile = (href) => new URL(decodeURIComponent(href.replace(/^\/sc-icons\//, "")), ICONS);

test("icônes : adresse servie, et rien hors du dossier", () => {
  assert.equal(D.iconHref("3-ship/v_lights__icon_common_ship_headlight.svg"),
    "/sc-icons/3-ship/v_lights__icon_common_ship_headlight.svg");
  assert.equal(D.iconHref("1-logo/plugin_icon+category_icon__emblem.svg"), "/sc-icons/1-logo/plugin_icon%2Bcategory_icon__emblem.svg");
  for (const bad of ["../config.json", "3-ship/../../x.svg", "/etc/x.svg", "a//b.svg", "x.png", "x.svg?y", "", null, undefined, 3, "a b.svg", "./x.svg"]) {
    assert.equal(D.iconHref(bad), "", String(bad));
  }
});

test("icônes : chaque action, interrupteur, dossier et groupe d'émotes de deck.json a son fichier", () => {
  const A = deck.actions;
  assert.equal(D.actionGlyph(A, "v_lights"), "/sc-icons/3-ship/v_lights__icon_common_ship_headlight.svg");
  assert.equal(D.actionGlyph(A, "v_set_refuel_mode"), "/sc-icons/5-modes/v_set_refuel_mode__icon_services_ship2ship_refuel.svg");
  assert.equal(D.actionGlyph(A, "action_inconnue"), "");
  assert.equal(D.actionGlyph(undefined, "v_lights"), "");
  assert.ok(A.v_self_destruct.danger && A.v_eject.danger, "éjection et autodestruction en rouge");
  let n = 0;
  for (const name of Object.keys(A)) {
    const href = D.actionGlyph(A, name);
    if (!href) continue;
    n++;
    assert.ok(existsSync(iconFile(href)), `${name} : ${href}`);
  }
  assert.ok(n >= 150, `${n} actions avec icône`);
  // Interrupteur : l'icône de l'action qu'il déclenche (bascule, ou sortie d'un cycle).
  assert.equal(D.toggleGlyph(F.gear, A), D.actionGlyph(A, "v_toggle_landing_system"));
  assert.notEqual(D.toggleGlyph(F.gear, A), "");
  assert.equal(D.toggleGlyph({}, A), "");
  assert.equal(D.toggleGlyph(undefined, A), "");
  let folders = 0, groups = 0;
  for (const d of deck.decks) for (const p of d.pages) {
    for (const g of p.groups || []) { groups++; assert.ok(existsSync(iconFile(D.iconHref(g.icon))), `${d.id}/${g.name} : ${g.icon}`); }
    if (!p.folder) { assert.equal(p.icon, undefined, `${d.id}/${p.name}`); continue; }
    folders++;
    if (p.name === "Settings") { assert.equal(p.icon, undefined, "RÉGLAGES : dossier de DRCTouch, dessin de dossier sans icône"); continue; }
    assert.ok(p.icon && existsSync(iconFile(D.iconHref(p.icon))), `${d.id}/${p.name} : ${p.icon}`);
  }
  assert.deepEqual([folders, groups], [1, 8], "RÉGLAGES sur Mobile, quatre groupes sur chaque modèle");
  for (const f of [D.EMBLEM, D.CRIME_SEAL]) assert.ok(existsSync(iconFile(D.iconHref(f))), f);
  assert.ok(existsSync(new URL("LICENSE.md", ICONS)), "licence des visuels de CIG gardée avec les fichiers");
});

test("constructeur : code et logo d'après le nom et le constructeur (StarDeck ship.rs)", () => {
  assert.equal(D.makerCode("Drake Cutlass Black", "Drake Interplanetary"), "DRAK", "premier mot du nom");
  assert.equal(D.makerCode("Cutlass Black", "Drake Interplanetary"), "DRAK", "premier mot du constructeur");
  assert.equal(D.makerCode("RSI Aurora MR", "Roberts Space Industries"), "RSI", "initiales");
  assert.equal(D.makerCode("ANVL Arrow", "Anvil Aerospace"), "ANVL", "code du jeu");
  assert.equal(D.makerCode("MSR", "Musashi Industrial & Starflight Concern"), "MISC");
  assert.equal(D.makerCode("Scythe", "Vanduul"), "VNCL");
  assert.equal(D.makerLogo("Scythe", "Vanduul"), "", "Vanduul : pas de logo");
  assert.equal(D.makerCode("", ""), "");
  assert.equal(D.makerCode(undefined, null), "");
  assert.equal(D.makerCode("Truc", "Inconnu SA"), "");
  assert.equal(D.makerLogo("Avenger Titan", "Aegis Dynamics"), "/sc-icons/11-makers/aegs__icon_brand_aegis.svg");
  for (const file of Object.values(D.MAKER_LOGOS)) assert.ok(existsSync(new URL("11-makers/" + file, ICONS)), file);
});

test("bloc de voyants : noms du cockpit, touche large coupée au bord et ses places couvertes", () => {
  const { decks, fields } = JSON.parse(readFileSync(new URL("../../internal/config/defaults/deck.json", import.meta.url)));
  for (const m of decks) for (const p of [m, D.fold(m, true)].map((d) => d.pages.find((x) => x.name === "Flight"))) {
    const block = p.keys.find((k) => k.kind === "annunciators"), columns = p.columns || m.columns;
    assert.equal(block.fields.map((f) => D.lampName(fields[f])).join(" "), "PWR WPN THR SHLD COOL QTM RADR PROX HIT MISL");
    const { span, covered } = D.wideKeys(p.keys, columns, D.zonePlaces(p));
    const wides = p.keys.filter((k) => k.w > 1); // sur Tablette, le bloc de vol, la rangée d'interrupteurs et l'écran des boucliers aussi
    assert.deepEqual(wides.map((k) => k.kind), m.id === "tablette" ? ["flight-core", "annunciators", "switch-row", "shield-screen", "state-toggle"] : ["annunciators"]);
    assert.deepEqual([...span], wides.map((k) => [k.x + "," + k.y, k.w]), m.id);
    assert.equal(covered.size, wides.reduce((n, k) => n + k.w * (k.h || 1) - 1, 0));
    assert.ok(!p.keys.some((k) => covered.has(k.x + "," + k.y)), "aucune touche sous le bloc");
  }
  const wide = (k, zone = new Set()) => [...D.wideKeys([k], 8, zone).covered].join(" ");
  assert.equal(wide({ x: 6, y: 1, w: 5 }), "7,1", "coupée au bord");
  assert.equal(wide({ x: 0, y: 0 }) + wide({ x: 0, y: 0, w: 1 }) + wide({ x: 0, y: 0, w: "x" }), "", "une case");
  assert.equal(wide({ x: 0, y: 3, w: 3 }, new Set(["0,3"])), "", "zone Mode OP : toujours une case");
  assert.equal(wide({ x: 6, y: 1, w: 2, h: 2 }), "7,1 6,2 7,2", "large et haute"); assert.equal(wide({ x: 0, y: 0, h: 2 }), "0,1");
  const { span, tall } = D.wideKeys([{ x: 0, y: 0, w: 8, h: 2 }, { x: 0, y: 2, w: 4 }, { x: 4, y: 2 }], 8, new Set());
  assert.deepEqual([[...span], [...tall]], [[["0,0", 8], ["0,2", 4]], [["0,0", 2]]]);
  assert.equal(D.lampName(undefined), "");
});

test("touches de visée : montrées en mode CANONS, en tourelle ou sans mode connu, masquées dans tous les autres", () => {
  const aim = ["wpn_gimbal", "wpn_stagger", "wpn_prec_lines", "wpn_single_pip", "wpn_lag_pip", "wpn_pip_fade", "wpn_magnified"];
  assert.deepEqual(Object.keys(D.ONLY_IN), aim);
  for (const field of aim) {
    for (const op of ["COMBAT", "TURRET", null, undefined, "", "UNSPECIFIED"]) assert.equal(D.keyShown({ field }, op), true, field + ", " + op);
    for (const op of ["FLIGHT", "MISSILE", "SCANNING", "MINING", "QUANTUM_NAVIGATION", "REFUEL", "SALVAGE", "INACTIVE"]) assert.equal(D.keyShown({ field }, op), false, field + ", " + op);
  }
  for (const k of [{ field: "pwr_weapons" }, { game_action: "v_flightready" }, { field: "constructor" }, {}]) assert.equal(D.keyShown(k, "FLIGHT"), true, "les autres touches restent");
  // Chacune existe sur les deux modèles, dans BORD ou son dossier RÉGLAGES.
  for (const m of deck.decks) for (const field of aim) assert.ok(m.pages.some((p) => ["Ship", "Settings"].includes(p.name) && D.pageKeys(p).some((k) => k.field === field)), m.id + ", " + field);
});

test("RAVITAIL et HUD AVANCÉ : leur état, lu dans le mode opérateur et dans le HUD du mode maître en cours", () => {
  const at = (name, values) => D.ACTION_STATE[name].state({ values, present: presence(values) }), op = "actor.state.operator_mode", H = "vehicle.flight.settings.", M = "vehicle.master_mode.current";
  assert.deepEqual([{ [op]: "REFUEL" }, { [op]: "FLIGHT" }, {}].map((v) => at("v_set_refuel_mode", v)), ["on", "off", "unknown"]);
  const hud = (v) => at("v_flight_advanced_hud_toggle", v), scm = H + "advanced_hud_enabled_scm", nav = H + "advanced_hud_enabled_nav", labels = H + "advanced_hud_labels";
  assert.deepEqual([{ [M]: "SCM", [scm]: true }, { [M]: "SCM", [nav]: true }, { [M]: "NAVIGATION", [nav]: true }, { [M]: "NAVIGATION", [scm]: true }].map(hud), ["on", "off", "on", "off"]);
  assert.equal(hud({ [M]: "SCM", [labels]: true }), "off", "le jeu omet une valeur fausse"); assert.equal(hud({ [M]: "SCM" }), "unknown", "aucune donnée");
});

test("bloc MODE OP : une commande directe par onglet, l'onglet du mode en cours ne fait rien", () => {
  assert.equal(D.MODE_TABS.map((t) => t.label || deck.actions[t.action].label).join(" "), "NAV CANONS MISSILES SCAN MINAGE RÉCUP RAVITAIL");
  assert.deepEqual(D.MODE_TABS.filter((t) => !t.action).map((t) => t.mode), ["MISSILE"], "le jeu n'a pas de commande directe pour les missiles");
  const j = new D.ModeJump(() => assert.fail("aucun second appui"), { set: () => 1, clear() {} });
  for (const t of D.MODE_TABS.filter((x) => x.action)) {
    j.see("INACTIVE"); assert.equal(j.tap(t.mode), t.action);
    j.see(t.mode); assert.equal(j.tap(t.mode), null, t.mode + " : déjà là");
  }
  j.see("QUANTUM_NAVIGATION"); assert.equal(j.tap("FLIGHT"), null, "NAV : déjà en navigation quantique"); assert.equal(j.tap("COMBAT"), "v_set_guns_mode");
  assert.equal(D.modeTab("QUANTUM_NAVIGATION"), D.modeTab("FLIGHT")); for (const m of ["INACTIVE", "", null, undefined]) assert.equal(D.modeTab(m), undefined);
  j.see("TURRET"); assert.equal(j.tap("COMBAT"), null, "CANONS : déjà en tourelle"); assert.equal(j.tap("FLIGHT"), "v_set_flight_mode"); assert.equal(D.modeTab("TURRET"), D.modeTab("COMBAT"));
  j.see(undefined); assert.equal(j.tap("FLIGHT"), "v_set_flight_mode", "mode inconnu : la commande part");
});

test("bloc MODE OP, MISSILES : CANONS, puis « mode suivant » une seule fois, quand le jeu annonce CANONS", () => {
  const NEXT = "v_operator_mode_cycle_forward", GUNS = "v_set_guns_mode";
  const make = (mode) => {
    const sent = [], timers = new Map(); let n = 0;
    const j = new D.ModeJump((a) => sent.push(a), { set: (f, ms) => { assert.equal(ms, 1000); timers.set(++n, f); return n; }, clear: (id) => timers.delete(id) });
    j.see(mode);
    return { j, sent, late: () => { for (const [id, f] of [...timers]) { timers.delete(id); f(); } }, timers };
  };
  let t = make("FLIGHT");
  assert.equal(t.j.tap("MISSILE"), GUNS); assert.equal(t.j.tap("MISSILE"), null, "deuxième toucher pendant la suite : rien");
  t.j.see("FLIGHT"); assert.deepEqual(t.sent, [], "toujours en vol : on attend");
  t.j.see("COMBAT"); assert.deepEqual(t.sent, [NEXT]);
  assert.equal(t.j.tap("MISSILE"), null, "mode suivant déjà demandé : pas deux fois");
  t.j.see("MISSILE"); assert.deepEqual(t.sent, [NEXT]); assert.equal(t.j.tap("MISSILE"), null, "déjà en missiles"); assert.equal(t.timers.size, 0);
  // CANONS n'arrive pas : rien d'autre ne part, même s'il arrive plus tard.
  t = make("FLIGHT"); t.j.tap("MISSILE"); t.late(); t.j.see("COMBAT"); assert.deepEqual(t.sent, []);
  // Un autre mode que MISSILES après « mode suivant » : on n'insiste pas.
  t = make("FLIGHT"); t.j.tap("MISSILE"); t.j.see("COMBAT"); t.j.see("SCANNING"); t.late(); assert.deepEqual(t.sent, [NEXT]);
  // Un autre onglet annule la suite ; même celui du mode en cours envoie sa commande, CANONS étant déjà parti.
  t = make("FLIGHT"); t.j.tap("MISSILE"); assert.equal(t.j.tap("SCANNING"), "v_set_scan_mode"); t.j.see("COMBAT"); assert.deepEqual(t.sent, []); assert.equal(t.timers.size, 0);
  t = make("FLIGHT"); t.j.tap("MISSILE"); assert.equal(t.j.tap("FLIGHT"), "v_set_flight_mode"); t.j.see("COMBAT"); assert.deepEqual(t.sent, []);
  // Depuis une tourelle, même onglet que CANONS : la suite demande quand même CANONS, et attend que le jeu l'annonce.
  t = make("TURRET"); assert.equal(t.j.tap("MISSILE"), GUNS); assert.deepEqual(t.sent, []); t.j.see("COMBAT"); assert.deepEqual(t.sent, [NEXT]);
  t = make("FLIGHT"); t.j.tap("MISSILE"); t.j.see("TURRET"); assert.deepEqual(t.sent, [], "la tourelle n'est pas CANONS"); t.late(); t.j.see("COMBAT"); assert.deepEqual(t.sent, []);
  // Déjà en CANONS : « mode suivant » seul ; sans effet, un nouveau toucher repart après une seconde.
  t = make("COMBAT"); assert.equal(t.j.tap("MISSILE"), NEXT); assert.equal(t.j.tap("MISSILE"), null); t.late(); assert.equal(t.j.tap("MISSILE"), NEXT); assert.deepEqual(t.sent, []);
});

test("énergie coupée : lue sur les centrales, et seulement si le jeu en parle", () => {
  assert.equal(D.powerOff(ctxOf({})), false); assert.equal(D.powerOff(ctxOf({ "vehicle.type": "SPACESHIP" })), false);
  assert.equal(D.powerOff(ctxOf({ "vehicle.power.powerplants": true })), false); assert.equal(D.powerOff(ctxOf({ "vehicle.power.powerplants": false })), true);
  assert.equal(D.powerOff(ctxOf({ "vehicle.power.life_support": true })), true, "le jeu omet une valeur fausse"); assert.equal(D.powerOff(ctxOf({ "vehicle.power": {} })), true, "tout est éteint");
  // Abonnement : un booléen demande son groupe, sans quoi « faux » ne se verrait pas.
  assert.deepEqual(D.needs(F.pwr_all), ["vehicle.power"]); assert.deepEqual(D.needs(F.wpn_gimbal), ["weapons.settings"]);
  assert.deepEqual(D.needs(F.lights), ["vehicle.lights_enabled"], "groupe de premier niveau : toujours là");
});

test("police d'un habillage : taille d'après la vraie largeur, coupée en dernier recours, jamais plus large que la touche", () => {
  const look = { scale: 0.9, em: (s) => [...s].length * 0.75 };
  assert.deepEqual(D.fitText("SCM", 20, 66, look), { text: "SCM", size: 18 }, "échelle de la police");
  const f = D.fitText("QUANTIQUE", 13, 56, look);
  assert.equal(f.text, "QUANTIQUE"); assert.ok(look.em(f.text) * f.size <= 56.5);
  assert.match(D.fitText("Livraison vers Area18", 10, 60, look).text, /…$/);
  for (const t of ["", null, undefined]) assert.equal(D.fitText(t, 12, 66, look).text, "");
});

test("boucliers par face : ordre du jeu, deux faces, une seule, rien ; l'arc se vide de ses bouts vers son milieu", () => {
  const f = (list) => { const s = D.shieldFaces(list); return [s.count, ...D.FACES.map((x) => s[x])]; };
  assert.deepEqual(f([1, 0.5, 0.25, 0]), [4, 1, 0.5, 0.25, 0], "avant, arrière, gauche, droite");
  assert.deepEqual(f([0.4, 0.6]), [2, 0.4, 0.6, null, null]); assert.deepEqual(f([0.3]), [1, 0.3, 0.3, 0.3, 0.3], "une seule : tout autour");
  for (const none of [undefined, null, [], "x"]) assert.deepEqual(f(none), [0, null, null, null, null]);
  assert.deepEqual(f([1.4, -1, "a", NaN]), [4, 1, 0, null, null], "bornées, ou inconnues");
  for (const v of [1, 0.8, 0.5, 0.1, 0.01]) { const a = D.shieldArc(v), p = parseFloat(a.dash); assert.ok(Math.abs(-a.offset + p / 2 - 50) < 0.02, v + " : centré"); assert.ok(p >= 3 && p <= 100); }
  assert.equal(D.shieldArc(0.01).dash, "3 200", "presque vide : une petite barre au centre"); assert.equal(D.shieldArc(0).dash, "0 200"); assert.equal(D.shieldArc(null).dash, "0 200");
  assert.deepEqual([1, 0.7, 0.696, 0.69, 0.25, 0.24, 0, null].map((v) => D.shieldArc(v).level), ["", "", "", "warning", "warning", "danger", "danger", ""], "seuils sur le nombre affiché");
});

test("niveau d'un bouclier : MAX à 100 %, sauf avec un seul bouclier", () => {
  assert.deepEqual([1, 0.996, 0.99, 0.5, 0, null].map((v) => D.shieldText(v, 4)), ["MAX", "MAX", "99%", "50%", "0%", D.NO_DATA]);
  assert.equal(D.shieldText(1, 2), "MAX"); assert.equal(D.shieldText(1, 1), "100%"); assert.equal(D.shieldText(null, 0), D.NO_DATA); assert.equal(D.shieldArc(1).dash, "100 200", "arc plein");
});

test("contre-mesures : leurres et bruit restants, null sans donnée", () => {
  const c = (type, amount) => ({ type, amount });
  assert.deepEqual(D.countermeasures([c("DECOY", 24), c("NOISE", 2)]), { decoy: 24, noise: 2 });
  assert.deepEqual(D.countermeasures([c("COUNTERMEASURE_TYPE_DECOY", 0), c("DECOY", 3)]), { decoy: 3, noise: null });
  for (const none of [undefined, null, [], [null], [c("NOISE", "x")]]) assert.deepEqual(D.countermeasures(none), { decoy: null, noise: null });
});

test("logo d'un habillage : deux cases vides voisines en haut de PILOTE, plus grand si celles du dessous le sont aussi, sinon aucun", () => {
  const { decks } = JSON.parse(readFileSync(new URL("../../internal/config/defaults/deck.json", import.meta.url)));
  const at = (m, page, more = []) => { const used = new Set([...page.keys.flatMap((k) => Array.from({ length: k.w || 1 }, (_, i) => k.x + i + "," + k.y)), ...more]); return D.logoPlace(page, page.columns || m.columns, (x, y) => !used.has(x + "," + y)); };
  const [tablet] = decks, flight = tablet.pages.find((p) => p.name === "Flight");
  assert.deepEqual(at(tablet, flight), { x: 5, high: true });
  assert.deepEqual(at(tablet, flight, ["6,1"]), { x: 5, high: false });
  assert.equal(at(tablet, flight, ["6,0"]), null, "une touche prend la place : plus de logo");
  assert.equal(at(tablet, tablet.pages.find((p) => p.name === "Ship")), null, "PILOTE seulement");
  assert.equal(D.logoPlace(flight, 3, () => true), null, "téléphone debout");
});
