// Interrupteurs à bascule des marques (bascule-core.js) : un dessin par marque et par état, en données.
//   node --test tests/deck/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const B = require("../../internal/web/static/bascule-core.js"), { SKINS } = require("../../internal/web/static/skin-core.js");
const flat = (nodes) => nodes.flatMap(([tag, attrs, kids]) => [[tag, attrs], ...flat(kids || [])]);

test("une marque par habillage ; le style DRCTouch et une marque inconnue n'ont pas de dessin", () => {
  assert.deepEqual([...B.MAKERS].sort(), Object.keys(SKINS).sort());
  for (const none of ["", "XXXX", undefined]) { assert.equal(B.art(none, "on"), null); assert.deepEqual(B.defs(none), []); }
});

for (const maker of B.MAKERS) test("interrupteur " + maker + " : trois états distincts, dégradés présents, icône et mot dans le cadre", () => {
  const ids = flat(B.defs(maker)).filter(([tag]) => tag !== "stop").map(([, a]) => a.id), seen = new Set();
  assert.equal(new Set(ids).size, ids.length);
  for (const state of ["on", "off", "nd"]) {
    const { nodes, icon, word } = B.art(maker, state), all = flat(nodes), text = JSON.stringify(nodes);
    seen.add(text);
    assert.ok(all.length > 3);
    for (const [, id] of text.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(id), state + " : " + id);
    for (const [tag, attrs] of all) {
      assert.match(tag, /^(g|path|rect|circle|ellipse)$/);
      assert.ok(!Object.keys(attrs).some((a) => /^(style|filter|on)/.test(a)), "ni style ni filtre : " + Object.keys(attrs));
      for (const v of Object.values(attrs)) assert.ok(!/NaN|undefined/.test(String(v)), tag + " " + v);
    }
    assert.ok(icon.x >= 0 && icon.y >= 0 && icon.x + icon.size <= 100 && icon.y + icon.size <= 84, state + " : icône " + JSON.stringify(icon));
    assert.ok(word.x > 0 && word.x < 100 && word.y - word.size / 2 >= 0 && word.y + word.size / 2 <= 84, state + " : mot " + JSON.stringify(word));
    for (const c of [icon.ink, word.ink]) assert.match(c, /^#[0-9a-f]{3,6}$/i);
  }
  assert.equal(seen.size, 3);
});
