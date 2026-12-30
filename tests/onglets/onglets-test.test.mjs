// Onglets de test (nav.js), sous Node avec un faux document :
//   node --test tests/onglets/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "../aide/faux-dom.mjs";

const nav = readFileSync(new URL("../../internal/web/static/nav.js", import.meta.url), "utf8");
const line = (name) => nav.match(new RegExp(`^const ${name} = .*$`, "m"))[0];
const fn = (name) => nav.match(new RegExp(`^function ${name}\\([\\s\\S]*?^\\}`, "m"))[0];

test("Personnage et Vaisseau sont marqués « onglet de test », aucun autre", () => {
  const layout = { pages: [["perso", "Personnage"], ["vaisseau", "Vaisseau"], ["cockpit", "Cockpit"], ["mfd", "MFD"], /* anciennes pages d'un layout.json gardé : plus montrées */ ["diag", "Diagnostic"]].map(([id, title]) => ({ id, title, widgets: [] })) };
  const bar = run(["dom.js"], { app: { hello: { layout } } }, `
const DECK_PAGE = { id: "deck", title: "Deck" }, DIAG_PAGE = { id: "diag" }, SON_PAGE = { id: "son", title: "Son" }, PP_ICONS = {};
const deckPageTabs = () => [{ name: "Flight", label: "PILOTE" }, { name: "Ship", label: "BORD" }, { name: "On Foot", label: "À PIED" }];
const markTabs = () => {}, fitTabs = () => {};
${["TAB_SHORT", "DECK_APP_PAGES", "TEST_TABS"].map(line).join("\n")}
${nav.match(/^function pages\(.*$/m)[0]}
${["tabs", "buildTabs"].map(fn).join("\n")}
buildTabs();
$("#tabs");`);
  const id = (b) => b.dataset.deck || b.dataset.page, marked = bar.childNodes.filter((b) => b.classList.contains("tab-test"));
  assert.deepEqual(bar.childNodes.map(id), ["Flight", "Ship", "On Foot", "perso", "vaisseau", "diag", "son"]);
  assert.deepEqual(marked.map(id), ["perso", "vaisseau"]);
  assert.deepEqual(marked.map((b) => b.getAttribute("aria-label")), ["Personnage", "Vaisseau"].map((t) => t + ", onglet de test"));
  for (const b of bar.childNodes) if (!marked.includes(b)) assert.equal(b.getAttribute("aria-label"), null, id(b));
});
