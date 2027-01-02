// Touches et molettes du Deck (deck-keys.js, deck-dials.js), sous Node avec un faux document :
//   node --test tests/deck/
// Une touche n'est redessinée que si l'un des chemins qu'elle annonce a changé : elle ne doit donc
// en lire aucun autre. On dessine toutes les touches de deck.json et on note ce qu'elles lisent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Node, run, writes } from "../aide/faux-dom.mjs";
import { presence } from "../aide/presence.mjs";

const require = createRequire(import.meta.url);
const { State, under } = require("../../internal/web/static/values-core.js");
const data = JSON.parse(readFileSync(new URL("../../internal/config/defaults/deck.json", import.meta.url)));

const page = {
  DeckCore: require("../../internal/web/static/deck-core.js"), BasculeCore: require("../../internal/web/static/bascule-core.js"), LevelsCore: require("../../internal/web/static/levels-core.js"), HeadsCore: require("../../internal/web/static/heads-core.js"), WidgetsCore: require("../../internal/web/static/widgets-core.js"),
  app: { link: { state: "connected" }, hello: { device: {}, buttons: {} }, modes: {} }, LINK_TEXT: {}, deckData: data,
};
// Vaisseau vu de dessus et chasseur (ship.js, chasseur.js, testés dans tests/vaisseau) : ici, ce que l'écran des boucliers lui donne.
const tops = [], holos = [], asked = [];
// Casque (alerts.js), et les messages brefs (buttons.js).
const casque = new (require("../../internal/web/static/casque-core.js").Casque)(), toasts = [];
const modeResult = readFileSync(new URL("../../internal/web/static/buttons.js", import.meta.url), "utf8").match(/^function modeResult[\s\S]*?^}/m)[0];
const modeLeft = readFileSync(new URL("../../internal/web/static/widgets.js", import.meta.url), "utf8").match(/^function modeLeft[\s\S]*?^}/m)[0];
const { deckState, KEY_KINDS, DIALS, keyNeeds, keyRunsOnClock, makeDial, dialTabs, levels, heads, countLevel, drawn } = run(["dom.js", "band-core.js", "deck-svg.js", "deck-keys.js", "deck-dials.js"], { ...page, tops, holos, asked, casque, askHelmet: () => casque.ask(Date.now(), 1), forceHelmet: () => { casque.force(Date.now(), 1); return { button: "helmet_force" }; }, toast: (t) => toasts.push(t), RESULT_TEXT: { NOT_FOREGROUND: ["jeu pas au premier plan"] } }, `
function makeShipTop(changed) { const seen = []; seen.changed = changed; seen.ready = false; tops.push(seen); return { node: el("div", "dk-shields-ship"), update(c, n) { if (c + n !== seen[0]) { seen[0] = c + n; changed(seen.ready); } } }; }
function makeHologram(makerOf) { const seen = { maker: makerOf() }; holos.push(seen); return { node: el("canvas", "dk-holo"), show(mode) { seen.mode = mode; } }; }
const deck = { data: deckData, dialTabs: {}, history: new Map(), group: "" };
const toggleMode = (name) => asked.push(name), deckToggleGroup = (name) => asked.push(name), GESTURE_FR = { flashlight: "torche", crouch: "accroupi" }; // buttons.js, deck.js, widgets.js
${modeResult}
${modeLeft}
const { ENUM_FR } = WidgetsCore;
const drawn = { n: 0 };
function render() { drawn.n++; } // app.js
function onPointerEnd() {} // buttons.js : les appuis ne sont pas testés ici
let diag = true; const diagShown = () => diag, showDiag = (on) => { diag = on; }; // nav.js, testé dans tests/onglets
const makeAlertRow = () => ({ svg: el("div"), title: "", update() {} }); // alerts.js, testé dans tests/alertes
const modeOn = (name) => !!(app.modes[name] && app.modes[name].on);
const fieldOf = (id) => deckData.fields[id], actionLabel = (n) => n, sdkButton = (n) => (n ? "sdk:" + n : ""), deckStale = () => false;
({ deckState: deck, KEY_KINDS, DIALS, keyNeeds, keyRunsOnClock, makeDial, dialTabs: deck.dialTabs, levels: energy, heads, countLevel, drawn });`);

// Zone Mode OP : le vrai deckKeys (deck.js), et une page dont on suit les mises à jour.
const deckSource = readFileSync(new URL("../../internal/web/static/deck.js", import.meta.url), "utf8");
const jsFn = (name) => deckSource.match(new RegExp(`^function ${name}\\([\\s\\S]*?^\\}`, "m"))[0] + "\n";
test("mode opérateur changé au clavier ou par la touche : la page reste ; s'asseoir ou se lever la change toujours", () => {
  const seat = (operator_mode, crew_role = "PILOT") => ({ "actor.state.locomotion": "SEATED", "actor.state.crew_role": crew_role, "actor.state.operator_mode": operator_mode, "vehicle.type": "SPACESHIP" });
  const foot = { "actor.state.locomotion": "ON_FOOT" };
  for (const model of data.decks) for (const from of model.pages.map((p) => p.name)) {
    const open = model.pages.find((p) => p.name === from), clock = { now: 0 }, bound = [];
    const g = run(["dom.js"], { DeckCore: page.DeckCore, KEY_KINDS, keyNeeds, keyRunsOnClock, model, open, clock, bound, rules: data.switch, app: { values: {}, state: { hasUnder: (n) => n === "actor" } } }, `
const held = { any: () => false }, bindPress = (b, press) => bound.push({ kind: b.dataset.kind, press }), deck = { auto: true, manual: null, page: "", data: { switch: rules }, tracker: new DeckCore.Tracker(rules) };
const Date = { now: () => clock.now }, deckModel = () => model, deckOpenPage = (name) => { deck.page = name; };
${deckSource.match(/^const deckOperator = .*\nconst deckSeat = .*$/m)[0]}
${["deckKey", "deckKeys", "deckResolved", "deckAutoSwitch"].map(jsFn).join("")}
const makeLogo = () => el("span", "dk-logo");
deckKeys(model, open);
({ deck, step(values, now) { app.values = values; for (const t of [now, now + 1000]) { clock.now = t; deckAutoSwitch(t); } return deck.page; }, byHand(name) { deck.manual = { name, since: clock.now, resolved: deckResolved() }; deck.page = name; } });`);
    const where = model.id + ", " + from;
    assert.equal(g.step(seat("FLIGHT"), 0), "Flight", "assis aux commandes : PILOTE");
    g.byHand(from);
    let now = 10000;
    for (const op of ["GUNS", "INACTIVE", "SCANNING", "UNSPECIFIED", "MINING", "SALVAGE", "MISSILE", "QUANTUM", "FLIGHT"]) {
      assert.equal(g.step(seat(op), now + 200), from, `${where} : ${op}, la page reste`);
      assert.equal(g.deck.tracker.published.operator, op, "la zone Mode OP suit");
      now += 10000;
    }
    assert.equal(g.step(seat("FLIGHT"), now), from, "elle reste ensuite");
    assert.equal(g.step(foot, now + 5000), "On Foot", "levé : À PIED");
    assert.equal(g.step(seat("FLIGHT"), now + 10000), "Flight", "assis : PILOTE");
    g.byHand(from);
    assert.equal(g.step(seat("MINING", null), now + 20000), from, where + " : rôle vide un instant");
    assert.equal(g.step({ "actor.state.operator_mode": "MINING" }, now + 23000), from, where + " : place vide un instant");
    assert.equal(g.step(seat("MINING"), now + 26000), from, where + " : revenu au même siège");
    assert.equal(g.step(seat("TURRET", "GUNNER"), now + 30000), "Ship", "passé en tourelle : BORD");
    assert.equal(g.step(seat("MINING"), now + 40000), "Ship", "revenu aux commandes en plein minage : BORD, qui a ses touches");
    assert.equal(g.step(foot, now + 50000), "On Foot"); assert.equal(g.step(seat("FLIGHT"), now + 60000), "Flight", "revenu aux commandes en vol : PILOTE");
  }
});

test("BORD : touches de visée en mode CANONS ou en tourelle seulement, places vides ou touches du mode ailleurs, rien d'autre ne bouge", () => {
  const seat = (operator_mode, crew_role = "PILOT") => ({ "actor.state.locomotion": "SEATED", "actor.state.crew_role": crew_role, "actor.state.operator_mode": operator_mode, "vehicle.type": "SPACESHIP" });
  const aim = Object.keys(page.DeckCore.ONLY_IN);
  for (const deckModel of data.decks) for (const portrait of deckModel.fold ? [false, true] : [false]) for (const name of ["Ship"]) {
    const model = page.DeckCore.fold(deckModel, portrait), open = model.pages.find((p) => p.name === name), touch = { down: false }, bound = [];
    const g = run(["dom.js"], { DeckCore: page.DeckCore, KEY_KINDS, keyNeeds, keyRunsOnClock, model, open, touch, bound, rules: data.switch, app: { values: {}, state: { hasUnder: (n) => n === "actor" } } }, `
const held = { any: () => touch.down }, bindPress = (b) => bound.push(b), deck = { auto: false, manual: null, page: open.name, data: { switch: rules }, tracker: new DeckCore.Tracker(rules) };
const deckModel = () => model, deckOpenPage = () => { throw new Error("la page ne doit pas changer"); };
${deckSource.match(/^const deckOperator = .*\nconst deckSeat = .*$/m)[0]}
${["deckKey", "deckKeys", "deckResolved", "deckAutoSwitch"].map(jsFn).join("")}
const makeLogo = () => el("span", "dk-logo");
const made = deckKeys(model, open);
({ ...made, step(values, now) { app.values = values; deckAutoSwitch(now); return made.setMode(deckOperator(), deckSeat()); } });`);
    const where = `${model.id} ${model.columns}×${model.rows}, ${name}`, place = (b) => b.dataset.x + "," + b.dataset.y;
    const cells = () => g.grid.childNodes.slice(), at = new Set(open.keys.filter((k) => aim.includes(k.field)).map((k) => k.x + "," + k.y)), block = model.id === "tablette"; // Tablette : la visée est dans un bloc, qui reste
    const shown = () => g.keys.filter((x) => aim.includes(x.k.field)).length, all = cells();
    assert.equal(at.size, block ? 0 : 7, where); assert.equal(shown(), 7, where + " : sans données, montrées");
    assert.equal(g.step(seat("COMBAT"), 0), false, where + " : CANONS, rien à refaire");
    const zone = page.DeckCore.zonePlaces(open);
    const check = (now, visible, op = "") => {
      const next = cells(), own = new Map(((open.modes || {})[op] || []).map((k) => [k.x + "," + k.y, k])); // places que ce mode remplit de ses touches (MISSILE, sur Mobile)
      assert.equal(next.length, all.length, where);
      assert.equal(shown(), visible ? 7 : 0, where + ", " + now);
      next.forEach((b, i) => {
        assert.equal(place(b), place(all[i]), where + " : même place");
        if (own.has(place(b))) return assert.ok(!b.className.includes("empty") && bound.includes(b) && g.keys.some((x) => x.k === own.get(place(b))) && b.getAttribute("aria-label") === own.get(place(b)).label, `${where}, ${now} : touche du mode en ${place(b)}`);
        if (!at.has(place(b)) && zone.has(place(b))) return assert.equal(b.className.includes("empty"), true, `${where}, ${now} : place de la zone, vide hors de son mode`);
        if (!at.has(place(b))) return assert.equal(b, all[i], where + " : les autres touches ne sont pas refaites");
        assert.equal(b.className.includes("empty"), !visible);
        if (!visible) assert.ok(b.disabled && !bound.includes(b), where + " : un appui ne fait rien");
      });
    };
    touch.down = true;
    assert.equal(g.step(seat("FLIGHT"), 5000), false, where + " : touche tenue, elle reste sous le doigt");
    check("tenue", true);
    touch.down = false;
    g.step(seat("FLIGHT"), 5100); assert.equal(g.step(seat("FLIGHT"), 6200), true, where + " : doigt levé, elles s'effacent");
    check("vol", false);
    let now = 10000;
    for (const [op, role, visible] of [["MISSILE", "PILOT", false], ["COMBAT", "PILOT", true], ["COMBAT", "CREW", true], ["FLIGHT", "PILOT", false], ["TURRET", "PILOT", true], ["QUANTUM_NAVIGATION", "PILOT", false]]) {
      g.step(seat(op, role), now); g.step(seat(op, role), now + 1100); check(op + " " + role, visible, op);
      now += 10000;
    }
    g.step({ "actor.state.locomotion": "ON_FOOT" }, now); g.step({ "actor.state.locomotion": "ON_FOOT" }, now + 1100); check("à pied", true);
  }
});

