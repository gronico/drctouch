// Tests unitaires de la rotation de l'application (rotation-core.js), sous Node :
//   node --test tests/rotation/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { ANGLES, normalize, next, size, className, title } = require("../../internal/web/static/rotation-core.js");

test("quatre angles, par pas de 90°", () => {
  assert.deepEqual(ANGLES, [0, 90, 180, 270]);
});

test("chaque appui tourne de -90° (sens inverse des aiguilles d'une montre), et 90° revient à 0°", () => {
  assert.equal(next(0), 270);
  assert.equal(next(270), 180);
  assert.equal(next(180), 90);
  assert.equal(next(90), 0);
  let a = 0;
  for (let i = 0; i < 4; i++) a = next(a);
  assert.equal(a, 0);
});

test("angle relu du localStorage (texte), inconnu ou absent : 0°", () => {
  assert.equal(normalize("90"), 90);
  assert.equal(normalize("270"), 270);
  assert.equal(normalize(180), 180);
  for (const bad of [null, undefined, "", "45", "abc", 360, -90, "NaN"]) assert.equal(normalize(bad), 0, String(bad));
  assert.equal(next(null), 270);
  assert.equal(next("45"), 270);
});

test("largeur et hauteur échangées à 90° et 270° seulement", () => {
  assert.deepEqual(size(0, 1024, 768), { w: 1024, h: 768 });
  assert.deepEqual(size(90, 1024, 768), { w: 768, h: 1024 });
  assert.deepEqual(size(180, 1024, 768), { w: 1024, h: 768 });
  assert.deepEqual(size(270, 1024, 768), { w: 768, h: 1024 });
  assert.deepEqual(size("90", 1024, 768), { w: 768, h: 1024 });
});

test("classe CSS sur <html>, aucune à 0°", () => {
  assert.equal(className(0), "");
  assert.equal(className(90), "rot-90");
  assert.equal(className(180), "rot-180");
  assert.equal(className(270), "rot-270");
  assert.equal(className("bidon"), "");
});

test("info-bulle avec l'angle actuel", () => {
  assert.match(title(0), /-90°.*0°/);
  assert.match(title(270), /270°/);
});
