// Alertes du vaisseau et du casque (casque-core.js, alerts-core.js, alerts.js), sous Node : node --test tests/alertes/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { Node, runPage } from "../aide/faux-dom.mjs";

const { Tracker, BRIEF_MS, REPEAT_MS } = createRequire(import.meta.url)("../../internal/web/static/alerts-core.js");
const { Casque, ASKED_MS, WINDOW_MS } = createRequire(import.meta.url)("../../internal/web/static/casque-core.js");
const SHIP = { "vehicle.class_name": "AEGS_Gladius", "vehicle.health": 1, "vehicle.shields.level": 1, "vehicle.shields.faces": [1] };

function tracker() {
  const t = new Tracker();
  const step = (values, now, live = true, air = false) => {
    const v = { ...SHIP, ...values };
    const r = t.update((k) => v[k], (g) => Object.keys(v).some((k) => k.startsWith(g + ".")), now, live, air);
    return [r.show && r.show.id, r.say && r.say.id];
  };
  step.close = (id) => t.close(id);
  return step;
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

test("dépressurisation : à pied comme à bord, redite, après missile et collision, avant coque et boucliers", () => {
  const foot = { "vehicle.class_name": undefined }, step = tracker();
  assert.deepEqual(step(foot, 0, true, true), ["air", "air"]);
  assert.deepEqual(step(foot, 1000, true, true), ["air", null]);
  assert.deepEqual(step({}, 1100, true, true), ["air", null], "monter à bord n'est pas une nouvelle alerte");
  assert.deepEqual(step(foot, REPEAT_MS, true, true), ["air", "air"]);
  assert.deepEqual(step(foot, REPEAT_MS + 1, true, false), [null, null]);
  assert.deepEqual(tracker()({ "vehicle.health": 0.1 }, 0, true, true), ["air", "air"]);
  assert.deepEqual(tracker()(MISSILE, 0, true, true), ["missile", "missile"]);
  assert.deepEqual(tracker()({ "vehicle.annunciators.prox": "MAJOR_ON" }, 0, true, true), ["collision", "collision"]);
  assert.deepEqual(tracker()(foot, 0, false, true), [null, null], "liaison coupée");
});

test("alerte fermée : muette jusqu'à sa fin, la moins grave prend la place, la prochaine revient", () => {
  const step = tracker();
  step(MISSILE, 0, true, true); step.close("missile");
  assert.deepEqual(step(MISSILE, 100, true, true), ["air", "air"]);
  step.close("air");
  assert.deepEqual(step(MISSILE, REPEAT_MS + 100, true, true), [null, null], "ni redite");
  step({}, REPEAT_MS + 200);
  assert.deepEqual(step(MISSILE, REPEAT_MS + 300), ["missile", "missile"]);
  step.close("hull"); // pas en cours : rien à fermer
  assert.deepEqual(step({ "vehicle.health": 0.1 }, REPEAT_MS + 400), ["hull", "hull"]);
});

// Casque déduit. level : oxygène de 0 à 1 ; plus : autres valeurs. Le jeu omet une valeur nulle ou fausse.
const THIN = { "actor.environment.external_temperature": -12, "actor.vitals.health.current": 100, "actor.vitals.health.max": 100, "actor.vitals.oxygen.max": 1 };
function helmet() {
  const c = new Casque();
  const step = (level, now, plus = {}, live = true) => {
    const v = { ...THIN, "actor.vitals.oxygen.current": level || undefined, ...plus };
    for (const k of Object.keys(v)) if (v[k] === undefined) delete v[k];
    return c.update((k) => v[k], (g) => Object.keys(v).some((k) => k.startsWith(g + ".")), now, live);
  };
  return Object.assign(step, { c });
}

test("casque : porté tant que l'oxygène tient, absent 3 points sous son plus haut récent", () => {
  const o = helmet();
  assert.equal(o(1, 0), "porte");
  for (let i = 1; i <= 20; i++) assert.equal(o(i % 2 ? 0.98 : 1, i * 1000), "porte", "dents de scie de 2 points");
  assert.equal(o(0.97, 21000), "absent");
  const slow = helmet();
  for (let i = 0; i <= 40; i++) assert.equal(slow(1 - i * 0.01, i * (WINDOW_MS / 2 + 1000)), "porte", "une baisse lente n'est pas une chute");
  assert.equal(helmet()(0, 0), "porte", "oxygène nul, omis par le jeu : lu comme 0, pas encore une chute");
  const zero = helmet(); zero(0.02, 0); zero(0.03, 1); assert.equal(zero(0, 2), "absent", "tombé à zéro, omis par le jeu");
  const other = helmet(), max = { "actor.vitals.oxygen.max": 200 }; other(200, 0, max); assert.equal(other(195, 1, max), "porte"); assert.equal(other(194, 2, max), "absent", "rapporté au maximum");
});

test("casque : l'oxygène remonte d'un point au-dessus de son plus bas, il est là", () => {
  const o = helmet(); o(1, 0); o(0.9, 1000);
  assert.equal(o(0.8, 2000), "absent"); assert.equal(o(0.805, 3000), "absent"); assert.equal(o(0.81, 4000), "porte");
  assert.equal(o(0.79, 5000), "porte", "la référence repart de là"); assert.equal(o(0.78, 6000), "absent");
});

test("casque demandé et reçu par le jeu : 5 s sans rien envoyer, puis porté, et une nouvelle chute le redit absent", () => {
  const o = helmet(); o(1, 0);
  assert.equal(o.c.ask(0, 1), false, "déjà porté : l'action l'enlèverait");
  o(0.9, 1000); assert.equal(o.c.ask(1000, 1), true); assert.equal(o.c.ask(1100, 2), false); o.c.answer(1, true);
  assert.equal(o(0.7, 1000 + ASKED_MS - 1), "demande"); assert.equal(o(0.68, 1000 + ASKED_MS), "porte");
  assert.equal(o(0.66, 7000), "porte"); assert.equal(o(0.65, 8000), "absent");
});

test("casque refusé ou sans réponse : il manque toujours, sans attendre une nouvelle chute", () => {
  const o = helmet(); o(1, 0); o(0.9, 1000);
  o.c.ask(1000, 1); o.c.answer(1, false); assert.equal(o.c.state, "absent", "tout de suite");
  assert.equal(o(0.9, 1100), "absent"); assert.equal(o.c.ask(1200, 2), true, "on peut redemander");
  assert.equal(o(0.89, 1200 + ASKED_MS - 1), "demande"); assert.equal(o(0.89, 1200 + ASKED_MS), "absent", "aucune réponse en 5 s");
  o.c.ask(7000, 3); assert.equal(o(0.92, 7000 + ASKED_MS), "porte", "sans réponse, mais l'oxygène remonte : il est là");
});

test("casque forcé : l'attente repart, même déjà demandé ; refusé après un appui reçu, on attend toujours", () => {
  const o = helmet(); o(1, 0); o.c.force(500, 1); assert.equal(o.c.state, "porte", "cru porté : rien à attendre"); o(0.9, 1000);
  o.c.force(1000, 2); assert.equal(o.c.state, "demande"); o.c.answer(2, false); assert.equal(o.c.state, "absent", "refusé");
  o.c.ask(1000, 3); o.c.answer(3, true); o.c.force(3000, 4); assert.equal(o(0.9, 1000 + ASKED_MS), "demande", "5 s depuis le second appui");
  o.c.answer(4, false); assert.equal(o.c.state, "demande", "le premier a été reçu"); assert.equal(o(0.9, 3000 + ASKED_MS), "porte");
  const air = new Casque(); air.force(0, 1); assert.equal(air.state, "");
});

test("casque : une réponse tardive ne touche pas un appui plus récent", () => {
  const o = helmet(); o(1, 0); o(0.9, 1000);
  o.c.ask(1000, 1); o(0.9, 1000 + ASKED_MS); o.c.answer(1, true); assert.equal(o.c.state, "absent", "trop tard");
  o.c.ask(7000, 2); o.c.answer(1, false); assert.equal(o.c.state, "demande"); o.c.answer(1, true);
  assert.equal(o(0.9, 7000 + ASKED_MS), "absent", "le second n'a pas eu de réponse");
});

test("casque : liaison coupée puis revenue, il manque toujours", () => {
  for (const asked of [false, true]) {
    const o = helmet(); o(1, 0); o(0.9, 1000); if (asked) o.c.ask(1000, 1);
    assert.equal(o(0.9, 2000, {}, false), ""); assert.equal(o(0.9, 2500, {}, false), "");
    assert.equal(o(0.88, 3000), "absent", "sans attendre une nouvelle chute");
    o(0.88, 4000, {}, false); assert.equal(o(0.95, 5000), "porte", "remis entre-temps : l'oxygène est remonté");
  }
});

test("casque : rien à dire dans un air respirable ou inconnu, ou mort", () => {
  const cases = { respirable: [{ "actor.environment.breathable_atmosphere": true }], inconnu: [{ "actor.environment.external_temperature": undefined }], mort: [{ "actor.vitals.health.current": undefined }], "sans oxygène": [{ "actor.vitals.oxygen.max": undefined }, true, 0] };
  for (const [name, [plus, , level = 0.5]] of Object.entries(cases)) {
    const o = helmet(); o(1, 0); assert.equal(o(0.5, 1000), "absent");
    assert.equal(o(level, 2000, plus), "", name); assert.equal(o.c.ask(2000, 1), false, name);
    assert.equal(o(0.5, 3000), "porte", name + " : on repart de zéro");
  }
});

// La page : écran rouge, voix, réglages de l'appareil. saved : réglages gardés.
function open(saved = {}) {
  const spoken = [];
  // Décor : l'interrupteur à la marque du thème, dessiné par deck-keys.js, dit ici son nom, son état et son mot.
  const p = runPage(["deck-core.js", "deck-svg.js", "casque-core.js", "alerts-core.js", "alerts.js"], { device: {}, buttons: { decoy: {}, noise: {}, "sdk:toggleEquipHelmet": {}, helmet_force: {} } }, `alerts, casque, makeAlertRow, speech(list) {
    globalThis.keyFrame = () => el("b"); globalThis.capFrame = () => el("i"); globalThis.CAP_ROOM = 60; globalThis.basculeKey = (svg, label, icon) => { if (!icon) throw new Error(label + " : sans icône"); return (state, word) => setText(svg, label + " " + state + " " + word); };
    globalThis.SpeechSynthesisUtterance = function (text) { this.text = text; };
    globalThis.speechSynthesis = { speaking: false, getVoices: () => [{ lang: "en-US" }, { lang: "fr-FR" }], speak: (u) => list.push(u), cancel() {} };
  }, mute() { delete globalThis.speechSynthesis; }`);
  p.speech(spoken);
  Object.assign(p.alerts, saved);
  const red = p.document.querySelector("#alert"), panel = p.document.querySelector("#alert-panel"), under = { at: red };
  p.document.elementFromPoint = () => under.at;
  // Boutons visibles, et leur nom écrit. touch : un doigt, posé sur down et levé sur up, l'alerte étant là depuis age ms.
  const keys = () => (panel.hidden ? [] : panel.all("alert-key").filter((k) => !k.hidden)), names = () => keys().map((k) => k.all("alert-count")[0].textContent + k.one("alert-name").textContent + (k.classList.contains("out") ? " éteint" : ""));
  const touch = (down = red, up = down, age = 1000) => { p.alerts.since = Date.now() - age; under.at = up; red.fire("pointerdown", { target: down, pointerId: 1 }); red.fire("pointerup", { target: down, pointerId: 1 }); p.frame(); };
  const press = (k) => { k.querySelector = () => null; k.fire("pointerdown", { pointerId: 1 }); k.fire("pointerup", { pointerId: 1 }); p.frame(); };
  // Réponse du PC au dernier appui, ou à un autre.
  const reply = (status, id = p.sent.filter((m) => m.t === "press").at(-1).id) => { p.onMessage({ t: "result", id, button: "sdk:toggleEquipHelmet", status }); p.frame(); };
  const pressed = () => p.sent.filter((m) => m.t === "press").map((m) => m.button);
  p.app.link = { state: "connected" };
  const show = (values) => { p.app.lastMessage = Date.now(); p.app.state.replace({ ...SHIP, ...values }); p.render(); p.frame(); };
  return { ...p, spoken, show, panel, keys, names, touch, press, pressed, reply, red: p.document.querySelector("#alert"), text: () => p.document.querySelector("#alert-text").textContent };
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

const LEFT = { "weapons.countermeasures": [{ type: "DECOY", amount: 24 }, { type: "NOISE", amount: 0 }] };
const AIR = (level) => ({ ...THIN, "vehicle.class_name": undefined, "actor.vitals.oxygen.current": level });

test("missile : LEURRE et BRUIT avec ce qui en reste, le panneau reste après un appui", () => {
  const p = open(); p.show({ ...MISSILE, ...LEFT });
  assert.deepEqual(p.names(), ["24LEURRE", "0BRUIT éteint"]); assert.ok(p.red.classList.contains("touch"));
  for (const k of p.keys()) p.press(k);
  assert.deepEqual(p.pressed(), ["decoy", "noise"]); assert.equal(p.red.hidden, false);
  p.show(MISSILE); assert.deepEqual(p.names(), ["—LEURRE", "—BRUIT"], "sans donnée");
});

test("dépressurisation : un appui met le casque, un second n'envoie rien", () => {
  const p = open(); p.show(AIR(1)); assert.equal(p.red.hidden, true); p.show(AIR(0.64));
  assert.equal(p.text(), "DÉPRESSURISATION"); assert.equal(p.panel.one("alert-oxygen").textContent, "OXYGÈNE 64 % ↓"); assert.deepEqual(p.names(), ["METTRE LE CASQUE"]);
  p.press(p.keys()[0]); assert.deepEqual(p.names(), ["CASQUE DEMANDÉ éteint"]);
  p.press(p.keys()[0]); assert.deepEqual(p.pressed(), ["sdk:toggleEquipHelmet"]);
  p.reply("OK"); assert.deepEqual(p.names(), ["CASQUE DEMANDÉ éteint"]);
  p.casque.until = 0; p.show(AIR(0.64)); assert.equal(p.red.hidden, true, "5 s passées : porté");
  p.show(AIR(0.6)); assert.equal(p.red.hidden, false, "il perd encore 3 points");
  assert.equal(p.spoken.map((u) => u.text).join(), "Dépressurisation,Dépressurisation");
});

test("dépressurisation : un appui long force le casque par Alt+H, même déjà demandé ; refusé, on peut recommencer", async () => {
  const p = open(); p.show(AIR(1)); p.show(AIR(0.64));
  const key = p.keys()[0], box = { left: 0, right: 99, top: 0, bottom: 99 }; key.getBoundingClientRect = () => box; key.querySelector = () => null;
  assert.equal(key.one("alert-note-long").textContent, "LONG : FORCE"); assert.match(key.getAttribute("aria-label"), /appui long pour forcer/); assert.equal(key.all("dk-long-ring").length, 1);
  const hold = async () => { key.fire("pointerdown", { pointerId: 1, clientX: 5, clientY: 5 }); await new Promise((r) => setTimeout(r, 750)); key.fire("pointerup", { pointerId: 1 }); p.frame(); };
  await hold(); assert.deepEqual(p.pressed(), ["helmet_force"], "une seule fois, sans appui court"); assert.deepEqual(p.names(), ["CASQUE DEMANDÉ éteint"]);
  p.reply("NOT_FOREGROUND"); assert.deepEqual(p.names(), ["METTRE LE CASQUE"]);
  p.press(key); p.reply("OK"); await hold(); p.reply("KEYS_SENT"); assert.deepEqual(p.pressed(), ["helmet_force", "sdk:toggleEquipHelmet", "helmet_force"]);
  assert.deepEqual(p.names(), ["CASQUE DEMANDÉ éteint"]);
});

test("casque refusé, ou sans réponse : le bouton remarche tout de suite, et une alerte fermée revient", () => {
  for (const status of ["NOT_FOREGROUND", "RATE_LIMITED", "MAP_INACTIVE", "FILTERED", "UNAVAILABLE", "FAILED"]) {
    const p = open(); p.show(AIR(1)); p.show(AIR(0.64));
    p.press(p.keys()[0]); p.reply(status);
    assert.equal(p.red.hidden, false, status); assert.deepEqual(p.names(), ["METTRE LE CASQUE"], status);
    p.press(p.keys()[0]); assert.equal(p.pressed().length, 2, status + " : on peut redemander");
    p.reply("FAILED", 1e6); assert.deepEqual(p.names(), ["CASQUE DEMANDÉ éteint"], "une autre réponse ne compte pas");
    p.touch(); assert.equal(p.red.hidden, true); p.reply(status); assert.equal(p.red.hidden, false, status + " : fermée, elle revient");
    p.press(p.keys()[0]); p.touch(); p.casque.until = 0; p.show(AIR(0.64)); assert.equal(p.red.hidden, false, "sans réponse"); assert.deepEqual(p.names(), ["METTRE LE CASQUE"]);
  }
  const cut = open(); cut.show(AIR(1)); cut.show(AIR(0.64)); cut.app.ws = null;
  cut.press(cut.keys()[0]); assert.deepEqual(cut.names(), ["METTRE LE CASQUE"], "liaison coupée : rien n'est parti");
});

test("toucher à côté des boutons : l'alerte se ferme jusqu'à la prochaine", () => {
  const p = open(); p.show(MISSILE);
  const key = p.keys()[0];
  p.touch(p.red, p.red, 100); assert.equal(p.red.hidden, false, "trop tôt : le doigt visait une touche");
  p.touch(key, p.red); p.touch(p.red, key); assert.equal(p.red.hidden, false, "commencé ou fini sur un bouton");
  p.red.fire("pointerup", { target: p.red, pointerId: 7 }); p.frame(); assert.equal(p.red.hidden, false, "doigt posé avant l'alerte");
  p.touch(p.panel); assert.equal(p.red.hidden, true); assert.deepEqual(p.pressed(), []);
  p.show(MISSILE); assert.equal(p.red.hidden, true); assert.equal(p.spoken.length, 1);
  p.show({}); p.show(MISSILE); assert.equal(p.red.hidden, false);
  let stopped = 0; p.red.fire("touchend", { preventDefault() { stopped++; } }); assert.equal(stopped, 1, "pas de clic rejoué dessous");
});

test("collision, coque, boucliers : ni bouton, ni voile", () => {
  const p = open(); p.show({ "vehicle.health": 0.1 });
  assert.equal(p.text(), "COQUE CRITIQUE"); assert.equal(p.red.classList.contains("touch"), false); assert.deepEqual(p.names(), []);
});

test("essai : les boutons se montrent mais n'envoient rien, un toucher le ferme ; ALERTE coupée : rien du tout", () => {
  const p = open(); p.alerts.tryUntil = Date.now() + 4000; p.show({});
  assert.equal(p.names().length, 2); for (const k of p.keys()) p.press(k);
  assert.deepEqual(p.pressed(), []); p.touch(); assert.equal(p.red.hidden, true);
  const dark = open({ screen: false }); dark.alerts.tryUntil = Date.now() + 4000; dark.show(MISSILE); assert.equal(dark.red.hidden, true); assert.deepEqual(dark.names(), []);
});

test("réglages (bloc de DIVERS) : ALERTE, VOIX et ESSAYER", () => {
  const p = open(), row = p.makeAlertRow();
  row.update();
  const [screen, voice, last] = row.svg.childNodes, tryIt = last.childNodes[0], seen = (b) => [b.getAttribute("aria-label"), b.getAttribute("aria-pressed"), b.childNodes[0].textContent];
  assert.equal(row.svg.childNodes.length, 3);
  assert.ok(row.svg instanceof Node);
  assert.deepEqual([screen, voice].map(seen), [["ALERTE", "true", "ALERTE on ON"], ["VOIX", "true", "VOIX on ON"]]);
  assert.equal(tryIt.textContent, "ESSAYER"); assert.ok(tryIt.one("dk-icon-ink"), "icône de lecture");
  voice.fire("click");
  row.update();
  assert.equal(p.alerts.voice, false);
  assert.deepEqual([screen, voice].map(seen), [["ALERTE", "true", "ALERTE on ON"], ["VOIX", "false", "VOIX off OFF"]]);
  tryIt.fire("click");
  p.show({});
  assert.equal(p.text(), "MISSILE");
  assert.equal(p.spoken.length, 1);
});

test("réglages : navigateur qui ne sait pas parler, VOIX est grisée et ALERTE marche", () => {
  const p = open();
  p.mute();
  const row = p.makeAlertRow(), [screen, voice] = row.svg.childNodes;
  row.update();
  assert.equal(voice.disabled, true); assert.equal(voice.childNodes[0].textContent, "VOIX unknown - - -"); assert.equal(voice.getAttribute("aria-pressed"), "false");
  assert.match(voice.title, /ne sait pas parler/);
  screen.fire("click"); row.update();
  assert.equal(p.alerts.screen, false); assert.equal(screen.childNodes[0].textContent, "ALERTE off OFF");
});
