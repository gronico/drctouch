// Page MFD, sous Node : node --test tests/mfd/
// Places des écrans, niveaux d'énergie estimés et faces de boucliers (mfd-core.js), puis la page avec un
// faux document (mfd.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runPage } from "../aide/faux-dom.mjs";

const { places, step, Levels, faces, SEGMENTS } = createRequire(import.meta.url)("../../internal/web/static/mfd-core.js");
const json = (name) => JSON.parse(readFileSync(new URL("../../internal/config/defaults/" + name, import.meta.url), "utf8"));
const layout = json("layout.json");
const MFD = layout.pages.find((p) => p.id === "mfd").widgets[0];
const IDS = ["a", "b", "c", "d", "e"];

test("places : choix gardé s'il est valable, sinon celui de layout.json", () => {
  assert.deepEqual(places('["e","d","c","b"]', ["a", "b", "c", "d"], IDS), ["e", "d", "c", "b"]);
  for (const bad of [null, "", "{", "3", '["a"]', '["a","a","b","c"]', '["a","b","c","disparu"]']) {
    assert.deepEqual(places(bad, ["d", "a", "b", "c"], IDS), ["d", "a", "b", "c"], String(bad));
  }
  assert.deepEqual(places(null, ["c", "inconnu", "c"], IDS), ["c", "a", "b", "d"], "places manquantes remplies");
  assert.deepEqual(places(null, undefined, ["a", "b"]), ["a", "b"], "moins d'écrans que de places");
});

test("changer d'écran : jamais deux fois le même, tous accessibles depuis chaque place", () => {
  assert.deepEqual(step(["a", "b", "c", "d"], 0, -1, IDS), ["e", "b", "c", "d"]);
  assert.deepEqual(step(["a", "b", "c", "d"], 0, 1, IDS), ["b", "a", "c", "d"], "échange");
  let now = ["a", "b", "c", "d"];
  const seen = new Set();
  for (let i = 0; i < IDS.length; i++) { now = step(now, 2, 1, IDS); seen.add(now[2]); assert.equal(new Set(now).size, 4); }
  assert.equal(seen.size, IDS.length);
});

const COLUMNS = [{ toggle: "w", up: "w+", down: "w-", min: "wmin", max: "wmax" }, { toggle: "s", up: "s+", down: "s-", min: "smin", max: "smax" }];
const levels = (...presses) => { const l = new Levels(COLUMNS, "reset"); l.board("AEGS_Gladius"); for (const p of presses) l.press(p); return l; };

test("niveau inconnu tant que MIN ou MAX ne l'a pas calé", () => {
  assert.deepEqual(levels("w+", "w+").read("w", true), { text: "?", lit: 0 });
  assert.equal(levels("autre").read("w", true).text, "?");
});

test("appuis comptés depuis MIN ou depuis MAX, sans dépasser", () => {
  assert.deepEqual(levels("wmin").read("w", true), { text: "MIN", lit: 0 });
  assert.deepEqual(levels("wmin", "w-", "w+", "w+", "w+", "w-").read("w", true), { text: "≈ 2", lit: 2 });
  assert.deepEqual(levels("wmax", "w+").read("w", true), { text: "MAX", lit: SEGMENTS });
  assert.deepEqual(levels("wmax", "w-", "w-", "w-", "w+").read("w", true), { text: "≈ MAX − 2", lit: SEGMENTS - 2 });
  const many = Array(20).fill("w+");
  assert.deepEqual(levels("wmin", ...many).read("w", true), { text: "≈ 20", lit: SEGMENTS }, "plus de segments que l'écran n'en dessine");
  assert.equal(levels("wmin", "w+").read("s", true).text, "?", "chaque système a son compte");
});

test("répartition égale ou autre vaisseau : niveaux oubliés ; système coupé : dit comme tel", () => {
  const l = levels("wmin", "w+");
  assert.deepEqual(l.read("w", false), { text: "Coupé", lit: 0 });
  assert.equal(l.read("w", true).text, "≈ 1", "rallumé : le compte revient");
  l.board(undefined);
  l.board("AEGS_Gladius");
  assert.equal(l.read("w", true).text, "≈ 1", "vaisseau pas encore reçu, puis le même");
  l.board("DRAK_Cutlass");
  assert.equal(l.read("w", true).text, "?");
  assert.equal(levels("wmin", "reset").read("w", true).text, "?");
});

test("boucliers : une, deux ou quatre faces, dans l'ordre du jeu", () => {
  const names = (list) => faces(list).map((f) => `${f.label} ${f.value}`).join(", ");
  assert.equal(names([0.5]), "Bulle 0.5");
  assert.equal(names([1, 0.4]), "Avant 1, Arrière 0.4");
  assert.equal(names([1, 0.4, 0, 0.8]), "Avant 1, Arrière 0.4, Gauche 0, Droite 0.8");
  assert.equal(names(undefined), "");
});

// ---------- Page dessinée ----------

const open = () => {
  const p = runPage(["mfd-core.js", "ship.js", "power.js", "widgets.js", "mfd.js"], { device: {}, buttons: json("actions.json").buttons, layout }, "makeWidget");
  const x = p.makeWidget(MFD);
  p.app.widgets = [x];
  const draw = (values) => { p.app.state.replace(values); x.update(); };
  return { ...p, x, draw, titles: () => x.node.all("mfd-name").map((n) => n.textContent).join() };
};
const ON = { "vehicle.class_name": "AEGS_Gladius", "vehicle.power.weapons": true, "vehicle.power.engines": true, "vehicle.power.shield_generators": true };

test("page : quatre écrans, ‹ et › en changent, abonnement à tous les écrans", () => {
  const p = open();
  assert.equal(p.titles(), "Énergie,Niveaux,Armes,Pilotage");
  assert.ok(p.x.needs.includes("vehicle.shields.faces"), "écran Boucliers, pas encore montré");
  p.x.node.all("mfd-step")[0].fire("click");
  assert.equal(p.titles(), "Boucliers,Niveaux,Armes,Pilotage");
  p.draw({ "vehicle.shields.level": 0.7, "vehicle.shields.faces": [1, 0.4] });
  assert.equal(p.x.node.all("sf-face").length, 2);
  assert.equal(p.x.node.one("sf-total").textContent, "70 %");
});

test("page : les niveaux mesurés par le jeu, et « — » sans réservoir quantique", () => {
  const p = open();
  p.draw({ "vehicle.flight.instruments.hydrogen_fuel": 0.1, "vehicle.shields.level": 1, "vehicle.health": 0.97 });
  assert.equal(p.x.node.all("lv-val").map((n) => n.textContent).join(), "10 %,—,0 %,100 %,97 %");
  assert.ok(p.x.node.all("lv-col")[0].classList.contains("bad"));
});

test("page : seul un appui reçu par le jeu fait bouger le niveau estimé", () => {
  const p = open();
  const text = () => p.x.node.one("pl-text").textContent;
  const answer = (button, status) => { p.onMessage({ t: "result", button, status, via: "keys" }); p.frame(); };
  p.draw(ON);
  p.frame();
  assert.equal(text(), "?");
  answer("weapons_min", "KEYS_SENT");
  assert.equal(text(), "MIN");
  answer("weapons_up", "KEYS_SENT");
  answer("weapons_up", "NOT_FOREGROUND");
  answer("weapons_up", "DEBOUNCED");
  assert.equal(text(), "≈ 1");
  assert.equal(p.x.node.one("pl-tower").all("lit").length, 1);
  p.draw({ ...ON, "vehicle.power.weapons": false });
  assert.equal(text(), "Coupé");
});
