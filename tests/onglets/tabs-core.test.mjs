// Tests unitaires de la taille des onglets (tabs-core.js), sous Node :
//   node --test tests/onglets/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { MIN_W, MAX_W, COMPACT_W, TOUCH, MAX_H, fit, column } = require("../../internal/web/static/tabs-core.js");
const { RAIL_W, describe } = require("../../internal/web/static/layout-core.js");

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
  assert.equal(f.icon, 24);
  assert.equal(f.font, 11);
  assert.equal(f.scroll, false);
});

test("icône et nom rétrécissent avec l'onglet", () => {
  const big = fit(13 * 70, 13, 0), small = fit(13 * 50, 13, 0);
  assert.ok(small.icon < big.icon, `${small.icon} < ${big.icon}`);
  assert.ok(small.font < big.font, `${small.font} < ${big.font}`);
  assert.ok(small.icon >= 14 && small.font >= 8);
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

test("deuxième ligne : seulement si elle est permise et si les onglets sont trop petits pour le doigt", () => {
  const avail = 374; // téléphone debout
  assert.equal(fit(avail, 11, 4).lines, 1, "une seule ligne par défaut");
  const f = fit(avail, 11, 4, 2);
  assert.equal(f.lines, 2);
  assert.ok(f.w >= TOUCH, "assez larges pour le doigt : " + f.w);
  assert.equal(f.compact, false, "les noms reviennent");
  assert.ok(f.w * 6 + 4 * 5 <= avail, "six onglets tiennent sur la première ligne");
  assert.equal(fit(804, 13, 4, 2).lines, 1, "tablette debout : une ligne suffit");
  assert.equal(fit(20, 13, 4, 2).scroll, true, "vraiment trop étroit : la liste défile");
  assert.equal(fit(20, 13, 4, 2).lines, 2, "jamais plus de lignes que permis");
});

test("rail : les onglets se partagent la hauteur", () => {
  const f = column(680, 13, 4, 4);
  assert.equal(f.h, Math.floor((680 - 4 * 12) / 13));
  assert.equal(f.paired, false);
  assert.equal(f.scroll, false);
  const big = column(1400, 13, 4, 4);
  assert.equal(big.h, MAX_H, "taille plafonnée");
  assert.ok(big.icon > f.icon && big.font >= f.font, "icône et nom suivent la hauteur");
});

test("rail trop court : les pages de l'application se rangent deux par deux", () => {
  const f = column(560, 13, 4, 4);
  assert.equal(f.paired, true);
  assert.equal(f.scroll, false);
  assert.ok(f.h >= TOUCH && f.h * 11 + 4 * 10 <= 560, "9 pages du Deck et 2 rangées de 2");
  const odd = column(500, 11, 4, 3);
  assert.equal(odd.paired, true, "nombre impair : la dernière rangée n'en a qu'un");
  assert.ok(odd.h * 10 + 4 * 9 <= 500);
  assert.equal(column(300, 13, 4, 0).paired, false, "rien à ranger par deux");
  assert.equal(column(300, 13, 4, 1).paired, false);
});

test("nombre impair d'onglets à ranger par deux : le dernier garde sa ligne", () => {
  const f = column(560, 12, 4, 3); // 9 pages du Deck, puis Vaisseau et Diagnostic côte à côte, et Son
  assert.equal(f.paired, true);
  assert.equal(f.h, 47, "onze lignes");
  assert.equal(f.scroll, false);
});

test("rail vraiment trop court : cibles de 44 px, et la liste défile", () => {
  const f = column(200, 13, 4, 4);
  assert.equal(f.h, TOUCH);
  assert.equal(f.scroll, true);
  assert.equal(column(undefined, 0).h, TOUCH, "valeurs absentes : pas de plantage");
  assert.equal(column(0, 5, 4, 2).scroll, true);
});

// Place réelle des onglets (style.css). Rail : hauteur moins les marges, la pastille « Jeu connecté »
// (72 px avec « auto coupé »), le plein écran (44 px) et le blason (122 px). Barre : largeur moins
// les marges, et moins l'état du jeu (260 px au plus) quand il est sur la même ligne.
function tabsRoom(v) {
  const d = describe(v.w, v.h);
  if (d.nav === "rail") return { d, avail: v.h - 12 - 72 - 44 - 12 - (d.brand ? 122 : 0) };
  return { d, avail: v.w - 16 - (d.stacked ? 0 : 260) };
}
const SCREENS = [
  ["tablette", 1180, 820, 13], ["iPad", 1024, 768, 13], ["iPad mini", 1133, 744, 13], ["iPad Pro", 1366, 1024, 13],
  ["PC", 1920, 1080, 13], ["téléphone couché", 844, 390, 10], ["téléphone debout", 390, 844, 10], ["petit téléphone", 360, 640, 10],
];

for (const [name, W, H, n] of SCREENS) {
  for (const v of [{ w: W, h: H }, { w: H, h: W }]) {
    test(`${name} ${v.w}×${v.h} : ${n} onglets tiennent sans défiler`, () => {
      const { d, avail } = tabsRoom(v);
      if (d.nav === "rail") {
        const f = column(avail, n, 4, 6), rows = f.paired ? n - 3 : n; // 6 onglets après ceux du Deck
        assert.equal(f.scroll, false, `défilement inutile (hauteur ${avail})`);
        assert.ok(f.h >= TOUCH && f.h * rows + 4 * (rows - 1) <= avail, `${f.h} × ${rows} dans ${avail}`);
        assert.ok(f.icon + f.font <= f.h, "icône et nom tiennent dans l'onglet");
        assert.ok(2 * TOUCH <= RAIL_W, "deux boutons côte à côte dans le rail");
      } else {
        const f = fit(avail, n, 4, d.stacked ? 2 : 1), per = Math.ceil(n / f.lines);
        assert.equal(f.scroll, false, `défilement inutile (largeur ${avail})`);
        assert.ok(f.w * per + 4 * (per - 1) <= avail, `${f.w} × ${per} dans ${avail}`);
        assert.ok(f.icon <= f.w, "l'icône tient dans l'onglet");
      }
    });
  }
}

test("rail d'un iPad : les neuf onglets remplissent la hauteur, Son contre le plein écran", () => {
  const avail = 700, gap = 4, f = column(avail, 9, gap, 6);
  assert.ok(f.h > 64 && f.h < MAX_H, `${f.h} px`);
  assert.equal(f.paired, false);
  const left = avail - (9 * f.h + 8 * gap);
  assert.ok(left >= 0 && left < 9, `${left} px de vide sous Son`);
});
