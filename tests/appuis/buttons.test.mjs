// Boutons d'action (buttons.js), sous Node avec un faux document : node --test tests/appuis/
// Ce que la page envoie au PC selon les gestes, et ce qu'elle montre de la réponse.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runPage } from "../aide/faux-dom.mjs";

const BUTTONS = {
  tape: { label: "Train", keys: "N" }, tenu: { label: "Freins", keys: "X", mode: "hold" },
  protege: { label: "Éjection", native: "v_eject", protect: "hold", hold_ms: 2000 }, ping: { label: "Ping", keys: "Tab" }, rouge: { label: "Sortie", native: "v_emergency_exit", danger: true },
};
function open() {
  const p = runPage([], { device: {}, buttons: BUTTONS }, "makeButton, onResult, askConfirm");
  const log = () => p.sent.splice(0).map((m) => [m.t, m.button || m.name || m.token, m.on].filter((x) => x !== undefined).join(" ")).join(", ");
  return { ...p, log };
}
const lift = (node) => { node.fire("pointerup"); node.fire("lostpointercapture"); }; // les deux arrivent ensemble

test("bouton simple : un appui, sans relâchement à envoyer", () => {
  const p = open(), { node } = p.makeButton({ button: "tape" });
  node.fire("pointerdown", { pointerId: 1 });
  assert.equal(node.classList.contains("pressed"), true);
  assert.equal(p.log(), "press tape");
  lift(node);
  assert.equal(p.log(), "");
  assert.equal(node.classList.contains("pressed"), false);
});

test("bouton maintenu ou protégé : relâché une seule fois", () => {
  const p = open();
  for (const button of ["tenu", "protege"]) {
    const { node } = p.makeButton({ button });
    node.fire("pointerdown", { pointerId: 1 });
    node.fire("pointerdown", { pointerId: 2 }); // deuxième doigt : déjà tenu
    assert.equal(p.log(), "press " + button);
    lift(node);
    assert.equal(p.log(), "release " + button);
  }
});

test("bouton protégé : la jauge d'appui long dure ce que demande le PC", () => {
  const p = open(), { node } = p.makeButton({ button: "protege" });
  assert.equal(node.classList.contains("protected"), true);
  node.fire("pointerdown", { pointerId: 1 });
  assert.equal(node.classList.contains("holding"), true);
  assert.equal(node.style["--hold"], "2000ms");
  node.fire("pointercancel");
  assert.equal(node.classList.contains("holding"), false);
  assert.equal(p.log(), "press protege, release protege", "geste repris par le système : relâché aussi");
});

test("bouton rouge sans protection (Sortie) : même aspect, il agit tout de suite", () => {
  const p = open(), { node } = p.makeButton({ button: "rouge" });
  assert.equal(node.classList.contains("protected"), true);
  node.fire("pointerdown", { pointerId: 1 });
  assert.equal(node.classList.contains("holding"), false);
  assert.equal(p.log(), "press rouge");
  lift(node);
});

test("la page change pendant un appui : le PC reçoit le relâchement tout de suite", () => {
  const p = open(), { node } = p.makeButton({ button: "protege" });
  node.fire("pointerdown", { pointerId: 1 });
  p.log();
  p.held.endAll(); // showPage
  assert.equal(p.log(), "release protege");
  lift(node);
  assert.equal(p.log(), "", "pas une seconde fois");
  assert.equal(p.held.any(), false);
});

test("bouton à automatisme : un appui court agit, un appui long allume ou éteint l'automatisme", () => {
  const p = open(), { node } = p.makeButton({ button: "ping", long: "autoping" });
  node.fire("pointerdown", { pointerId: 1 });
  assert.equal(p.log(), "", "rien avant de savoir si l'appui est long");
  lift(node);
  assert.equal(p.log(), "press ping");
  node.fire("pointerdown", { pointerId: 1 });
  p.later();
  assert.equal(p.log(), "mode autoping true");
  lift(node);
  assert.equal(p.log(), "", "l'appui long est déjà traité");
  p.app.modes.autoping = { on: true };
  node.fire("pointerdown", { pointerId: 1 });
  p.later();
  assert.equal(p.log(), "mode autoping false");
});

test("bouton à automatisme : page changée sous le doigt, rien ne part", () => {
  const p = open(), { node } = p.makeButton({ button: "ping", long: "autoping" });
  node.fire("pointerdown", { pointerId: 1 });
  p.held.endAll(); // showPage
  p.later();
  assert.equal(p.log(), "");
});

test("réponse du PC : message seulement s'il y a quelque chose à dire", () => {
  const p = open(), { node } = p.makeButton({ button: "tape" });
  node.querySelector = () => null; // témoin ⌨, non testé ici
  const answer = (status, message) => { p.onResult({ button: "tape", status, message }); return node.className.split(" ").filter((c) => c.startsWith("flash")).join(); };
  node.fire("pointerdown", { pointerId: 1 });
  assert.equal(answer("HOLDING"), "");
  assert.equal(answer("OK"), "flash-ok");
  node.classList.remove("flash-ok");
  assert.equal(answer("RATE_LIMITED"), "flash-warn");
  node.classList.remove("flash-warn");
  assert.equal(answer("CODE_NOUVEAU"), "flash-bad", "code inconnu : montré tel quel");
});
