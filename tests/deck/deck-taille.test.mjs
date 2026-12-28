// Taille des touches du Deck (fitDeck, deck.js), sous Node avec une page de taille choisie :
//   node --test tests/deck/
// La façade doit tenir dans la page sans la faire défiler, marges comprises : en plein écran sur iPad,
// l'une d'elles laisse la place de la croix de Safari, sur un bord qui dépend de ⟲.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { run } from "../aide/faux-dom.mjs";

const DeckCore = createRequire(import.meta.url)("../../internal/web/static/deck-core.js");
const { decks } = JSON.parse(readFileSync(new URL("../../internal/config/defaults/deck.json", import.meta.url)));
const read = (f) => readFileSync(new URL("../../internal/web/static/" + f, import.meta.url), "utf8");
const fn = (src, name) => { const m = src.match(new RegExp(`^function ${name}\\([\\s\\S]*?^\\}`, "m")); assert.ok(m, name); return m[0] + "\n"; };
const HEAD = Number(read("deck.js").match(/^const DECK_HEAD_H = (\d+);/m)[1]);

// Page de w × h (marges comprises, comme clientWidth) ; pad : marges [haut, droite, bas, gauche].
function open(m, w, h, pad = [4, 4, 4, 4], shown = undefined) {
  const listeners = {}, view = { w, h, pad }, props = {}, classes = new Set();
  const side = (k) => { const i = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"].indexOf(k); return i < 0 ? "" : view.pad[i] + "px"; };
  const app = { page: "deck" };
  const page = run(["dom.js"], {
    DeckCore, app, window: { addEventListener: (type, f) => { listeners[type] = f; } }, getComputedStyle: () => new Proxy({}, { get: (_, k) => side(k) }), view,
    face: { style: { setProperty: (k, v) => { props[k] = v; } }, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } }, model: m, shown,
  }, `const DECK_HEAD_H = ${HEAD};
Object.defineProperties($("#page"), { clientWidth: { get: () => view.w }, clientHeight: { get: () => view.h } });
${fn(read("deck.js"), "fitDeck")}
fitDeck(face, model, shown);
({ fitDeck });`);
  return { ...page, app, view, tight: () => classes.has("tight"), k: () => parseFloat(props["--k"]), fire: (type) => listeners[type]() };
}
// Place prise par la façade et le choix du modèle.
const used = (m, k, page) => { const u = DeckCore.faceUnits(m, page); return { w: u.across * k, h: u.down * k + HEAD }; };
const CROSS = { haut: [64, 4, 4, 4], bas: [4, 4, 64, 4] };

test("chaque page de chaque modèle tient dans l'écran, avec ou sans la croix de Safari", () => {
  // iPad couché avec le rail, iPad debout avec la barre, grand écran.
  for (const [w, h] of [[924, 768], [1080, 820], [820, 1064], [1820, 1080]]) {
    for (const [name, pad] of Object.entries({ normale: [4, 4, 4, 4], ...CROSS })) {
      for (const m of decks) for (const page of m.pages) {
        const k = open(m, w, h, pad, page).k(), u = used(m, k, page), where = `${m.id}/${page.name}, ${w} × ${h}, ${name}`;
        assert.ok(k >= 40 && k <= 150, `${where} : ${k}`);
        if (k === 40) continue; // plus petite taille permise : la page défile
        assert.ok(u.w <= w - pad[1] - pad[3], `${where} : ${u.w} de large`);
        assert.ok(u.h <= h - pad[0] - pad[2], `${where} : ${u.h} de haut`);
      }
    }
  }
});

test("la croix arrive ou s'en va : les touches changent de taille", () => {
  const p = open(decks.find((d) => d.id === "mini"), 924, 400), before = p.k();
  p.view.pad = CROSS.haut;
  p.fire("drctouch-rotation");
  const during = p.k();
  assert.ok(during < before, `${before} puis ${during}`);
  p.view.pad = [4, 4, 4, 4];
  p.fire("resize");
  assert.equal(p.k(), before);
  p.view.h = 300;
  p.app.page = "diag";
  p.fire("resize");
  assert.equal(p.k(), before, "autre page affichée : rien à refaire");
});

test("molettes : ◀ ● ▶ tant qu'ils tiennent sous la bande, sinon l'appui seul", () => {
  const plus = decks.find((d) => d.id === "plus");
  for (const [w, h, tight] of [[1080, 820, false], [820, 1064, false], [768, 900, false], [744, 1017, false], [390, 688, true], [844, 334, false]]) {
    const p = open(plus, w, h), k = p.k(), dial = (w - 8 - k * (0.44 + 3 * 0.12)) / 4;
    assert.equal(p.tight(), tight, `${w} × ${h}`);
    assert.equal(dial >= 3 * 44 + 2 * 6, !tight, `${w} × ${h} : ${dial} px par molette`);
  }
  const p = open(plus, 1080, 820);
  p.view.w = 390;
  p.fire("resize");
  assert.equal(p.tight(), true, "suit la taille de la page");
  assert.equal(open(decks.find((d) => d.id === "mobile"), 390, 688).tight(), false, "sans molettes");
});

test("choix gardé par l'appareil : modèle retiré remplacé d'après l'écran, modèle personnalisé gardé", () => {
  const code = read("deck.js").match(/^const deckModel = [\s\S]*?^};/m)[0];
  const pick = (model, w, h, list = decks) => run([], {
    DeckCore, deck: { model, data: { decks: list } }, viewSize: () => ({ w, h }), LayoutCore: { room: (a, b) => ({ w: a, h: b }) }, DECK_HEAD_H: HEAD, DECK_PAD: 8,
  }, code + "\ndeckModel().id;");
  for (const gone of ["xl", "mk2", "galleon", ""]) {
    assert.equal(pick(gone, 1080, 820), "tablette", `« ${gone} » sur une tablette`);
    assert.equal(pick(gone, 390, 760), "mobile", `« ${gone} » sur un téléphone`);
  }
  assert.equal(pick("mini", 1080, 820), "mini", "modèle encore là : gardé");
  assert.equal(pick("xl", 1080, 820, [...decks, { id: "xl", columns: 7, rows: 4, pages: [] }]), "xl", "deck.json personnalisé");
});

// screen.js : la place de la croix est prise au passage en plein écran, parfois après « resize ».
test("plein écran : le Deck est prévenu quand la croix arrive ou s'en va, une fois", () => {
  const events = [], state = { full: false, ios: true };
  const { update, html } = run(["dom.js"], {
    state, Event: class { constructor(type) { this.type = type; } }, window: { dispatchEvent: (e) => events.push(e.type) },
  }, `document.documentElement = document.createElement("html");
const fs = { element: () => (state.full ? {} : null), standalone: () => false }, isIOS = () => state.ios;
${fn(read("screen.js"), "updateFullscreenButton")}
({ update: updateFullscreenButton, html: document.documentElement });`);
  update();
  assert.deepEqual(events, [], "rien n'a changé");
  state.full = true;
  update(); update();
  assert.equal(html.classList.contains("fs-ios"), true);
  assert.deepEqual(events, ["drctouch-rotation"]);
  state.full = false;
  update();
  assert.equal(html.classList.contains("fs-ios"), false);
  assert.equal(events.length, 2);
  Object.assign(state, { full: true, ios: false });
  update();
  assert.equal(events.length, 2, "pas de croix hors de l'iPad");
});