test("BORD en tourelle habitée : la visée, TOURELLE 1 à 3, EXIT, AUTODESTR, SORTIE et ce qui se lit ; tout revient au siège suivant", () => {
  const seat = (operator_mode, crew_role) => ({ "actor.state.locomotion": "SEATED", "actor.state.crew_role": crew_role, "actor.state.operator_mode": operator_mode, "vehicle.type": "SPACESHIP" });
  const aim = Object.keys(page.DeckCore.ONLY_IN), id = (k) => k.game_action || k.button || k.field || k.kind, seen = {};
  for (const model of data.decks) for (const open of model.pages) {
    const touch = { down: false };
    const g = run(["dom.js"], { DeckCore: page.DeckCore, KEY_KINDS, keyNeeds, keyRunsOnClock, model, open, touch, rules: data.switch, app: { values: {}, state: { hasUnder: (n) => n === "actor" } } }, `
const held = { any: () => touch.down }, bindPress = () => {}, deck = { auto: false, manual: null, page: open.name, data: { switch: rules }, tracker: new DeckCore.Tracker(rules) };
const deckModel = () => model, deckOpenPage = () => { throw new Error("la page ne doit pas changer"); };
${deckSource.match(/^const deckOperator = .*\nconst deckSeat = .*$/m)[0]}
${["deckKey", "deckKeys", "deckResolved", "deckAutoSwitch"].map(jsFn).join("")}
const makeLogo = () => el("span", "dk-logo");
const made = deckKeys(model, open);
({ ...made, step(values, now) { app.values = values; deckAutoSwitch(now); return made.setMode(deckOperator(), deckSeat()); } });`);
    const where = model.id + ", " + open.name, keys = () => g.keys.map((x) => id(x.k)).sort(), places = () => g.grid.childNodes.map((b) => b.dataset.x + "," + b.dataset.y).join(" ");
    g.step(seat("COMBAT", "PILOT"), 0);
    const pilot = keys(), at = places();
    for (const b of g.grid.childNodes) if (b.dataset.kind === "switch-row") { const k = open.keys.find((x) => x.x === Number(b.dataset.x) && x.y === Number(b.dataset.y)), less = k.fields.length < k.w; assert.equal(b.className.includes("centered"), less, where); assert.equal(b.style["--slots"], less ? String(k.fields.length) : "", "moins d'interrupteurs que de cases : la rangée se centre"); }
    touch.down = true; g.step(seat("COMBAT", "GUNNER"), 5000); g.step(seat("COMBAT", "GUNNER"), 6100); assert.deepEqual(keys(), pilot, where + " : pas sous un doigt");
    touch.down = false; g.step(seat("COMBAT", "GUNNER"), 6200); g.step(seat("COMBAT", "GUNNER"), 7300);
    const guns = keys();
    assert.equal(places(), at, where + " : rien ne bouge");
    g.step(seat("TURRET", "GUNNER"), 10000); g.step(seat("TURRET", "GUNNER"), 11100); assert.deepEqual(keys(), guns, where + " : tourelle, comme CANONS");
    g.step(seat("FLIGHT", "GUNNER"), 13000); g.step(seat("FLIGHT", "GUNNER"), 14100);
    if (["Ship", "Settings"].includes(open.name)) {
      seen[where] = guns.filter((k) => !aim.includes(k)).join(" ");
      assert.deepEqual(guns.filter((k) => aim.includes(k)), pilot.filter((k) => aim.includes(k)), where + " : visée en mode CANONS");
      assert.deepEqual(keys(), guns.filter((k) => !aim.includes(k)), where + " : sans visée hors du mode CANONS");
    } else assert.deepEqual(guns, pilot, where + " : autre page, rien ne change");
    for (const role of ["CREW", "PILOT"]) { g.step(seat("COMBAT", role), 20000); g.step(seat("COMBAT", role), 21100); assert.deepEqual(keys(), pilot, where + ", " + role); }
  }
  assert.deepEqual(seen, { "tablette, Ship": "action-row mode-tabs v_emergency_exit v_self_destruct weapon-rack", "mobile, Ship": "folder operator-mode turret_exit v_emergency_exit v_enter_remote_turret_1 v_enter_remote_turret_2 v_enter_remote_turret_3 v_self_destruct", "mobile, Settings": "back" });
});

test("sans énergie : la rangée d'interrupteurs, PING, MODE et QUANTIQUE de PILOTE, et la rangée Mode OP, la liste des armes, AMARRAGE et HÉLER de BORD masquées, le reste et ÉNERGIE en place", () => {
  const HIDDEN = ["gear", "vtol", "transformation", "lights", "light_amp", "v_invoke_ping", "master-mode", "quantum-drive", "switch-row"].sort();
  const ROW = ["mode-tabs", "weapon-rack", "operator-mode", "v_target_hail", "v_toggle_docking_request", ...Object.keys(page.DeckCore.ONLY_IN)].sort();
  const id = (k) => k.game_action || k.field || k.kind;
  for (const model of data.decks) for (const open of model.pages) {
    const touch = { down: false }, app = { values: {}, state: null };
    const g = run(["dom.js"], { DeckCore: page.DeckCore, KEY_KINDS, keyNeeds, keyRunsOnClock, model, open, touch, app, presence }, `
const held = { any: () => touch.down }, bindPress = () => {}, deck = {}, readCtx = () => ({ values: app.values, present: presence(app.values) });
const deckOperator = () => null, deckSeat = () => null;
${["deckKey", "deckKeys", "deckNoPower"].map(jsFn).join("")}
const makeLogo = () => el("span", "dk-logo");
const made = deckKeys(model, open);
({ ...made, step(on, op) { app.values = on === null ? {} : { "vehicle.power.life_support": true, ...(on ? { "vehicle.power.powerplants": true } : {}) }; return made.setMode(op, "pilot", deckNoPower()); } });`);
    const where = model.id + ", " + open.name, keys = () => g.keys.map((x) => id(x.k)).sort(), places = () => g.grid.childNodes.map((b) => b.dataset.x + "," + b.dataset.y).join(" ");
    g.step(null, "COMBAT"); const all = keys(), at = places();
    assert.equal(g.step(true, "COMBAT"), false, where + " : énergie allumée, comme sans donnée");
    touch.down = true; assert.equal(g.step(false, "COMBAT"), false, where + " : pas sous un doigt"); touch.down = false;
    g.step(false, "COMBAT");
    assert.equal(places(), at, where + " : rien ne bouge");
    if (!["Flight", "Ship"].includes(open.name)) { assert.deepEqual(keys(), all, where + " : rien ne change"); continue; }
    const gone = open.name === "Ship" ? ROW : HIDDEN;
    const off = keys();
    assert.equal(all.filter((k) => !off.includes(k)).join(" "), gone.filter((k) => all.includes(k)).join(" "), where);
    assert.ok(open.name === "Ship" ? all.filter((k) => ROW.includes(k)).length === (model.id === "tablette" ? 11 : 10) : all.filter((k) => HIDDEN.includes(k)).length === (model.id === "tablette" ? 4 : 8) && g.keys.some((x) => x.k.tap === "v_flightready"), where + " : ÉNERGIE rallume");
    g.step(false, "MINING"); assert.deepEqual(keys(), off, where + " : pas de touche de minage sans énergie");
    g.step(true, "MINING"); if (open.name === "Flight") assert.deepEqual(keys(), all, where + " : le mode n'y change rien"); else assert.ok(keys().includes("v_mining_use_consumable1") && keys().includes(model.id === "tablette" ? "mode-tabs" : "operator-mode"), where + " : le minage revient avec l'énergie");
  }
});

test("SORTIE et PORTES : rouges sans MAINTENIR ; les touches protégées le gardent", () => {
  const made = run(["dom.js", "deck-svg.js"], { DeckCore: page.DeckCore, deck: { data }, app: { values: {}, hello: { buttons: { "sdk:v_emergency_exit": {}, "sdk:v_toggle_all_doors": {}, "sdk:v_eject": { protect: "hold" }, "sdk:v_toggle_all_doorlocks": { protect: "hold" }, "sdk:v_lights": {} } } } }, `
const sdkButton = (n) => (n ? "sdk:" + n : "");
${readFileSync(new URL("../../internal/web/static/deck-keys.js", import.meta.url), "utf8").match(/^const UNSIGNED = .*\nfunction keyDanger[\s\S]*?^}/m)[0]}
keyDanger;`);
  for (const [name, danger, sign, held] of [["v_emergency_exit", true, false, false], ["v_toggle_all_doors", true, false, false], ["v_eject", true, false, true], ["v_toggle_all_doorlocks", true, true, true], ["v_lights", false, false, false]])
    assert.deepEqual({ ...made(name) }, { danger, sign, held }, name);
  assert.equal(data.actions.v_emergency_exit.label, "SORTIE");
});

test("rangée Mode OP : seules ses touches changent, et pas sous un doigt", () => {
  for (const model of data.decks) {
    const block = model.id === "tablette"; // un seul bloc : rien de la grille n'est refait, sauf ses touches
    const flight = model.pages.find((p) => p.name === "Ship"), touch = { down: false }, bound = [];
    const seat = (operator_mode) => ({ "actor.state.locomotion": "SEATED", "actor.state.crew_role": "PILOT", "actor.state.operator_mode": operator_mode, "vehicle.type": "SPACESHIP" });
    const g = run(["dom.js"], { DeckCore: page.DeckCore, KEY_KINDS, keyNeeds, keyRunsOnClock, model, flight, touch, bound, rules: data.switch, app: { values: {}, state: { hasUnder: (n) => n === "actor" } } }, `
const held = { any: () => touch.down }, bindPress = (b, press, long) => bound.push(long), deck = { auto: false, manual: null, page: "Ship", data: { switch: rules }, tracker: new DeckCore.Tracker(rules) };
const deckModel = () => model, deckOpenPage = () => { throw new Error("auto coupé : la page ne doit pas changer"); };
${deckSource.match(/^const deckOperator = .*\nconst deckSeat = .*$/m)[0]}
${["deckKey", "deckKeys", "deckResolved", "deckAutoSwitch"].map(jsFn).join("")}
const makeLogo = () => el("span", "dk-logo");
const made = deckKeys(model, flight);
({ ...made, step(values, now) { app.values = values; deckAutoSwitch(now); return made.setMode(deckOperator(), deckSeat()); } });`);
    const place = (b) => b.dataset.x + "," + b.dataset.y;
    const cells = () => g.grid.childNodes.slice(), before = cells(), zone = page.DeckCore.zonePlaces(flight);
    const zero = g.keys.length;
    assert.equal(g.step(seat("FLIGHT"), 0), true, "mode vol : les touches de visée s'en vont");
    assert.equal(g.keys.length, zero - 7);
    before.splice(0, before.length, ...cells());
    const size = g.keys.length;
    assert.equal(g.step(seat("MINING"), 100), false, "délai d'une seconde");
    touch.down = true;
    assert.equal(g.step(seat("MINING"), 5000), false, "une touche est tenue : elle reste sous le doigt, son relâchement part au jeu");
    assert.deepEqual(cells(), before);
    touch.down = false;
    assert.equal(g.step(seat("MINING"), 5100), true, "doigt levé, changement automatique coupé : la zone suit quand même");
    const mining = cells();
    assert.equal(mining.length, before.length);
    for (const [i, b] of mining.entries()) {
      assert.equal(place(b), place(before[i]), "chaque touche à sa place");
      assert.equal(b === before[i], block || !flight.modes.MINING.some((k) => k.x + "," + k.y === place(b)), `${model.id} ${place(b)}`);
      assert.equal(b.dataset.zone, zone.has(place(b)) ? "MINING" : undefined);
      if (b !== before[i]) assert.equal(+b.dataset.y, 0, "une seule rangée est refaite");
    }
    assert.equal(g.keys.length, size + (model.id === "tablette" ? 6 : 7), "les anciennes touches ne sont plus redessinées");
    assert.ok(g.keys.some((x) => x.k.game_action === "v_mining_use_consumable1") && g.keys.some((x) => x.k.kind === (block ? "mode-tabs" : "operator-mode")), "MODE OP reste");
    assert.equal(g.step(seat("MINING"), 6000), false, "même mode : rien");
    // Sorti du siège : plus de mode connu, les touches de visée reviennent.
    g.step({ "actor.state.locomotion": "ON_FOOT" }, 7000);
    assert.equal(g.step({ "actor.state.locomotion": "ON_FOOT" }, 8100), true);
    assert.ok(g.keys.some((x) => x.k.field === "wpn_gimbal") && !g.keys.some((x) => x.k.game_action === "v_mining_use_consumable1"));
  }
});

// Valeurs du jeu qui notent chaque chemin lu.
const VALUES = {
  "game.state": "IN_GAME", "game.debug.fps": 60, "vehicle.name": "Aurora", "vehicle.manufacturer": "RSI", "vehicle.flight.instruments.speed": 120,
  "vehicle.quantum_travel.state": "TRAVELING", "vehicle.quantum_travel.eta_seconds": 12, "vehicle.master_mode.mode": "SCM",
  "vehicle.shields.faces": [1, 1, 1, 1], "vehicle.power.engines": true, "weapons.weapons": [{ ready_to_fire: true }], "weapons.countermeasures": [{ type: "DECOY", amount: 4 }],
  "actor.state.player_name": "x", "actor.state.location.hierarchy": [{ id: "a" }, { id: "b" }], "actor.state.operator_mode": "FLIGHT",
  "actor.state.tracked_contract.details.title": "Livraison", "actor.state.tracked_contract.details.ends_at_unix_ms": 1,
};
function reader(values = VALUES) {
  const state = new State(), read = new Set();
  state.replace({ ...values });
  const note = (o, k) => { if (typeof k === "string") read.add(k); return o[k]; };
  const rc = { values: new Proxy(state.values, { get: note, has: (o, k) => { read.add(k); return k in o; } }), present: state, optional: new Set() };
  return { rc, read };
}
const deckAll = page.DeckCore.pageKeys;
const allKeys = data.decks.flatMap((model) => model.pages.flatMap((page) => deckAll(page).map((k) => ({ k, ctx: { model, page } }))));
// Touches du bloc MODE OP : avec leur dessin à elles.
for (const { k: block, ctx } of allKeys.filter((x) => x.k.kind === "mode-tabs")) for (const k of deckAll(block)) allKeys.push({ k, ctx: { ...ctx, draw: "mode-key" } });
// Touche de page : plus aucune dans le deck.json livré (les onglets suffisent), mais permise dans un deck.json personnalisé.
allKeys.push({ k: { x: 0, y: 0, kind: "page", target: "Ship", also: ["Ship IFCS"], settings: { nav_arrow: true } }, ctx: { model: data.decks[0], page: data.decks[0].pages[0] } });
// Touche JEU et instrument de vol : de même (JEU est dans le bandeau du bas, ATMO a quitté BORD).
allKeys.push({ k: { x: 0, y: 0, kind: "status" }, ctx: { model: data.decks[0], page: data.decks[0].pages[0] } });
// Groupe d'émotes ouvert par sa propre touche : les pages livrées ont une barre d'onglets.
allKeys.push({ k: { x: 0, y: 0, kind: "group", target: "Signal" }, ctx: { model: data.decks[0], page: data.decks[0].pages.find((p) => p.name === "On Foot") } });
allKeys.push({ k: { x: 0, y: 0, kind: "flight-instrument", settings: { fi_metric: "density", fi_display: "graphic" } }, ctx: { model: data.decks[0], page: data.decks[0].pages[0] } });

test("touches de deck.json : aucun chemin lu sans être annoncé", () => {
  const kinds = new Set();
  for (const { k, ctx: c } of allKeys) {
    const make = KEY_KINDS[c.draw || k.kind];
    if (!make) continue;
    kinds.add(k.kind);
    const key = make(k, c), needs = keyNeeds(k);
    for (const values of [VALUES, {}]) {
      const { rc, read } = reader(values);
      key.update(rc);
      for (const p of read) assert.ok(needs.some((n) => under(p, n)), `${c.model.id}, ${c.page.name}, ${k.kind} ${k.field || ""} lit ${p} sans l'annoncer (${needs})`);
    }
  }
  assert.ok(kinds.size >= 12, `types de touches vus : ${[...kinds]}`);
});

