// Carte de saut quantique (jump-core.js, jump.js), sous Node : node --test tests/saut/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { runPage } from "../aide/faux-dom.mjs";

const { Jump, countdown, distance } = createRequire(import.meta.url)("../../internal/web/static/jump-core.js");
const Q = "vehicle.quantum_travel.";
const state = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k === "fuel" ? "vehicle.flight.instruments.quantum_fuel" : Q + k, v]));
const step = (j, o) => { const v = state(o); return j.update((k) => v[k]); };

test("compte à rebours et distance", () => {
  assert.deepEqual([42.4, 725, 3729, 0, -1, undefined].map(countdown), ["0:42", "12:05", "1:02:09", "0:00", "0:00", "—"]);
  assert.deepEqual([4.21e10, 3.4e7, 52000, undefined].map(distance), ["42.1 Gm", "34.0 Mm", "52 km", "—"]);
});

test("rien sans saut", () => {
  for (const s of ["IDLE", "OFF", "COOLDOWN", undefined]) assert.equal(step(new Jump(), { state: s }), null);
});

test("alignement : calibrage et charge, avancement du moins avancé des deux", () => {
  const j = step(new Jump(), { state: "ALIGNING", calibration_ratio: 0.4, spool_ratio: 0.9, "destination.display_name": "Hurston" });
  assert.deepEqual(j.cells, [["Calibrage", "40 %"], ["Charge", "90 %"]]);
  assert.equal(j.destination, "Hurston");
  assert.equal(j.progress, 0.4);
  assert.equal(j.fuel.text, "—", "réservoir absent : valeur facultative");
});

test("en route : arrivée, distance, carburant et avancement", () => {
  const j = new Jump();
  assert.equal(step(j, { state: "TRAVELING", remaining_distance_m: 2e10, eta_seconds: 90, fuel: 0.64 }).progress, 0);
  const half = step(j, { state: "TRAVELING", remaining_distance_m: 1e10, eta_seconds: 45, fuel: 0.4 });
  assert.equal(half.progress, 0.5);
  assert.deepEqual(half.cells, [["Arrivée", "0:45"], ["Distance", "10.0 Gm"]]);
  assert.deepEqual(half.fuel, { text: "40 %", level: "warn" });
  assert.equal(step(j, { state: "TRAVELING", fuel: 0.1 }).fuel.level, "bad");
});

test("fermée au doigt : revient au saut suivant", () => {
  const j = new Jump();
  step(j, { state: "ALIGNING" });
  j.dismiss();
  assert.equal(step(j, { state: "TRAVELING" }), null);
  step(j, { state: "IDLE" });
  assert.ok(step(j, { state: "ALIGNING" }));
});

test("page : la bande apparaît, mais jamais sous un doigt qui tient un bouton", () => {
  const p = runPage(["jump-core.js", "jump.js"], { device: {}, buttons: {} }, `window: (globalThis.Event = function (type) { this.type = type; }, globalThis.window = globalThis.window || {}, globalThis.window.dispatchEvent = () => { app.resized = (app.resized || 0) + 1; })`);
  const node = p.document.querySelector("#jump"), band = p.document.querySelector("#band");
  node.hidden = true;
  p.app.link = { state: "connected" };
  const show = (o) => { p.app.state.replace(state(o)); p.render(); p.frame(); };
  const release = p.held.begin(() => {});
  show({ state: "ALIGNING", "destination.display_name": "Hurston" });
  assert.equal(node.hidden, true, "un doigt tient un bouton");
  release();
  show({ state: "ALIGNING", "destination.display_name": "Hurston" });
  assert.equal(node.hidden, false);
  assert.match(node.textContent, /Hurston/);
  assert.equal(band.hidden, true, "la carte prend la place du bandeau");
  assert.equal(p.app.resized, 1, "le Deck refait ses touches");
  node.fire("click");
  p.frame();
  assert.equal(node.hidden, true);
  assert.equal(band.hidden, false, "le bandeau revient");
  assert.equal(p.app.resized, 2, "le Deck reprend sa taille");
});
