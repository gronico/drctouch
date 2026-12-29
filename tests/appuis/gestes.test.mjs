// Gestes sur les boutons (buttons.js) et les touches du Deck (deck-svg.js), sous Node : node --test tests/appuis/
// Le vrai code de la page contre un faux PC, qui compte le temps d'un appui long comme le vrai
// (internal/actions/press.go). Un élément retiré de la page ne reçoit plus aucun événement, comme dans
// un navigateur : c'est ce qui laissait une éjection interrompue aller à son terme.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const STATIC = new URL("../../internal/web/static/", import.meta.url);
const read = (name) => readFileSync(new URL(name, STATIC), "utf8");
// Une fonction de tête de fichier, telle qu'elle est servie.
function fn(file, name) {
  const src = read(file), from = src.indexOf(`\nfunction ${name}(`), to = src.indexOf("\n}\n", from);
  assert.ok(from >= 0 && to > from, `${name} introuvable dans ${file}`);
  return src.slice(from, to + 3);
}
const buttons = read("buttons.js");
const presses = buttons.slice(buttons.indexOf("const pending = new Map();"), buttons.indexOf("const LONG_MS"));
assert.ok(presses.includes("function startPress("), "startPress introuvable");

const BUTTONS = {
  "sdk:eject": { label: "Éjection", protect: "hold", hold_ms: 1500 }, "sdk:brake": { label: "Freins", mode: "hold" }, "sdk:gear": { label: "Train" },
  eject: { label: "Éjection", protect: "hold", hold_ms: 1500 }, ping: { label: "Ping" }, "sdk:ping": { label: "Ping" }, "sdk:limiter": { label: "Limiteur" },
  "sdk:doors": { label: "Portes" }, "sdk:locks": { label: "Verrous" },
};

// Faux PC : appuis en cours, et ce qui arrive vraiment dans le jeu (done).
function makePC() {
  const held = new Map(), got = [], done = [];
  return {
    got, done,
    receive(m) {
      if (this.deaf) return; // messages perdus en route
      if (m.t === "mode") done.push(`mode ${m.name} ${m.on}`);
      const def = BUTTONS[m.button];
      if (!def) return;
      got.push(`${m.t} ${m.button}`);
      if (m.t === "press") {
        if (held.has(m.button)) return; // HOLDING
        if (def.protect) held.set(m.button, def.hold_ms);
        else if (def.mode === "hold") held.set(m.button, Infinity);
        else done.push("fait " + m.button);
      } else if (held.delete(m.button)) done.push((def.protect ? "annulé " : "relâché ") + m.button);
    },
    wait(ms) { for (const [b, left] of [...held]) if (left > ms) held.set(b, left - ms); else { held.delete(b); done.push("fait " + b); } },
    // Le PC s'aperçoit que l'appareil est parti (engine.ReleaseAll).
    lost() { for (const b of [...held.keys()]) { held.delete(b); done.push("rendu " + b); } },
  };
}

class Node {
  constructor() { this.cls = new Set(); this.on = {}; this.kids = []; this.dataset = {}; this.isConnected = false; this.style = { setProperty() {} }; }
  get classList() { const c = this.cls; return { add: (...x) => x.forEach((n) => c.add(n)), remove: (...x) => x.forEach((n) => c.delete(n)), contains: (n) => c.has(n), toggle: (n, v) => (v ? c.add(n) : c.delete(n)) }; }
  addEventListener(t, f) { (this.on[t] ||= []).push(f); }
  setAttribute() {}
  setPointerCapture() {}
  append(...n) { for (const x of n) { this.kids.push(x); x.isConnected = true; } }
  replaceChildren() { for (const x of this.kids) x.isConnected = false; this.kids = []; }
  // Retiré de la page : plus aucun événement.
  getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 100 }; }
  fire(type, at = {}) { if (this.isConnected) for (const f of this.on[type] || []) f({ type, pointerId: 1, preventDefault() {}, ...at }); }
  down() { this.fire("pointerdown"); }
  up() { this.fire("pointerup"); this.fire("lostpointercapture"); }
}

