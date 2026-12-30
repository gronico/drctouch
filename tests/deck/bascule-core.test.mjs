// Interrupteurs à bascule des marques (bascule-core.js) : une image par marque et par état, avec la place de l'icône et du mot.
//   node --test tests/deck/
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url), DIR = new URL("../../internal/web/static/", import.meta.url);
const B = require("../../internal/web/static/bascule-core.js"), { SKINS } = require("../../internal/web/static/skin-core.js");
const STATES = ["on", "off", "deploying", "retracting", "unknown", "na"];

test("un interrupteur par thème : DRC et les 18 marques ; une marque inconnue prend celui de DRC", () => {
  assert.deepEqual([...B.MAKERS].sort(), ["DRC", ...Object.keys(SKINS)].sort());
  for (const none of ["", "XXXX", undefined]) for (const s of STATES) assert.deepEqual(B.layers(none, s), B.layers("DRC", s));
});

test("images : chacune existe, aucune ne traîne, toutes ensemble légères", () => {
  const used = new Set(B.MAKERS.flatMap(B.images)), files = readdirSync(new URL("interrupteurs/", DIR));
  for (const src of used) { assert.match(src, /^\/interrupteurs\/[a-z-]+\.webp$/); assert.ok(existsSync(new URL(src.slice(1), DIR)), src); }
  assert.deepEqual(files.map((f) => "/interrupteurs/" + f).sort(), [...used].sort());
  assert.ok(files.reduce((n, f) => n + statSync(new URL("interrupteurs/" + f, DIR)).size, 0) < 1e6);
});

test("grandes touches : quatre images par marque (repos, appui, et les deux du danger), chacune existe, aucune ne traîne, moins de 1,5 Mo", () => {
  const used = B.MAKERS.flatMap(B.caps), files = readdirSync(new URL("touches/", DIR));
  assert.equal(new Set(used).size, 4 * 19);
  assert.deepEqual(files.map((f) => "/touches/" + f).sort(), [...used].sort());
  assert.ok(files.reduce((n, f) => n + statSync(new URL("touches/" + f, DIR)).size, 0) < 1.5e6);
  for (const none of ["", "XXXX", undefined]) assert.deepEqual(B.caps(none), B.caps("DRC"), "marque inconnue : celles de DRC");
});

for (const maker of B.MAKERS) test("interrupteur " + maker + " : allumé, éteint, en mouvement et sans donnée se distinguent, icône et mot dans le cadre", () => {
  const image = (s) => B.layers(maker, s).map((l) => l.image);
  assert.equal(new Set([...image("on"), ...image("off"), ...image("unknown")]).size, 3);
  assert.deepEqual(image("na"), image("unknown"));
  for (const s of STATES) {
    const layers = B.layers(maker, s), moving = s === "deploying" || s === "retracting";
    assert.deepEqual(layers.map((l) => l.lit), moving ? [false, true] : [false], s + " : seule l'image au voyant allumé clignote");
    if (moving) assert.notEqual(layers[0].image, layers[1].image, s);
    for (const { image: src, icon, word } of layers) {
      assert.ok(B.images(maker).includes(src), "chargée d'avance");
      const half = icon.size / 2; assert.ok(icon.x >= half && icon.x <= 100 - half && icon.y >= half && icon.y <= 84 - half, s + " : icône " + JSON.stringify(icon));
      assert.ok(word.x >= word.width / 2 && word.x <= 100 - word.width / 2 && word.y >= word.size / 2 && word.y <= 84 - word.size * 0.35, s + " : mot " + JSON.stringify(word));
      for (const c of [icon.ink, word.ink]) assert.match(c, /^#[0-9a-f]{6}$/);
      assert.equal(icon.opacity < 1, s === "unknown" || s === "na");
    }
  }
  // En mouvement, déjà dans la position demandée.
  assert.equal(image("deploying")[1], image("on")[0]); assert.equal(image("retracting")[0], image("off")[0]);
});
