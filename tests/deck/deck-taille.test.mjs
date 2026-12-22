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
function open(m, w, h, pad = [4, 4, 4, 4]) {
  const listeners = {}, view = { w, h, pad }, props = {};
  const side = (k) => { const i = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"].indexOf(k); return i < 0 ? "" : view.pad[i] + "px"; };
  const app = { page: "deck" };
  const page = run(["dom.js"], {
    DeckCore, app, window: { addEventListener: (type, f) => { listeners[type] = f; } }, getComputedStyle: () => new Proxy({}, { get: (_, k) => side(k) }), view,
    face: { style: { setProperty: (k, v) => { props[k] = v; } } }, model: m,
  }, `const DECK_HEAD_H = ${HEAD};
Object.defineProperties($("#page"), { clientWidth: { get: () => view.w }, clientHeight: { get: () => view.h } });
${fn(read("deck.js"), "fitDeck")}
fitDeck(face, model);
({ fitDeck });`);
  return { ...page, app, view, k: () => parseFloat(props["--k"]), fire: (type) => listeners[type]() };
}
// Place prise par la façade et le choix du modèle.
const used = (m, k) => { const u = DeckCore.faceUnits(m); return { w: u.across * k, h: u.down * k + HEAD }; };
const CROSS = { haut: [64, 4, 4, 4], bas: [4, 4, 64, 4] };

test("chaque modèle tient dans la page, avec ou sans la croix de Safari", () => {
  // iPad couché avec le rail, iPad debout avec la barre, grand écran.
  for (const [w, h] of [[924, 768], [1080, 820], [820, 1064], [1820, 1080]]) {
    for (const [name, pad] of Object.entries({ normale: [4, 4, 4, 4], ...CROSS })) {
      for (const m of decks) {
        const k = open(m, w, h, pad).k(), u = used(m, k), where = `${m.id}, ${w} × ${h}, ${name}`;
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
