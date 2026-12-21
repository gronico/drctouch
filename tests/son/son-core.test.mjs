// Tests unitaires de l'onglet Son (son-core.js), sous Node :
//   node --test tests/son/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { valueFromX, pct, meterLevel, Limiter, shownValue, HOLD_MS } = require("../../internal/web/static/son-core.js");

test("volume d'après la position du doigt", () => {
  assert.equal(valueFromX(100, 100, 200), 0);
  assert.equal(valueFromX(200, 100, 200), 0.5);
  assert.equal(valueFromX(300, 100, 200), 1);
  assert.equal(valueFromX(50, 100, 200), 0, "à gauche du curseur");
  assert.equal(valueFromX(900, 100, 200), 1, "à droite du curseur");
  assert.equal(valueFromX(133.3, 100, 200), 0.17, "au centième");
  assert.equal(valueFromX(150, 100, 0), 0, "curseur sans largeur");
});

test("pourcentage affiché", () => {
  assert.equal(pct(0.62), "62 %");
  assert.equal(pct(1.5), "100 %");
  assert.equal(pct(-1), "0 %");
  assert.equal(pct(undefined), "0 %");
});

test("couleur des vumètres", () => {
  assert.equal(meterLevel(10), "");
  assert.equal(meterLevel(80), "warn");
  assert.equal(meterLevel(95), "bad");
});

test("envoi limité pendant un glissé, dernière valeur toujours envoyée", () => {
  let t = 0;
  const sent = [], timers = [];
  const lim = Limiter((v) => sent.push(v), 60, () => t, (f, d) => timers.push([t + d, f]));
  lim.push(0.1); // tout de suite
  t = 10; lim.push(0.2);
  t = 20; lim.push(0.3); // remplace 0.2, un seul minuteur
  assert.deepEqual(sent, [0.1]);
  assert.equal(timers.length, 1);
  t = 60; timers.shift()[1]();
  assert.deepEqual(sent, [0.1, 0.3]);
  t = 70; lim.push(0.4);
  lim.end(); // doigt levé : envoyé sans attendre
  assert.deepEqual(sent, [0.1, 0.3, 0.4]);
  timers.forEach(([, f]) => f()); // minuteur en retard : rien de plus
  assert.deepEqual(sent, [0.1, 0.3, 0.4]);
  lim.end();
  assert.equal(sent.length, 3, "rien à envoyer");
  t = 500; lim.push(0.9);
  assert.deepEqual(sent.at(-1), 0.9, "après une pause, envoyé tout de suite");
});

test("le curseur garde la valeur du doigt un instant", () => {
  assert.equal(shownValue(0.4, 0.8, true, 0, 99999), 0.4, "pendant le glissé");
  assert.equal(shownValue(0.4, 0.8, false, 1000, 1000 + HOLD_MS - 1), 0.4, "juste après");
  assert.equal(shownValue(0.4, 0.8, false, 1000, 1000 + HOLD_MS + 1), 0.8, "ensuite, la valeur du PC");
  assert.equal(shownValue(undefined, 0.8, false, 0, 10), 0.8, "jamais touché");
});
