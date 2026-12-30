// Calculs des cartes de layout.json (widgets-core.js), sous Node : node --test tests/cartes/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const W = require("../../internal/web/static/widgets-core.js");
const { under } = require("../../internal/web/static/values-core.js");
const layout = JSON.parse(readFileSync(new URL("../../internal/config/defaults/layout.json", import.meta.url), "utf8"));
const m = (v, w = {}) => { const r = W.measure(v, w); return [r.text, r.unit, r.level]; };
// Lecture d'un groupe : get("eta_seconds")…
const from = (o) => (k) => o[k];
const nb = (s) => s.replace(/[\u00a0\u202f]/g, " "); // espaces insécables de la mise en forme française

test("mesure : décimales, unité, milliers, échelle", () => {
  assert.deepEqual(m(12.345, { unit: "m/s" }), ["12.3", "m/s", ""]);
  assert.deepEqual(m(12.345, { digits: 0 }), ["12", "", ""]);
  assert.equal(nb(m(1234567.8, { thousands: true })[0]), "1 234 568");
  assert.deepEqual(m(0.42, { scale: 100, digits: 0, unit: "%" }), ["42", "%", ""]);
  assert.deepEqual(m("Aurora"), ["Aurora", "", ""]);
  assert.deepEqual([m(true)[0], m(false)[0]], ["oui", "non"]);
});

test("mesure absente : zéro avec son unité, sauf facultative", () => {
  assert.deepEqual(m(undefined, { unit: "°", digits: 0 }), ["0", "°", ""]);
  assert.deepEqual(m(undefined, { unit: "°", optional: true }), ["—", "", ""]);
  assert.deepEqual(m(null, { digits: 1 }), ["0.0", "", ""]);
});

test("valeur sentinelle : « — » sans unité ni alerte", () => {
  const alt = { unit: "m", sentinel: 1e6, high: { warning: 10 } };
  assert.deepEqual(m(1e6, alt), ["—", "", ""]);
  assert.deepEqual(m(-2e6, alt), ["—", "", ""]);
  assert.deepEqual(m(Infinity, alt), ["—", "", ""]);
  assert.deepEqual(m(999, { ...alt, digits: 0 }), ["999", "m", "warn"]);
});

test("seuils : « low » à la valeur ou en dessous, « high » à la valeur ou au-dessus, le plus grave l'emporte", () => {
  const low = { low: { warning: 50, danger: 25, critical: 10 } };
  assert.deepEqual([51, 50, 26, 25, 10, 0].map((v) => W.level(v, low)), ["", "warn", "warn", "bad", "bad", "bad"]);
  const high = { high: { warning: 70, danger: 90 } };
  assert.deepEqual([69, 70, 90].map((v) => W.level(v, high)), ["", "warn", "bad"]);
  assert.equal(W.level(0, { low: { warning: 0 } }), "warn", "un seuil à zéro compte");
  assert.equal(W.level("texte", low), "");
  assert.equal(W.level(5, {}), "");
});

test("seuils appliqués à la valeur affichée (après l'échelle)", () => {
  assert.equal(m(0.2, { scale: 100, low: { warning: 25 } })[2], "warn");
  assert.equal(m(30, { low: { warning: 25 } })[2], "");
});

test("jauge : pourcentage borné, niveaux par défaut à 20 et 40 %", () => {
  assert.deepEqual(W.gauge(0.5, 1, {}), { pct: 50, level: "" });
  assert.deepEqual(W.gauge(39, 100, {}), { pct: 39, level: "warn" });
  assert.deepEqual(W.gauge(19, 100, {}), { pct: 19, level: "bad" });
  assert.equal(W.gauge(250, 100, {}).pct, 100);
  assert.equal(W.gauge(-3, 100, {}).pct, 0);
  assert.deepEqual(W.gauge(5, 0, {}), { pct: 0, level: "bad" }, "maximum pas encore reçu");
  assert.deepEqual(W.gauge(5, undefined, {}), { pct: 0, level: "bad" });
});

