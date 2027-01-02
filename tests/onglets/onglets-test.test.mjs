// Barre des onglets (nav.js), sous Node avec un faux document :
//   node --test tests/onglets/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "../aide/faux-dom.mjs";

const nav = readFileSync(new URL("../../internal/web/static/nav.js", import.meta.url), "utf8");
const line = (name) => nav.match(new RegExp(`^const ${name} = .*$`, "m"))[0];
const fn = (name) => nav.match(new RegExp(`^function ${name}\\([\\s\\S]*?^\\}`, "m"))[0];

test("les pages du Deck, puis Diagnostic et Son : Personnage et Vaisseau d'un layout.json gardé ne sont plus montrées", () => {
  const layout = { pages: [["perso", "Personnage"], ["vaisseau", "Vaisseau"], ["cockpit", "Cockpit"], ["mfd", "MFD"], ["diag", "Diagnostic"]].map(([id, title]) => ({ id, title, widgets: [] })) };
  const bar = run(["dom.js"], { app: { hello: { layout } } }, `
const DECK_PAGE = { id: "deck", title: "Deck" }, DIAG_PAGE = { id: "diag" }, SON_PAGE = { id: "son", title: "Son" }, PP_ICONS = {};
const deckPageTabs = () => [{ name: "Flight", label: "PILOTE" }, { name: "Ship", label: "BORD" }, { name: "On Foot", label: "À PIED" }, { name: "Misc", label: "DIVERS" }];
const markTabs = () => {}, fitTabs = () => {};
const localStorage = { getItem: () => null };
${line("DECK_APP_PAGES")}
${line("DIAG_KEY")}
${line("diagShown")}
${nav.match(/^function pages\(.*$/m)[0]}
${["tabs", "buildTabs"].map(fn).join("\n")}
buildTabs();
$("#tabs");`);
  const id = (b) => b.dataset.deck || b.dataset.page;
  assert.deepEqual(bar.childNodes.map(id), ["Flight", "Ship", "On Foot", "Misc", "diag", "son"]);
  for (const b of bar.childNodes) assert.ok(!b.className.includes("tab-test"), id(b) + " : plus de rayures");
});

test("DEBUG : l'onglet Diagnostic se cache et revient, réglage gardé ; un appareil resté dessus rouvre le Deck", () => {
  const saved = {}, p = run(["dom.js"], { app: { hello: { layout: { pages: [{ id: "diag", title: "Diagnostic", widgets: [] }] } } }, saved }, `
const localStorage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; } }, PAGE_KEY = "page";
const DECK_PAGE = { id: "deck", title: "Deck" }, DIAG_PAGE = { id: "diag" }, SON_PAGE = { id: "son", title: "Son" }, PP_ICONS = {};
const deckPageTabs = () => [{ name: "Misc", label: "DIVERS" }], markTabs = () => {}, fitTabs = () => {}, render = () => {};
${line("DECK_APP_PAGES")}
${line("DIAG_KEY")}
${line("diagShown")}
${nav.match(/^function pages\(.*$/m)[0]}
${["tabs", "pickPage", "buildTabs", "showDiag"].map(fn).join("\n")}
buildTabs();
({ showDiag, pickPage, diagShown, names: () => $("#tabs").childNodes.map((b) => b.dataset.deck || b.dataset.page).join(" ") });`);
  assert.equal(p.names(), "Misc diag son", "visible au départ");
  saved.page = "diag"; assert.equal(p.pickPage(), "diag");
  p.showDiag(false);
  assert.equal(p.names(), "Misc son"); assert.equal(p.diagShown(), false); assert.equal(saved["drctouch.diagnostic"], "0");
  assert.equal(p.pickPage(), "deck"); saved.page = "debug"; assert.equal(p.pickPage(), "deck");
  p.showDiag(true);
  assert.equal(p.names(), "Misc diag son"); assert.equal(p.pickPage(), "diag");
});
