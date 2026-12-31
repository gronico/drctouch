// Suite de la page Diagnostic (debug.js), sous Node avec un faux document : node --test tests/debug/
import { test } from "node:test";
import assert from "node:assert/strict";
import { runPage, writes } from "../aide/faux-dom.mjs";

const HELLO = {
  version: "0.0.0", device: { name: "Test" },
  buttons: { gear: { label: "Train", native: "v_gear", keys: "N" }, "sdk:v_gear": { label: "v_gear" }, "sdk:v_eject": { label: "v_eject", protect: "hold" } },
  layout: { pages: [{ id: "vol", title: "Vol", widgets: [{ type: "value", path: "vehicle.speed" }, { type: "button", button: "gear", state_path: "vehicle.gear", on: ["DEPLOYED"] }] }] },
  debug: {
    telemetry: [{ path: "vehicle.speed", kind: "number" }, { path: "vehicle.gear", kind: "enum", enum: ["DEPLOYED", "RETRACTED"] }, { path: "vehicle.name", kind: "string" }, { path: "weapons.list", kind: "list" }, { path: "zone", kind: "number", optional: true }],
    actions: [{ name: "v_gear", category: "spaceship_general", button: "sdk:v_gear" }, { name: "v_eject", category: "seat_general", button: "sdk:v_eject" }],
    game_actions: [{ name: "v_gear" }, { name: "v_nouvelle", category: "seat_general" }], modes: ["keepalive", "autoping"],
  },
};

// Suite de la page ouverte sur un état : rows() donne le texte de chaque ligne de télémétrie.
function open(values) {
  const p = runPage(["ship.js", "widgets.js", "debug.js"], HELLO, "makeDebugSections");
  p.app.state.replace(values);
  const debug = { widgets: p.makeDebugSections(["link", "events"]) };
  p.app.widgets = debug.widgets;
  p.updateWidgets(debug.widgets);
  p.app.state.take();
  const nodes = debug.widgets.map((w) => w.node), all = (cls) => nodes.flatMap((n) => n.all(cls));
  const row = (path) => all("dbg-row").find((r) => r.one("dbg-path").textContent === path);
  const text = (path) => { const r = row(path); return r && r.one("dbg-val").textContent; };
  const delta = (d) => { p.app.state.merge(d); p.updateWidgets(debug.widgets, p.app.state.take()); };
  return { ...p, debug, all, row, text, delta };
}

test("chaque valeur du schéma a sa ligne, reçue ou non", () => {
  const d = open({ "vehicle.speed": 12.5, "vehicle.gear": "DEPLOYED" });
  assert.equal(d.text("vehicle.speed"), "12.5");
  assert.match(d.text("vehicle.gear"), /^DEPLOYED/);
  assert.equal(d.text("vehicle.name"), "« » (absent)");
  assert.equal(d.text("weapons.list"), "vide");
  assert.equal(d.text("zone"), "inconnu");
});

test("un message ne relit que les lignes de ses chemins", () => {
  const d = open({ "vehicle.speed": 1, "vehicle.name": "Titan" });
  d.app.state.values["vehicle.name"] = "changé sans message";
  d.delta({ "vehicle.speed": 2 });
  assert.equal(d.text("vehicle.speed"), "2");
  assert.equal(d.text("vehicle.name"), "Titan", "ligne non relue");
  d.updateWidgets(d.debug.widgets);
  assert.equal(d.text("vehicle.name"), "changé sans message", "dessin complet : tout est relu");
});

test("valeur disparue : la ligne redevient absente", () => {
  const d = open({ "vehicle.speed": 1, "vehicle.name": "Titan" });
  d.delta({ "vehicle.speed": null });
  assert.equal(d.text("vehicle.speed"), "0 (absent)");
  assert.match(d.row("vehicle.speed").one("dbg-val").className, /absent/);
});

test("éclair au changement, relancé à chaque fois, jamais au premier dessin", () => {
  const d = open({ "vehicle.speed": 1 });
  const flash = () => ["chg", "chg2"].filter((c) => d.row("vehicle.speed").classList.contains(c)).join();
  assert.equal(flash(), "");
  const seen = [];
  for (const v of [2, 3, 4]) { d.delta({ "vehicle.speed": v }); seen.push(flash()); }
  assert.equal(seen.join("|"), "chg|chg2|chg", "deux classes en alternance");
  d.delta({ "vehicle.speed": 4 });
  assert.equal(flash(), "chg", "même valeur : pas de nouvel éclair");
});