test("une touche redessinée avec les mêmes valeurs n'écrit rien dans la page", () => {
  for (const { k, ctx: c } of allKeys) {
    const make = KEY_KINDS[c.draw || k.kind];
    if (!make) continue;
    const key = make(k, c), { rc } = reader();
    key.update(rc);
    const before = writes.n;
    key.update(rc);
    assert.equal(writes.n, before, `${c.model.id}, ${c.page.name}, ${k.kind} ${k.field || ""}`);
  }
});

test("touches qui avancent avec l'heure : liaison, contrat, courbe", () => {
  assert.equal(keyRunsOnClock({ kind: "status" }), true);
  assert.equal(keyRunsOnClock({ kind: "game" }), true);
  assert.equal(keyRunsOnClock({ kind: "mission" }), true);
  assert.equal(keyRunsOnClock({ kind: "keepalive" }), true, "temps qui reste");
  assert.equal(keyRunsOnClock({ kind: "gauge", settings: { visual: "graph" } }), true);
  assert.equal(keyRunsOnClock({ kind: "gauge", settings: { visual: "ring" } }), false);
  assert.equal(keyRunsOnClock({ kind: "gauge" }), false);
  assert.equal(keyRunsOnClock({ kind: "annunciator" }), false);
});

test("molettes : chaque onglet ne lit que les chemins annoncés, et s'écrit une fois", () => {
  let tabs = 0;
  for (const [dial, def] of Object.entries(DIALS)) for (const tab of Object.keys(def.tabs)) for (const values of [VALUES, {}]) {
    const key = `${dial}:${tab}`;
    dialTabs[key] = tab;
    const d = makeDial({ dial }, key, true), { rc, read } = reader(values);
    d.update(rc);
    for (const p of read) assert.ok(d.needs.some((n) => under(p, n)), `${key} lit ${p} sans l'annoncer`);
    const before = writes.n;
    d.update(rc);
    assert.equal(writes.n, before, `${key} : mêmes valeurs, rien à réécrire`);
    tabs++;
  }
  assert.ok(tabs >= 40, `${tabs} onglets dessinés`);
});

test("PING automatique : touche orange tant que le PC le dit, contour relancé à chaque envoi", () => {
  const { k, ctx } = allKeys.find((x) => x.k.long), r = KEY_KINDS[k.kind](k, ctx), key = new Node("button"), at = Date.now();
  key.append(r.svg);
  const show = (st) => { page.app.modes.autoping = st; r.update(); return [key.classList.contains("auto"), r.svg.getAttribute("data-beat") || ""]; };
  const sent = (s) => ({ on: true, last: new Date(at + s * 1000).toISOString(), next: new Date(at + s * 1000 + 3000).toISOString(), at: Date.now() });
  assert.deepEqual(show(undefined), [false, ""], "avant la première nouvelle du PC");
  assert.deepEqual(show({ on: true, last: "0001-01-01T00:00:00Z", next: "0001-01-01T00:00:00Z" }), [true, ""], "allumé, pas encore d'envoi : contour plein");
  assert.deepEqual(show(sent(0)), [true, "1"]);
  assert.equal(r.svg.style["--auto"], "3000ms", "écart entre les deux heures du PC");
  const before = writes.n;
  r.update();
  assert.equal(writes.n, before, "même envoi : rien n'est relancé");
  assert.deepEqual(show(sent(3)), [true, "2"]);
  assert.deepEqual(show({ ...sent(6), at: Date.now() - 1000 }), [true, "1"]);
  assert.match(r.svg.style["--auto-late"], /^-1[0-9]{3}ms$/, "page rouverte en cours de route : le contour reprend où il en est");
  assert.match(key.title, /appui long pour arrêter/);
  assert.equal(key.getAttribute("aria-pressed"), "true");
  assert.deepEqual(show({ on: false }), [false, ""]);
  delete page.app.modes.autoping;
});

test("VITESSE : appui long pour le limiteur, pastille LIM quand le jeu le dit allumé", () => {
  const { k, ctx } = allKeys.find((x) => x.k.hold && x.k.kind === "gauge"), r = KEY_KINDS[k.kind](k, ctx), key = new Node("button"), path = "vehicle.flight.settings.ifcs_speed_limiter";
  key.append(r.svg);
  assert.equal(r.press, null, "appui court : rien"); assert.equal(r.long().button, "sdk:v_ifcs_speed_limiter_toggle");
  assert.ok(keyNeeds(k).some((n) => under(path, n)), "redessinée quand le limiteur change");
  assert.equal(r.slide.button(1).button, "sdk:v_ifcs_speed_limiter_up"); assert.equal(r.slide.button(-1).button, "sdk:v_ifcs_speed_limiter_down");
  const show = (v) => { r.update(reader({ "vehicle.flight.instruments.speed": 120, ...v }).rc); return [r.svg.dataset.hold, r.svg.all("dk-value")[0].textContent]; };
  assert.deepEqual(show({ [path + ".enabled"]: true, [path + ".active"]: true }), ["on", "120"], "la vitesse reste lisible"); assert.match(key.title, /appui long pour couper/);
  assert.deepEqual(show({ [path + ".enabled"]: true }), ["off", "120"]);
  assert.deepEqual(show({ "vehicle.flight.settings.ifcs_core.enabled": true }), ["off", "120"], "omis par le jeu : coupé"); assert.match(key.title, /appui long pour allumer/);
});

test("bloc de vol (Tablette) : jauges à regarder, un centre qui règle le limiteur, jamais le boost", () => {
  const all = allKeys.filter((x) => x.k.kind === "flight-core");
  assert.deepEqual(all.map((x) => [x.ctx.model.id, x.ctx.page.name, x.k.w]), [["tablette", "Flight", 5]], "Mobile garde ses touches");
  const { k, ctx } = all[0], r = KEY_KINDS[k.kind](k, ctx), I = "vehicle.flight.instruments.", L = "vehicle.flight.settings.ifcs_speed_limiter";
  const [zone] = r.zones, svg = zone.node.childNodes[0], halves = r.svg.all("dk-half");
  assert.deepEqual([r.press, r.long, r.slide, zone.press], [undefined, undefined, undefined, undefined], "le cadre et les côtés ne se touchent pas");
  assert.deepEqual([zone.long().button, zone.slide.button(1).button, zone.slide.button(-1).button], ["sdk:v_ifcs_speed_limiter_toggle", "sdk:v_ifcs_speed_limiter_up", "sdk:v_ifcs_speed_limiter_down"]);
  assert.equal(k.button, undefined); assert.ok(!JSON.stringify(k).includes("boost"));
  const show = (v) => { r.update(reader(v).rc); return halves.map((h) => `${h.one("dk-label").textContent} ${h.one("dk-value").textContent} ${h.dataset.level || "-"}`); };
  const full = { "vehicle.shields.level": 1, "vehicle.health": 0.97, [I + "speed"]: 1148, [I + "boost.reserves"]: 0.9, [I + "hydrogen_fuel"]: 0.4, [I + "quantum_fuel"]: 0.15, [L + ".enabled"]: true, [L + ".active"]: true };
  assert.deepEqual(show(full), ["BOUCLIER 100% -", "COQUE 97% -", "VITESSE 1148 -", "BOOST 90% -", "CARB H2 40% warning", "CARB QT 15% danger"]);
  assert.equal(svg.dataset.hold, "on", "pastille LIM");
  const boost = r.svg.one("dk-core-boost"), before = writes.n;
  r.update(reader(full).rc); assert.equal(writes.n, before, "mêmes valeurs, rien à réécrire");
  assert.equal(show({ ...full, [I + "boost.engaged"]: true, [I + "boost.output"]: 0.5, [I + "boost.critical"]: true })[3], "BOOST 50% -", "engagé : la sortie");
  assert.ok(boost.classList.contains("pulse"), "critique : la ligne BOOST clignote"); assert.ok(!svg.classList.contains("pulse"), "pas la vitesse");
  const none = show({}); assert.ok(none.every((t) => !/ \d/.test(t)), "sans données : " + none);
});

test("bloc de vol : seul son centre est relié aux gestes, sans appui court", () => {
  const bound = [], { k, ctx } = allKeys.find((x) => x.k.kind === "flight-core");
  const { cell } = run(["dom.js"], { KEY_KINDS, keyNeeds, keyRunsOnClock, k, ctx, bound }, `
const bindPress = (b, ...rest) => bound.push([b, ...rest]);
${jsFn("deckKey")}
({ cell: deckKey(k, 0, 0, ctx) });`);
  assert.equal(bound.length, 1, "une seule zone, VITESSE et la ligne BOOST ensemble");
  const [node, press, long, slide] = bound[0];
  assert.ok(node.classList.contains("dk-core-touch")); assert.notEqual(node, cell.b); assert.equal(node.all("dk-core-boost").length, 1);
  assert.equal(press, null, "un appui court ne fait rien"); assert.match(long().button, /limiter_toggle$/); assert.match(slide.button(1).button, /limiter_up$/);
  assert.ok(cell.b.classList.contains("passive")); assert.equal(cell.b.tagName, "div");
});

test("bloc MODE OP (Tablette) : l'onglet allumé suit le jeu, les touches du mode dessous, le nom d'un mode sans onglet", () => {
  const all = allKeys.filter((x) => x.k.kind === "mode-tabs");
  assert.deepEqual(all.map((x) => [x.ctx.model.id, x.ctx.page.name, x.k.w, x.k.h]), [["tablette", "Ship", 8, undefined]], "Mobile garde ses touches");
  const { k, ctx } = all[0], r = KEY_KINDS[k.kind](k, ctx), make = (key, draw) => { const live = KEY_KINDS[draw](key, ctx), b = new Node("button"); b.append(live.svg); return { b, k: key, live: { r: live, k: key } }; };
  assert.equal(r.zones.length, 7); assert.equal(r.press, undefined, "le cadre ne se touche pas");
  const lit = () => r.zones.filter((z) => z.node.getAttribute("aria-pressed") === "true").map((z) => z.mode);
  const show = (op, seat = "pilot") => { const changed = r.setMode(op, seat, false, make); r.update(reader(op ? { "actor.state.operator_mode": op } : {}).rc); return changed; };
  const row = r.svg.one("dk-modes-keys"), names = () => row.all("dk-name").map((n) => n.textContent);
  show("MINING");
  assert.deepEqual(lit(), ["MINING"]); assert.equal(names().length, 6); assert.equal(r.keys().length, 6); assert.equal(row.dataset.zone, "MINING");
  const kept = row.childNodes.slice(); assert.equal(show("MINING"), false, "même mode : rien n'est refait"); assert.deepEqual(row.childNodes, kept);
  for (const op of ["COMBAT", "TURRET"]) { show("FLIGHT"); show(op); assert.deepEqual(lit(), ["COMBAT"], op + " : onglet CANONS"); assert.equal(names().length, 7); assert.ok(names().includes("GIMBAL")); }
  show("SALVAGE"); assert.deepEqual(lit(), ["SALVAGE"]); assert.equal(names().length, 4); assert.deepEqual(row.all("dk-cm-name").map((n) => n.textContent), ["GAUCHE", "MODULE", "DROITE", "MODULE"]);
  assert.deepEqual(row.childNodes.map((b) => b.style["grid-column"]).map(Number), [1, 3, 4, 5, 6, 8], "une tête à chaque bout, une place vide à côté");
  show("SCANNING"); assert.match(names().join(" "), /^v_scanning\S* FOCUS$/); assert.equal(row.one("dk-sub").textContent, "SLIDE");
  show("MISSILE"); assert.deepEqual(lit(), ["MISSILE"]); assert.deepEqual(names(), ["MOINS", "PLUS", "RAZ", "TYPE SUIV", "LEURRE", "BRUIT"]);
  assert.deepEqual(row.childNodes.map((b) => b.style["grid-column"]).map(Number), [1, 2, 3, 4, 7, 8], "les contre-mesures à droite, deux places vides avant");
  show("REFUEL"); assert.deepEqual(lit(), ["REFUEL"]); assert.equal(row.childNodes.length, 0, "aucune touche : la place reste vide, dans le cadre");
  show("INACTIVE"); assert.deepEqual(lit(), []); assert.equal(row.textContent, "OFF");
  for (const op of ["FLIGHT", "QUANTUM_NAVIGATION"]) { show(op); assert.deepEqual(lit(), ["FLIGHT"], op + " : onglet NAV"); assert.equal(row.childNodes.length, 0, "NAV est vide"); assert.equal(row.textContent, ""); }
  show("INCONNU"); assert.deepEqual(lit(), []); assert.equal(row.textContent, "");
  show(null); assert.deepEqual(lit(), []); assert.equal(names().length, 7, "mode inconnu : la visée, comme avant");
  // Un onglet envoie sa commande, jamais celle du mode en cours ; il ne s'allume pas au toucher.
  show("FLIGHT");
  const tap = (mode) => r.zones.find((z) => z.mode === mode).press();
  assert.equal(tap("FLIGHT"), null); assert.equal(tap("MINING").button, "sdk:v_set_mining_mode"); assert.deepEqual(lit(), ["FLIGHT"]);
  show("TURRET"); assert.equal(tap("COMBAT"), null, "déjà en tourelle : CANONS ne fait rien");
  // Mobile : MODE OP dit CANONS dans les deux modes.
  const own = allKeys.find((x) => x.k.kind === "operator-mode"), op = KEY_KINDS["operator-mode"](own.k, own.ctx);
  for (const mode of ["COMBAT", "TURRET"]) { op.update(reader({ "actor.state.operator_mode": mode }).rc); assert.equal(op.svg.one("dk-value").textContent, "CANONS", mode); }
});

