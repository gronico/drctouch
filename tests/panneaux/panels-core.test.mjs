// Panneaux masqués au doigt (panels-core.js), sous Node : node --test tests/panneaux/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { key, label, parse, toggle, grow } = require("../../internal/web/static/panels-core.js");
const { zones } = require("../../internal/web/static/layout-core.js");
const layout = JSON.parse(readFileSync(new URL("../../internal/config/defaults/layout.json", import.meta.url), "utf8"));

test("chaque panneau de layout.json a une clé à lui et un nom", () => {
  for (const id of ["perso", "vaisseau"]) {
    const w = layout.pages.find((p) => p.id === id).widgets;
    const parts = zones(w.map((x) => x.type)).map((z) => w.slice(z.from, z.to));
    const keys = parts.map(key);
    assert.equal(new Set(keys).size, keys.length, keys.join(" "));
    for (const p of parts) assert.ok(label(p, {}), key(p));
  }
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
