// « Afficher les appuis » (fingers.js) et son interrupteur dans la page Diagnostic (debug.js), sous Node
// avec un faux document : node --test tests/doigts/
import { test } from "node:test";
import assert from "node:assert/strict";
import { Node, makeDocument, run, runPage } from "../aide/faux-dom.mjs";

// La page avec fingers.js seul. saved : réglage gardé par l'appareil.
function open(saved = null) {
  const store = { value: saved }, timers = [], listeners = {};
  const document = Object.assign(makeDocument(), {
    documentElement: new Node("html"),
    addEventListener(type, f) { (listeners[type] ||= []).push(f); },
  });
  const p = run(["dom.js", "fingers.js"], {
    document, setTimeout: (f) => timers.push(f),
    localStorage: { getItem: (k) => (k === "drctouch.fingers" ? store.value : null), setItem(k, v) { assert.equal(k, "drctouch.fingers"); store.value = v; } },
  }, "({ fingers, setFingers });");
  const html = document.documentElement;
  // Événement pointer vu par le document. Le navigateur l'envoie avant l'événement touch.
  const pointer = (type, target, t, more) => { for (const f of listeners[type] || []) f({ target, pointerId: 100 + t.identifier, pointerType: "touch", isPrimary: false, clientX: t.clientX, clientY: t.clientY, ...more }); };
  return {
    ...p, store, document,
    dots: () => html.all("finger"),
    down: () => html.all("finger").filter((d) => !d.classList.contains("up")),
    pointer,
    // Le doigt touches.at(-1) se pose sur target ; touches : tous les doigts posés à cet instant.
    start(target, ...touches) {
      pointer("pointerdown", target, touches.at(-1), { isPrimary: touches.length === 1 });
      target.fire("touchstart", { touches });
    },
    hide() { document.visibilityState = "hidden"; for (const f of listeners.visibilitychange) f({}); },
    later() { for (const f of timers.splice(0)) f(); },
  };
}
const at = (identifier, clientX, clientY) => ({ identifier, clientX, clientY });
const place = (dot) => dot.style.transform;

test("éteint par défaut : aucun rond, aucun écouteur sur les boutons", () => {
  const p = open(), button = new Node("button");
  assert.equal(p.fingers.on, false);
  p.start(button, at(1, 10, 20));
  assert.equal(p.dots().length, 0);
  assert.deepEqual(Object.keys(button.listeners), []);
});

test("réglage gardé par l'appareil", () => {
  assert.equal(open("1").fingers.on, true);
  assert.equal(open("0").fingers.on, false);
  const p = open();
  p.setFingers(true);
  assert.equal(p.store.value, "1");
  p.setFingers(false);
  assert.equal(p.store.value, "0");
});

test("le rond se pose sous le doigt, le suit, puis s'efface", () => {
  const p = open("1"), button = new Node("button");
  p.start(button, at(1, 10, 20));
  assert.equal(p.dots().length, 1, "un seul rond pour pointerdown et touchstart");
  assert.equal(place(p.dots()[0]), "translate(10px, 20px)");
  button.fire("touchmove", { touches: [at(1, 30, 45)] });
  assert.equal(p.dots().length, 1, "le même rond");
  assert.equal(place(p.dots()[0]), "translate(30px, 45px)");
  button.fire("touchend", { touches: [] });
  assert.equal(p.down().length, 0);
  assert.equal(p.dots().length, 1, "encore là, le temps de s'effacer");
  p.later();
  assert.equal(p.dots().length, 0);
});

test("deux doigts : deux ronds, chacun levé à son tour", () => {
  const p = open("1"), a = new Node("button"), b = new Node("button");
  p.start(a, at(1, 10, 10));
  p.start(b, at(1, 10, 10), at(2, 90, 90));
  assert.equal(p.down().length, 2);
  a.fire("touchend", { touches: [at(2, 90, 90)] });
  assert.equal(p.down().length, 1);
  assert.equal(place(p.down()[0]), "translate(90px, 90px)");
});

