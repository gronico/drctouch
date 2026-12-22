// État du jeu tenu par la page (values-core.js), sous Node : node --test tests/etat/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { State, under, touches } = createRequire(import.meta.url)("../../internal/web/static/values-core.js");
const D = createRequire(import.meta.url)("../../internal/web/static/deck-core.js");
const keys = (c) => [...c.keys].sort();
// État déjà dessiné : plus aucun changement en attente.
const drawn = (values) => { const s = new State(); s.replace(values); s.take(); return s; };

test("préfixe : égal ou prolongé d'un point, comme l'abonnement du PC", () => {
  assert.equal(under("vehicle.name", "vehicle"), true);
  assert.equal(under("vehicle", "vehicle"), true);
  assert.equal(under("vehicles.name", "vehicle"), false);
  assert.equal(under("vehicle", "vehicle.name"), false);
  assert.equal(under("nimporte.quoi", ""), true, "le préfixe vide couvre tout");
});

test("état complet : valeurs, groupes, et tout est à redessiner une fois", () => {
  const s = new State();
  s.replace({ "vehicle.flight.speed": 3, "game.state": "IN_GAME" });
  assert.equal(s.has("vehicle"), true);
  assert.equal(s.has("vehicle.flight"), true);
  assert.equal(s.has("vehicle.flight.speed"), true);
  assert.equal(s.has("vehicle.power"), false);
  assert.equal(s.hasUnder("vehicle.flight.speed"), false, "un chemin n'est pas un groupe");
  assert.equal(s.take().all, true);
  const after = s.take();
  assert.deepEqual([after.all, after.groups, keys(after)], [false, false, []], "rien de neuf ensuite");
});

test("changement : la valeur change, l'objet values reste le même", () => {
  const s = drawn({ "a.b": 1 }), values = s.values;
  s.merge({ "a.b": 2 });
  assert.equal(s.values, values);
  assert.equal(values["a.b"], 2);
  const c = s.take();
  assert.deepEqual([c.all, c.groups, keys(c)], [false, false, ["a.b"]]);
});

test("les changements s'accumulent jusqu'au dessin", () => {
  const s = drawn({ "a.b": 1, "a.c": 1 });
  s.merge({ "a.b": 2 }); s.merge({ "a.c": 5 }); s.merge({ "a.b": 3 });
  assert.deepEqual(keys(s.take()), ["a.b", "a.c"]);
  assert.equal(s.values["a.b"], 3);
});

test("valeur nulle : le chemin disparaît, son groupe reste tant qu'un autre chemin s'y trouve", () => {
  const s = drawn({ "vehicle.speed": 3, "vehicle.name": "Aurora" });
  s.merge({ "vehicle.speed": null });
  assert.equal("vehicle.speed" in s.values, false);
  assert.equal(s.has("vehicle"), true);
  let c = s.take();
  assert.deepEqual([c.groups, keys(c)], [false, ["vehicle.speed"]]);
  s.merge({ "vehicle.name": null });
  assert.equal(s.has("vehicle"), false, "sorti du vaisseau");
  c = s.take();
  assert.equal(c.groups, true, "les autres valeurs du groupe passent de zéro à « pas de donnée »");
});

test("effacer un chemin inconnu ne compte pas et ne fausse pas les groupes", () => {
  const s = drawn({ "a.b": 1 });
  s.merge({ "a.zzz": null, "x.y": null });
  const c = s.take();
  assert.deepEqual([c.groups, keys(c)], [false, []]);
  assert.equal(s.has("a"), true);
  assert.equal(s.has("x"), false);
});

test("groupe vide : présent sans aucun chemin, puis rempli, puis vidé", () => {
  const s = drawn({});
  s.merge({ vehicle: {} });
  assert.deepEqual([s.has("vehicle"), s.hasUnder("vehicle"), s.take().groups], [true, false, true]);
  s.merge({ "vehicle.speed": 1, vehicle: null }); // dans un sens…
  assert.deepEqual([s.has("vehicle"), s.hasUnder("vehicle"), s.take().groups], [true, true, true]);
  s.merge({ vehicle: {}, "vehicle.speed": null }); // … ou dans l'autre
  assert.deepEqual([s.has("vehicle"), s.hasUnder("vehicle"), s.take().groups], [true, false, true]);
  s.merge({ vehicle: null });
  assert.deepEqual([s.has("vehicle"), s.take().groups], [false, true]);
});

test("une liste n'est pas un groupe", () => {
  const s = drawn({ "weapons.preset": "A" });
  s.merge({ "weapons.weapons": [{ name: "x" }] });
  assert.equal(s.take().groups, false);
});

test("nouvelle connexion : l'état d'avant est oublié", () => {
  const s = drawn({ "vehicle.speed": 1 });
  s.merge({ "vehicle.speed": 2 });
  s.replace({ "game.state": "FRONT_END" });
  assert.equal(s.has("vehicle"), false);
  assert.deepEqual(s.values, { "game.state": "FRONT_END" });
  assert.equal(s.take().all, true);
  s.replace(undefined);
  assert.deepEqual(s.values, {});
});

test("une carte se redessine pour ses chemins, pas pour ceux des autres", () => {
  const s = drawn({ "vehicle.speed": 1, "vehicle.power.weapons": true, "game.debug.fps": 60 });
  s.merge({ "vehicle.speed": 2 });
  const c = s.take();
  assert.equal(touches(c, ["vehicle.speed"]), true);
  assert.equal(touches(c, ["vehicle"]), true);
  assert.equal(touches(c, ["game", "vehicle.power"]), false);
  assert.equal(touches(c, []), false);
  assert.equal(touches(c, [""]), true, "la page Diagnostic lit tout");
});

test("un groupe qui apparaît ou un état remplacé redessine toutes les cartes", () => {
  const s = drawn({ "game.debug.fps": 60 });
  s.merge({ "vehicle.speed": 2 });
  assert.equal(touches(s.take(), ["weapons.weapons"]), true);
  s.replace({});
  assert.equal(touches(s.take(), []), true);
});

// Hasard répété : l'état tenu au fil des messages est le même que recalculé depuis zéro.
test("mille messages : groupes identiques à ceux recalculés en entier", () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const paths = ["a", "a.b", "a.b.c", "a.b.d", "a.e", "f.g", "f.h.i", "f.h.j", "k"];
  const s = drawn({});
  for (let i = 0; i < 1000; i++) {
    const delta = {};
    for (let n = 1 + rnd(3); n > 0; n--) delta[paths[rnd(paths.length)]] = [null, 1, 2, {}][rnd(4)];
    s.merge(delta);
    const present = D.presence(s.values);
    for (const p of ["a", "a.b", "a.b.c", "f", "f.h", "f.h.i", "k", "z"]) {
      assert.equal(s.has(p), present.has(p), `message ${i} : ${p}`);
      assert.equal(s.hasUnder(p), Object.keys(s.values).some((k) => k.startsWith(p + ".")), `message ${i} : sous ${p}`);
    }
  }
});
