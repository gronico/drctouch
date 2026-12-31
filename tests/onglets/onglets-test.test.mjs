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
${line("DECK_APP_PAGES")}
${nav.match(/^function pages\(.*$/m)[0]}
${["tabs", "buildTabs"].map(fn).join("\n")}
buildTabs();
$("#tabs");`);
  const id = (b) => b.dataset.deck || b.dataset.page;
  assert.deepEqual(bar.childNodes.map(id), ["Flight", "Ship", "On Foot", "Misc", "diag", "son"]);
  for (const b of bar.childNodes) assert.ok(!b.className.includes("tab-test"), id(b) + " : plus de rayures");
});
