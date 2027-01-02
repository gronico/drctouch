// Page Diagnostic (nav.js, debug.js), sous Node avec un faux document : node --test tests/debug/
// Un seul onglet : les cartes de layout.json, puis tout ce que DRCTouch reçoit et sait faire.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runPage } from "../aide/faux-dom.mjs";

const NAV = readFileSync(new URL("../../internal/web/static/nav.js", import.meta.url), "utf8");
// Une fonction de tête de fichier, telle qu'elle est servie.
function fn(name) {
  const from = NAV.indexOf(`\nfunction ${name}(`), to = NAV.indexOf("\n}\n", from);
  assert.ok(from >= 0 && to > from, `${name} introuvable dans nav.js`);
  return NAV.slice(from, to + 3);
}

// Page retirée des onglets, encore dans un layout.json gardé.
const VAISSEAU = { id: "vaisseau", title: "Vaisseau", widgets: [{ type: "value", path: "vehicle.speed" }] };
const DIAG = { id: "diag", title: "Diagnostic", widgets: [{ type: "link", label: "Liaison" }, { type: "value", label: "FPS", path: "game.debug.fps" }, { type: "events", label: "Journal" }] };
const ALL = "dbg-bar dbg-info dbg-modes dbg-tel dbg-btns dbg-btns dbg-sdk";

// Page aux vrais onglets (tabs, pickPage, showPage), avec ces pages dans layout.json.
function open(layoutPages = [VAISSEAU, DIAG]) {
  const hello = {
    version: "0.0.0", device: { name: "Test" }, layout: { pages: layoutPages },
    buttons: { gear: { label: "Train", native: "v_gear" }, "sdk:v_gear": { label: "v_gear" } },
    debug: { telemetry: [{ path: "vehicle.speed", kind: "number" }], actions: [{ name: "v_gear", button: "sdk:v_gear" }], game_actions: [], modes: ["keepalive", "autoping"] },
  };
  const p = runPage(["layout-core.js", "ship.js", "widgets.js", "debug.js"], hello, `nav: (() => {
const place = { saved: null };
const DECK_PAGE = { id: "deck", title: "Deck" }, SON_PAGE = { id: "son", title: "Son" }, DECK_APP_PAGES = ["diag"];
const makeSonPage = () => ({ widgets: [makeWidget({ type: "value", path: "vehicle.speed" })], paths: ["vehicle.speed"] }); // une carte de décor
const localStorage = { getItem: () => place.saved, setItem(_, v) { place.saved = v; } };
${nav.match(/^const DIAG_KEY = .*\nconst diagShown = .*$/m)[0]}
const makePanels = () => null, everywhere = () => [], markTabs = () => {}, revealTab = () => {};
${["tabs", "pickPage", "showPage"].map(fn).join("")}
return { place, tabs, pickPage, showPage };
})()`);
  const root = p.document.querySelector("#page");
  return {
    ...p, root,
    show: (id) => p.nav.showPage(id),
    // L'image suivante, puis ce qu'elle a remis à plus tard.
    settle() { p.frame(); p.later(); p.frame(); },
    // Ce que montre la page, dans l'ordre : type d'une carte, ou nom d'une section de la suite.
    shown: () => root.childNodes.map((n) => (n.className.includes("dbg ") ? n.className.split(" ").at(-1) : n.dataset.type)).join(" "),
    tabs: () => p.nav.tabs().map((t) => t.id).join(" "),
    asked: () => p.sent.filter((m) => m.t === "subscribe").at(-1),
  };
}

test("onglets : un seul Diagnostic, Son en dernier", () => {
  assert.equal(open().tabs(), "deck diag son");
});

