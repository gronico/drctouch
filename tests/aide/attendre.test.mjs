// Attente d'une valeur par les tests navigateur, sans navigateur : node --test tests/aide/
import test from "node:test";
import assert from "node:assert/strict";
import { settle } from "./attendre.mjs";

const fail = (msg) => { throw new Error(msg); };

test("valeur déjà là : une seule lecture", async () => {
  let n = 0;
  assert.equal(await settle(() => { n++; return "Crusader"; }, (t) => /Crusader/.test(t), "lieu", fail), "Crusader");
  assert.equal(n, 1);
});

test("valeur qui arrive après coup : relue jusqu'à elle", async () => {
  const seen = ["Lieu---", "Lieu---", "LieuCrusader"];
  assert.equal(await settle(async () => seen.shift(), (t) => /Crusader/.test(t), "lieu", fail, 2000, 1), "LieuCrusader");
  assert.equal(seen.length, 0);
});

test("valeur qui reste fausse : échec, avec la dernière valeur lue", async () => {
  await assert.rejects(settle(() => "Lieu---", (t) => /Crusader/.test(t), "lieu attendu", fail, 30, 1), /lieu attendu : Lieu---/);
  await assert.rejects(settle(() => ({ spill: true }), (g) => !g.spill, "façade", fail, 30, 1), /façade : \{"spill":true\}/);
});
