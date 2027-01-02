// Têtes de récupération actives, d'après les appuis (heads-core.js), sous Node : node --test tests/recup/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { Heads } = createRequire(import.meta.url)("../../internal/web/static/heads-core.js");

const ALL = "v_salvage_focus_all_heads", LEFT = "v_salvage_focus_left", RIGHT = "v_salvage_focus_right";
const heads = (...presses) => { const h = new Heads(); h.board("DRAK_Vulture"); for (const p of presses) h.press("sdk:" + p); return h; };
// Têtes actives, puis ce qu'envoient GAUCHE et DROITE.
const seen = (h) => [["left", "right"].filter((x) => h.lit(x)).join("+"), h.tap("left"), h.tap("right")];

test("au départ, les deux têtes : couper l'une, c'est garder l'autre seule", () => {
  assert.deepEqual(seen(new Heads()), ["left+right", RIGHT, LEFT]);
  assert.deepEqual(seen(heads()), ["left+right", RIGHT, LEFT]);
});

test("une seule tête : sa touche ne fait rien, l'autre ramène les deux", () => {
  assert.deepEqual(seen(heads(RIGHT)), ["right", ALL, null]);
  assert.deepEqual(seen(heads(LEFT)), ["left", null, ALL]);
  assert.deepEqual(seen(heads(RIGHT, ALL)), ["left+right", RIGHT, LEFT], "GRATTAGE remet d'accord");
});

test("après FRACTURE ou DÉSINTÈGRE : aucune tête, chaque touche reprend la sienne seule", () => {
  for (const a of ["v_salvage_focus_fracture", "v_salvage_focus_disintegrate"]) for (const before of [[], [LEFT], [RIGHT]]) {
    assert.deepEqual(seen(heads(...before, a)), ["", LEFT, RIGHT], a);
    assert.deepEqual(seen(heads(...before, a, LEFT)), ["left", null, ALL], a);
    assert.deepEqual(seen(heads(...before, a, ALL)), ["left+right", RIGHT, LEFT], a);
  }
});

test("suite d'appuis sur les touches : chacune envoie ce que dit l'état, qui suit", () => {
  const h = heads(), sent = [];
  for (const head of ["left", "left", "right", "right", "left"]) { const a = h.tap(head); sent.push(a); if (a) h.press("sdk:" + a); }
  assert.deepEqual(sent, [RIGHT, ALL, LEFT, ALL, RIGHT]);
});

test("l'état ne suit que les appuis reçus : lire une touche ne change rien, les autres boutons non plus", () => {
  const h = heads();
  h.tap("left"); h.tap("right"); assert.deepEqual(seen(h), ["left+right", RIGHT, LEFT]);
  for (const b of ["sdk:v_salvage_cycle_modifiers_left", "sdk:v_salvage_toggle_gimbal_mode", "decoy", "constructor", "sdk:constructor", "", undefined, null]) assert.equal(h.press(b), false, String(b));
  assert.equal(h.press("sdk:" + ALL), false, "déjà les deux : rien à redessiner");
  assert.equal(h.press("sdk:" + RIGHT), true); assert.equal(h.press("sdk:" + RIGHT), false);
});

test("mêmes actions par les boutons d'actions.json", () => {
  for (const [button, on] of [["salv_left", "left"], ["salv_right", "right"], ["salv_all", "left+right"], ["salv_fracture", ""], ["salv_all", "left+right"], ["salv_disint", ""]]) {
    const h = heads(on === "left+right" ? LEFT : ALL); assert.equal(h.press(button), true, button); assert.equal(seen(h)[0], on, button);
  }
});

test("autre vaisseau : les deux têtes ; vaisseau inconnu un instant : rien n'est oublié", () => {
  const h = heads(RIGHT);
  h.board(undefined); h.board(""); h.board("DRAK_Vulture"); assert.equal(seen(h)[0], "right");
  h.board("AEGS_Reclaimer"); assert.equal(seen(h)[0], "left+right");
  const early = new Heads(); early.press("sdk:" + LEFT); early.board("DRAK_Vulture"); assert.equal(seen(early)[0], "left", "premier vaisseau connu après un appui");
});