test("bloc Circuit (Tablette) : gestes d'ÉNERGIE, une zone par système, point plein ou creux, sans données", () => {
  const all = allKeys.filter((x) => x.k.kind === "power-circuit");
  assert.deepEqual(all.map((x) => [x.ctx.model.id, x.ctx.page.name, x.k.w]), [["tablette", "Ship", 4]]);
  const { k, ctx } = all[0], r = KEY_KINDS[k.kind](k, ctx), [main, ...systems] = r.zones;
  assert.equal(main.press().button, "sdk:v_flightready"); assert.equal(main.long().button, "sdk:v_power_toggle");
  assert.deepEqual(systems.map((z) => z.press().button), ["sdk:v_power_toggle_weapons", "sdk:v_power_toggle_thrusters", "sdk:v_power_toggle_shields"]);
  assert.ok(systems.every((z) => !z.long)); assert.ok(!main.slide);
  assert.deepEqual(systems.map((z) => z.slide.levels.up), ["weapons_up", "engines_up", "shields_up"]);
  const P = "vehicle.power.", show = (v) => { r.update(reader(v).rc); return [r.svg.dataset.power, main.node.one("dk-state").textContent, ...systems.map((z) => (z.node.dataset.lit ? "plein" : "creux") + " " + z.node.dataset.state + z.node.one("dk-energy").textContent.replace(/^(\?|OFF)$/, ""))]; };
  const on = { [P + "powerplants"]: true, [P + "shield_generators"]: true, [P + "engines"]: true, [P + "weapons"]: true };
  assert.deepEqual(show(on), ["on", "ON", "plein on", "plein on", "plein on"]);
  assert.match(systems[2].node.getAttribute("aria-label"), /: ON, niveau inconnu/);
  assert.deepEqual(show({ ...on, [P + "shield_generators"]: false }), ["on", "ON", "plein on", "plein on", "creux off"]);
  assert.match(systems[2].node.getAttribute("aria-label"), /: OFF$/); assert.equal(systems[2].node.getAttribute("aria-pressed"), "false");
  assert.deepEqual(show({ ...on, [P + "powerplants"]: false }), ["off", "OFF", "creux on", "creux on", "creux on"], "sans énergie, tout s'éteint");
  assert.deepEqual(show({}), ["off", "---", "creux unknown---", "creux unknown---", "creux unknown---"]);
  const before = writes.n; r.update(reader({}).rc); assert.equal(writes.n, before, "mêmes valeurs, rien à réécrire");
});

test("bloc Circuit, dessin haut : niveau estimé, inconnu, coupé ; on ne glisse que sur un système allumé", () => {
  const { k, ctx } = allKeys.find((x) => x.k.kind === "power-circuit"), r = KEY_KINDS[k.kind](k, ctx), [, ...systems] = r.zones, P = "vehicle.power.";
  const on = { [P + "powerplants"]: true, [P + "shield_generators"]: true, [P + "engines"]: true, [P + "weapons"]: true, "vehicle.class_name": "DRAK_Cutlass" };
  const see = (v) => { r.update(reader(v).rc); return systems.map((z) => [z.node.one("dk-energy").textContent, z.node.one("dk-level-bars").all("lit").length, z.node.one("dk-level-bars").dataset.unknown, z.slide.can()].join(" ")); };
  assert.deepEqual(see(on), ["? 0 1 true", "? 0 1 true", "? 0 1 true"]); assert.match(systems[0].node.getAttribute("aria-label"), /ON, niveau inconnu, glisser/);
  // Les mêmes boutons, sous un autre nom de bascule.
  levels.add([{ toggle: "power_weapons", up: "weapons_up", down: "weapons_down", max: "weapons_max", min: "weapons_min" }], "power_reset");
  for (const b of ["weapons_min", "weapons_up", "weapons_up", "weapons_up", "engines_max", "engines_down", "shields_up"]) levels.press(b);
  assert.deepEqual(see(on), ["≈ 4 4  true", "MAX−1 7  true", "? +1 0 1 true"]); assert.equal(levels.read("power_weapons", true).text, "≈ 4");
  assert.match(systems[0].node.getAttribute("aria-label"), /niveau estimé 4/);
  assert.deepEqual(see({ ...on, [P + "weapons"]: false }), ["OFF 0  false", "MAX−1 7  true", "? +1 0 1 true"]);
  assert.deepEqual(see({ ...on, [P + "powerplants"]: false }), Array(3).fill("OFF 0  false"), "sans énergie : tout est coupé");
  assert.deepEqual(see({}), Array(3).fill("--- 0  false"));
  levels.press("power_reset"); assert.deepEqual(see(on), Array(3).fill("? 0 1 true"));
  levels.press("weapons_max"); assert.equal(see({ ...on, "vehicle.class_name": "AEGS_Gladius" })[0], "? 0 1 true", "autre vaisseau : oublié"); assert.ok(keyNeeds(k).includes("vehicle.class_name"));
  assert.ok(systems.every((z) => z.node.one("dk-level-bars").childNodes.length === page.LevelsCore.SEGMENTS));
});

test("bloc Circuit sur une rangée (deck.json personnalisé) : sans segments, le glissé reste", () => {
  const { k, ctx } = allKeys.find((x) => x.k.kind === "power-circuit"), r = KEY_KINDS[k.kind]({ ...k, h: 1 }, ctx), [, ...systems] = r.zones;
  r.update(reader({}).rc);
  assert.ok(systems.every((z) => !z.node.all("dk-level-bars").length && z.slide && z.node.one("dk-sub").textContent === "---"));
});

test("rangée (Tablette) : huit interrupteurs à bascule, une zone chacun, sa propre action, position et mot d'après le jeu", () => {
  const all = allKeys.filter((x) => x.k.kind === "switch-row");
  assert.deepEqual(all.map((x) => [x.ctx.model.id, x.ctx.page.name, x.k.w]), [["tablette", "Flight", 5], ["tablette", "Ship", 3], ["tablette", "Ship", 9]]);
  const { k, ctx } = all[2], r = KEY_KINDS[k.kind](k, ctx), F = data.fields, S = "vehicle.flight.settings.";
  assert.equal(r.zones.length, 8); assert.ok(!r.press && !r.long, "le bloc lui-même ne fait rien");
  assert.deepEqual(r.zones.map((z) => z.press().button), k.fields.map((f) => "sdk:" + F[f].toggle)); assert.equal(new Set(r.zones.map((z) => z.press().button)).size, 8);
  assert.ok(r.zones.every((z) => !z.long && !z.slide));
  const see = (z) => [z.node.one("dk-bascule").dataset.state, z.node.one("dk-state").textContent, z.node.getAttribute("aria-pressed")];
  r.update(reader({}).rc); assert.deepEqual(r.zones.map(see), k.fields.map(() => ["unknown", "- - -", "false"]));
  assert.deepEqual(r.zones.map((z) => z.node.one("dk-wide-name").textContent), k.fields.map((f) => F[f].label));
  const at = (f) => r.zones[k.fields.indexOf(f)];
  r.update(reader({ [S + "ifcs_core.enabled"]: true, [S + "ifcs_core.active"]: true }).rc);
  assert.deepEqual(see(at("ifcs_core")), ["on", "ON", "true"]); assert.match(at("ifcs_core").node.getAttribute("aria-label"), /: ON$/);
  assert.deepEqual(see(at("ifcs_stability")), ["off", "OFF", "false"], "omis par le jeu : coupé");
  r.update(reader({ [S + "ifcs_core.enabled"]: true, [S + "ifcs_core.active"]: false }).rc);
  assert.deepEqual(see(at("ifcs_core")), ["off", "OFF", "false"]);
  for (const f of k.fields) assert.ok([F[f].path, ...(F[f].paths || [])].filter(Boolean).every((path) => keyNeeds(k).some((n) => under(path, n))), f + " : redessinée quand sa valeur change");
  const before = writes.n; r.update(reader({ [S + "ifcs_core.enabled"]: true, [S + "ifcs_core.active"]: false }).rc); assert.equal(writes.n, before, "mêmes valeurs, rien à réécrire");
});

test("bloc des trois interrupteurs : HUD AVANCÉ y lit son état ailleurs, comme RAVITAIL dans un deck.json personnalisé, DÉCOUPLÉ et RÉGUL le leur", () => {
  const { k, ctx } = allKeys.find((x) => x.k.kind === "switch-row" && x.ctx.page.name === "Ship"), r = KEY_KINDS[k.kind](k, ctx), H = "vehicle.flight.settings.advanced_hud_enabled_scm";
  assert.deepEqual(r.zones.map((z) => z.press().button), ["sdk:v_ifcs_vector_decoupling_toggle", "sdk:v_flight_advanced_hud_toggle", "sdk:v_ifcs_throttle_swap_mode"]);
  const show = (v) => { r.update(reader(v).rc); return r.zones.map((z) => z.node.one("dk-bascule").dataset.state + " " + z.node.one("dk-state").textContent); };
  assert.deepEqual(show({}), Array(3).fill("unknown - - -"));
  assert.equal(show({ "vehicle.master_mode.current": "SCM", [H]: false })[1], "off OFF");
  const own = { ...k, fields: ["v_set_refuel_mode"] }, custom = KEY_KINDS[k.kind](own, ctx), op = "actor.state.operator_mode", [zone] = custom.zones;
  for (const [mode, want] of [["REFUEL", "on ON"], ["FLIGHT", "off OFF"]]) { custom.update(reader({ [op]: mode }).rc); assert.equal(zone.node.one("dk-bascule").dataset.state + " " + zone.node.one("dk-state").textContent, want); }
  assert.equal(zone.press().button, "sdk:v_set_refuel_mode"); assert.ok(keyNeeds(own).some((n) => under(op, n)), op);
  for (const path of ["vehicle.master_mode.current", H]) assert.ok(keyNeeds(k).some((n) => under(path, n)), path);
  assert.ok(r.zones.every((z) => z.node.all("dk-icon").length === 1), "l'icône de chacun sur son interrupteur");
});

test("rangée de PILOTE : TRAIN, VTOL, TRANSFO, FEUX et AMPL LUM ; TRANSFO sort ou rentre d'après son état, et s'inverse quand le jeu ne le dit pas", () => {
  const { k, ctx } = allKeys.find((x) => x.k.kind === "switch-row" && x.ctx.page.name === "Flight"), r = KEY_KINDS[k.kind](k, ctx), S = "vehicle.flight.state.", names = r.zones.map((z) => z.node.one("dk-wide-name").textContent);
  assert.deepEqual(names, ["TRAIN", "VTOL", "TRANSFO", "FEUX", "AMPL LUM"]);
  const [gear, , shape] = r.zones, see = (z) => [z.node.one("dk-bascule").dataset.state, z.node.one("dk-state").textContent];
  for (const [state, want, word, way] of [["RETRACTED", "off", "OFF", "deploy"], ["DEPLOYED", "on", "ON", "retract"], ["DEPLOYING", "deploying", "ON", "retract"], ["RETRACTING", "retracting", "OFF", "deploy"], ["UNSPECIFIED", "unknown", "- - -", "cycle"], [undefined, "unknown", "- - -", "cycle"]]) {
    const moving = want.endsWith("ing");
    r.update(reader(state ? { [S + "gear"]: state, [S + "transformation"]: state } : {}).rc);
    assert.deepEqual([see(gear), see(shape)], [[want, word], [want, word]]);
    assert.equal(shape.press().button, "sdk:v_transform_" + way, state); assert.equal(gear.press().button, "sdk:v_toggle_landing_system");
    assert.equal(gear.node.all("dk-brand").length, moving ? 2 : 1); assert.equal(gear.node.all("dk-lit").length, moving ? 1 : 0, "en mouvement : le voyant clignote");
  }
  r.update(reader({ [S + "gear"]: "DEPLOYING" }).rc); assert.match(gear.node.getAttribute("aria-label"), /: passe sur ON$/);
});

test("interrupteur d'une marque : son image, l'icône et le mot à leur place, refait dans un autre thème et seulement si l'état change", () => {
  const { BasculeCore } = page, SkinCore = require("../../internal/web/static/skin-core.js"), theme = { shown: "rsi" }, loaded = [];
  class Image { set src(v) { loaded.push(v); } }
  const { bascule } = run(["dom.js", "deck-svg.js", "deck-keys.js"], { ...page, SkinCore, theme, Image }, "({ bascule });");
  const svg = new Node("svg"), set = bascule(svg, "/x.svg", 39, 1.5, 0.67), g = svg.one("dk-bascule");
  assert.equal(g.getAttribute("transform"), "translate(5.5 1.5) scale(0.67)");
  const near = (n, want) => assert.ok(Math.abs(Number(n) - want) < 0.06, n + " / " + want);
  for (const [skin, maker] of [["anvil", "ANVL"], ["tumbril", "TMBL"], ["drctouch", "DRC"]]) {
    theme.shown = skin; loaded.length = 0; g.redraw();
    assert.deepEqual(loaded, [...BasculeCore.images(maker), ...BasculeCore.caps(maker)], "images chargées avant le premier appui");
    for (const [state, text] of [["on", "ON"], ["off", "OFF"], ["deploying", "ON"], ["retracting", "OFF"], ["unknown", "- - -"]]) {
      set(state, text);
      const layers = BasculeCore.layers(maker, state), shown = g.all("dk-brand");
      assert.equal(g.dataset.state, state); assert.equal(shown.length, layers.length);
      layers.forEach(({ image, lit, icon, word }, i) => {
        const node = shown[i], ink = node.one("dk-icon").lastChild, t = node.one("dk-bascule-word"), size = Number(t.getAttribute("font-size"));
        assert.equal(node.childNodes[0].getAttribute("href"), image); assert.equal(node.classList.contains("dk-lit"), lit); assert.equal(t.textContent, text);
        near(t.getAttribute("x"), word.x); near(t.getAttribute("y"), word.y + size * 0.35); assert.ok(size <= word.size + 0.06, "jamais plus grand que prévu"); assert.equal(t.style.fontWeight, String(word.weight));
        near(ink.getAttribute("x"), icon.x - icon.size / 2); near(ink.getAttribute("width"), icon.size); assert.equal(ink.style.fill, icon.ink);
        assert.equal(ink.getAttribute("opacity"), icon.opacity < 1 ? "0.42" : null);
      });
    }
  }
  const before = writes.n; set("unknown", "- - -"); assert.ok(writes.n - before <= 1, "même état : rien n'est redessiné"); assert.equal(loaded.length, BasculeCore.images("DRC").length + BasculeCore.caps("DRC").length);
});

