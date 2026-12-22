// Appuis en cours (press-core.js), sous Node : node --test tests/appuis/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const P = createRequire(import.meta.url)("../../internal/web/static/press-core.js");
const EJECT = { protect: "hold", hold_ms: 1500 }, CONFIRM = { protect: "confirm" }, BRAKE = { mode: "hold" }, GEAR = {};

// Liaison qu'on peut couper : sent() rend et vide les messages partis.
function open() {
  const link = { up: true, out: [] };
  const held = new P.Held((m) => { if (link.up) link.out.push(m.t + " " + m.button); return link.up; });
  return { link, held, sent: () => link.out.splice(0).join(", ") };
}
const nothing = () => {};

test("relâchement attendu : appui long, confirmation, maintien ; pas pour un appui simple", () => {
  for (const def of [EJECT, CONFIRM, BRAKE]) assert.equal(P.needsRelease(def), true, JSON.stringify(def));
  for (const def of [GEAR, { mode: "press" }, { protect: "" }, undefined, null]) assert.equal(P.needsRelease(def), false, JSON.stringify(def));
});

test("un appui envoie press, puis release une seule fois à la fin", () => {
  const { held, sent } = open();
  let ended = 0;
  const end = held.press("eject", 1, EJECT, () => ended++);
  assert.equal(sent(), "press eject");
  end(); end(); held.endAll(); end();
  assert.equal(sent(), "release eject");
  assert.equal(ended, 1);
});

test("bouton simple : rien à relâcher, mais l'appui se termine", () => {
  const { held, sent } = open();
  let ended = 0;
  held.press("gear", 1, GEAR, () => ended++)();
  assert.equal(sent(), "press gear");
  assert.equal(ended, 1);
});

test("any : vrai tant qu'un doigt tient un bouton, quel qu'il soit", () => {
  const { held } = open();
  assert.equal(held.any(), false);
  const a = held.press("gear", 1, GEAR, nothing), b = held.press("eject", 2, EJECT, nothing);
  a();
  assert.equal(held.any(), true);
  b();
  assert.equal(held.any(), false);
});

test("endAll : tout se termine, chaque bouton relâché une fois", () => {
  const { held, sent } = open();
  held.press("eject", 1, EJECT, nothing); held.press("brake", 2, BRAKE, nothing); held.press("gear", 3, GEAR, nothing);
  sent();
  held.endAll(); held.endAll();
  assert.equal(sent(), "release eject, release brake");
  assert.equal(held.any(), false);
});

test("endAll : un appui commencé pendant la fin d'un autre n'est pas terminé avec eux", () => {
  const { held, sent } = open();
  held.press("eject", 1, EJECT, () => held.press("brake", 2, BRAKE, nothing));
  held.endAll();
  assert.equal(sent(), "press eject, press brake, release eject");
  assert.equal(held.any(), true);
});

test("geste sans message (appui long d'un automatisme) : seule la fin est appelée", () => {
  const { held, sent } = open();
  let ended = 0;
  held.begin(() => ended++);
  assert.equal(held.any(), true);
  held.endAll();
  assert.equal(ended, 1);
  assert.equal(sent(), "");
});

test("liaison coupée pendant l'appui : le relâchement d'un bouton protégé part au retour", () => {
  const { held, link, sent } = open();
  const end = held.press("eject", 1, EJECT, nothing);
  sent();
  link.up = false;
  held.lost();
  assert.equal(held.any(), false, "l'appui est terminé pour la page");
  end();
  held.reconnected();
  assert.equal(sent(), "", "toujours coupée : gardé");
  held.lost(); // nouvelle tentative ratée
  link.up = true;
  held.reconnected();
  assert.equal(sent(), "release eject");
  held.reconnected();
  assert.equal(sent(), "", "une seule fois");
});

test("liaison coupée : un bouton maintenu n'est pas relâché en retard, ce qui agirait après coup", () => {
  const { held, link, sent } = open();
  held.press("brake", 1, BRAKE, nothing); held.press("gear", 2, GEAR, nothing);
  sent();
  link.up = false; held.lost(); link.up = true;
  held.reconnected();
  assert.equal(sent(), "");
});

test("appui qui n'est jamais parti : aucun relâchement, même au retour de la liaison", () => {
  const { held, link, sent } = open();
  link.up = false;
  const eject = held.press("eject", 1, EJECT, nothing), brake = held.press("brake", 2, BRAKE, nothing);
  held.lost();
  link.up = true;
  eject(); brake();
  held.reconnected();
  assert.equal(sent(), "");
});

test("nouvel appui avant l'envoi du retard : l'ancien est relâché d'abord", () => {
  const { held, link, sent } = open();
  held.press("eject", 1, EJECT, nothing);
  link.up = false; held.lost(); link.up = true;
  sent();
  const second = held.press("eject", 2, EJECT, nothing);
  held.reconnected();
  assert.equal(sent(), "release eject, press eject", "et le nouvel appui n'est pas annulé ensuite");
  second();
  assert.equal(sent(), "release eject");
});

test("nouvel appui sur un autre bouton : le retard attend le retour de la liaison", () => {
  const { held, link, sent } = open();
  held.press("eject", 1, EJECT, nothing);
  link.up = false; held.lost(); link.up = true;
  sent();
  held.press("brake", 2, BRAKE, nothing);
  assert.equal(sent(), "press brake");
  held.reconnected();
  assert.equal(sent(), "release eject");
});

test("relâchement parti juste avant la coupure : renvoyé, il a pu se perdre", () => {
  const { held, link, sent } = open();
  held.press("eject", 1, EJECT, nothing)();
  held.press("confirm", 2, CONFIRM, nothing)();
  held.press("brake", 3, BRAKE, nothing)();
  assert.equal(sent(), "press eject, release eject, press confirm, release confirm, press brake, release brake");
  link.up = false; held.lost(); link.up = true;
  held.reconnected();
  assert.equal(sent(), "release eject, release confirm");
  held.lost();
  held.reconnected();
  assert.equal(sent(), "", "rien touché depuis : rien à renvoyer");
});

test("sans coupure, un nouvel appui n'est précédé d'aucun relâchement", () => {
  const { held, sent } = open();
  held.press("eject", 1, EJECT, nothing)();
  held.press("eject", 2, EJECT, nothing)();
  assert.equal(sent(), "press eject, release eject, press eject, release eject");
});