test("la page défile : le navigateur arrête les événements pointer, le rond suit toujours le doigt", () => {
  const p = open("1"), row = new Node("div");
  p.start(row, at(1, 10, 200));
  p.pointer("pointercancel", row, at(1, 10, 190));
  assert.equal(p.down().length, 1);
  row.fire("touchmove", { touches: [at(1, 10, 120)] });
  assert.equal(place(p.down()[0]), "translate(10px, 120px)");
});

// Touches PILOTE, BORD, À PIED, SOCIAL dans le Deck : la page est refaite dès pointerdown, avant touchstart.
test("touche de page du Deck, retirée avant touchstart : le rond est là, suit le doigt et s'efface", () => {
  const p = open("1"), key = new Node("button"), page = new Node("main");
  p.pointer("pointerdown", key, at(1, 40, 60), { isPrimary: true });
  assert.equal(p.down().length, 1, "aucun événement touch reçu");
  p.pointer("pointermove", page, at(1, 44, 66));
  assert.equal(place(p.down()[0]), "translate(44px, 66px)");
  p.pointer("pointerup", page, at(1, 44, 66));
  assert.equal(p.down().length, 0);
  p.later();
  assert.equal(p.dots().length, 0);
  // Même chose si le navigateur prévient quand même la touche retirée : toujours un seul rond.
  p.start(key, at(2, 40, 60));
  assert.equal(p.dots().length, 1);
  p.pointer("pointerup", page, at(2, 40, 60));
  key.fire("touchend", { touches: [] });
  assert.equal(p.down().length, 0);
});

test("la souris ne montre rien", () => {
  const p = open("1");
  p.pointer("pointerdown", new Node("button"), at(1, 10, 10), { pointerType: "mouse", isPrimary: true });
  assert.equal(p.dots().length, 0);
});

test("relâchement perdu, geste repris par le système, page masquée ou mode coupé : aucun rond ne reste", () => {
  const p = open("1"), button = new Node("button");
  p.start(button, at(1, 10, 10));
  p.start(button, at(2, 50, 50)); // le doigt 1 n'est plus posé
  assert.equal(p.down().length, 1);
  button.fire("touchcancel", { touches: [] });
  assert.equal(p.down().length, 0);
  p.pointer("pointerdown", button, at(3, 10, 10), { isPrimary: true });
  p.pointer("pointerdown", button, at(4, 80, 80), { isPrimary: true }); // nouveau premier doigt : le 3 s'est levé sans prévenir
  assert.equal(p.down().length, 1);
  p.hide();
  assert.equal(p.down().length, 0);
  p.start(button, at(5, 10, 10));
  p.setFingers(false);
  assert.equal(p.down().length, 0);
  button.fire("touchmove", { touches: [at(5, 20, 20)] });
  assert.equal(p.down().length, 0, "mode coupé pendant l'appui : le doigt n'est plus suivi");
});

test("interrupteur dans la page Diagnostic, permis aussi en lecture seule, sans message au PC", () => {
  const hello = { version: "0.0.0", device: { name: "Test", role: "view" }, buttons: {}, layout: { pages: [] }, debug: {} };
  const p = runPage(["ship.js", "power.js", "widgets.js", "fingers.js", "debug.js"], hello, "makeDebugSections, fingers");
  const widgets = p.makeDebugSections([]);
  p.updateWidgets(widgets);
  const button = widgets.map((w) => w.node).find((n) => n.className.includes("dbg-local")).one("check");
  assert.equal(button.getAttribute("aria-pressed"), "false");
  assert.notEqual(button.disabled, true);
  button.fire("click");
  assert.equal(p.fingers.on, true);
  assert.equal(button.classList.contains("on"), true);
  assert.equal(button.getAttribute("aria-pressed"), "true");
  button.fire("click");
  assert.equal(p.fingers.on, false);
  assert.equal(button.classList.contains("on"), false);
  assert.equal(p.sent.length, 0);
});