test("jauge absente : vide, ou « — » si elle est facultative", () => {
  assert.deepEqual(W.gauge(undefined, 1, {}), { pct: 0, level: "bad" });
  assert.deepEqual(W.gauge(undefined, 1, { optional: true }), { pct: null, level: "" });
});

test("jauge : les seuils de la page remplacent ceux par défaut", () => {
  const w = { low: { warning: 50, danger: 25 } };
  assert.equal(W.gauge(0.45, 1, w).level, "warn");
  assert.equal(W.gauge(0.55, 1, w).level, "");
});

test("voyant et bouton à état", () => {
  assert.equal(W.lampOn(true, {}), true);
  assert.equal(W.lampOn(undefined, {}), false);
  assert.equal(W.lampOn(undefined, { on: [false] }), true, "absent vaut faux");
  assert.equal(W.lampOn("OPENED", { on: ["OPENED"] }), true);
  assert.equal(W.buttonOn(undefined, {}), false);
  assert.equal(W.buttonOn(undefined, { on: [false, null] }), true, "Découplé : ifcs_coupled absent ou faux");
  assert.equal(W.buttonOn(undefined, { on: [null] }), true);
  assert.equal(W.buttonOn(true, { on: [false, null] }), false);
  assert.equal(W.buttonOn("DEPLOYING", { on: ["DEPLOYED", "DEPLOYING"] }), true);
});

test("armes : modèle et sorte, d'après le nom affiché ou le code", () => {
  for (const [raw, name, sort] of [
    ["CF-227 Badger Laser Repeater", "CF-227 BADGER", "RÉPÉTEUR LASER"], ["X Ballistic Gatling", "X", "GATLING BALIST"], ["X Y Distortion Scattergun", "X Y", "DISPERSION DISTORSION"], ["X Cannon", "X", "CANON"],
    ["Laser Repeater", "LASER", "RÉPÉTEUR"], ["Cannon", "CANNON", ""], ["X Mass Driver", "X MASS DRIVER", ""],
    ["KLWE_LaserRepeater_S3_12", "RÉPÉTEUR LASER S3", "KLWE"], ["BEHR_LaserCannon_S2", "CANON LASER S2", "BEHR"], ["ABCD_Gatling_S4_1", "GATLING S4", "ABCD"], ["ABCD_MassDriver_S4_1", "ABCD MASSDRIVER S4", ""], [undefined, "", ""],
  ]) assert.deepEqual(W.weaponModel(raw), { name, sort }, String(raw));
});

test("armes du groupe actif : comptées par modèle, dans l'ordre du jeu ; une ou deux colonnes, le reste compté", () => {
  const gun = (name, ready_to_fire = true, contained_in_preset = true) => ({ name, ready_to_fire, contained_in_preset });
  const rack = W.weaponRack([gun("B_LaserCannon_S1_1"), gun("A_LaserCannon_S1_1", false), gun("B_LaserCannon_S1_2", false), gun("C_LaserCannon_S1_1", true, false), {}, null]);
  assert.deepEqual([rack.total, rack.ready, rack.columns], [3, 1, 1]);
  assert.deepEqual(rack.rows, [{ name: "CANON LASER S1", sort: "B", total: 2, ready: 1, pips: true }, { name: "CANON LASER S1", sort: "A", total: 1, ready: 0, pips: true }]);
  const many = (n) => W.weaponRack(Array.from({ length: n }, (_, i) => gun(`Arme ${i} Laser Cannon`)));
  assert.deepEqual([4, 5, 8, 9, 12].map((n) => { const r = many(n); return [r.columns, r.rows.length, r.rows.at(-1).more, r.rows[0].sort]; }),
    [[1, 4, undefined, "CANON LASER"], [2, 5, undefined, ""], [2, 8, undefined, ""], [2, 8, 2, ""], [2, 8, 5, ""]]);
  assert.equal(W.weaponRack(Array(9).fill(gun("X Laser Cannon"))).rows[0].pips, false, "trop d'armes : le compte écrit");
  assert.deepEqual(W.weaponRack(["A", "B", "C", "D", "E", "A", "A", "A", "B", "B"].map((n) => gun(n + " Laser Cannon"))).rows.map((r) => r.pips), [false, true, true, true, true], "deux colonnes : trois munitions au plus");
  const off = W.weaponRack([gun("X Laser Cannon")], true); assert.deepEqual([off.total, off.ready, off.rows[0].ready], [1, 0, 0]);
  for (const none of [undefined, [], [gun("X", true, false)]]) assert.deepEqual(W.weaponRack(none), { total: 0, ready: 0, columns: 1, rows: [] });
});