// Page ouverte sur la page « Flight » du Deck, liaison établie.
function open() {
  const pc = makePC(), sockets = [], timers = new Map(), docEvents = {}, root = new Node();
  let timerId = 0;
  class WebSocket {
    static OPEN = 1;
    constructor() { this.readyState = 0; sockets.push(this); }
    send(m) { assert.equal(this.readyState, 1); pc.receive(JSON.parse(m)); }
    close() {}
  }
  const document = { visibilityState: "visible", addEventListener: (t, f) => (docEvents[t] ||= []).push(f) };
  const core = (name) => createRequire(import.meta.url)("../../internal/web/static/" + name);
  const page = vm.runInContext(`"use strict";
const TOKEN_KEY = "t", PAGE_KEY = "p", DECK_PAGE_KEY = "d", LONG_MS = 700, DECK_PAGE = { id: "deck" };
const app = { ws: null, hello: null, page: null, widgets: [], modes: {}, values: {}, state: { merge: (v) => Object.assign(app.values, v), hasUnder: () => false }, reqId: 0, retry: 500, pingTimer: 0 };
const deck = { page: "Flight", auto: true, manual: null, data: { switch: { manual: "stay" } }, tracker: { observe: () => place.changed } };
const place = { changed: false, want: null, deck: true }; // ce que décident les règles de page ; deck : onglet Deck présent
// Décor : tout ce que les gestes ne touchent pas.
const el = () => new Node(), $ = () => root, get = () => undefined, hasDeck = () => place.deck;
const tabs = () => [DECK_PAGE, { id: "diag", widgets: [] }], pickPage = () => app.page || "deck";
const deckModel = () => ({ pages: [{ name: "Flight" }, { name: "Ship" }] }), deckResolved = () => place.want;
function markTabs() {} function revealTab() {} function render() {} function renderChanges() {} function renderEvents() {} function setAttr() {} function buildTabs() {} function toast() {}
function setLink() {} function showPairing() {} function makeWidget() {}
// Une page du Deck : éjection, freins et train, reliés par le vrai bindPress.
function makeDeckPage() {
  const node = new Node();
  node.keys = {};
  for (const name of ["eject", "brake", "gear"]) { const k = new Node(); bindPress(k, () => ({ button: "sdk:" + name })); node.keys[name] = k; }
  node.keys.ping = new Node(); bindPress(node.keys.ping, () => ({ button: "sdk:ping" }), "autoping");
  node.keys.speed = new Node(); bindPress(node.keys.speed, null, () => ({ button: "sdk:limiter" }));
  node.keys.doors = new Node(); bindPress(node.keys.doors, () => ({ button: "sdk:doors" }), () => ({ button: "sdk:locks" }));
  return { widgets: [{ node, update() {} }], paths: [] };
}
${presses}
${["connect", "send", "onMessage"].map((n) => fn("app.js", n)).join("")}
${["everywhere", "showPage", "maybeFollow"].map((n) => fn("nav.js", n)).join("")}
${fn("buttons.js", "bindLong")}${fn("buttons.js", "makeButton")}${fn("deck-svg.js", "bindPress")}
${["deckOpenPage", "deckAutoSwitch"].map((n) => fn("deck.js", n)).join("")}
({ app, deck, place, held, connect, showPage, makeButton, deckOpenPage, deckAutoSwitch });`, vm.createContext({
    PressCore: core("press-core.js"), LayoutCore: core("layout-core.js"), WidgetsCore: core("widgets-core.js"), WebSocket, Node, root, document, navigator: {}, location: { host: "pc" }, localStorage: { getItem: () => "jeton", setItem() {}, removeItem() {} },
    setTimeout: (f, ms) => { timers.set(++timerId, { f, left: ms }); return timerId; }, clearTimeout: (id) => timers.delete(id), setInterval: () => 0, clearInterval() {},
  }));
  const opened = () => { const ws = sockets.at(-1); ws.readyState = 1; ws.onopen(); };
  const connected = () => {
    const ws = sockets.at(-1);
    if (ws.readyState !== 1) opened();
    ws.onmessage({ data: JSON.stringify({ t: "hello", device: {}, buttons: BUTTONS, layout: {} }) });
  };
  page.connect();
  connected();
  return {
    ...page, pc, opened, connected, timers,
    // Touches affichées en ce moment. Comme dans la page : les touches sont sur la page tant que leur façade y est.
    keys() { const n = page.app.widgets[0].node; for (const k of Object.values(n.keys)) Object.defineProperty(k, "isConnected", { get: () => n.isConnected, configurable: true }); return n.keys; },
    button(w) { const { node } = page.makeButton(w); node.isConnected = true; return node; },
    wait(ms) { for (const [id, t] of [...timers]) if ((t.left -= ms) <= 0) { timers.delete(id); t.f(); } pc.wait(ms); },
    // Horloge de la page : les règles de page sont relues à chaque dessin.
    tick() { page.deckAutoSwitch(Date.now()); },
    delta(values) { sockets.at(-1).onmessage({ data: JSON.stringify({ t: "delta", values }) }); },
    cut() { const ws = sockets.at(-1); ws.readyState = 3; ws.onclose({ code: 1006 }); },
    hide() { document.visibilityState = "hidden"; for (const f of docEvents.visibilitychange) f(); document.visibilityState = "visible"; for (const f of docEvents.visibilitychange) f(); },
  };
}
const result = (p) => p.pc.done.splice(0).join(", ");
const count = (p, m) => p.pc.got.filter((x) => x === m).length;

