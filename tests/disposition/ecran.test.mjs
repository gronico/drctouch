// L'écran de l'appareil (screen.js), sous Node avec un faux document : node --test tests/disposition/
// L'appareil tourne lui-même la page ; DRCTouch suit la taille qu'il donne.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Node, run } from "../aide/faux-dom.mjs";

const LayoutCore = createRequire(import.meta.url)("../../internal/web/static/layout-core.js");
// La première partie de screen.js, telle quelle : sens et taille.
const code = readFileSync(new URL("../../internal/web/static/screen.js", import.meta.url), "utf8").split("// ---------- Écran toujours allumé")[0];

function open(w, h, saved = {}) {
  const on = {}, calls = [], turn = { addEventListener: (type, f) => { on.turn = f; } };
  const html = new Node("html"), body = new Node("body");
  const window = { innerWidth: w, innerHeight: h, matchMedia: () => turn, addEventListener: (type, f) => { on[type] = f; } };
  const page = run([], { window, LayoutCore, document: { documentElement: html, body }, localStorage: { removeItem: (k) => { delete saved[k]; } },
    fitTabs: () => calls.push("onglets"), revealTab: () => calls.push("actif") }, code + "\n({ screenChanged });");
  return { ...page, window, html, body, on, calls, saved };
}

test("ancien angle choisi à la main : oublié, les autres réglages restent", () => {
  const p = open(1180, 820, { "drctouch.rotation": "90", "drctouch.token": "x", "drctouch.fingers": "1" });
  assert.deepEqual(p.saved, { "drctouch.token": "x", "drctouch.fingers": "1" });
});

test("l'appareil tourne : la disposition suit, dans les deux sens et par les deux événements", () => {
  const p = open(1180, 820), turn = (w, h, type) => { Object.assign(p.window, { innerWidth: w, innerHeight: h }); p.on[type](); };
  p.screenChanged();
  assert.deepEqual([p.html.dataset.nav, p.html.dataset.orient, p.body.dataset.orientation], ["rail", "paysage", "paysage"]);
  turn(820, 1180, "resize");
  assert.deepEqual([p.html.dataset.nav, p.html.dataset.orient, p.html.classList.contains("stacked")], ["bar", "portrait", true]);
  turn(1180, 820, "turn");
  assert.deepEqual([p.html.dataset.nav, p.html.classList.contains("stacked")], ["rail", false]);
  assert.equal(p.calls.join(), "onglets,actif,onglets,actif,onglets,actif", "onglets refaits après la disposition");
});