test("textes : énumérations, armes, position", () => {
  assert.equal(W.enumText("SEATED"), "Assis");
  assert.equal(W.enumText("INCONNU_DU_JEU"), "INCONNU_DU_JEU");
  assert.equal(W.enumText(undefined), "—");
  assert.equal(W.weaponName("KLWE_LaserRepeater_S3_12"), "KLWE LaserRepeater S3");
  assert.equal(W.weaponName(undefined), "");
  assert.equal(W.place([{ display_name: "Stanton" }, { id: "OOC_Crusader" }]), "Stanton › OOC_Crusader");
  assert.equal(W.place(undefined), "—");
  assert.equal(W.place([]), "—");
});

test("voyage quantique : seulement ce que le jeu donne", () => {
  assert.deepEqual(W.quantum(from({})), { text: "—", info: "" });
  assert.deepEqual(W.quantum(from({ state: "TRAVELING", "destination.display_name": "Hurston", eta_seconds: 61.4, remaining_distance_m: 12.34e6 })),
    { text: "En route", info: "Hurston · 61 s · 12.3 Mm" });
  assert.deepEqual(W.quantum(from({ state: "ALIGNING" })), { text: "Alignement", info: "calibrage 0 %" });
  assert.equal(W.quantum(from({ state: "TRAVELING", eta_seconds: 0 })).info, "0 s", "zéro reçu est une mesure");
});

test("boucliers : faces dans l'ordre du jeu, selon leur nombre", () => {
  const show = (faces) => W.shieldFaces(faces).map((f) => `${f.name} ${Math.round(f.pct)}${f.level && " " + f.level}`).join(", ");
  assert.equal(show([1, 0.35, 0, 0.8]), "Avant 100, Arrière 35 warn, Gauche 0 bad, Droite 80");
  assert.equal(show([0.5, 1.4]), "Avant 50, Arrière 100", "bornée à 100 %");
  assert.equal(show([0.9]), "Bulle 90");
  assert.equal(show([]), "");
  assert.equal(show(undefined), "", "pas de générateur de bouclier");
  assert.equal(show([1, 1, 1]), "", "nombre de faces inconnu : aucun arc plutôt qu'un arc faux");
});

test("boucliers : les arcs font le tour du vaisseau sans se chevaucher, chacun à sa place", () => {
  for (const n of [2, 4]) {
    const arcs = W.shieldFaces(new Array(n).fill(1)).map((f) => ({ ...f, mid: (((f.from + f.to) / 2) % 360 + 360) % 360 }));
    assert.deepEqual(arcs.map((f) => f.mid), n === 2 ? [0, 180] : [0, 180, 270, 90], `${n} faces : avant en haut, gauche à gauche`);
    const total = arcs.reduce((t, f) => t + f.to - f.from, 0);
    assert.ok(total < 360 && total > 300, `${n} faces : ${total}°`);
    const around = [...arcs].sort((a, b) => a.mid - b.mid);
    around.forEach((f, i) => { const next = around[(i + 1) % n]; assert.ok(f.mid + (f.to - f.from) / 2 < next.mid + (i + 1 === n ? 360 : 0) - (next.to - next.from) / 2, f.name); });
  }
});