test("rien ne change : un appui long va à son terme, malgré les dessins de la page", () => {
  const p = open(), { eject } = p.keys();
  eject.down();
  for (let i = 0; i < 14; i++) { p.wait(100); p.tick(); }
  assert.equal(result(p), "", "1,4 s : pas encore");
  p.wait(100);
  assert.equal(result(p), "fait sdk:eject");
  eject.up();
  assert.equal(result(p), "", "le relâchement qui suit n'annule rien");
  assert.equal(count(p, "press sdk:eject"), 1);
});

test("page automatique pendant un appui long : elle attend le doigt, et le lever annule bien", () => {
  const p = open(), { eject } = p.keys();
  eject.down();
  p.wait(500);
  Object.assign(p.place, { changed: true, want: "Ship" });
  p.tick();
  assert.equal(p.deck.page, "Flight", "la touche reste sous le doigt");
  eject.up();
  assert.equal(result(p), "annulé sdk:eject");
  p.tick();
  assert.equal(p.deck.page, "Ship", "la page change ensuite");
  p.wait(5000);
  assert.equal(result(p), "", "l'éjection ne part pas");
  assert.equal(count(p, "release sdk:eject"), 1);
});

test("page automatique pendant un appui long tenu jusqu'au bout : l'action part, puis la page change", () => {
  const p = open(), { eject } = p.keys();
  eject.down();
  Object.assign(p.place, { changed: true, want: "Ship" });
  p.tick();
  p.wait(1500);
  assert.equal(result(p), "fait sdk:eject");
  eject.up();
  p.tick();
  assert.equal(p.deck.page, "Ship");
});

test("page automatique pendant un bouton maintenu : tenu jusqu'au lever du doigt", () => {
  const p = open(), { brake } = p.keys();
  brake.down();
  Object.assign(p.place, { changed: true, want: "Ship" });
  p.tick();
  p.wait(3000);
  assert.equal(result(p), "");
  brake.up();
  assert.equal(result(p), "relâché sdk:brake");
  p.tick();
  assert.equal(p.deck.page, "Ship");
  p.keys().brake.down();
  p.keys().brake.up();
  assert.equal(result(p), "relâché sdk:brake", "le bouton n'est pas resté bloqué");
});

test("page changée à la main pendant un appui long : annulé tout de suite, une seule fois", () => {
  for (const change of [(p) => p.deckOpenPage("Ship", true), (p) => p.showPage("diag"), (p) => p.showPage("deck")]) {
    const p = open(), { eject } = p.keys();
    eject.down();
    p.wait(500);
    change(p);
    assert.equal(result(p), "annulé sdk:eject");
    eject.up(); // la touche n'est plus là
    p.wait(5000);
    assert.equal(result(p), "");
    assert.equal(count(p, "release sdk:eject"), 1);
  }
});

test("page changée à la main pendant un bouton maintenu : relâché, et utilisable ensuite", () => {
  const p = open();
  p.keys().brake.down();
  p.deckOpenPage("Ship", true);
  assert.equal(result(p), "relâché sdk:brake");
  p.keys().brake.down();
  p.keys().brake.up();
  assert.equal(result(p), "relâché sdk:brake");
});

test("page inconnue demandée : rien ne change, l'appui continue", () => {
  const p = open();
  p.keys().eject.down();
  p.showPage("absente");
  p.deckOpenPage("Absente", true);
  p.wait(1500);
  assert.equal(result(p), "fait sdk:eject");
});

test("nouveau hello pendant l'appui : la page est refaite, l'appui est annulé", () => {
  const p = open();
  p.keys().eject.down();
  p.connected();
  assert.equal(result(p), "annulé sdk:eject");
  p.wait(5000);
  assert.equal(result(p), "");
  assert.equal(count(p, "release sdk:eject"), 1);
});