test("valeurs hors schéma : une ligne à la première réception, rien pour un groupe vide", () => {
  const d = open({ "vehicle.speed": 1 });
  const count = () => d.all("dbg-row").length, before = count();
  d.delta({ "vehicle.nouveau": true, "vehicle.vide": {} });
  assert.equal(count(), before + 1);
  assert.equal(d.text("vehicle.nouveau"), "oui");
  assert.equal(d.row("vehicle.vide"), undefined);
  d.delta({ "vehicle.nouveau": false });
  assert.equal(count(), before + 1, "la même ligne ensuite");
  assert.equal(d.text("vehicle.nouveau"), "non");
});

test("« seulement les valeurs reçues » suit les valeurs qui arrivent et disparaissent", () => {
  const d = open({ "vehicle.speed": 1 });
  const box = d.all("dbg-check")[0].childNodes[0];
  box.checked = true;
  box.fire("change");
  assert.equal(d.row("vehicle.speed").hidden, false);
  assert.equal(d.row("vehicle.name").hidden, true);
  d.delta({ "vehicle.name": "Titan" });
  assert.equal(d.row("vehicle.name").hidden, false);
  d.delta({ "vehicle.name": null });
  assert.equal(d.row("vehicle.name").hidden, true);
});

test("filtre : par chemin, page ou valeur ; une zone vide est cachée", () => {
  const d = open({ "vehicle.name": "Titan" });
  const search = d.all("dbg-search")[0];
  const filter = (q) => { search.value = q; search.fire("input"); return d.all("dbg-row").filter((r) => !r.hidden).map((r) => r.one("dbg-path").textContent).join(); };
  assert.equal(filter("speed"), "vehicle.speed");
  assert.equal(filter("titan"), "vehicle.name", "par valeur reçue");
  assert.equal(filter("pages : vol"), "vehicle.speed,vehicle.gear", "par page");
  assert.equal(filter("introuvable"), "");
  assert.equal(d.debug.widgets.find((w) => w.node.className.includes("dbg-tel")).node.hidden, true);
  assert.equal(filter("").split(",").length, 5);
});

test("boutons : actions.json puis une action du jeu par bouton, avec l'état de layout.json", () => {
  const d = open({ "vehicle.gear": "DEPLOYED" });
  const cells = d.all("dbg-cell").map((c) => c.childNodes[1].textContent);
  assert.ok(cells.some((t) => t.includes("« gear »") && t.includes("sinon touches N") && t.includes("pages : Vol")));
  assert.ok(cells.some((t) => t.includes("non proposée en ce moment") && t.includes("appui long")), "v_eject absente de la liste du jeu");
  const gear = d.all("btn").find((b) => b.textContent.startsWith("Train"));
  assert.equal(gear.classList.contains("on"), true);
  d.delta({ "vehicle.gear": "RETRACTED" });
  assert.equal(gear.classList.contains("on"), false, "le bouton suit son chemin d'état");
  assert.ok(d.all("list")[0].textContent.includes("v_nouvelle"), "action inconnue du serveur, sans bouton");
});

test("un message sans rapport n'écrit rien dans les sections de boutons", () => {
  const d = open({ "vehicle.gear": "DEPLOYED", "vehicle.speed": 1 });
  const sections = d.debug.widgets.filter((w) => /dbg-(btns|sdk|modes)/.test(w.node.className));
  assert.equal(sections.length, 4);
  d.app.state.merge({ "vehicle.speed": 2 });
  const changes = d.app.state.take(), before = writes.n;
  d.updateWidgets(sections, changes);
  assert.equal(writes.n, before);
});

test("automatisme : l'appui demande l'inverse de l'état connu ; Keep Alive n'y est pas, il a sa touche sur DIVERS", () => {
  const d = open({});
  const modes = d.debug.widgets.find((w) => w.node.className.includes("dbg-modes")).node;
  assert.equal(modes.all("dbg-cell").length, 1);
  assert.ok(!modes.textContent.includes("Keep Alive"));
  const b = modes.one("btn");
  assert.match(b.textContent, /^Ping radar automatique/);
  b.fire("click");
  d.app.modes.autoping = { on: true };
  b.fire("click");
  assert.equal(d.sent.map((m) => `${m.t} ${m.name} ${m.on}`).join("|"), "mode autoping true|mode autoping false");
});

test("automatisme : refus et nouvel essai en clair", () => {
  const { modeText } = runPage(["ship.js", "widgets.js", "debug.js"], HELLO, "modeText");
  const next = new Date().toISOString();
  assert.match(modeText({ on: true, next, retry: true, result: "NOT_FOREGROUND" }), /nouvel essai : .* · résultat : Star Citizen n'est pas au premier plan/);
  assert.match(modeText({ on: true, next, result: "KEYS_SENT" }), /prochain : .* · résultat : touche envoyée/);
  assert.match(modeText({ on: true, next, gesture: "crouch", result: "KEYS_SENT" }), /geste : accroupi · résultat : touche envoyée/);
});