test("mode MISSILES : chaque touche envoie son bouton d'actions.json ; RESTE sous LEURRE et BRUIT, un tiret sans donnée, rouge à zéro", () => {
  const all = allKeys.filter((x) => x.k.kind === "trigger" && x.k.button && x.k.button !== "turret_exit"), drawn = all.filter((x) => x.ctx.model.id === "mobile" || x.ctx.draw), P = "weapons.countermeasures";
  assert.deepEqual(drawn.map((x) => x.ctx.model.id + " " + x.k.button), ["mobile", "tablette"].flatMap((m) => ["missile_minus", "missile_plus", "missile_reset", "missile_type", "decoy", "noise"].map((b) => m + " " + b)));
  for (const { k, ctx } of drawn) {
    const r = KEY_KINDS[ctx.draw || k.kind](k, ctx), where = ctx.model.id + " " + k.button, sub = () => r.svg.all("dk-sub").map((t) => t.textContent).join("|");
    const show = (list) => { r.update(reader(list ? { [P]: list } : {}).rc); return [sub(), r.svg.dataset.left || r.svg.getAttribute("data-left") || ""].join(" / "); };
    assert.equal(r.press().button, k.button, where); assert.ok(!r.long && !r.slide && !r.danger, where + " : un simple appui");
    assert.equal(r.svg.one("dk-name").textContent, k.label, where); assert.equal(r.svg.all("dk-glyph").length, 0, where + " : son icône, pas un rond");
    if (!k.left) { assert.deepEqual([...keyNeeds(k)], [], where); assert.equal(show([{ type: "DECOY", amount: 24 }]), " / ", where + " : aucun nombre de missiles"); continue; }
    const type = k.left.toUpperCase();
    assert.deepEqual([...keyNeeds(k)], [P], where);
    assert.equal(show(null), "RESTE — / ", where); assert.equal(show([{ type, amount: 24 }]), "RESTE 24 / ", where);
    assert.equal(show([{ type, amount: 0 }]), "RESTE 0 / none", where + " : à zéro, la plaque rouge"); assert.equal(show([{ type, amount: 3 }]), "RESTE 3 / ", where);
    const before = writes.n; r.update(reader({ [P]: [{ type, amount: 3 }] }).rc); assert.equal(writes.n, before, where + " : mêmes valeurs, rien à réécrire");
  }
});

test("CASQUE : normale, à maintenir une fois porté, un appui pour le mettre, plus d'appui court pendant qu'il est demandé ; un appui long force toujours", () => {
  const all = allKeys.filter((x) => x.k.game_action === "toggleEquipHelmet"); assert.deepEqual(all.map((x) => x.ctx.model.id), ["tablette", "mobile"]);
  for (const { k, ctx } of all) {
    const r = KEY_KINDS[k.kind](k, ctx), key = new Node("button"), rc = reader({}).rc; key.append(r.svg);
    const at = (state) => { casque.reset(); casque.state = state; r.update(rc); return [r.svg.one("dk-sub").textContent, ["danger", "unsigned", "open"].filter((c) => key.classList.contains(c)).join(" "), r.svg.all("dk-sign").length, r.svg.one("dk-name").getAttribute("y")].join(" / "); };
    const sent = (f) => { const b = f(); return b && b.button; };
    toasts.length = 0;
    assert.equal(at(""), "LONG : FORCE /  / 0 / 49"); assert.equal(sent(r.press), "sdk:toggleEquipHelmet"); assert.equal(sent(r.long), "helmet_force"); assert.equal(casque.state, "", "air respirable : rien à attendre");
    assert.equal(at("porte"), "MAINTENIR / danger unsigned / 1 / 49"); assert.equal(sent(r.press), null, "un appui court ne l'enlève pas"); assert.equal(toasts.length, 1); assert.match(toasts[0], /maintiens CASQUE/); assert.equal(sent(r.long), "helmet_force");
    at("absent"); assert.equal(sent(r.long), "helmet_force"); assert.equal(casque.state, "demande", "forcé : demandé aussi");
    assert.equal(at("absent"), "LONG : FORCE / open / 0 / 49"); assert.equal(sent(r.press), "sdk:toggleEquipHelmet"); assert.equal(casque.state, "demande");
    r.update(rc); assert.equal(r.svg.one("dk-sub").textContent, "DEMANDÉ"); assert.equal(key.className.trim(), "");
    assert.equal(sent(r.press), null, "un second appui court l'enlèverait"); assert.equal(sent(r.long), "helmet_force"); assert.equal(casque.state, "demande");
    assert.equal(r.svg.all("dk-long-ring").length, 1, "contour de l'appui long");
    const before = writes.n; r.update(rc); assert.equal(writes.n, before, "même état : rien à réécrire");
  }
  casque.reset();
});

test("contre-mesures (Tablette) : LEURRES et BRUIT, deux touches qui envoient leur bouton d'actions.json, un tiret sans donnée", () => {
  const all = allKeys.filter((x) => x.k.kind === "countermeasures"); assert.deepEqual(all.map((x) => [x.ctx.model.id, x.ctx.page.name]), [["tablette", "Flight"]]);
  const r = KEY_KINDS.countermeasures(all[0].k, all[0].ctx), show = (v) => { r.update(reader(v).rc); return r.svg.all("dk-left").map((t) => t.textContent).join(" "); };
  assert.ok(!r.press && !r.long, "le cadre ne fait rien"); assert.deepEqual([...r.zones].map((z) => z.press().button), ["decoy", "noise"]); assert.ok(r.zones.every((z) => !z.long && !z.slide));
  assert.deepEqual(r.svg.all("dk-cm-key"), [...r.zones].map((z) => z.node)); assert.deepEqual(r.svg.all("dk-cm-name").map((t) => t.textContent), ["LEURRES", "BRUIT"]);
  assert.deepEqual([...keyNeeds(all[0].k)], ["weapons.countermeasures"]);
  assert.equal(show({}), "— —"); assert.equal(show({ "weapons.countermeasures": [{ type: "DECOY", amount: 24 }, { type: "NOISE", amount: 0 }] }), "24 0");
  assert.deepEqual(r.svg.all("dk-svg").map((s) => s.getAttribute("data-left")), ["", "none"], "plus de bruit : plaque rouge");
  assert.deepEqual([...r.zones].map((z) => z.node.getAttribute("aria-label")), ["Leurres : reste 24", "Bruit : reste 0"]);
  const before = writes.n; r.update(reader({ "weapons.countermeasures": [{ type: "DECOY", amount: 24 }, { type: "NOISE", amount: 0 }] }).rc); assert.equal(writes.n, before, "mêmes valeurs : rien à réécrire");
  const { deckKey } = run(["dom.js"], { KEY_KINDS, keyNeeds, keyRunsOnClock, bound: [] }, `const bindPress = (b, press) => bound.push(press().button);\n${jsFn("deckKey")}({ deckKey: (...a) => { const made = deckKey(...a); return { tag: made.b.tagName, bound }; } });`);
  const made = deckKey(all[0].k, 0, 0, all[0].ctx); assert.equal(made.tag, "div", "un bloc, pas un bouton autour de deux boutons"); assert.deepEqual([...made.bound], ["decoy", "noise"]);
});

test("têtes de récupération (mode RÉCUP) : GAUCHE et DROITE avec leur voyant, MODULE dessous, d'après les appuis que le jeu a reçus", () => {
  const all = allKeys.filter((x) => x.k.kind === "salvage-head"), ship = "vehicle.class_name";
  assert.deepEqual(all.filter((x) => x.ctx.draw || x.ctx.model.id === "mobile").map((x) => [x.ctx.model.id, x.ctx.page.name, x.k.head]), [["mobile", "Ship", "left"], ["mobile", "Ship", "right"], ["tablette", "Ship", "left"], ["tablette", "Ship", "right"]]);
  const pair = all.filter((x) => x.ctx.draw).map((x) => KEY_KINDS[x.ctx.draw](x.k, x.ctx)), [left, right] = pair;
  const show = (name = "DRAK_Vulture") => { for (const r of pair) r.update(reader(name ? { [ship]: name } : {}).rc); return pair.map((r) => r.zones[0].svg.dataset.state || r.zones[0].svg.getAttribute("data-state")).join(" "); };
  const sent = (r, i = 0) => { const p = r.zones[i].press(); return p && p.button; };
  for (const r of pair) {
    assert.ok(!r.press && !r.long && !r.cap, "le cadre ne fait rien"); assert.ok(r.zones.every((z) => !z.long && !z.slide));
    assert.deepEqual(r.svg.all("dk-cm-key"), [...r.zones].map((z) => z.node)); assert.equal(r.svg.all("dk-lamp-box").length, 1, "un voyant, sur la tête seule");
  }
  assert.deepEqual([...keyNeeds(all[0].k)], [ship]);
  assert.deepEqual([sent(left, 1), sent(right, 1)], ["sdk:v_salvage_cycle_modifiers_left", "sdk:v_salvage_cycle_modifiers_right"]);
  countLevel("salv_all"); assert.equal(show(), "on on", "au départ, les deux");
  const press = (r) => { const b = sent(r); if (b) countLevel(b); return b; };
  assert.equal(sent(left), "sdk:v_salvage_focus_right"); assert.equal(show(), "on on", "refusé ou pas encore reçu : rien ne change");
  const before = drawn.n; press(left); assert.equal(drawn.n, before + 1, "reçu : la page est redessinée"); assert.equal(show(), "off on");
  assert.deepEqual(pair.map((r) => r.zones[0].node.getAttribute("aria-label")), ["Tête gauche : coupée", "Tête droite : active"]); assert.deepEqual(pair.map((r) => r.zones[0].node.getAttribute("aria-pressed")), ["false", "true"]);
  assert.equal(press(right), null, "la seule active : sa touche ne fait rien"); assert.equal(show(), "off on");
  assert.equal(press(left), "sdk:v_salvage_focus_all_heads"); assert.equal(show(), "on on");
  countLevel("sdk:v_salvage_focus_fracture"); assert.equal(show(), "off off"); assert.deepEqual([sent(left), sent(right)], ["sdk:v_salvage_focus_left", "sdk:v_salvage_focus_right"]);
  press(right); assert.equal(show(), "off on"); assert.equal(show(null), "off on", "vaisseau inconnu un instant"); assert.equal(show("AEGS_Reclaimer"), "on on", "autre vaisseau : les deux");
  assert.equal(heads.lit("left"), true); const quiet = drawn.n; countLevel("sdk:v_salvage_cycle_modifiers_left"); assert.equal(drawn.n, quiet, "un modificateur ne change pas les têtes");
  const { deckKey } = run(["dom.js"], { KEY_KINDS, keyNeeds, keyRunsOnClock }, `const bindPress = () => {};\n${jsFn("deckKey")}({ deckKey });`);
  for (const x of all.filter((x) => x.ctx.draw || x.ctx.model.id === "mobile")) assert.equal(deckKey(x.k, 0, 0, x.ctx).b.tagName, "div", "un bloc, pas un bouton autour de deux boutons");
});

test("têtes de récupération : les quatre noms à la même taille dans chaque thème, entiers, le voyant sous le nom et dans la touche", () => {
  const SkinCore = require("../../internal/web/static/skin-core.js"), { LOOKS } = SkinCore, theme = { shown: "" };
  const { KEY_KINDS: kinds, redraw } = run(["dom.js", "deck-svg.js", "deck-keys.js"], { ...page, SkinCore, theme }, "const sdkButton = (n) => 'sdk:' + n;\n({ KEY_KINDS, redraw: (n) => drawText(n, deckLook()) });");
  const pair = ["left", "right"].map((head) => kinds["salvage-head"]({ kind: "salvage-head", head, game_action: "x" })), names = pair.flatMap((r) => r.svg.all("dk-cm-name")), lamps = pair.flatMap((r) => r.svg.all("dk-lamp-box")), num = (n, a) => Number(n.getAttribute(a));
  for (const skin of ["", ...Object.keys(LOOKS)]) {
    theme.shown = skin; for (const n of names) redraw(n);
    const look = LOOKS[skin], where = skin || "sans thème", size = num(names[0], "font-size");
    assert.deepEqual(names.map((n) => n.textContent), ["GAUCHE", "MODULE", "DROITE", "MODULE"], where + " : noms entiers");
    for (const n of names) { assert.equal(num(n, "font-size"), size, where + " : même taille"); assert.equal(num(n, "x"), 36, where + " : centré"); }
    assert.ok(6 * size * (look ? look.char + look.ls : 0.62) <= 72 - 2 * ((look && look.pad) || 9.5) + 0.1, where + " : entre les bords de la touche");
    for (const [i, lamp] of lamps.entries()) { const y = num(names[2 * i], "y"); assert.ok(num(lamp, "y") > y + 1 && num(lamp, "y") + num(lamp, "height") < 34.2 - 6 && y - 0.75 * size > 5, where + " : voyant sous le nom, dans la touche"); }
  }
});

test("contre-mesures : LEURRES et BRUIT à la même taille dans chaque thème, jamais coupés, et trois chiffres tiennent dans la touche", () => {
  const SkinCore = require("../../internal/web/static/skin-core.js"), { LOOKS } = SkinCore, theme = { shown: "" };
  const { KEY_KINDS: kinds, redraw } = run(["dom.js", "deck-svg.js", "deck-keys.js"], { ...page, SkinCore, theme }, "({ KEY_KINDS, redraw: (n) => drawText(n, deckLook()) });");
  const r = kinds.countermeasures(), names = r.svg.all("dk-cm-name"), lefts = r.svg.all("dk-left"), plates = r.svg.all("dk-left-plate"), num = (n, a) => Number(n.getAttribute(a));
  for (const amount of [24, 128, 0]) {
    r.update(reader({ "weapons.countermeasures": [{ type: "DECOY", amount }, { type: "NOISE", amount }] }).rc);
    for (const skin of ["", ...Object.keys(LOOKS)]) { // le thème change sous les touches déjà dessinées
      theme.shown = skin; for (const n of [...names, ...lefts]) redraw(n);
      const look = LOOKS[skin], pad = (look && look.pad) || 9.5, where = (skin || "sans thème") + ", " + amount, width = (n) => [...n.textContent].length * num(n, "font-size") * (look ? look.char + look.ls : 0.62);
      assert.deepEqual(names.map((n) => n.textContent), ["LEURRES", "BRUIT"], where + " : noms entiers"); assert.deepEqual(lefts.map((n) => n.textContent), [String(amount), String(amount)], where + " : nombre entier");
      assert.equal(num(names[0], "font-size"), num(names[1], "font-size"), where + " : même taille");
      names.forEach((n, i) => {
        assert.equal(num(n, "x"), pad, where); assert.equal(num(lefts[i], "x"), 72 - pad, where + " : mêmes marges des deux côtés");
        assert.ok(num(lefts[i], "x") - width(lefts[i]) - num(n, "x") - width(n) >= 2, where + " : le nombre n'est pas collé au nom"); assert.ok(num(plates[i], "x") > num(n, "x") + width(n), where + " : la plaque rouge non plus");
      });
    }
  }
});

