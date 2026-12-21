// Tests unitaires de la taille des onglets (tabs-core.js), sous Node :
//   node --test tests/onglets/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { MIN_W, MAX_W, COMPACT_W, fit } = require("../../internal/web/static/tabs-core.js");
const { ANGLES, size } = require("../../internal/web/static/rotation-core.js");

test("les onglets se partagent la largeur de la barre", () => {
  const f = fit(740, 13, 4);
  assert.equal(f.w, Math.floor((740 - 4 * 12) / 13));
  assert.ok(f.w * 13 + 4 * 12 <= 740, "tient sur la ligne");
  assert.equal(f.scroll, false);
  assert.equal(f.compact, false);
});

test("grand écran : taille plafonnée", () => {
  const f = fit(1600, 13, 4);
  assert.equal(f.w, MAX_W);
  assert.equal(f.icon, 22);
  assert.equal(f.font, 10);
  assert.equal(f.scroll, false);
});

test("icône et nom rétrécissent avec l'onglet", () => {
  const big = fit(13 * 70, 13, 0), small = fit(13 * 50, 13, 0);
  assert.ok(small.icon < big.icon, `${small.icon} < ${big.icon}`);
  assert.ok(small.font < big.font, `${small.font} < ${big.font}`);
  assert.ok(small.icon >= 14 && small.font >= 7);
});

test("trop étroits pour leur nom : icône seule, un peu plus grande", () => {
  const f = fit(13 * 34, 13, 0);
  assert.ok(f.w < COMPACT_W);
  assert.equal(f.compact, true);
  assert.equal(f.scroll, false);
  assert.ok(f.icon >= 18, "icône lisible : " + f.icon);
  assert.ok(f.icon <= f.w, "l'icône tient dans l'onglet");
});

test("vraiment trop d'onglets : taille minimale et barre qui défile", () => {
  const f = fit(200, 13, 4);
  assert.equal(f.w, MIN_W);
  assert.equal(f.compact, true);
  assert.equal(f.scroll, true);
});

test("valeurs absentes ou bizarres : pas de plantage", () => {
  assert.equal(fit(0, 0, 0).w, MIN_W);
  assert.equal(fit(undefined, 5).w, MIN_W);
  assert.equal(fit(500, 1, 4).w, MAX_W);
});

// Barre réelle : marges de la barre (2 × 10 px), espace avant les pastilles d'état (8 px)
// et pastilles « Jeu connecté », plein écran et ⟲ (≈ 230 px), 4 px entre deux onglets.
// Page tournée étroite et debout (largeur ≤ 700, classe bar-wrap) : les onglets ont leur propre ligne.
function navWidth(w, h) {
  const phonePortrait = h > w && w <= 700;
  return phonePortrait ? w - 20 : w - 20 - 8 - 230;
}
const SCREENS = [
  ["tablette paysage", 1180, 820, 13], ["tablette portrait", 820, 1180, 13],
  ["iPad paysage", 1024, 768, 13], ["téléphone paysage", 844, 390, 11], ["téléphone portrait", 390, 844, 11],
];

for (const [name, W, H, n] of SCREENS) {
  for (const a of ANGLES) {
    test(`${name} ${W}×${H} tourné à ${a}° : ${n} onglets tiennent sur une ligne`, () => {
      const v = size(a, W, H); // page tournée : largeur et hauteur échangées à 90° et 270°
      if (a % 180) assert.deepEqual(v, { w: H, h: W });
      const avail = navWidth(v.w, v.h);
      const f = fit(avail, n, 4);
      assert.equal(f.scroll, false, `défilement inutile (largeur ${avail})`);
      assert.ok(f.w * n + 4 * (n - 1) <= avail, `${f.w} × ${n} dans ${avail}`);
      assert.ok(f.icon <= f.w, "l'icône tient dans l'onglet");
    });
  }
}