test("liaison perdue pendant l'appui, PC pas encore au courant : annulé dès la reconnexion", () => {
  for (const lift of ["pendant la coupure", "après la reconnexion", "jamais"]) {
    const p = open(), { eject } = p.keys();
    eject.down();
    p.cut();
    assert.equal(eject.cls.has("holding"), false, "la jauge s'arrête");
    if (lift === "pendant la coupure") eject.up();
    p.wait(500); // délai de reconnexion
    p.connected();
    if (lift === "après la reconnexion") eject.up();
    assert.equal(result(p), "annulé sdk:eject", lift);
    p.wait(5000);
    assert.equal(result(p), "", lift);
    assert.equal(count(p, "release sdk:eject"), 1, lift);
  }
});

test("liaison perdue, PC au courant : il a déjà tout rendu, le relâchement en retard ne fait rien", () => {
  const p = open(), { eject, brake } = p.keys();
  eject.down(); brake.down();
  p.cut();
  p.pc.lost();
  assert.equal(result(p), "rendu sdk:eject, rendu sdk:brake");
  p.wait(500);
  p.connected();
  p.wait(5000);
  assert.equal(result(p), "");
  assert.equal(count(p, "release sdk:brake"), 0);
});

test("même bouton touché avant la fin de la reconnexion : la durée repart de zéro", () => {
  const p = open(), { eject } = p.keys();
  eject.down();
  p.cut();
  eject.up();
  p.wait(500);
  p.opened(); // liaison rouverte, page pas encore refaite par le PC
  eject.down();
  assert.equal(result(p), "annulé sdk:eject", "l'ancien appui ne sert pas au nouveau");
  p.wait(1400);
  assert.equal(result(p), "", "1,9 s depuis le premier appui, 1,4 s depuis le second");
  p.wait(100);
  assert.equal(result(p), "fait sdk:eject");
});

test("relâchement perdu dans la coupure : l'appui est annulé à la reconnexion", () => {
  const p = open(), { eject } = p.keys();
  eject.down();
  p.pc.deaf = true; // le Wi-Fi est tombé, la page ne le sait pas encore
  p.wait(200);
  eject.up();
  p.cut();
  p.pc.deaf = false;
  p.wait(500);
  p.connected();
  assert.equal(result(p), "annulé sdk:eject");
  p.wait(5000);
  assert.equal(result(p), "");
});

test("appui pendant la coupure : jamais parti, donc jamais relâché", () => {
  const p = open(), { eject } = p.keys();
  p.cut();
  eject.down();
  p.wait(500);
  p.connected();
  p.wait(5000);
  assert.equal(p.pc.got.join(), "");
});

test("page masquée pendant l'appui : annulé, et la touche répond dès le retour", () => {
  const p = open(), { eject, brake } = p.keys();
  eject.down(); brake.down();
  p.hide(); // le doigt se lève pendant ce temps, sans événement
  assert.equal(result(p), "annulé sdk:eject, relâché sdk:brake");
  p.wait(5000);
  assert.equal(result(p), "");
  eject.down();
  p.wait(1500);
  assert.equal(result(p), "fait sdk:eject", "premier appui après le retour");
});

test("rotation et redimensionnement : la page n'est pas refaite, l'appui continue", () => {
  const code = fn("screen.js", "screenChanged") + fn("nav.js", "fitTabs") + fn("nav.js", "revealTab") + fn("deck.js", "fitDeck");
  for (const bad of ["showPage(", "deckOpenPage(", "replaceChildren(", "held."]) assert.equal(code.includes(bad), false, bad);
});

test("deux doigts : chaque bouton suit le sien", () => {
  const p = open(), { eject, brake, gear } = p.keys();
  eject.down(); brake.down(); gear.down(); gear.up();
  assert.equal(result(p), "fait sdk:gear");
  brake.up();
  assert.equal(result(p), "relâché sdk:brake");
  Object.assign(p.place, { changed: true, want: "Ship" });
  p.tick();
  assert.equal(p.deck.page, "Flight", "un doigt reste posé");
  p.wait(1500);
  assert.equal(result(p), "fait sdk:eject", "l'autre doigt n'a rien annulé");
});

test("deux doigts sur la même touche : un seul appui, un seul relâchement", () => {
  const p = open(), { eject } = p.keys();
  eject.down(); eject.down();
  assert.equal(count(p, "press sdk:eject"), 1);
  eject.up(); eject.up();
  assert.equal(result(p), "annulé sdk:eject");
  assert.equal(count(p, "release sdk:eject"), 1);
});

test("geste repris par le système (pointercancel) : annulé", () => {
  const p = open(), { eject } = p.keys();
  eject.down();
  eject.fire("pointercancel");
  assert.equal(result(p), "annulé sdk:eject");
});