test("écran des boucliers (Tablette) : un arc et un « + » par face, ↻, niveaux du jeu ; une ou deux faces, ou rien", () => {
  const all = allKeys.filter((x) => x.k.kind === "shield-screen"); assert.deepEqual(all.map((x) => [x.ctx.model.id, x.ctx.page.name, x.k.w, x.k.h]), [["tablette", "Flight", 4, 3]]);
  const { k, ctx } = all[0], r = KEY_KINDS[k.kind](k, ctx), F = "vehicle.shields.faces", L = "vehicle.shields.level", box = r.svg;
  assert.ok(!r.press && !r.long, "le cadre ne fait rien"); assert.deepEqual([...r.zones].map((z) => z.press().button), ["shield_front", "shield_back", "shield_left", "shield_right", "shield_reset"]);
  assert.ok(r.zones.every((z) => !z.long && !z.slide && z.node.getAttribute("aria-label")));
  const show = (v) => { r.update(reader(v).rc); return [box.getAttribute("data-faces"), ...box.all("dk-shields-value").map((t) => t.textContent)].join(" "); };
  assert.equal(show({ [F]: [1, 0.62, 0.2, 0], [L]: 0.455 }), "4 MAX 62% 20% 0% 46%", "avant, arrière, gauche, droite, total");
  assert.deepEqual(box.all("dk-shields-face").map((g) => g.getAttribute("data-level")), ["", "warning", "danger", "danger"]);
  assert.match(r.zones[1].node.getAttribute("aria-label"), /arrière : 62%/);
  assert.equal(show({ [F]: [0.5, 0.4], [L]: 0.45 }), "2 50% 40% — — 45%"); assert.equal(show({ [F]: [1], [L]: 1 }), "1 100% 100% 100% 100% 100%", "un seul bouclier"); assert.equal(show({ [F]: [1, 1], [L]: 1 }), "2 MAX MAX — — 100%", "le total reste en pourcentage");
  assert.equal(show({ [F]: [0.8] }), "1 80% 80% 80% 80% 80%"); assert.equal(show({}), "0 — — — — —");
  assert.deepEqual(box.all("dk-shields-name").map((t) => t.textContent), ["AVANT", "ARRIÈRE", "GAUCHE", "DROITE", "TOTAL"]);
  r.update(reader({ "vehicle.class_name": "ANVL_Arrow", "vehicle.name": "Arrow" }).rc); assert.equal(tops.at(-1)[0], "ANVL_ArrowArrow", "le vaisseau piloté");
  assert.equal(box.getAttribute("data-aboard"), "1"); r.update(reader({}).rc); assert.equal(box.getAttribute("data-aboard"), "0", "à pied : l'hologramme et son titre, seuls (style.css)"); assert.equal(box.one("dk-shields-off").textContent, "HORS VAISSEAU");
  r.update(reader({ [F]: [0.5] }).rc); assert.equal(box.getAttribute("data-aboard"), "1", "des boucliers sans nom de vaisseau : à bord");
  const holo = holos.at(-1), top = tops.at(-1); assert.deepEqual([holo.maker, holo.mode], ["DRC", "plan"], "à bord sans modèle : le chasseur vu de dessus");
  r.update(reader({ "vehicle.class_name": "RSI_Zeus" }).rc); top.changed(true); assert.equal(holo.mode, "", "le modèle est là"); top.changed(false); assert.equal(holo.mode, "plan");
  r.update(reader({}).rc); assert.equal(holo.mode, "hors", "à pied : l'hologramme");
  assert.equal(r.svg.one("dk-shields-svg").getAttribute("viewBox"), "0 0 466 359", "quatre cases");
});

test("bloc des tourelles : quatre touches dans un cadre, chacune sa tourelle, puis EXIT", () => {
  const all = allKeys.filter((x) => x.k.kind === "action-row");
  assert.deepEqual(all.map((x) => [x.ctx.model.id, x.ctx.page.name, x.k.w]), [["tablette", "Ship", 4]]);
  const { k, ctx } = all[0], r = KEY_KINDS[k.kind](k, ctx);
  assert.deepEqual(r.zones.map((z) => z.press().button), [...[1, 2, 3].map((n) => "sdk:v_enter_remote_turret_" + n), "turret_exit"]);
  assert.deepEqual(r.zones.map((z) => !!z.long), [false, false, false, true], "un appui long sur EXIT seulement");
  assert.ok(!r.press && !r.long, "le cadre ne se touche pas"); assert.ok(r.zones.every((z) => z.node.all("dk-icon").length === 1 && z.node.getAttribute("aria-label")));
});

test("EXIT : un appui court envoie turret_exit, un appui long la même action que SORTIE ; gardée en tourelle habitée et sans énergie", () => {
  const key = allKeys.filter((x) => x.k.button === "turret_exit"), row = allKeys.find((x) => x.k.kind === "action-row"), zone = KEY_KINDS["action-row"](row.k, row.ctx).zones[3];
  assert.deepEqual(key.map((x) => [x.ctx.model.id, x.ctx.page.name, x.k.x, x.k.y]), [["mobile", "Ship", 2, 1]], "sur Tablette, dans le cadre");
  const alone = KEY_KINDS.trigger(key[0].k, key[0].ctx); assert.ok(!alone.danger && !alone.slide);
  for (const [where, r, svg, title] of [["mobile", alone, alone.svg, alone.title], ["tablette", zone, zone.node, zone.node.title]]) {
    assert.equal(r.press().button, "turret_exit", where); assert.equal(r.long().button, "sdk:v_emergency_exit", where);
    assert.equal(svg.one("dk-name").textContent, "EXIT", where); assert.equal(svg.one("dk-sub").textContent, "LONG : FORCE", where);
    assert.equal(svg.all("dk-long-ring").length, 1, where + " : contour de l'appui long"); assert.equal(svg.all("dk-glyph").length, 0, where + " : son icône, pas un rond");
    assert.equal(title, "EXIT (appui long : v_emergency_exit)", where);
  }
  for (const { k, ctx } of [key[0], row]) for (const op of ["TURRET", "COMBAT", "FLIGHT", ""]) for (const seat of ["gunner", "pilot"]) for (const off of [false, true]) assert.equal(page.DeckCore.keyShown(k, op, seat, ctx.page, off), true, [ctx.model.id, op, seat, off].join(", "));
});

test("liste des armes (Tablette) : lignes par modèle, armes coupées, aucune, rien reçu ; seule la ligne qui change est refaite", () => {
  const { k, ctx } = allKeys.find((x) => x.k.kind === "weapon-rack"), r = KEY_KINDS[k.kind](k, ctx), cell = new Node("div");
  cell.append(r.svg);
  const guns = (n, name, ready) => Array.from({ length: n }, (_, i) => ({ name: `${name}_${i + 1}`, contained_in_preset: true, ...(i < ready ? { ready_to_fire: true } : {}) }));
  const show = (list, more = {}) => r.update(reader({ "weapons.preset_name": "Groupe 1", "vehicle.power.life_support": true, "vehicle.power.weapons": true, ...(list ? { "weapons.weapons": list } : {}), ...more }).rc);
  const lines = () => r.svg.all("dk-rack-line").filter((n) => !n.hidden), text = () => lines().map((n) => n.textContent), dim = () => lines().map((n) => n.classList.contains("dim"));
  assert.ok(!r.press && !r.long && !r.slide && !r.zones, "à lire seulement");
  show([...guns(3, "KLWE_LaserRepeater_S3", 2), ...guns(1, "BEHR_LaserCannon_S2", 0)]);
  assert.deepEqual(text(), ["×3RÉPÉTEUR LASER S3KLWE", "×1CANON LASER S2BEHR"]); assert.deepEqual(dim(), [false, true]);
  assert.equal(r.svg.one("dk-rack-head").textContent, "ARMESGroupe 12 / 4 PRÊTES"); assert.equal(lines()[0].all("lit").length, 2);
  const kept = lines().map((n) => n.childNodes[0]);
  show([...guns(3, "KLWE_LaserRepeater_S3", 3), ...guns(1, "BEHR_LaserCannon_S2", 0)]);
  assert.notEqual(lines()[0].childNodes[0], kept[0]); assert.equal(lines()[1].childNodes[0], kept[1], "l'autre ligne reste");
  show(guns(12, "KLWE_LaserRepeater_S3", 5)); assert.deepEqual(text(), ["×12RÉPÉTEUR LASER S3KLWE5 / 12"]);
  show(Array.from({ length: 9 }, (_, i) => guns(1, `BEHR_LaserCannon_S${i + 1}`, 1)[0]));
  assert.equal(text().length, 8); assert.equal(text()[7], "+2 modèles"); assert.equal(r.svg.one("dk-rack-list").dataset.columns, 2);
  r.update(reader({ "weapons.weapons": guns(2, "BEHR_LaserCannon_S2", 2), "vehicle.power.life_support": true }).rc);
  assert.deepEqual(dim(), [true], "armes sans énergie"); assert.equal(r.svg.one("dk-rack-count").textContent, "0 / 2 PRÊTES");
  show(null); assert.equal(r.svg.dataset.state, "none"); assert.equal(text().length, 0); assert.ok(!cell.classList.contains("absent"));
  r.update(reader({}).rc); assert.ok(cell.classList.contains("absent"), "rien reçu sur les armes : pas de cadre");
  show(guns(1, "BEHR_LaserCannon_S2", 1)); assert.ok(!cell.classList.contains("absent"));
});

test("BOOST : tenu avec le doigt, à lire seulement sans bouton", () => {
  for (const { k, ctx } of allKeys.filter((x) => x.k.kind === "boost")) assert.equal(KEY_KINDS.boost(k, ctx).press().button, "boost");
  assert.equal(KEY_KINDS.boost({ kind: "boost" }, {}).press, undefined);
});

test("ÉNERGIE : appui court prêt au vol, appui long énergie, dont le voyant dit l'état", () => {
  const all = allKeys.filter((x) => x.k.tap && x.k.kind === "state-toggle");
  assert.equal(all.length, 2, "PILOTE sur chaque modèle ; sur BORD (Tablette), dans le bloc Circuit");
  for (const { k, ctx } of all) {
    const r = KEY_KINDS[k.kind](k, ctx), key = new Node("button");
    key.append(r.svg);
    assert.ok(r.svg.textContent.includes("ÉNERGIE"), "nom de la touche");
    r.update(reader({}).rc);
    const icons = []; (function find(n) { if (n.tagName === "image") icons.push(n.getAttribute("href")); n.childNodes.forEach(find); })(r.svg);
    assert.deepEqual(icons.filter((h) => !h.startsWith("/interrupteurs/")), ["/sc-icons/7-power/v_power_toggle__icon_common_power_status.svg"], "le symbole d'alimentation, seul");
    const show = (on) => { r.update(reader({ "vehicle.power.powerplants": on, "vehicle.power.gravity_generators": false }).rc); return r.svg.one("dk-state").textContent; };
    for (const [on, want] of [[true, "ON"], [false, "OFF"]]) {
      assert.equal(show(on), want);
      assert.equal(r.press().button, "sdk:v_flightready"); assert.equal(r.long().button, "sdk:v_power_toggle");
    }
    assert.match(key.title, /Énergie du vaisseau : coupé, appui long pour allumer/);
  }
});

test("grande touche en photo : ce qui se presse sans interrupteur ; ce qui se lit, les blocs et les interrupteurs à bascule gardent leur dessin", () => {
  const always = ["trigger", "group", "folder", "back"];
  for (const { k, ctx } of [...allKeys, { k: { kind: "back" }, ctx: allKeys[0].ctx }]) {
    const r = KEY_KINDS[ctx.draw || k.kind](k, ctx), rocker = !!k.settings && k.settings.toggle_style === "bascule";
    const cap = (!!ctx.draw && k.kind !== "salvage-head") || always.includes(k.kind) || (k.kind === "state-toggle" && !rocker), where = ctx.model.id + ", " + ctx.page.name + " : " + (k.game_action || k.field || k.target || k.kind);
    assert.equal(!!r.cap, cap, where);
    if (!cap) continue;
    // Une marge autour du dessin, et tout ce qui est écrit reste sur le dessus de la touche.
    assert.equal(r.svg.getAttribute("viewBox"), ctx.draw ? "-5 -5 88 82" : "-5 -5 82 82", where);
    for (const t of [...r.svg.all("dk-name"), ...r.svg.all("dk-sub")]) if (t.fit) assert.ok(t.fit[2] <= 60, where + " : " + t.textContent);
    assert.equal(r.svg.all("dk-name").length, 1, where + " : un nom, à la couleur de la touche"); assert.equal(r.svg.all("dk-label").length, 0, where);
  }
  // deckKey pose la classe que lit themes.css, les tourelles la leur ; ÉNERGIE du bloc Circuit reste dans son cadre, sans photo.
  const { deckKey } = run(["dom.js"], { KEY_KINDS, keyNeeds, keyRunsOnClock }, `const bindPress = () => {};\n${jsFn("deckKey")}({ deckKey });`);
  const first = (kind) => allKeys.find((x) => x.k.kind === kind), made = (kind) => { const { k, ctx } = first(kind); return deckKey(k, 0, 0, ctx).b; };
  for (const kind of ["trigger", "group", "folder"]) assert.match(made(kind).className, /\bcap\b/, kind);
  for (const kind of ["gauge", "action-row", "power-circuit", "switch-row", "mode-tabs"]) assert.doesNotMatch(made(kind).className, /\bcap\b/, kind);
  const zones = (kind) => { const { k, ctx } = first(kind); return KEY_KINDS[kind](k, ctx).svg.all("dk-key").map((b) => b.className); };
  assert.deepEqual(zones("action-row"), ["dk-key cap", "dk-key cap", "dk-key cap", "dk-key cap"]); assert.deepEqual(zones("power-circuit"), ["dk-key"]);
});

