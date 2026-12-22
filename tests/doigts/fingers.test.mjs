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
  return {
    ...p, store, document,
    dots: () => html.all("finger"),
    down: () => html.all("finger").filter((d) => !d.classList.contains("up")),
    // Le doigt se pose sur target ; touches : tous les doigts posés à cet instant.
    start(target, ...touches) { for (const f of listeners.touchstart) f({ target, touches }); },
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

test("bouton retiré de la page sous le doigt : le rond part quand le doigt se lève", () => {
  const p = open("1"), page = new Node("main"), button = new Node("button");
  page.append(button);
  p.start(button, at(1, 10, 10));
  page.replaceChildren();
  button.fire("touchend", { touches: [] });
  assert.equal(p.down().length, 0);
});

test("relâchement perdu, geste repris par le système, page masquée ou mode coupé : aucun rond ne reste", () => {
  const p = open("1"), button = new Node("button");
  p.start(button, at(1, 10, 10));
  p.start(button, at(2, 50, 50)); // le doigt 1 n'est plus posé
  assert.equal(p.down().length, 1);
  button.fire("touchcancel", { touches: [] });
  assert.equal(p.down().length, 0);
  p.start(button, at(3, 10, 10));
  p.hide();
  assert.equal(p.down().length, 0);
  p.start(button, at(4, 10, 10));
  p.setFingers(false);
  assert.equal(p.down().length, 0);
  button.fire("touchmove", { touches: [at(4, 20, 20)] });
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
