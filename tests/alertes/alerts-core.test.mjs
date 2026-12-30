// Alertes du vaisseau (alerts-core.js, alerts.js), sous Node : node --test tests/alertes/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { Node, runPage } from "../aide/faux-dom.mjs";

const { Tracker, BRIEF_MS, REPEAT_MS } = createRequire(import.meta.url)("../../internal/web/static/alerts-core.js");
const SHIP = { "vehicle.class_name": "AEGS_Gladius", "vehicle.health": 1, "vehicle.shields.level": 1, "vehicle.shields.faces": [1] };

function tracker() {
  const t = new Tracker();
  return (values, now, live = true) => {
    const v = { ...SHIP, ...values };
    const r = t.update((k) => v[k], (g) => Object.keys(v).some((k) => k.startsWith(g + ".")), now, live);
    return [r.show && r.show.id, r.say && r.say.id];
  };
}
const MISSILE = { "vehicle.annunciators.misl": "MAJOR_FLASHING" };

test("rien quand tout va bien", () => {
  const step = tracker();
  assert.deepEqual(step({ "vehicle.annunciators.misl": "NOMINAL", "vehicle.annunciators.prox": "OFF" }, 0), [null, null]);
});

test("missile : à l'écran tant qu'il approche, redit de temps en temps", () => {
  const step = tracker();
  assert.deepEqual(step(MISSILE, 0), ["missile", "missile"]);
  assert.deepEqual(step(MISSILE, 1000), ["missile", null]);
  assert.deepEqual(step(MISSILE, REPEAT_MS), ["missile", "missile"]);
  assert.deepEqual(step({}, REPEAT_MS + 100), [null, null]);
  assert.deepEqual(step(MISSILE, REPEAT_MS + 200), ["missile", "missile"], "un autre missile est annoncé tout de suite");
});

test("coque : une alerte brève, réarmée seulement après réparation", () => {
  const step = tracker(), hull = (v) => ({ "vehicle.health": v });
  assert.deepEqual(step(hull(0.2), 0), ["hull", "hull"]);
  assert.deepEqual(step(hull(0.2), BRIEF_MS), [null, null], "l'écran ne reste pas rouge");
  assert.deepEqual(step(hull(0.3), BRIEF_MS + 1), [null, null]);
  assert.deepEqual(step(hull(0.2), BRIEF_MS + 2), [null, null], "autour du seuil : pas de nouvelle alerte");
  step(hull(0.9), BRIEF_MS + 3);
  assert.deepEqual(step(hull(0.1), BRIEF_MS + 4), ["hull", "hull"]);
  assert.deepEqual(tracker()(hull(undefined), 0), [null, null], "le jeu ne donne pas la coque de ce vaisseau");
});

test("boucliers : seulement s'ils étaient levés, valeur nulle omise par le jeu comprise", () => {
  const down = { "vehicle.shields.level": undefined };
  assert.deepEqual(tracker()(down, 0), [null, null], "vaisseau éteint : ils n'ont jamais été levés");
  const step = tracker();
  step({}, 0);
  assert.deepEqual(step(down, 100), ["shields", "shields"]);
  assert.deepEqual(step({ "vehicle.shields.level": 0.05 }, 200), ["shields", null], "un reste de bouclier n'est pas une nouvelle chute");
  step({}, 300);
  assert.deepEqual(step(down, 400), ["shields", "shields"]);
});

test("collision : pas en se posant, train sorti", () => {
  const prox = { "vehicle.annunciators.prox": "MAJOR_ON" };
  assert.deepEqual(tracker()(prox, 0), ["collision", "collision"]);
  assert.deepEqual(tracker()({ ...prox, "vehicle.flight.state.gear": "DEPLOYED" }, 0), [null, null]);
  assert.deepEqual(tracker()({ "vehicle.annunciators.prox": "MINOR_ON" }, 0), [null, null]);
});

test("la plus grave d'abord", () => {
  assert.deepEqual(tracker()({ ...MISSILE, "vehicle.health": 0.1 }, 0), ["missile", "missile"]);
});