test("ATC : appui court ATC, appui long ATC CARGO, écrit sur la touche, même sans énergie", () => {
  const all = allKeys.filter((x) => x.k.long_action && x.k.button !== "turret_exit");
  assert.deepEqual(all.map((x) => x.ctx.model.id + " " + x.ctx.page.name), ["tablette Flight", "mobile Flight", "mobile Settings"], "plus sur À PIED");
  for (const { k, ctx } of all) {
    const r = KEY_KINDS[k.kind](k, ctx);
    assert.equal(r.press().button, "sdk:v_atc_request"); assert.equal(r.long().button, "sdk:v_atc_loading_area_request");
    assert.match(r.svg.one("dk-name").textContent, /^v_atc_/, "nom de l'action"); assert.equal(r.svg.one("dk-sub").textContent, "LONG : CARGO");
    assert.equal(r.svg.all("dk-long-ring").length, 1, "contour de l'appui long");
    assert.equal(r.title, "v_atc_request (appui long : v_atc_loading_area_request)");
    assert.equal(page.DeckCore.keyShown(k, "COMBAT", "pilot", { name: "Flight" }, true), true, "énergie coupée");
  }
});

test("FOCUS : glisser vers le haut ou le bas, « SLIDE » écrit en bas, un appui ne fait rien", () => {
  const all = allKeys.filter((x) => x.k.slide && x.k.kind === "trigger" && !x.ctx.draw);
  assert.equal(all.length, 2, "mode scan, sur chaque modèle");
  for (const { k, ctx } of all) {
    const r = KEY_KINDS[k.kind](k, ctx);
    assert.equal(r.press, null); assert.equal(r.long, undefined);
    assert.equal(r.slide.button(1).button, "sdk:v_inc_scan_focus_level"); assert.equal(r.slide.button(-1).button, "sdk:v_dec_scan_focus_level");
    assert.equal(r.svg.one("dk-name").textContent, "FOCUS"); assert.equal(r.svg.one("dk-sub").textContent, "SLIDE");
  }
});

test("ÉJECTION, SORTIE, PORTS, PORTES, AUTODESTR et LARGUER : hachures sans panneau ⚠ ; une autre action protégée le garde", () => {
  const names = ["v_eject", "v_emergency_exit", "v_toggle_all_portlocks", "v_toggle_all_doors", "v_self_destruct", "v_jettison_volatile_cargo"], seen = new Set();
  page.app.hello.buttons = Object.fromEntries(["v_eject", "v_toggle_all_portlocks", "v_self_destruct", "v_jettison_volatile_cargo", "v_power_set_off"].map((n) => ["sdk:" + n, { protect: "hold" }]));
  for (const { k, ctx } of allKeys.filter((x) => ["trigger", "state-toggle"].includes(x.k.kind))) {
    const name = k.game_action || (data.fields[k.field] || {}).toggle, r = KEY_KINDS[k.kind](k, ctx), signs = r.svg.all("dk-sign").length;
    if (names.includes(name)) { seen.add(name); assert.deepEqual([r.danger, r.sign, signs], [true, false, 0], name); }
    else assert.equal(signs, 0, name);
  }
  assert.equal(seen.size, names.length);
  const other = KEY_KINDS.trigger({ kind: "trigger", game_action: "v_power_set_off" }, {});
  assert.deepEqual([other.danger, other.sign, other.svg.all("dk-sign").length], [true, true, 1], "touche ajoutée dans deck.json");
  page.app.hello.buttons = {};
});

test("TRAIN : ON sorti, OFF rentré, DÉPLOIE et RENTRE pendant le mouvement", () => {
  const all = allKeys.filter((x) => x.k.field === "gear");
  assert.ok(all.length >= 1, "Mobile ; sur Tablette, il est dans la rangée");
  for (const { k, ctx } of all) {
    const r = KEY_KINDS[k.kind](k, ctx);
    for (const [gear, want] of [["DEPLOYED", "ON"], ["RETRACTED", "OFF"], ["DEPLOYING", "DÉPLOIE"], ["RETRACTING", "RENTRE"], ["UNSPECIFIED", "---"]]) {
      r.update(reader({ "vehicle.flight.state.gear": gear }).rc);
      assert.equal(r.svg.one("dk-state").textContent, want, gear);
    }
  }
});

test("interrupteurs à bascule (Tablette) : la position et le mot disent l'état, les gestes ne changent pas", () => {
  const isB = (x) => x.k.settings && x.k.settings.toggle_style === "bascule", all = allKeys.filter(isB), id = (k) => k.field || k.game_action;
  assert.ok(all.every((x) => x.ctx.model.id === "tablette"), "Mobile garde ses touches");
  assert.deepEqual(["Flight", "Ship"].map((p) => all.filter((x) => x.ctx.page.name === p).map((x) => id(x.k)).sort().join(" ")), [
    "pwr_all", ""], "les autres sont en rangées");
  for (const { k, ctx } of all) {
    const r = KEY_KINDS[k.kind](k, ctx), plain = KEY_KINDS[k.kind]({ ...k, settings: {} }, ctx);
    r.update(reader({}).rc); plain.update(reader({}).rc);
    assert.equal(r.svg.all("dk-bascule").length, 1, id(k)); assert.equal(r.svg.one("dk-bascule").dataset.state, "unknown"); assert.equal(r.svg.one("dk-state").textContent, "- - -");
    assert.equal(k.w, 2); assert.equal(r.svg.getAttribute("viewBox"), "0 0 152.6 72", "deux cases : le nom à gauche, l'interrupteur à droite");
    assert.equal(r.svg.all("dk-icon").length, 1, id(k) + " : icône sur l'interrupteur"); assert.equal(r.svg.all("dk-lamp-box").length, 0);
    assert.deepEqual(r.press(), plain.press(), id(k) + " : même action"); assert.deepEqual(r.long && r.long(), plain.long && plain.long(), id(k) + " : même appui long");
    assert.equal(plain.svg.all("dk-bascule").length, 0);
  }
  const pick = (name) => { const { ctx } = all[0], k = { kind: "state-toggle", field: name, settings: { toggle_style: "bascule" } }, r = KEY_KINDS[k.kind](k, ctx); return (v) => { r.update(reader(v).rc); const b = r.svg.one("dk-bascule"); return [b.dataset.state, b.one("dk-state").textContent]; }; };
  const gear = pick("gear"), on = gear({ "vehicle.flight.state.gear": "DEPLOYED" }), off = gear({ "vehicle.flight.state.gear": "RETRACTED" });
  assert.deepEqual([on, off], [["on", "ON"], ["off", "OFF"]]);
  assert.deepEqual(pick("gear")({ "vehicle.flight.state.gear": "DEPLOYING" }), ["deploying", "ON"], "le mot de la position demandée");
});

test("PORTES : appui court pour ouvrir ou fermer, appui long pour verrouiller ou déverrouiller", () => {
  const all = allKeys.filter((x) => x.k.field === "doors_open");
  assert.equal(all.length, 2, "PILOTE sur Tablette, BORD sur Mobile");
  for (const { k, ctx } of all) {
    const r = KEY_KINDS[k.kind](k, ctx), key = new Node("button"), D = "vehicle.doors.";
    key.append(r.svg);
    assert.ok(keyNeeds(k).some((n) => under(D + "lock_state", n)), "redessinée quand le verrouillage change");
    const show = (open_state, lock_state) => { r.update(reader({ [D + "open_state"]: open_state, [D + "lock_state"]: lock_state }).rc); return [r.svg.dataset.state, r.svg.dataset.hold]; };
    for (const [open, lock, want, word] of [["CLOSED", "LOCKED", ["off", "on"], "FERMÉ"], ["OPENED", "UNLOCKED", ["on", "off"], "OUVERT"]]) {
      assert.deepEqual(show(open, lock), want);
      assert.equal(r.svg.one("dk-state").textContent, word);
      assert.equal(r.press().button, "sdk:v_toggle_all_doors");
      assert.equal(r.long().button, "sdk:v_toggle_all_doorlocks", "dans les deux sens");
      assert.equal(r.svg.one("dk-sub").textContent, "LONG : VERROU", "ce que fait l'appui long, écrit sous l'état");
    }
  }
});

test("groupes d'émotes d'À PIED : ouverts sous les touches, un à la fois, l'onglet du groupe ouvert allumé", () => {
  for (const base of data.decks) for (const portrait of base.fold ? [false, true] : [false]) {
    const model = page.DeckCore.fold(base, portrait), open = model.pages.find((p) => p.name === "On Foot"), columns = page.DeckCore.pageGrid(model, open).columns, where = `${model.id}, ${columns} colonnes`;
    const g = run(["dom.js"], { DeckCore: page.DeckCore, KEY_KINDS, keyNeeds, keyRunsOnClock, model, open, deck: deckState }, `
const bindPress = () => {}, deckOperator = () => null, deckSeat = () => null, makeLogo = () => el("span", "dk-logo");
${["deckKey", "deckKeys"].map(jsFn).join("")}
deckKeys(model, open);`);
    const cells = () => g.grid.childNodes.slice(), emotes = () => cells().filter((b) => b.dataset.group), lit = () => { for (const x of g.keys) x.r.update(reader({}).rc); return g.grid.all("dk-group-tab").filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.title); };
    const closed = cells(), size = closed.length, bar = closed.find((b) => b.dataset.kind === "group-tabs");
    assert.deepEqual(bar.all("dk-group-tab").map((b) => b.textContent), ["SIGNES", "JOIE", "HOSTILE", "HUMEUR"], where + " : le nom à côté de l'icône");
    assert.ok(bar.all("dk-group-tab").every((b) => b.one("dk-icon")) && bar.classList.contains("passive") && bar.getAttribute("role") === "group", where);
    assert.deepEqual([emotes().length, lit().length], [0, 0], where + " : fermé d'abord");
    const show = (name) => { deckState.group = name; return g.setMode(null, null); };
    for (const { name, label, keys } of open.groups) {
      assert.equal(show(name), true, where);
      assert.equal(emotes().length, keys.length, `${where}, ${name}`);
      assert.ok(emotes().every((b) => b.dataset.group === name && b.dataset.kind === "trigger"));
      assert.deepEqual(lit(), ["Émotes : " + label]);
      assert.equal(show(name), false, "déjà ouvert : rien à refaire");
      const places = cells().map((b) => b.dataset.x + "," + b.dataset.y);
      assert.equal(new Set(places).size, places.length, where + " : une touche par place");
      if (model.id === "tablette") assert.equal(places.length, size, "la grille ne change pas de taille");
      for (const b of closed) if (b.dataset.kind) assert.ok(cells().includes(b), where + " : les touches de la page restent en place");
    }
    assert.equal(show(""), true);
    assert.deepEqual([cells().length, emotes().length, lit().length], [size, 0, 0], where + " : refermé, comme avant");
    assert.equal(show("Inconnu"), false, "groupe gardé d'une autre page : rien");
  }
  deckState.group = "";
  const { k, ctx } = allKeys.find((x) => x.k.kind === "group"), r = KEY_KINDS.group(k, ctx), key = new Node("button");
  key.append(r.svg); r.update();
  const arrow = () => r.svg.one("dk-arrow").getAttribute("d"), down = arrow();
  assert.equal(key.getAttribute("aria-expanded"), "false"); assert.equal(r.svg.one("dk-name").textContent, "SIGNES");
  asked.length = 0; r.press().local(); assert.deepEqual(asked, ["Signal"], "l'appui ouvre le groupe, rien ne part au jeu");
  deckState.group = "Signal"; r.update();
  assert.notEqual(arrow(), down, "flèche vers le haut"); assert.equal(key.getAttribute("aria-expanded"), "true");
  deckState.group = "";
});

test("onglets des émotes : l'appui ne part pas au jeu ; Tablette garde toujours un groupe ouvert", () => {
  const all = allKeys.filter((x) => x.k.kind === "group-tabs");
  assert.deepEqual(all.map((x) => [x.ctx.model.id, x.ctx.page.name, x.k.w, x.k.h, !!x.k.always_open]), [["tablette", "On Foot", 9, undefined, true], ["mobile", "On Foot", 3, 2, false]]);
  for (const { k, ctx } of all) {
    const r = KEY_KINDS[k.kind](k, ctx);
    assert.ok(!r.press && !r.long, "le cadre ne fait rien"); assert.deepEqual([...keyNeeds(k)], []);
    asked.length = 0;
    for (const z of r.zones) { const did = z.press(); assert.equal(did.button, undefined); did.local(); }
    assert.deepEqual(asked, ["Signal", "Happy", "Hostile", "Mood"]);
  }
});

