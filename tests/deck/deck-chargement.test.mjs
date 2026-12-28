// Chargement des profils du Deck (deck.js), sous Node avec un faux document et un faux PC :
//   node --test tests/deck/
// deck.json illisible : le PC répond 404. La page doit le dire et réessayer de temps en temps ; elle
// redemandait les profils sans arrêt, dès la réponse précédente.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { run } from "../aide/faux-dom.mjs";

const { modelId } = createRequire(import.meta.url)("../../internal/web/static/deck-core.js");

const source = readFileSync(new URL("../../internal/web/static/deck.js", import.meta.url), "utf8");
// Une fonction de deck.js, telle quelle.
const fn = (name) => { const m = source.match(new RegExp(`^function ${name}\\([\\s\\S]*?^\\}`, "m")); assert.ok(m, name); return m[0] + "\n"; };
const retry = source.match(/^const DECK_RETRY_MS = (\d+);/m);

// Onglet Deck ouvert ; replies : réponses du PC, dans l'ordre (la dernière se répète).
function open(replies) {
  const timers = [], shown = [];
  let asked = 0;
  const page = run(["dom.js"], {
    fetch: async () => { const r = replies[Math.min(asked++, replies.length - 1)]; if (r instanceof Error) throw r; return r; },
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, shown, modelId,
  }, `const app = { page: "deck", hello: null }, deck = { data: null, loading: null, error: "" };
const DeckCore = { Tracker: class {}, modelId, savedModel: () => "" }, deckShape = () => "", DECK_MODEL_KEY = "m", localStorage = {};
${retry[0]}
// Page affichée : celle d'avant est retirée. Avec les profils, le vrai dessin commence : pas ici.
function showPage() {
  for (const n of shown) n.isConnected = false;
  if (deck.data) { shown.push({ textContent: "touches" }); return; }
  const node = makeDeckPage().widgets[0].node;
  node.isConnected = true;
  shown.push(node);
}
${fn("loadDeckData")}${fn("makeDeckPage")}
({ app, deck, showPage });`);
  const settle = async () => { for (let i = 0; i < 50; i++) await null; };
  return { ...page, timers, shown, settle, asked: () => asked, text: () => shown.at(-1).textContent };
}
const missing = { ok: false, status: 404 }, good = { ok: true, status: 200, json: async () => ({ decks: [], switch: {} }) };

test("deck.json illisible : un seul essai, le message, puis un nouvel essai bien plus tard", async () => {
  const p = open([missing]);
  p.showPage();
  assert.match(p.text(), /Chargement/);
  await p.settle();
  assert.equal(p.asked(), 1, "une seule demande : la page ne boucle pas");
  assert.match(p.text(), /indisponible.*404/);
  assert.equal(p.timers.length, 1);
  assert.ok(p.timers[0].ms >= 5000, `${p.timers[0].ms} ms`);
  p.timers.shift().f();
  await p.settle();
  assert.equal(p.asked(), 2);
  assert.match(p.text(), /indisponible/, "le message reste pendant l'essai suivant");
  assert.equal(p.timers.length, 1, "un seul essai prévu à la fois");
});

test("deck.json réparé ou PC revenu : le Deck s'affiche à l'essai suivant", async () => {
  for (const first of [missing, new Error("réseau coupé")]) {
    const p = open([first, good]);
    p.showPage();
    await p.settle();
    p.timers.shift().f();
    await p.settle();
    assert.equal(p.text(), "touches");
    assert.equal(p.timers.length, 0, "plus rien à redemander");
  }
});

test("page quittée pendant l'attente : rien n'est redemandé", async () => {
  const p = open([missing]);
  p.showPage();
  await p.settle();
  p.shown.at(-1).isConnected = false;
  p.app.page = "diag";
  p.timers.shift().f();
  await p.settle();
  assert.equal(p.asked(), 1);
});

test("deck.json personnalisé avec l'ancien identifiant plus-xl : lu comme tablette", async () => {
  const p = open([{ ok: true, status: 200, json: async () => ({ decks: [{ id: "plus-xl" }, { id: "xl" }], switch: {} }) }]);
  p.showPage();
  await p.settle();
  assert.equal(p.deck.data.decks.map((d) => d.id).join(" "), "tablette xl");
});
