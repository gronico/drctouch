// Niveaux d'énergie estimés du bloc Circuit (levels-core.js), sous Node : node --test tests/niveaux/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { Levels, SEGMENTS } = createRequire(import.meta.url)("../../internal/web/static/levels-core.js");

const COLUMNS = [{ toggle: "w", up: "w+", down: "w-", min: "wmin", max: "wmax" }, { toggle: "s", up: "s+", down: "s-", min: "smin", max: "smax" }];
const levels = (...presses) => { const l = new Levels(COLUMNS, "reset"); l.board("AEGS_Gladius"); for (const p of presses) l.press(p); return l; };

test("niveau inconnu tant que MIN ou MAX ne l'a pas calé : seul l'écart est montré", () => {
  assert.deepEqual(levels().read("w", true), { text: "?", lit: 0, unknown: true });
  assert.deepEqual(levels("w+", "w+").read("w", true), { text: "? +2", lit: 0, unknown: true });
  assert.equal(levels("w+", "w-", "w-").read("w", true).text, "? −1");
  assert.equal(levels("w+", "w-").read("w", true).text, "?");
  assert.equal(levels("w+", "wmax").read("w", true).text, "MAX", "MAX cale");
  assert.equal(levels("autre").read("w", true).text, "?");
});

test("appuis comptés depuis MIN ou depuis MAX, sans dépasser", () => {
  assert.deepEqual(levels("wmin").read("w", true), { text: "≈ 1", lit: 1 }, "allumé : un segment au moins");
  assert.deepEqual(levels("wmax", ...Array(12).fill("w-")).read("w", true), { text: "≈ MAX − 7", lit: 1 }, "jamais sous un segment");
  assert.equal(levels("wmax", ...Array(12).fill("w-"), "w+").read("w", true).lit, 2);
  assert.deepEqual(levels("wmin", "w-", "w+", "w+", "w+", "w-").read("w", true), { text: "≈ 3", lit: 3 });
  assert.deepEqual(levels("wmax", "w+").read("w", true), { text: "MAX", lit: SEGMENTS });
  assert.deepEqual(levels("wmax", "w-", "w-", "w-", "w+").read("w", true), { text: "≈ MAX − 2", lit: SEGMENTS - 2 });
  const many = Array(20).fill("w+");
  assert.deepEqual(levels("wmin", ...many).read("w", true), { text: "≈ 8", lit: SEGMENTS }, "jamais au-dessus du maximum");
  assert.equal(levels("wmin", "w+").read("s", true).text, "?", "chaque système a son compte");
});

test("colonnes ajoutées par un autre bloc : les mêmes boutons ont le même compte, dans un ordre ou dans l'autre", () => {
  const deck = [{ up: "w+", down: "w-", min: "wmin", max: "wmax" }];
  const a = levels("wmin", "w+").add(deck, "reset"); assert.equal(a.read("w+", true).text, "≈ 2"); a.press("w+"); assert.equal(a.read("w", true).text, "≈ 3");
  const b = new Levels(deck, "reset"); b.press("wmax"); b.add(COLUMNS, "reset"); b.press("w-"); assert.equal(b.read("w", true).text, "≈ MAX − 1"); assert.equal(b.read("w+", true).text, "≈ MAX − 1");
  b.press("reset"); assert.equal(b.read("w", true).text, "?");
});

test("répartition égale ou autre vaisseau : niveaux oubliés ; système coupé : dit comme tel", () => {
  const l = levels("wmin", "w+");
  assert.deepEqual(l.read("w", false), { text: "Coupé", lit: 0 });
  assert.equal(l.read("w", true).text, "≈ 2", "rallumé : le compte revient");
  l.board(undefined);
  l.board("AEGS_Gladius");
  assert.equal(l.read("w", true).text, "≈ 2", "vaisseau pas encore reçu, puis le même");
  l.board("DRAK_Cutlass");
  assert.equal(l.read("w", true).text, "?");
  assert.equal(levels("wmin", "reset").read("w", true).text, "?");
});
