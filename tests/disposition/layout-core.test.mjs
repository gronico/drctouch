// Tests unitaires de la disposition de la page (layout-core.js), sous Node :
//   node --test tests/disposition/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { TABLET_MIN, RAIL_W, BRAND_MIN_H, CMDS_MIN, describe, isPhone, room, cross, zones } = require("../../internal/web/static/layout-core.js");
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
  assert.deepEqual(d, { nav: "bar", stacked: false, size: "phone", orient: "paysage", narrow: false, short: true, tiny: false, brand: false });
});

test("limites : tablette dès 600 px, blason dès 860 px de haut, page carrée en paysage", () => {
  assert.equal(describe(TABLET_MIN + 200, TABLET_MIN).size, "tablet");
  assert.equal(describe(TABLET_MIN + 200, TABLET_MIN - 1).size, "phone");
  assert.equal(describe(1366, BRAND_MIN_H).brand, true);
  assert.equal(describe(1366, BRAND_MIN_H - 1).brand, false);
  assert.equal(describe(900, 900).orient, "paysage");
  assert.equal(describe(520, 900).narrow, true);
  assert.equal(describe(521, 900).narrow, false);
  assert.deepEqual([[360, 640], [375, 680], [375, 681], [640, 360]].map(([w, h]) => describe(w, h).tiny), [true, true, false, false], "petit téléphone debout");
});

test("place laissée au contenu : l'écran moins le bandeau et le rail ou la barre", () => {
  assert.deepEqual(room(1180, 820), { w: 1180 - RAIL_W, h: 820 - 57 });
  for (const [w, h] of [[820, 1180], [390, 844], [844, 390]]) {
    const r = room(w, h);
    assert.equal(r.w, w, "la barre prend toute la largeur");
    assert.ok(r.h < h && r.h > h / 2, `${w}×${h} : ${r.h}`);
  }
  assert.ok(room(390, 844).h < 844 - 116, "deux lignes d'onglets sur téléphone debout");
});

test("téléphone ou tablette : l'écran d'un appareil tactile, la page d'un PC", () => {
  const view = (w, h) => ({ w, h }), screen = (width, height) => ({ width, height });
  for (const [w, h, phone] of [[390, 844, true], [360, 740, true], [430, 932, true], [744, 1133, false], [768, 1024, false], [1180, 820, false], [600, 960, false], [599, 960, true]]) {
    assert.equal(isPhone(true, screen(w, h), view(w, h)), phone, `${w}×${h}`);
    assert.equal(isPhone(true, screen(h, w), view(h, w)), phone, `${h}×${w} : même réponse une fois tourné`);
    assert.equal(isPhone(true, screen(w, h), view(h, w)), phone, "iPad : l'écran garde ses côtés quand la page tourne");
  }
  // Tablette tactile : clavier, barres du navigateur, zoom ou partage de l'écran ne changent rien.
  for (const v of [view(1280, 380), view(800, 540), view(533, 853)]) assert.equal(isPhone(true, screen(1280, 800), v), false, `${v.w}×${v.h}`);
  // PC : la fenêtre compte.
  assert.equal(isPhone(false, screen(1920, 1080), view(1600, 900)), false);
  assert.equal(isPhone(false, screen(1920, 1080), view(500, 900)), true, "fenêtre réduite");
  // Écran inconnu : d'après la page.
  assert.equal(isPhone(true, undefined, view(390, 700)), true);
  assert.equal(isPhone(true, screen(0, 0), view(1180, 820)), false);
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

test("boutons à la suite : une zone de commandes, avec son titre", () => {
  const b = "button", z = (types) => zones(types).map((x) => (x.cmds ? "C" : "") + x.from + "-" + x.to).join(" ");
  assert.equal(z(["value", b, b, b, "gauge"]), "0-1 C1-4 4-5");
  assert.equal(z(["value", "heading", b, b, b]), "0-1 C1-5", "le titre entre dans la zone");
  assert.equal(z([b, b, b, "heading", b, b, b, b]), "C0-3 C3-8", "deux zones, une par titre");
  assert.equal(z([b, b, "value", b]), "0-1 1-2 2-3 3-4", "un ou deux boutons restent parmi les cartes");
  assert.equal(z(["heading", b, b]), "0-1 1-2 2-3");
  assert.equal(z(["heading", "heading", b, b, b]), "0-1 C1-5", "seul le titre juste au-dessus");
  assert.equal(z(["heading"]), "0-1");
  assert.equal(z([]), "");
  assert.equal(CMDS_MIN, 3);
});

test("layout.json livré : chaque carte est posée une seule fois, dans l'ordre", () => {
  const layout = JSON.parse(readFileSync(new URL("../../internal/config/defaults/layout.json", import.meta.url), "utf8"));
  for (const p of layout.pages) {
    let next = 0;
    for (const z of zones(p.widgets.map((w) => w.type))) {
      assert.equal(z.from, next, p.id);
      assert.ok(z.to > z.from, p.id);
      next = z.to;
    }
    assert.equal(next, p.widgets.length, p.id);
  }
  const ship = layout.pages.find((p) => p.id === "vaisseau").widgets.map((w) => w.type);
  assert.equal(zones(ship).filter((z) => z.cmds).length, 2, "Vaisseau : commandes, puis commandes protégées");
});