test("moteur quantique : préparation, trajet, refroidissement, rien", () => {
  const q = (o) => { const r = W.quantumDrive(from(o)); return [r.text, r.level, r.destination, r.spool, r.calibration, r.eta, r.distance].join(" | "); };
  assert.equal(q({ state: "ALIGNING", spool_ratio: 0.5, calibration_ratio: 0.254, "destination.display_name": "Hurston" }), "Alignement | warn | Hurston | 50 | 25 | — | —");
  assert.equal(q({ state: "IDLE" }), "Prêt |  | — | 0 | 0 | — | —", "le jeu omet les zéros");
  assert.equal(q({ state: "TRAVELING", eta_seconds: 61.4, remaining_distance_m: 12.34e6 }), "En route |  | — |  |  | 1:01 | 12.3 Mm");
  assert.equal(q({ state: "TRAVELING", eta_seconds: 0, remaining_distance_m: 0 }), "En route |  | — |  |  | 0:00 | 0.0 km", "zéro reçu est une mesure");
  assert.equal(q({ state: "TRAVELING", eta_seconds: 59.7, remaining_distance_m: 2.5e9 }), "En route |  | — |  |  | 1:00 | 2.5 Gm");
  assert.equal(q({ state: "COOLDOWN" }), "Refroidissement | warn | — |  |  | — | —");
  assert.equal(q({}), "— |  | — |  |  | — | —", "à pied ou sans moteur quantique");
});

test("contrat suivi", () => {
  assert.deepEqual(W.contract(from({})), { title: "Aucun contrat suivi", objective: "", info: "" });
  const c = W.contract(from({ title: "Livraison", "current_objective.text": "Aller à Orison", objectives_total: 3, giver_name: "Covalex" }));
  assert.deepEqual(c, { title: "Livraison", objective: "Aller à Orison", info: "0/3 objectifs · Covalex" });
});

test("réglage { enabled, active } : système installé, et groupe du vaisseau", () => {
  assert.deepEqual(W.setting("vehicle.flight.settings.ifcs_esp.active"), { enabled: "vehicle.flight.settings.ifcs_esp.enabled", group: "vehicle.flight.settings" });
  assert.equal(W.setting("vehicle.lights_enabled"), null);
  assert.equal(W.setting(undefined), null);
});

test("chemins d'une carte : les siens, ses lignes, ses cartes, et « enabled »", () => {
  assert.deepEqual(W.paths({ type: "gauge", path: "a.cur", max_path: "a.max" }), ["a.cur", "a.max"]);
  assert.deepEqual(W.paths({ type: "button", button: "esp", state_path: "v.s.ifcs_esp.active" }), ["v.s.ifcs_esp.active", "v.s.ifcs_esp.enabled"]);
  assert.deepEqual(W.paths({ type: "stack", widgets: [{ path: "a" }, { type: "panel", widgets: [{ path: "b", items: [{ path: "c" }, { label: "sans chemin" }] }, { path: "a" }] }] }), ["a", "b", "c"]);
  assert.deepEqual(W.paths({ type: "power_panel", strip: [{ path: "s" }], columns: [{ state_path: "c" }], global: { state_path: "g" } }), ["s", "c", "g"]);
  assert.deepEqual(W.paths({ type: "events" }), []);
});

// Les chemins servent à l'abonnement et au dessin : un chemin lu mais pas annoncé ne se mettrait
// jamais à jour. On note tout ce que lisent les cartes de layout.json, et on le compare.
test("layout.json : aucun chemin lu sans être annoncé", () => {
  const each = (ws, f) => { for (const w of ws || []) { f(w); each(w.widgets, f); } };
  let read = 0;
  for (const page of layout.pages) each(page.widgets, (w) => {
    const needs = W.paths(w), used = [];
    const get = (k) => { used.push(`${w.path}.${k}`); return "x"; };
    if (w.type === "quantum") W.quantum((k) => (k === "state" ? (get(k), "ALIGNING") : (get(k), 1)));
    if (w.type === "contract") W.contract((k) => { used.push(`${w.path}.details.${k}`); return 1; });
    if (w.type === "location") get("hierarchy"), get("jurisdiction.display_name");
    if (W.setting(w.state_path)) used.push(W.setting(w.state_path).enabled);
    for (const p of [w.path, w.state_path, w.max_path, w.level, w.name_path]) if (p) used.push(p);
    for (const p of used) { read++; assert.ok(needs.some((n) => under(p, n)), `${page.id}, ${w.type} « ${w.label || w.button} » lit ${p}`); }
  });
  assert.ok(read > 50, `trop peu de lectures vues : ${read}`);
});
