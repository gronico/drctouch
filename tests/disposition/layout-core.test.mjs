// Tests unitaires de la disposition de la page (layout-core.js), sous Node :
//   node --test tests/disposition/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { TABLET_MIN, RAIL_W, BRAND_MIN_H, describe, room, cross } = require("../../internal/web/static/layout-core.js");
const { ANGLES, size } = require("../../internal/web/static/rotation-core.js");

test("tablette ou PC en paysage : rail à gauche", () => {
  for (const [w, h] of [[1180, 820], [1024, 768], [1133, 744], [1366, 1024], [1920, 1080]]) {
    const d = describe(w, h);
    assert.equal(d.nav, "rail", `${w}×${h}`);
    assert.equal(d.size, "tablet");
    assert.equal(d.orient, "paysage");
    assert.equal(d.stacked, false);
    assert.equal(d.narrow, false);
  }
});

test("page debout : barre en bas, état du jeu sur sa ligne", () => {
  for (const [w, h, s] of [[820, 1180, "tablet"], [768, 1024, "tablet"], [390, 844, "phone"], [360, 640, "phone"]]) {
    const d = describe(w, h);
    assert.equal(d.nav, "bar", `${w}×${h}`);
    assert.equal(d.orient, "portrait");
    assert.equal(d.stacked, true);
    assert.equal(d.size, s);
    assert.equal(d.narrow, w <= 520);
    assert.equal(d.brand, false, "pas de blason dans la barre");
  }
});

test("téléphone couché : barre en bas, sur une seule ligne", () => {
  const d = describe(844, 390);
  assert.deepEqual(d, { nav: "bar", stacked: false, size: "phone", orient: "paysage", narrow: false, short: true, brand: false });
});

test("limites : tablette dès 600 px, blason dès 860 px de haut, page carrée en paysage", () => {
  assert.equal(describe(TABLET_MIN + 200, TABLET_MIN).size, "tablet");
  assert.equal(describe(TABLET_MIN + 200, TABLET_MIN - 1).size, "phone");
  assert.equal(describe(1366, BRAND_MIN_H).brand, true);
  assert.equal(describe(1366, BRAND_MIN_H - 1).brand, false);
  assert.equal(describe(900, 900).orient, "paysage");
  assert.equal(describe(520, 900).narrow, true);
  assert.equal(describe(521, 900).narrow, false);
});

test("place laissée au contenu : l'écran moins le rail ou la barre", () => {
  assert.deepEqual(room(1180, 820), { w: 1180 - RAIL_W, h: 820 });
  for (const [w, h] of [[820, 1180], [390, 844], [844, 390]]) {
    const r = room(w, h);
    assert.equal(r.w, w, "la barre prend toute la largeur");
    assert.ok(r.h < h && r.h > h / 2, `${w}×${h} : ${r.h}`);
  }
  assert.ok(room(390, 844).h < 844 - 116, "deux lignes d'onglets sur téléphone debout");
});

test("quatre angles : la disposition suit la page tournée, pas l'écran", () => {
  for (const [W, H] of [[1180, 820], [820, 1180], [390, 844], [844, 390]]) {
    for (const a of ANGLES) {
      const v = size(a, W, H);
      assert.deepEqual(describe(v.w, v.h), a % 180 ? describe(H, W) : describe(W, H), `${W}×${H} à ${a}°`);
    }
  }
});

test("croix de Safari en plein écran : le bord dégagé suit l'angle", () => {
  // Coin haut gauche de l'écran réel, vu de la page : haut gauche, bas gauche, bas droite, haut droite.
  assert.deepEqual([0, 90, 180, 270].map((a) => cross("rail", a)), ["bar-top", "bar-bottom", "page-bottom", "page-top"]);
  assert.deepEqual([0, 90, 180, 270].map((a) => cross("bar", a)), ["page-top", "bar-left", "bar-right", "page-top"]);
  assert.equal(cross("rail", undefined), "bar-top", "angle inconnu : comme à 0°");
  assert.equal(cross("bar", 45), "page-top");
});