test("onglets : Personnage, Vaisseau, Cockpit et MFD d'un ancien layout.json ne reviennent pas ; un appareil resté dessus rouvre le Deck", () => {
  const p = open([{ id: "perso", title: "Personnage", widgets: [] }, VAISSEAU, { id: "cockpit", title: "Cockpit", widgets: [] }, { id: "mfd", title: "MFD", widgets: [] }, DIAG]);
  assert.equal(p.tabs(), "deck diag son");
  for (const old of ["perso", "vaisseau", "cockpit", "mfd"]) { p.nav.place.saved = old; assert.equal(p.nav.pickPage(), "deck"); }
});

test("les cartes d'abord, la suite après leur première image", () => {
  const p = open();
  p.show("diag");
  assert.equal(p.shown(), "link value events");
  p.settle();
  assert.equal(p.shown(), "link value events " + ALL);
  assert.equal(p.root.all("dbg-row").length, 1);
});

test("abonnement : tout l'état pour Diagnostic, ses chemins seulement pour une autre page", () => {
  const p = open();
  p.show("diag");
  assert.equal(p.asked().page, "diag");
  assert.equal(JSON.stringify(p.asked().paths), '[""]');
  p.show("son");
  assert.equal(JSON.stringify(p.asked().paths), '["vehicle.speed"]');
});

test("les cartes du haut et la suite vivent ensemble", () => {
  const p = open();
  p.show("diag");
  p.settle();
  p.onMessage({ t: "state", values: { "game.debug.fps": 72, "vehicle.speed": 12 } });
  p.frame();
  assert.match(p.root.childNodes[1].textContent, /72/);
  assert.equal(p.root.one("dbg-val").textContent, "12");
});

test("ni le journal ni la liaison ne sont montrés deux fois", () => {
  const p = open();
  p.show("diag");
  p.settle();
  const names = () => p.root.one("dbg-info").all("grp-name").map((n) => n.textContent);
  assert.equal(p.root.all("events").length, 1);
  assert.equal(names().includes("Liaison"), false);
  assert.ok(names().includes("Latence"), "le reste y est");
});

test("page quittée avant la suite : rien ne s'ajoute à la suivante, ni en double au retour", () => {
  const p = open();
  p.show("diag");
  p.show("son");
  p.settle();
  assert.equal(p.shown(), "value");
  p.show("diag");
  p.show("son");
  p.show("diag");
  p.settle();
  assert.equal(p.shown(), "link value events " + ALL);
});

test("reconnexion sur Diagnostic : tout revient d'un coup, à la même place", () => {
  const p = open();
  p.show("diag");
  p.settle();
  p.root.scrollTop = 4000;
  p.show("diag");
  assert.equal(p.shown(), "link value events " + ALL);
  assert.equal(p.root.scrollTop, 4000);
});

test("une autre page s'ouvre en haut, même si la précédente avait défilé", () => {
  const p = open();
  p.show("diag");
  p.settle();
  p.root.scrollTop = 4000;
  p.show("son");
  assert.equal(p.root.scrollTop, 0);
});

test("layout.json sans page Diagnostic, ou réduite : la suite reste là, avec liaison et journal", () => {
  const p = open([VAISSEAU]);
  assert.equal(p.tabs(), "deck diag son");
  p.show("diag");
  p.settle();
  assert.equal(p.shown(), ALL + " dbg-events");
  assert.equal(p.root.one("dbg-info").one("grp-name").textContent, "Liaison");
  const q = open([{ id: "diag", title: "À moi", widgets: [{ type: "value", label: "FPS", path: "game.debug.fps" }] }]);
  q.show("diag");
  q.settle();
  assert.equal(q.shown(), "value " + ALL + " dbg-events");
});

test("appareil resté sur l'ancien onglet Debug : Diagnostic s'ouvre", () => {
  const p = open();
  p.nav.place.saved = "debug";
  assert.equal(p.nav.pickPage(), "diag");
  p.nav.place.saved = "son";
  assert.equal(p.nav.pickPage(), "son");
  p.nav.place.saved = "inconnue";
  assert.equal(p.nav.pickPage(), "deck");
});
