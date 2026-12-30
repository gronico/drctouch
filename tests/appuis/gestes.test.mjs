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
  eject: { label: "Éjection", protect: "hold", hold_ms: 1500 }, ping: { label: "Ping" }, "sdk:ping": { label: "Ping" }, "sdk:limiter": { label: "Limiteur" }, "sdk:up": { label: "+", mode: "hold" }, "sdk:down": { label: "−", mode: "hold" },
  ...Object.fromEntries(["w", "s"].flatMap((n) => ["up", "down", "max", "min"].map((k) => [n + "_" + k, { label: n + k }]))), "sdk:w": { label: "Armes" }, "sdk:s": { label: "BCL" },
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
  getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 100, height: 100 }; }
  fire(type, at = {}) { if (this.isConnected) for (const f of this.on[type] || []) f({ type, pointerId: 1, preventDefault() {}, ...at }); }
  down(id = 1) { this.fire("pointerdown", { clientX: 50, clientY: 50, pointerId: id }); }
  slide(up, id = 1) { this.fire("pointermove", { clientX: 50, clientY: 50 - up, pointerId: id }); }
  up(id = 1) { this.fire("pointerup", { pointerId: id }); this.fire("lostpointercapture", { pointerId: id }); }
}

// Page ouverte sur la page « Flight » du Deck, liaison établie.
function open() {
  const pc = makePC(), sockets = [], timers = new Map(), docEvents = {}, root = new Node();
  let timerId = 0, clock = 0;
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
  node.keys.speed = new Node(); bindPress(node.keys.speed, null, () => ({ button: "sdk:limiter" }), { button: (s) => ({ button: s > 0 ? "sdk:up" : "sdk:down" }) });
  node.keys.focus = new Node(); bindPress(node.keys.focus, null, undefined, { button: (s) => ({ button: s > 0 ? "sdk:up" : "sdk:down" }) });
  node.keys.steady = new Node(); bindPress(node.keys.steady, null, () => ({ button: "sdk:limiter" }), { button: (s) => ({ button: s > 0 ? "sdk:up" : "sdk:down" }), steady: true });
  node.keys.doors = new Node(); bindPress(node.keys.doors, () => ({ button: "sdk:doors" }), () => ({ button: "sdk:locks" }));
  node.on = {};
  for (const n of ["w", "s"]) { const k = new Node(); node.on[n] = true; bindPress(k, () => ({ button: "sdk:" + n }), undefined, { levels: { up: n + "_up", down: n + "_down", max: n + "_max", min: n + "_min" }, can: () => node.on[n], segments: 8, box: k }); node.keys[n] = k; }
  return { widgets: [{ node, update() {} }], paths: [] };
}
${presses}
${["connect", "send", "onMessage"].map((n) => fn("app.js", n)).join("")}
${["everywhere", "showPage", "maybeFollow"].map((n) => fn("nav.js", n)).join("")}
${fn("buttons.js", "bindLong")}${fn("buttons.js", "makeButton")}${fn("deck-svg.js", "deckPress")}${fn("deck-svg.js", "bindPress")}
${["deckOpenPage", "deckAutoSwitch"].map((n) => fn("deck.js", n)).join("")}
({ app, deck, place, held, keyQueue, connect, showPage, makeButton, deckOpenPage, deckAutoSwitch });`, vm.createContext({
    PressCore: core("press-core.js"), LayoutCore: core("layout-core.js"), WidgetsCore: core("widgets-core.js"), WebSocket, Node, root, document, navigator: {}, performance: { now: () => clock }, location: { host: "pc" }, localStorage: { getItem: () => "jeton", setItem() {}, removeItem() {} },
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
    // Petits pas : un minuteur posé par un autre pendant l'attente part aussi à son heure.
    run(ms) { for (let t = 0; t < ms; t += 20) this.wait(20); },
    wait(ms) { clock += ms; for (const [id, t] of [...timers]) if ((t.left -= ms) <= 0) { timers.delete(id); t.f(); } pc.wait(ms); },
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

test("bloc de vol : appui, appui long et glissé, partis de VITESSE ou de la ligne BOOST, ne lancent jamais le boost", () => {
  const p = open(), { speed } = p.keys(); // relié comme le centre du bloc : ni appui court, ni bouton boost
  for (const y of [25, 85]) {
    const down = () => speed.fire("pointerdown", { clientX: 50, clientY: y, pointerId: 1 }), all = [];
    down(); p.wait(200); speed.up(); all.push(result(p));
    down(); p.wait(3000); speed.up(); all.push(result(p));
    for (const to of [y - 40, y + 40]) { down(); speed.fire("pointermove", { clientX: 50, clientY: to, pointerId: 1 }); p.wait(500); speed.up(); all.push(result(p)); }
    assert.equal(all[0], ""); assert.equal(all[1], "fait sdk:limiter"); assert.match(all[2], /sdk:up/); assert.match(all[3], /sdk:down/);
    assert.doesNotMatch(all.join(" "), /boost/);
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

// Moments (ms) où un bouton est pressé, au pas de 20 ms.
function presses_(p, button, ms) { const at = [], n0 = count(p, "press sdk:" + button); for (let t = 0; t <= ms; t += 20) { while (n0 + at.length < count(p, "press sdk:" + button)) at.push(t); p.wait(20); } return at; }

test("VITESSE, glisser : continue tant que le doigt reste, plus vite s'il est plus loin, jamais avec le temps", () => {
  for (const [way, button] of [[1, "up"], [-1, "down"]]) {
    const p = open(), { speed } = p.keys();
    speed.down(); speed.slide(18 * way); p.run(100);
    assert.equal(p.pc.got.length, 0, "petit tremblement : rien");
    speed.slide(30 * way); assert.equal(speed.dataset.level, 1);
    assert.deepEqual(presses_(p, button, 3000), [700, 1400, 2100, 2800], "près : coups espacés, cadence fixe");
    speed.slide(70 * way); assert.equal(speed.dataset.level, 2);
    const mid = presses_(p, button, 3000); assert.ok(mid.slice(1).every((t, i) => t - mid[i] === 360 || t - mid[i] === 340), "plus loin : plus rapprochés, " + mid);
    speed.slide(400 * way); assert.equal(speed.dataset.level, 3, "hors de la touche aussi"); assert.equal(speed.dataset.slide, button);
    p.run(600); const far = presses_(p, button, 3000); assert.ok(far.length >= 8 && far.slice(1).every((t, i) => [340, 360].includes(t - far[i])), "au bout : enchaînés, " + far);
    const held = p.pc.got.slice(-20); assert.ok(held.every((m, i) => m.startsWith(held[i % 2].split(" ")[0])), "un appui, un relâchement");
    speed.slide(30 * way); p.run(300); assert.equal(p.pc.got.at(-1), "release sdk:" + button, "revenu près : relâché, puis des coups espacés");
    speed.up(); assert.equal(count(p, "press sdk:" + button), count(p, "release sdk:" + button)); assert.equal(speed.dataset.slide, undefined);
    const end = p.pc.got.length; p.run(8000); assert.equal(p.pc.got.length, end, "plus rien ensuite");
    assert.equal(p.pc.got.some((m) => m.includes("limiter")), false, "ni appui long ni appui court");
  }
});

test("VITESSE, glisser : revenir au départ arrête, passer de l'autre côté inverse, jamais les deux ensemble", () => {
  const p = open(), { speed } = p.keys();
  speed.down(); speed.slide(150); p.run(200); assert.equal(p.pc.got.join(), "press sdk:up");
  speed.slide(85); assert.equal(speed.dataset.level, 3, "un doigt qui tremble ne change pas de niveau"); assert.equal(p.pc.got.length, 1);
  speed.slide(5); assert.equal(p.pc.got.at(-1), "release sdk:up"); assert.equal(speed.dataset.slide, ""); assert.equal(p.held.any(), true, "le doigt est encore là");
  p.run(2000); assert.equal(p.pc.got.length, 2);
  speed.slide(-150); p.run(200); speed.slide(150); assert.equal(p.pc.got.at(-1), "release sdk:down", "le jeu joue encore l'appui du bas : le haut attend");
  p.run(300); assert.deepEqual(p.pc.got.slice(-3), ["press sdk:down", "release sdk:down", "press sdk:up"]);
  speed.slide(-150, 2); assert.equal(p.pc.got.at(-1), "press sdk:up", "un second doigt ne compte pas");
  speed.up(); assert.equal(p.pc.got.at(-1), "release sdk:up"); assert.equal(p.held.any(), false);
});

test("VITESSE, glisser : réglage « steady », la cadence du bout dès le départ", () => {
  const p = open(), { steady } = p.keys();
  steady.down(); steady.slide(30); const at = presses_(p, "up", 1500);
  assert.ok(at.length >= 4 && at[1] - at[0] <= 360, at.join()); steady.up(); assert.equal(count(p, "press sdk:up"), count(p, "release sdk:up"));
});

test("VITESSE, glisser : toujours relâché, quelle que soit la fin", () => {
  for (const at of [30, 150]) for (const [name, stop] of [["geste repris par le système", (p, k) => k.fire("pointercancel")], ["page masquée", (p) => p.hide()], ["autre onglet", (p) => p.showPage("diag")]]) {
    const p = open(), { speed } = p.keys();
    speed.down(); speed.slide(at); stop(p, speed);
    assert.equal(p.pc.got.join(), "press sdk:up,release sdk:up", name); p.run(8000); assert.equal(p.pc.got.length, 2, name); assert.equal(p.held.any(), false, name);
  }
  const p = open(), { speed } = p.keys();
  speed.down(); speed.slide(150); p.run(100); p.cut(); p.pc.lost();
  const n = p.pc.got.length; p.run(500); p.connected(); p.run(8000); assert.equal(p.pc.got.length, n, "liaison perdue : plus rien au retour");
});

test("touche FOCUS : seul le glissé agit, comme sur VITESSE ; ni appui court ni appui long", () => {
  const p = open(), { focus } = p.keys();
  focus.down(); p.wait(300); focus.up(); assert.equal(result(p), "", "appui court");
  focus.down(); p.wait(3000); assert.equal(focus.classList.contains("holding"), false); assert.equal(result(p), "", "appui long");
  focus.slide(150); p.run(1500); focus.up();
  const ups = count(p, "press sdk:up");
  assert.ok(ups > 2, "continue tant que le doigt reste, même après un long appui"); assert.equal(count(p, "release sdk:up"), ups);
  p.run(2000); assert.equal(count(p, "press sdk:up"), ups, "doigt levé : arrêté");
  focus.down(); focus.slide(-30); p.run(900); focus.up(); assert.ok(count(p, "press sdk:down") >= 1); assert.equal(count(p, "press sdk:up"), ups);
});

test("VITESSE : l'appui long reste, et glisser après lui ne fait rien", () => {
  const p = open(), { speed } = p.keys();
  speed.down(); speed.slide(12); p.run(700); assert.equal(count(p, "press sdk:limiter"), 1);
  speed.slide(150); p.run(2000); speed.up(); assert.equal(p.pc.got.some((m) => /up|down/.test(m)), false);
});

test("un doigt tient une touche pendant qu'un autre glisse sur VITESSE", () => {
  const p = open(), { speed, brake } = p.keys();
  brake.down(1); speed.down(2); speed.slide(150, 2); p.run(1000);
  assert.ok(count(p, "press sdk:up") >= 2); assert.equal(count(p, "release sdk:brake"), 0, "l'autre touche reste tenue");
  brake.up(1); assert.equal(count(p, "release sdk:brake"), 1);
  const n = count(p, "press sdk:up"); p.run(1000); assert.ok(count(p, "press sdk:up") > n, "le glissé continue");
  speed.up(2); assert.equal(p.held.any(), false);
});

// ---------- Niveaux d'énergie : une boîte de 100 px, de y = 0 à 100, 8 segments de 12,5 px ; le glissé part à 22 px. ----------

// Faux clavier : répond ms après l'appui, comme le PC une fois les touches relâchées ; status : la réponse. Note les appuis et vérifie qu'un seul est en cours.
function keyboard(p, ms = 60) {
  const kb = { sent: [], at: [], status: "KEYS_SENT", now: 0, busy: null };
  let seen = p.pc.got.length;
  kb.run = (total) => { for (let t = 0; t < total; t += 10) {
    p.wait(10); kb.now += 10;
    kb.look();
    if (kb.busy && kb.now >= kb.busy.end) { const id = kb.busy.id; kb.busy = null; p.keyQueue.done(id, kb.status); kb.look(); }
  } };
  kb.look = () => { for (const m of p.pc.got.slice(seen)) { seen++; if (!/^press [ws]_/.test(m)) continue; assert.equal(kb.busy, null, "deux frappes en même temps"); kb.sent.push(m.slice(6)); kb.at.push(kb.now); kb.busy = { id: p.app.reqId, end: kb.now + (/max|min/.test(m) ? 800 : ms) }; } };
  kb.take = () => kb.sent.splice(0).join(" ");
  return kb;
}
// Le doigt se pose à y et va aux hauteurs données.
const press = (k, y, id = 1) => k.fire("pointerdown", { clientX: 50, clientY: y, pointerId: id }), to = (k, y, id = 1) => k.fire("pointermove", { clientX: 50, clientY: y, pointerId: id });

test("niveau : un appui par segment parcouru, le premier au départ du glissé, un seul à la fois ; un appui court allume ou coupe", () => {
  const p = open(), { w } = p.keys(), kb = keyboard(p);
  press(w, 90); to(w, 70); kb.run(300); assert.equal(kb.take(), "", "20 px : pas encore un glissé");
  to(w, 67); kb.run(300); assert.equal(kb.take(), "w_up");
  to(w, 40); w.up(); kb.run(2000); assert.equal(kb.take(), "w_up w_up", "ce qui est dû part après le lever, puis plus rien");
  assert.ok(kb.at.slice(1).every((t, i) => t - kb.at[i] >= 120), "60 ms de frappe, puis 60 ms de repos : " + kb.at);
  press(w, 10); to(w, 45); w.up(); kb.run(1000); assert.equal(kb.take(), "w_down w_down");
  assert.equal(count(p, "press sdk:w"), 0, "un glissé n'allume ni ne coupe");
  press(w, 50); to(w, 45); w.up(); kb.run(300); assert.equal(count(p, "press sdk:w"), 1); assert.equal(kb.take(), "");
});

test("niveau : sur une boîte haute, le glissé part au premier segment et suit leur hauteur", () => {
  const p = open(), { w } = p.keys(), kb = keyboard(p);
  w.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 200, height: 200 }); // segments de 25 px
  press(w, 190); to(w, 166); kb.run(300); assert.equal(kb.take(), ""); to(w, 164); kb.run(300); assert.equal(kb.take(), "w_up");
  to(w, 141); kb.run(300); assert.equal(kb.take(), ""); to(w, 90); w.up(); kb.run(2000); assert.equal(kb.take(), "w_up w_up w_up");
});

test("niveau : le doigt revient, les appuis pas encore partis sont annulés", () => {
  const p = open(), { w } = p.keys(), kb = keyboard(p);
  press(w, 95); to(w, 10); kb.run(20); to(w, 74); kb.run(1500);
  assert.equal(kb.take(), "w_up", "six segments voulus, un parti, retour au premier");
  to(w, 95); kb.run(1500); assert.equal(kb.take(), "w_down", "puis vers le bas depuis là");
  w.up(); kb.run(500); assert.equal(kb.take(), "");
});

test("niveau : sorti par le haut ou par le bas, un seul MAX ou MIN, compté depuis le bord ensuite", () => {
  const p = open(), { w } = p.keys(), kb = keyboard(p);
  press(w, 60); to(w, -5); kb.run(3000); to(w, -80); kb.run(1000); to(w, -3); to(w, 5); to(w, -6); kb.run(3000);
  assert.equal(kb.take(), "w_max", "pas de répétition dehors, ni en tremblant sur le bord");
  to(w, 30); kb.run(1000); assert.equal(kb.take(), "w_down w_down");
  to(w, 130); kb.run(3000); assert.equal(kb.take(), "w_min"); w.up(); kb.run(1000); assert.equal(kb.take(), "");
  assert.equal(count(p, "press sdk:w"), 0);
});

test("niveau : deux boîtes en même temps, les frappes alternent sans se mêler", () => {
  const p = open(), { w, s } = p.keys(), kb = keyboard(p);
  press(w, 90, 1); press(s, 10, 2); to(w, 40, 1); to(s, 60, 2); kb.run(2000);
  assert.equal(kb.take(), "w_up s_down w_up s_down w_up s_down");
});

test("niveau : système coupé, le glissé ne fait rien, pas même l'allumer ; coupé en route, il s'arrête", () => {
  const p = open(), { w } = p.keys(), kb = keyboard(p), node = p.app.widgets[0].node;
  node.on.w = false; press(w, 90); to(w, 20); node.on.w = true; to(w, 10); w.up(); kb.run(1000);
  assert.equal(kb.take(), ""); assert.equal(count(p, "press sdk:w"), 0);
  press(w, 95); to(w, 10); kb.run(20); node.on.w = false; kb.run(1000); w.up(); assert.equal(kb.take(), "w_up");
});

test("niveau : refusé par le PC, un seul essai ; trop rapproché, refait ; sans réponse ou page quittée, abandonné", () => {
  const p = open(), { w } = p.keys(), kb = keyboard(p);
  kb.status = "NOT_FOREGROUND"; press(w, 95); to(w, 10); kb.run(1500); to(w, -5); kb.run(1500); w.up(); assert.equal(kb.take(), "w_up", "jeu pas au premier plan");
  kb.status = "DEBOUNCED"; press(w, 90); to(w, 65); kb.run(65); kb.status = "KEYS_SENT"; kb.run(1000); w.up(); assert.equal(kb.take(), "w_up w_up");
  press(w, 95); to(w, 10); kb.run(20); p.hide(); kb.run(1500); assert.equal(kb.take(), "w_up", "page masquée : le reste n'est pas envoyé");
  press(w, 95); to(w, 60); p.wait(3000); kb.busy = null; kb.run(500); assert.equal(count(p, "press w_up"), 5, "sans réponse : plus rien pour ce geste");
});