test("boutons hors du Deck (Vaisseau, Diagnostic) : mêmes règles", () => {
  const p = open();
  let b = p.button({ button: "eject" });
  b.down();
  p.showPage("diag");
  assert.equal(result(p), "annulé eject");
  b = p.button({ button: "eject" });
  b.down();
  p.hide();
  assert.equal(result(p), "annulé eject");
  b.down();
  p.wait(1500);
  assert.equal(result(p), "fait eject");
  b.up();
  b.down(); b.up();
  assert.equal(result(p), "annulé eject");
});

test("sans le Deck, le suivi du mode opérateur attend aussi le doigt", () => {
  const p = open(), b = p.button({ button: "eject" });
  p.place.deck = false;
  p.app.follow = true;
  p.app.hello.layout = { follow: { path: "mode", pages: { SCM: "diag" } } };
  b.down();
  p.delta({ mode: "SCM" });
  assert.equal(p.app.page, "deck");
  assert.equal(result(p), "", "l'appui continue");
  b.up();
  assert.equal(result(p), "annulé eject");
  p.delta({ autre: 1 });
  assert.equal(p.app.page, "diag");
});

test("bouton à automatisme (ping) : appui court, appui long, et rien si la page change ou se masque", () => {
  const p = open(), b = p.button({ button: "ping", long: "autoping" });
  b.down();
  p.wait(300);
  b.up();
  assert.equal(result(p), "fait ping");
  b.down();
  p.wait(700);
  assert.equal(result(p), "mode autoping true");
  b.up();
  assert.equal(result(p), "", "appui long déjà traité");
  for (const leave of [() => p.hide(), () => p.showPage("diag")]) {
    b.down();
    leave();
    p.wait(2000);
    assert.equal(result(p), "");
  }
});

test("touche VITESSE du Deck : l'appui long bascule le limiteur une fois, le court et l'interrompu ne font rien", () => {
  const p = open(), { speed } = p.keys();
  speed.down(); p.wait(300); speed.up();
  assert.equal(result(p), "", "appui court : la touche se lit seulement");
  speed.down(); p.wait(700);
  assert.equal(result(p), "fait sdk:limiter");
  p.wait(3000); speed.up();
  assert.equal(result(p), "", "une seule fois, même si le doigt reste");
  for (const stop of [() => speed.fire("pointermove", { clientX: 101, clientY: 50 }), () => speed.fire("pointercancel"), () => p.hide()]) {
    speed.down(); p.wait(300); stop(); p.wait(2000); speed.up();
    assert.equal(result(p), "");
  }
});

test("touche PORTES du Deck : court pour les portes, long pour les verrous, jamais les deux", () => {
  const p = open(), { doors } = p.keys();
  doors.down(); p.wait(300); doors.up();
  assert.equal(result(p), "fait sdk:doors");
  for (let i = 0; i < 2; i++) { // verrouiller, puis déverrouiller
    doors.down(); p.wait(700);
    assert.equal(result(p), "fait sdk:locks");
    p.wait(3000); doors.up();
    assert.equal(result(p), "", "une seule fois, sans toucher aux portes");
  }
  doors.down(); p.wait(300); doors.fire("pointermove", { clientX: 101, clientY: 50 }); p.wait(2000); doors.up();
  assert.equal(result(p), "", "doigt sorti : rien");
});

test("touche PING du Deck : court, long, doigt sorti, geste interrompu", () => {
  const p = open(), { ping } = p.keys();
  ping.down();
  p.wait(300);
  assert.equal(result(p), "", "rien avant de savoir si l'appui est long");
  ping.up();
  assert.equal(result(p), "fait sdk:ping");
  ping.down();
  p.wait(700);
  ping.up();
  assert.equal(result(p), "mode autoping true", "un appui long n'envoie pas de ping en plus");
  p.app.modes.autoping = { on: true };
  ping.down(); ping.up();
  assert.equal(result(p), "fait sdk:ping", "appui court inchangé pendant l'automatique");
  ping.down();
  p.wait(700);
  ping.up();
  assert.equal(result(p), "mode autoping false");
  for (const stop of [() => ping.fire("pointermove", { clientX: 101, clientY: 50 }), () => ping.fire("pointercancel"), () => p.hide()]) {
    ping.down();
    ping.fire("pointermove", { clientX: 90, clientY: 50 });
    assert.equal(ping.cls.has("holding"), true, "le doigt bouge sur la touche : l'appui continue");
    stop();
    assert.equal(ping.cls.has("holding"), false);
    p.wait(2000);
    ping.up();
    assert.equal(result(p), "");
  }
});
