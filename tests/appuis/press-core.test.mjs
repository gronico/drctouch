// Appuis en cours (press-core.js), sous Node : node --test tests/appuis/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const P = createRequire(import.meta.url)("../../internal/web/static/press-core.js");

test("relâchement attendu : appui long, confirmation, maintien ; pas pour un appui simple", () => {
  assert.equal(P.needsRelease({ protect: "hold" }), true);
  assert.equal(P.needsRelease({ protect: "confirm" }), true);
  assert.equal(P.needsRelease({ mode: "hold" }), true);
  assert.equal(P.needsRelease({ mode: "press" }), false);
  assert.equal(P.needsRelease({ protect: "" }), false);
  assert.equal(P.needsRelease({}), false);
  assert.equal(P.needsRelease(undefined), false);
});

test("un appui se termine une seule fois", () => {
  const held = new P.Held();
  let ended = 0;
  const end = held.begin(() => ended++);
  assert.equal(held.any(), true);
  end(); end(); end();
  assert.equal(ended, 1);
  assert.equal(held.any(), false);
  held.endAll();
  assert.equal(ended, 1, "un appui déjà terminé n'est pas relâché une seconde fois");
});

test("changement de page : tous les appuis tenus sont terminés, chacun une fois", () => {
  const held = new P.Held(), log = [];
  const eject = held.begin(() => log.push("éjection"));
  held.begin(() => log.push("laser"));
  held.endAll();
  assert.deepEqual(log, ["éjection", "laser"]);
  assert.equal(held.any(), false);
  eject(); // le doigt se lève après coup
  held.endAll();
  assert.deepEqual(log, ["éjection", "laser"]);
});

test("deux doigts : relâcher l'un garde l'autre", () => {
  const held = new P.Held(), log = [];
  const a = held.begin(() => log.push("a")), b = held.begin(() => log.push("b"));
  a();
  assert.deepEqual(log, ["a"]);
  assert.equal(held.any(), true);
  b();
  assert.equal(held.any(), false);
});

test("un appui ouvert par la fin d'un autre n'est pas perdu", () => {
  const held = new P.Held(), log = [];
  held.begin(() => { log.push("a"); held.begin(() => log.push("b")); });
  held.endAll();
  assert.deepEqual(log, ["a"]);
  assert.equal(held.any(), true);
  held.endAll();
  assert.deepEqual(log, ["a", "b"]);
});
