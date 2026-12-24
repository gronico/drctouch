// Roue d'actions et d'émotes (wheel-core.js, wheel.js), sous Node : node --test tests/roue/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runPage } from "../aide/faux-dom.mjs";

const { MENUS, menu, kindFor, sectors } = createRequire(import.meta.url)("../../internal/web/static/wheel-core.js");
const deckJson = JSON.parse(readFileSync(new URL("../../internal/config/defaults/deck.json", import.meta.url), "utf8"));
const known = Object.fromEntries(Object.keys(deckJson.actions).map((a) => ["sdk:" + a, { label: a }]));

test("chaque action de la roue existe dans le jeu, une seule fois par roue", () => {
  for (const [kind, cats] of Object.entries(MENUS)) {
    const all = cats.flatMap((c) => c.actions);
    assert.equal(new Set(all).size, all.length, kind);
    for (const a of all) assert.ok(deckJson.actions[a], a);
    for (const c of cats) assert.ok(c.actions.length <= 10, `${c.label} : parts trop fines pour un doigt`);
  }
  const emotes = Object.keys(deckJson.actions).filter((a) => a.startsWith("emote_"));
  assert.deepEqual(MENUS.emotes.flatMap((c) => c.actions).sort(), emotes.sort(), "toutes les émotes");
});

test("jamais une action protégée ni inconnue du PC", () => {
  const some = { ...known, "sdk:v_lights": { protect: "hold" } };
  delete some["sdk:v_atc_request"];
  const actions = menu("ship", some).flatMap((c) => c.actions);
  assert.ok(!actions.includes("v_lights") && !actions.includes("v_atc_request") && actions.includes("v_toggle_landing_system"));
  assert.deepEqual(menu("ship", {}), []);
});

test("roue choisie selon la place du joueur", () => {
  assert.equal(kindFor("SEATED", true), "ship");
  assert.equal(kindFor("ON_FOOT", false), "emotes");
  assert.equal(kindFor("SEATED", false), "emotes", "assis au bar");
});

test("parts : la première en haut, dans le sens horaire, dans l'anneau", () => {
  const s = sectors(4, 100, 200, 200);
  assert.deepEqual(s.map((x) => [Math.round(x.x), Math.round(x.y)]), [[200, 50], [350, 200], [200, 350], [50, 200]]);
  for (const x of sectors(1, 100, 200, 200)) assert.ok(!/NaN/.test(x.path));
});

test("page : catégorie puis action, envoyée au PC comme une touche du Deck", () => {
  const p = runPage(["deck-core.js", "deck-svg.js", "wheel-core.js", "wheel.js"], { device: {}, buttons: known }, `openWheel, closeWheel, wheelButton,
    setup(data) { globalThis.deck.data = data; }, unused: (globalThis.deck = { data: null }, globalThis.actionLabel = (n) => n, globalThis.sdkButton = (n) => "sdk:" + n)`);
  const root = p.document.querySelector("#wheel"), box = p.document.querySelector("#wheel-box");
  root.hidden = true;
  p.openWheel("emotes");
  assert.equal(root.hidden, true, "profils pas encore là");
  p.setup(deckJson);
  p.openWheel("emotes");
  assert.equal(root.hidden, false);
  const cats = () => box.all("wheel-cat"), acts = () => box.all("wheel-act");
  assert.equal(cats().length, 4);
  cats()[1].fire("click");
  assert.ok(cats()[1].classList.contains("current"));
  assert.equal(acts()[0].getAttribute("aria-label"), "emote_cheer");
  acts()[0].fire("pointerdown", { pointerId: 1 });
  acts()[0].fire("pointerup");
  assert.equal(p.sent.filter((m) => m.t === "press").map((m) => m.button).join(), "sdk:emote_cheer");
  box.one("wheel-close").fire("click");
  assert.equal(root.hidden, true);
  assert.equal(box.childNodes.length, 0);
});