test("liaison coupée, vaisseau quitté ou changé : aucune vieille alerte", () => {
  const step = tracker();
  step(MISSILE, 0);
  assert.deepEqual(step(MISSILE, 100, false), [null, null]);
  assert.deepEqual(step({ ...MISSILE, "vehicle.class_name": undefined }, 200), [null, null]);
  step({}, 300);
  assert.deepEqual(step({ "vehicle.class_name": "AUTRE", "vehicle.shields.level": 0 }, 400), [null, null]);
});

// La page : écran rouge, voix, réglages de l'appareil. saved : réglages gardés.
function open(saved = {}) {
  const spoken = [];
  // Décor : l'interrupteur à la marque du thème, dessiné par deck-keys.js, dit ici son nom, son état et son mot.
  const p = runPage(["deck-core.js", "alerts-core.js", "alerts.js"], { device: {}, buttons: {} }, `alerts, makeAlertSettings, speech(list) {
    globalThis.keyFrame = () => el("b"); globalThis.basculeKey = (svg, label, icon) => { if (!icon) throw new Error(label + " : sans icône"); return (state, word) => setText(svg, label + " " + state + " " + word); };
    globalThis.SpeechSynthesisUtterance = function (text) { this.text = text; };
    globalThis.speechSynthesis = { speaking: false, getVoices: () => [{ lang: "en-US" }, { lang: "fr-FR" }], speak: (u) => list.push(u), cancel() {} };
  }`);
  p.speech(spoken);
  Object.assign(p.alerts, saved);
  p.app.link = { state: "connected" };
  const show = (values) => { p.app.lastMessage = Date.now(); p.app.state.replace({ ...SHIP, ...values }); p.render(); p.frame(); };
  return { ...p, spoken, show, red: p.document.querySelector("#alert"), text: () => p.document.querySelector("#alert-text").textContent };
}

test("page : le mot s'affiche, la voix française le dit une fois, puis tout s'efface", () => {
  const p = open();
  p.show(MISSILE);
  assert.equal(p.red.hidden, false);
  assert.equal(p.text(), "MISSILE");
  p.show(MISSILE);
  assert.equal(p.spoken.map((u) => u.text).join(), "Missile en approche");
  assert.equal(p.spoken[0].voice.lang, "fr-FR");
  p.show({});
  assert.equal(p.red.hidden, true);
});

test("page : écran et voix se coupent séparément", () => {
  const mute = open({ voice: false });
  mute.show(MISSILE);
  assert.equal(mute.red.hidden, false);
  assert.equal(mute.spoken.length, 0);
  const dark = open({ screen: false });
  dark.show(MISSILE);
  assert.equal(dark.red.hidden, true);
  assert.equal(dark.spoken.length, 1);
});

test("réglages : deux interrupteurs à bascule nommés, à droite du texte, et bouton Essayer", () => {
  const p = open(), card = p.makeAlertSettings();
  card.update();
  assert.deepEqual(card.node.childNodes.map((n) => n.className), ["alert-text", "alert-row"]);
  const [screen, voice, tryIt] = card.node.one("alert-row").childNodes, seen = (b) => [b.getAttribute("aria-label"), b.getAttribute("aria-pressed"), b.childNodes[0].textContent];
  assert.ok(card.node instanceof Node);
  assert.deepEqual([screen, voice].map(seen), [["ÉCRAN ROUGE", "true", "ÉCRAN ROUGE on ON"], ["VOIX", "true", "VOIX on ON"]]);
  assert.equal(tryIt.textContent, "ESSAYER"); assert.ok(tryIt.one("pp-ico").innerHTML, "icône de lecture");
  voice.fire("click");
  card.update();
  assert.equal(p.alerts.voice, false);
  assert.deepEqual([screen, voice].map(seen), [["ÉCRAN ROUGE", "true", "ÉCRAN ROUGE on ON"], ["VOIX", "false", "VOIX off OFF"]]);
  tryIt.fire("click");
  p.show({});
  assert.equal(p.text(), "MISSILE");
  assert.equal(p.spoken.length, 1);
});
