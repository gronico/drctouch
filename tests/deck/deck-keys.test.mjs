// Touches et molettes du Deck (deck-keys.js, deck-dials.js), sous Node avec un faux document :
//   node --test tests/deck/
// Une touche n'est redessinée que si l'un des chemins qu'elle annonce a changé : elle ne doit donc
// en lire aucun autre. On dessine toutes les touches de deck.json et on note ce qu'elles lisent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const STATIC = new URL("../../internal/web/static/", import.meta.url);
const { State, under } = require("../../internal/web/static/values-core.js");
const data = JSON.parse(readFileSync(new URL("../../internal/config/defaults/deck.json", import.meta.url)));

// Faux document : juste ce que dessinent les touches.
let writes = 0;
class Node {
  constructor(tag) { this.tag = tag; this.kids = []; this.attrs = {}; this.dataset = {}; this.text = ""; this.className = ""; this.hidden = false; this.style = { setProperty() {} }; }
  setAttribute(k, v) { writes++; this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  append(...n) { for (const x of n) { x.parent = this; this.kids.push(x); } }
  replaceChildren(...n) { this.kids = []; this.append(...n); }
  remove() { this.parent.kids.splice(this.parent.kids.indexOf(this), 1); }
  addEventListener() {}
  get textContent() { return this.text + this.kids.map((k) => k.textContent).join(""); }
  set textContent(t) { writes++; this.kids = []; this.text = String(t); }
  get classList() {
    const set = () => new Set(this.className.split(" ").filter(Boolean));
    const put = (s) => { this.className = [...s].join(" "); };
    return { add: (...c) => { const s = set(); c.forEach((x) => s.add(x)); put(s); }, remove: (...c) => { const s = set(); c.forEach((x) => s.delete(x)); put(s); },
      contains: (c) => set().has(c), toggle: (c, on) => { const s = set(); if (on) s.add(c); else s.delete(c); put(s); } };
  }
}
const latency = new Node("small");
const document = { createElement: (t) => new Node(t), createElementNS: (_, t) => new Node(t), createTextNode: (t) => { const n = new Node("#text"); n.text = t; return n; }, querySelector: () => latency };

const ctx = vm.createContext({
  document, DeckCore: require("../../internal/web/static/deck-core.js"), WidgetsCore: require("../../internal/web/static/widgets-core.js"),
  app: { link: { state: "connected" }, hello: { device: { role: "control" }, buttons: {} } }, LINK_TEXT: {}, deckData: data,
});
const source = ["dom.js", "deck-svg.js", "deck-keys.js", "deck-dials.js"].map((f) => readFileSync(new URL(f, STATIC), "utf8")).join("\n");
const { KEY_KINDS, DIALS, keyNeeds, keyRunsOnClock, makeDial, dialTabs } = vm.runInContext(`${source}
const deck = { data: deckData, dialTabs: {}, history: new Map() };
const { ENUM_FR } = WidgetsCore;
function onPointerEnd() {} // buttons.js : les appuis ne sont pas testés ici
const fieldOf = (id) => deckData.fields[id], actionLabel = (n) => n, sdkButton = (n) => (n ? "sdk:" + n : ""), deckStale = () => false;
({ KEY_KINDS, DIALS, keyNeeds, keyRunsOnClock, makeDial, dialTabs: deck.dialTabs });`, ctx);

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
const allKeys = data.decks.flatMap((model) => model.pages.flatMap((page) => page.keys.map((k) => ({ k, ctx: { model, page } }))));

test("touches de deck.json : aucun chemin lu sans être annoncé", () => {
  const kinds = new Set();
  for (const { k, ctx: c } of allKeys) {
    const make = KEY_KINDS[k.kind];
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
    const make = KEY_KINDS[k.kind];
    if (!make) continue;
    const key = make(k, c), { rc } = reader();
    key.update(rc);
    const before = writes;
    key.update(rc);
    assert.equal(writes, before, `${c.model.id}, ${c.page.name}, ${k.kind} ${k.field || ""}`);
  }
});

test("touches qui avancent avec l'heure : liaison, contrat, courbe", () => {
  assert.equal(keyRunsOnClock({ kind: "status" }), true);
  assert.equal(keyRunsOnClock({ kind: "game" }), true);
  assert.equal(keyRunsOnClock({ kind: "mission" }), true);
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
    const before = writes;
    d.update(rc);
    assert.equal(writes, before, `${key} : mêmes valeurs, rien à réécrire`);
    tabs++;
  }
  assert.ok(tabs >= 40, `${tabs} onglets dessinés`);
});
