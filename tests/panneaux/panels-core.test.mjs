// Panneaux masqués au doigt (panels-core.js), sous Node : node --test tests/panneaux/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { key, label, parse, toggle, grow } = require("../../internal/web/static/panels-core.js");
const { zones } = require("../../internal/web/static/layout-core.js");
// Aucune page livrée n'a plus de panneaux à masquer : une page de décor, avec chaque sorte de panneau.
const cards = [{ type: "group", label: "Santé", items: [{ path: "a" }] }, { type: "gauge", label: "Faim", path: "b" }, { type: "gauge", label: "Soif", path: "c" }, { type: "stack", widgets: [{ type: "panel", label: "Position" }, { type: "panel", label: "Communication" }] },
  { type: "panel", label: "Interface", widgets: [{ type: "button", button: "mobiglas" }] }, { type: "button", button: "gear", label: "Train" }, { type: "button", button: "lights", label: "Feux" }];

test("chaque panneau d'une page a une clé à lui et un nom", () => {
  const parts = zones(cards.map((x) => x.type)).map((z) => cards.slice(z.from, z.to)), keys = parts.map(key);
  assert.equal(new Set(keys).size, keys.length, keys.join(" "));
  for (const p of parts) assert.ok(label(p, {}), key(p));
});

test("la clé ne dépend pas de l'ordre des panneaux", () => {
  const w = { type: "gauge", label: "Faim", path: "a" };
  assert.equal(key([w]), "gauge:Faim");
  assert.equal(label([{ type: "stack", widgets: [{ label: "Position" }, { label: "Communication" }] }]), "Position, Communication");
});

test("réglage gardé : lu, basculé, abîmé", () => {
  assert.deepEqual(toggle({}, "perso", "a"), { perso: ["a"] });
  assert.deepEqual(toggle({ perso: ["a", "b"], vaisseau: ["c"] }, "perso", "a"), { perso: ["b"], vaisseau: ["c"] });
  assert.deepEqual(parse('{"perso":["a",1],"x":3}'), { perso: ["a"] });
  for (const bad of [null, "", "{", "null"]) assert.deepEqual(parse(bad), {});
});

test("chaque ligne est remplie", () => {
  for (const [spans, cols] of [[[1, 1, 1], 6], [[1, 2, 2, 2], 6], [[2, 2, 4], 4], [[4], 2], [[1, 1, 1, 1, 1], 2]]) {
    const out = grow(spans, cols);
    assert.equal(out.length, spans.length);
    let row = 0;
    for (const s of out) { row += s; assert.ok(row <= cols); if (row === cols) row = 0; }
    assert.equal(row, 0, `${spans} sur ${cols} : ${out}`);
  }
  assert.deepEqual(grow([1, 1, 1], 6), [2, 2, 2]);
  assert.deepEqual(grow([], 6), []);
});
