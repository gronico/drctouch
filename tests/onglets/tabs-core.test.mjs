// Tests unitaires de la taille des onglets (tabs-core.js), sous Node :
//   node --test tests/onglets/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { MIN_W, MAX_W, fit } = require("../../internal/web/static/tabs-core.js");

test("les onglets se partagent la largeur de la barre", () => {
  const f = fit(740, 13, 4); // téléphone debout : 9 pages du Deck + 4 onglets
  assert.equal(f.w, Math.floor((740 - 4 * 12) / 13));
  assert.ok(f.w * 13 + 4 * 12 <= 740, "tient sur la ligne");
  assert.equal(f.scroll, false);
});

test("grand écran : taille plafonnée, comme avant", () => {
  const f = fit(1600, 13, 4);
  assert.equal(f.w, MAX_W);
  assert.equal(f.icon, 22);
  assert.equal(f.font, 10);
  assert.equal(f.scroll, false);
});

test("icône et nom rétrécissent avec l'onglet", () => {
  const big = fit(13 * 70, 13, 0), small = fit(13 * 45, 13, 0);
  assert.ok(small.icon < big.icon, `${small.icon} < ${big.icon}`);
  assert.ok(small.font < big.font, `${small.font} < ${big.font}`);
  assert.ok(small.icon >= 14 && small.font >= 7);
});

test("trop d'onglets : taille minimale et barre qui défile", () => {
  const f = fit(300, 13, 4);
  assert.equal(f.w, MIN_W);
  assert.equal(f.scroll, true);
});

test("valeurs absentes ou bizarres : pas de plantage", () => {
  assert.equal(fit(0, 0, 0).w, MIN_W);
  assert.equal(fit(undefined, 5).w, MIN_W);
  assert.equal(fit(500, 1, 4).w, MAX_W);
});