test("bandeau d'état (À PIED, Tablette) : douze mesures, sans décimale nulle, chacune son niveau", () => {
  const all = allKeys.filter((x) => x.k.kind === "vitals-strip"); assert.deepEqual(all.map((x) => [x.ctx.model.id, x.ctx.page.name, x.k.w]), [["tablette", "On Foot", 8]]);
  const { k, ctx } = all[0], r = KEY_KINDS[k.kind](k, ctx), V = "actor.vitals.", E = "actor.environment.", cells = r.svg.all("dk-vital");
  const gauge = (name, v, max = 100) => ({ [V + name + ".current"]: v, [V + name + ".max"]: max });
  const show = (v) => { r.update(reader(v).rc); return Object.fromEntries(cells.map((c) => [c.one("dk-label").textContent, [c.one("dk-value").textContent, c.dataset.level]])); };
  const well = { ...gauge("hunger", 72), ...gauge("thirst", 64.5), ...gauge("health", 100), ...gauge("oxygen", 1, 1), ...gauge("body_temperature", 37), [V + "heart_rate"]: 72, [V + "gravity"]: 1, [V + "pressure"]: 1, [E + "breathable_atmosphere"]: true, [E + "external_temperature"]: 21 };
  assert.deepEqual(show(well), { FAIM: ["72", ""], SOIF: ["64.5", ""], "SANTÉ": ["100", ""], POULS: ["72", ""], "OXYGÈNE": ["100%", ""], "T° CORPS": ["37", ""], INTOX: ["SOBRE", ""],
    RESPIR: ["AIR OK", ""], "TEMP EXT": ["21 °C", ""], PRESSION: ["1013 hPa", ""], GRAV: ["1", ""], RAD: ["0", ""] }, "les valeurs nulles, omises par le jeu, valent 0");
  // Chaque mesure à son seuil : la case change, pas les autres.
  const at = show({ ...well, ...gauge("hunger", 35), ...gauge("thirst", 10), ...gauge("health", 25), ...gauge("oxygen", 0.8, 1), [V + "intoxication_level"]: 3, [E + "breathable_atmosphere"]: undefined, [V + "heart_rate"]: 190 });
  assert.deepEqual([at.FAIM[1], at.SOIF[1], at["SANTÉ"][1], at["OXYGÈNE"][1], at.INTOX[1], at.RESPIR.join(), at.POULS[1], at.PRESSION[1]], ["warning", "critical", "danger", "warning", "danger", "DANGER,danger", "", ""]);
  assert.ok(cells.every((c) => c.childNodes[0].className === "dk-vital-tint"), "le fond de la case, sous le texte");
  // Rien reçu : des tirets, sans alerte.
  assert.ok(Object.values(show({})).every(([v, level]) => v === "—" && level === ""));
  assert.equal(r.press, null); assert.match(r.title, /^Faim, Soif, Santé, .*Radiations ambiantes$/);
  // Le tracé suit le pouls ; sans pouls, une ligne plate.
  const line = () => r.svg.one("dk-vital-trace").getAttribute("d"), beats = (bpm) => { show({ ...well, [V + "heart_rate"]: bpm }); return line().split(" 53.0").length - 1; };
  assert.deepEqual([undefined, 60, 120].map(beats), [0, 2, 4]); beats(undefined); assert.equal(line(), "M86 61L148 61");
});

test("groupe touché : le même se referme, un autre le remplace, et le téléphone défile jusqu'à lui", () => {
  const p = run(["dom.js"], {}, `
const seen = [], frames = [], deck = { group: "" }, held = { endAll: () => seen.push("relâche") }, render = () => seen.push("dessine " + deck.group), requestAnimationFrame = (f) => frames.push(f);
document.querySelectorAll = () => [{ scrollIntoView: () => seen.push("première") }, { scrollIntoView: () => seen.push("dernière en vue") }];
${jsFn("deckToggleGroup")}
({ seen, touch(name, stay) { seen.length = 0; deckToggleGroup(name, stay); for (const f of frames.splice(0)) f(); return deck.group; } });`);
  assert.equal(p.touch("Signal"), "Signal"); assert.equal(p.seen.join(), "relâche,dessine Signal,dernière en vue");
  assert.equal(p.touch("Mood"), "Mood");
  assert.equal(p.touch("Mood"), ""); assert.equal(p.seen.join(), "relâche,dessine ", "refermé : rien à montrer");
  assert.equal(p.touch("Mood", true), "Mood"); assert.equal(p.touch("Mood", true), "Mood", "Tablette : l'onglet ouvert reste ouvert"); assert.deepEqual([...p.seen], [], "et aucun doigt n'est coupé");
  assert.equal(p.touch("Happy", true), "Happy");
});

test("KEEP ALIVE (DIVERS) : sur une case, le voyant dit l'état ou le temps qui reste, un refus cerne la touche", () => {
  const all = allKeys.filter((x) => x.k.kind === "keepalive");
  assert.deepEqual(all.map((x) => x.ctx.model.id + " " + x.ctx.page.name + " " + (x.k.w || 1)), ["tablette Misc 1", "mobile Misc 1"]);
  const r = KEY_KINDS.keepalive(), key = new Node("button");
  key.append(r.svg);
  assert.equal(r.svg.one("dk-wide-name").textContent, "KEEP ALIVE");
  const show = (st) => { page.app.modes.keepalive = st; r.update(); return [r.svg.one("dk-bascule").dataset.state, r.svg.one("dk-bascule-word").textContent, r.svg.dataset.level, key.getAttribute("aria-pressed")]; };
  assert.deepEqual(show(undefined), ["off", "OFF", "", "false"], "avant la première nouvelle du PC");
  // Heure du PC à l'envoi : 22:29:41 ; reçu il y a ago ms, à l'horloge de l'appareil (qui n'est pas à la même heure).
  const sent = (next, ago) => ({ on: true, now: "2026-12-30T22:29:41+01:00", next: "2026-12-30T" + next + "+01:00", at: Date.now() - ago });
  assert.deepEqual(show(sent("22:32:11.9", 0)), ["on", "2:31", "", "true"]);
  const picture = r.svg.one("dk-bascule").childNodes[0];
  assert.equal(show(sent("22:32:11.9", 60000))[1], "1:31", "sans nouveau message, le temps descend");
  assert.equal(r.svg.one("dk-bascule").childNodes[0], picture, "le compte à rebours ne redessine pas l'interrupteur");
  assert.equal(show(sent("22:32:11.9", 145000))[1], "0:06");
  assert.deepEqual(show(sent("22:32:11.9", 152000)), ["on", "ON", "", "true"], "échéance passée, geste en cours : pas de compteur figé");
  assert.deepEqual(show(sent("22:29:41", 0)), ["on", "ON", "", "true"], "premier geste, dès l'allumage");
  assert.deepEqual(show({ ...sent("22:29:50.9", 0), retry: true, result: "NOT_FOREGROUND", gesture: "crouch" }), ["on", "0:10", "warning", "true"]);
  assert.match(key.title, /Dernier geste : accroupi, jeu pas au premier plan/);
  assert.equal(show({ on: true })[1], "ON", "sans heure : pas de chiffre");
  assert.deepEqual(show({ on: false, result: "OK" }), ["off", "OFF", "", "false"]);
  asked.length = 0; r.press().local(); assert.deepEqual(asked, ["keepalive"]);
  delete page.app.modes.keepalive;
});

test("DEBUG (DIVERS) : l'interrupteur montre ou cache l'onglet Diagnostic, SORTIE n'y est plus", () => {
  const misc = allKeys.filter((x) => x.ctx.page.name === "Misc");
  assert.deepEqual(misc.filter((x) => x.k.kind === "debug").map((x) => x.ctx.model.id + " " + x.k.x), ["tablette 8", "mobile 8"]);
  assert.ok(!misc.some((x) => x.k.game_action === "v_emergency_exit"));
  const r = KEY_KINDS.debug(), key = new Node("button");
  key.append(r.svg);
  const show = () => { r.update(); return [r.svg.one("dk-bascule").dataset.state, r.svg.one("dk-bascule-word").textContent, key.getAttribute("aria-pressed")]; };
  assert.equal(r.svg.one("dk-wide-name").textContent, "DEBUG");
  assert.deepEqual(show(), ["on", "ON", "true"]);
  r.press().local(); assert.deepEqual(show(), ["off", "OFF", "false"]);
  r.press().local(); assert.deepEqual(show(), ["on", "ON", "true"]);
});

test("deux jauges dans une touche : chacune sa valeur, sa barre et son niveau, rien à toucher", () => {
  const I = "vehicle.flight.instruments.", pairs = allKeys.filter((x) => x.k.kind === "gauge-pair");
  assert.equal(pairs.length, 5, "GSF BST et FREIN retirés ; sur Mobile, boucliers et coque, H2 et quantique, température et intoxication, faim et soif, gravité et radiations");
  const { k, ctx } = pairs.find((x) => x.k.gauges[0].field === "h2_fuel"), r = KEY_KINDS[k.kind](k, ctx), halves = r.svg.all("dk-half");
  const show = (v) => { r.update(reader(v).rc); return halves.map((h) => h.one("dk-value").textContent + " " + (h.dataset.level || "-")); };
  assert.deepEqual(halves.map((h) => h.one("dk-label").textContent), ["CARB H2", "CARB QT"]);
  assert.deepEqual(show({ [I + "hydrogen_fuel"]: 0.82, [I + "quantum_fuel"]: 0.15 }), ["82% -", "15% danger"], "alerte sur une moitié seulement");
  assert.deepEqual(show({ [I + "hydrogen_fuel"]: 0.4, [I + "quantum_fuel"]: 1 }), ["40% warning", "100% -"]);
  const { rc } = reader({ [I + "hydrogen_fuel"]: 0.82 }); rc.optional.add(I + "quantum_fuel"); r.update(rc);
  assert.equal(halves[0].one("dk-value").textContent, "82%"); assert.doesNotMatch(halves[1].one("dk-value").textContent, /\d/, "valeur non donnée : un tiret, l'autre reste lisible"); assert.equal(halves[1].dataset.level, "");
  assert.equal(r.press, null); assert.equal(r.title, "Carburant hydrogène et Carburant quantique");
  const env = pairs.find((x) => x.k.gauges[0].field === "gravity").k, g = KEY_KINDS[env.kind](env), [grav, rad] = g.svg.all("dk-half").map((h) => [h, h.one("dk-value")]);
  g.update(reader({ "actor.vitals.gravity": 1, "actor.environment.ambient_radiation_rate": 0.8 }).rc);
  assert.match(grav[1].textContent, /^1\.00/); assert.equal(grav[0].dataset.level, ""); assert.equal(grav[1].getAttribute("x"), "49");
  assert.match(rad[1].textContent, /^0\.800/); assert.equal(rad[0].dataset.level, "danger"); assert.equal(rad[1].getAttribute("x"), "36", "radiations sans maximum : pas de barre, valeur au milieu");
});

test("mesures en lignes dans une touche large : nom, valeur ou mot, alerte sur une ligne seulement", () => {
  const lists = allKeys.filter((x) => x.k.kind === "gauge-list");
  assert.deepEqual(lists.map((x) => [x.ctx.model.id, x.ctx.page.name, x.k.w]), [["mobile", "On Foot", 3]]);
  const { k } = lists[0], r = KEY_KINDS[k.kind](k), rows = r.svg.all("dk-half"), E = "actor.environment.";
  const show = (v) => { r.update(reader(v).rc); return rows.map((h) => [h.one("dk-label").textContent, h.one("dk-value").textContent, h.dataset.level].join(" | ")); };
  assert.deepEqual(show({ [E + "breathable_atmosphere"]: true, [E + "external_temperature"]: 21.26, "actor.vitals.pressure": 1 }), ["RESPIR | AIR OK | ", "TEMP EXT | 21.3 °C | ", "PRESSION | 1013 hPa | "]);
  const cold = show({ [E + "breathable_atmosphere"]: false, [E + "external_temperature"]: -40, "actor.vitals.pressure": 0.5 });
  assert.match(cold[0], /DANGER \| danger$/, "air non respirable : en rouge"); assert.match(cold[1], /-40.*warning/); assert.match(cold[2], /507.*\| $/);
  assert.equal(r.press, null); assert.match(r.title, /Atmosphère respirable, Température extérieure, Pression/);
});

test("zone INSTRUMENTS : toutes les mesures, un tiret pour celle qui manque, aucun geste", () => {
  const I = "vehicle.flight.instruments.", d = makeDial({ dial: "instruments" }, "x", false), cells = d.node.all("dk-instr");
  const shown = (values) => { const { rc, read } = reader(values); d.update(rc); for (const p of read) assert.ok(d.needs.some((n) => under(p, n)), p + " lu sans être annoncé"); return d.node.all("dk-instr-v").map((v) => v.textContent).join(" | "); };
  const flying = { [I + "heading"]: 45.62, [I + "speed"]: 212.4, [I + "vertical_speed_indicator"]: -12.34, [I + "altitude"]: 12345, [I + "radar_altitude"]: 30123.4, [I + "atmospheric_density"]: 1.225, [I + "g_meter.current"]: 1.24, [I + "g_meter.max"]: 6.1 };
  assert.deepEqual(d.node.all("dk-instr-l").map((l) => l.textContent), ["CAP °", "VIT VERT m/s", "ALT m", "ALT RAD m", "ATMO kg/m³", "G", "G MAX"], "sans la vitesse, déjà sur la touche VITESSE");
  assert.equal(shown({}), "— | — | — | — | — | — | —");
  assert.equal(shown(flying), "45.6 | -12.3 | 12.3k | 30123 | 1.225 | 1.2 | 6.1");
  assert.equal(shown({ ...flying, [I + "altitude"]: 1e9, [I + "radar_altitude"]: 1e9 }), "45.6 | -12.3 | — | — | 1.225 | 1.2 | 6.1", "dans l'espace : la place reste");
  shown({ ...flying, [I + "vertical_speed_indicator"]: -1234.5 });
  assert.equal(d.node.all("dk-instr-v")[1].classList.contains("long"), true, "nombre long : plus petit, pas coupé");
  assert.deepEqual(d.node.all("dk-instr"), cells, "les cases ne changent pas");
  const before = writes.n;
  shown({ ...flying, [I + "vertical_speed_indicator"]: -1234.5 });
  assert.equal(writes.n, before, "mêmes valeurs, rien à réécrire");
  const all = (n) => [n, ...n.childNodes.flatMap(all)];
  for (const n of all(d.node)) { assert.deepEqual(Object.keys(n.listeners), []); assert.notEqual(n.tagName, "button"); assert.equal(n.getAttribute("role"), null); }
});

test("bloc de voyants : quatre états, clignotement, nom français complet, rien à toucher", () => {
  const flight = data.decks[0].pages.find((p) => p.name === "Flight"), k = flight.keys.find((x) => x.kind === "annunciators");
  const key = KEY_KINDS.annunciators(k), lamps = () => key.svg.childNodes;
  assert.equal(key.press, undefined, "affichage seul : aucun appui");
  const A = "vehicle.annunciators.";
  key.update(reader({ [A + "pwr"]: "NOMINAL", [A + "wpn"]: "MINOR_FLASHING", [A + "thr"]: "OFF", [A + "hit"]: "MAJOR_ON" }).rc);
  assert.deepEqual([0, 1, 2, 8].map((i) => lamps()[i].dataset.lamp), ["nominal", "minor", "off", "major"]);
  assert.deepEqual([...lamps()].filter((n) => n.classList.contains("flash")).map((n) => n.textContent), ["WPN"]);
  assert.equal(lamps()[1].getAttribute("aria-label"), "Voyant armes : à surveiller");
  key.update(reader({}).rc);
  assert.ok(lamps().every((n) => n.dataset.lamp === "unknown" && !n.classList.contains("flash")), "sans données");
});
