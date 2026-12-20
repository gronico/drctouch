// Tests unitaires de la reprise des clés de l'ancien nom (ancien-nom.js), sous Node :
//   node --test tests/nom/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { migrateStorage } = require("../../internal/web/static/ancien-nom.js");

// Faux stockage du navigateur, avec la même interface que localStorage.
function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: () => Object.fromEntries(m),
  };
}

test("le jeton et les réglages passent sous le nouveau nom", () => {
  const s = fakeStorage({ "grotouch.token": "abc", "grotouch.page": "vol", "grotouch.deck.modele": "xl", autre: "x" });
  assert.equal(migrateStorage(s), 3);
  assert.deepEqual(s.dump(), { autre: "x", "drctouch.token": "abc", "drctouch.page": "vol", "drctouch.deck.modele": "xl" });
});

test("une clé déjà sous le nouveau nom n'est pas écrasée", () => {
  const s = fakeStorage({ "grotouch.token": "ancien", "drctouch.token": "nouveau" });
  assert.equal(migrateStorage(s), 0);
  assert.deepEqual(s.dump(), { "drctouch.token": "nouveau" });
});

test("rien à reprendre", () => {
  const s = fakeStorage({ "drctouch.follow": "1" });
  assert.equal(migrateStorage(s), 0);
  assert.deepEqual(s.dump(), { "drctouch.follow": "1" });
  assert.equal(migrateStorage(null), 0);
});
