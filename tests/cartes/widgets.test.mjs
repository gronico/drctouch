// Dessin des cartes de layout.json (widgets.js, buttons.js, ship.js) et boucle de dessin
// (app.js), sous Node avec un faux document : node --test tests/cartes/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runPage, writes } from "../aide/faux-dom.mjs";

const require = createRequire(import.meta.url);
const { under } = require("../../internal/web/static/values-core.js");
const json = (name) => JSON.parse(readFileSync(new URL("../../internal/config/defaults/" + name, import.meta.url), "utf8"));
// Disposition d'essai : les cartes que la disposition livrée n'a plus (vaisseau, jauges, contrat…) restent contrôlées.
const layout = json("../../../tests/aide/layout-cartes.json"), shipped = json("layout.json");
const HELLO = { device: {}, buttons: { ...json("actions.json").buttons }, layout };
const page = () => runPage(["perf-core.js", "ship.js", "widgets.js", "perf.js"], HELLO, "makeWidget, get");

// Un vaisseau en vol : une valeur plausible pour chaque type de carte.
const FLYING = {
  "game.state": "IN_GAME", "game.debug.fps": 72.4, "vehicle.class": "AEGS_Avenger_Titan", "vehicle.name": "Avenger Titan",
  "vehicle.flight.instruments.speed": 214.3, "vehicle.flight.instruments.altitude": 1e6, "vehicle.flight.settings.ifcs_esp.enabled": true,
  "vehicle.shields.faces": [1, 0.4, 0, 0.8], "vehicle.shields.level": 0.55, "vehicle.power.engines": true, "vehicle.quantum_travel.state": "ALIGNING",
  "vehicle.annunciators.pwr": "NOMINAL", "vehicle.landing_system_state": "DEPLOYED",
  "weapons.weapons": [{ name: "KLWE_LaserRepeater_S3_1", ready_to_fire: true, contained_in_preset: true }, { name: "x" }],
  "weapons.countermeasures": [{ type: "DECOY", amount: 24 }, { type: "NOISE" }],
  "actor.state.location.hierarchy": [{ display_name: "Stanton" }, { display_name: "Hurston" }], "actor.vitals.health.current": 60, "actor.vitals.health.max": 100,
  "actor.state.tracked_contract.details.title": "Livraison",
};
const every = (ws, f) => { for (const w of ws || []) { f(w); every(w.widgets, f); } };

for (const [name, tested, want] of [["livrée", shipped, 4], ["d'essai", layout, 52]]) test(`disposition ${name} : chaque carte se dessine, et ne lit que les chemins qu'elle annonce`, () => {
  const { app, makeWidget } = page();
  let read = new Set(), cards = 0;
  for (const values of [FLYING, {}]) {
    app.state.replace({ ...values });
    app.state.values = new Proxy(app.state.values, { get: (o, k) => { if (typeof k === "string") read.add(k); return o[k]; } });
    for (const p of tested.pages) every(p.widgets, (w) => {
      const name = `${p.id}, ${w.type} « ${w.label || w.button || ""} »`;
      read = new Set();
      const x = makeWidget(w);
      assert.ok(x && x.node && x.needs, `${name} : pas de carte`);
      x.update();
      for (const path of read) assert.ok(x.needs.some((n) => under(path, n)), `${name} lit ${path} sans l'annoncer`);
      cards++;
    });
  }
  assert.equal(cards, 2 * want, "chaque carte, en vol puis sans valeur");
});

test("redessiner les mêmes valeurs n'écrit rien dans la page", () => {
  const { app, makeWidget } = page();
  for (const values of [FLYING, {}]) {
    app.state.replace({ ...values });
    for (const p of layout.pages) every(p.widgets, (w) => {
      const x = makeWidget(w);
      x.update();
      const before = writes.n;
      x.update();
      assert.equal(writes.n, before, `${p.id}, ${w.type} « ${w.label || w.button || ""} »`);
    });
  }
});

test("type ou bouton inconnu : pas de carte, sans erreur", () => {
  const { makeWidget } = page();
  assert.equal(makeWidget({ type: "inconnu" }), null);
  assert.equal(makeWidget({ type: "constructor" }), null, "un nom hérité d'Object n'est pas un type");
  assert.equal(makeWidget({ type: "button", button: "pas_dans_actions_json" }), null);
});

test("listes : les lignes suivent le nombre d'éléments et sont réutilisées", () => {
  const { app, makeWidget } = page();
  const x = makeWidget({ type: "countermeasures", path: "weapons.countermeasures" });
  const show = (list) => { app.state.replace({ "weapons.countermeasures": list }); x.update(); return x.node.one("list").childNodes; };
  const two = show([{ type: "DECOY", amount: 24 }, { type: "NOISE", amount: 3 }]);
  assert.equal(two.map((li) => li.textContent).join("|"), "Leurres24|Bruit3");
  const first = two[0];
  const one = show([{ type: "NOISE" }]);
  assert.equal(one.map((li) => li.textContent).join("|"), "Bruit0");
  assert.equal(one[0], first, "la même ligne, remplie autrement");
  assert.equal(show([]).length, 0);
});

test("bouton à état : allumé selon le jeu, grisé si le système n'est pas installé", () => {
  const { app, makeWidget } = page();
  const [id] = Object.keys(HELLO.buttons);
  const x = makeWidget({ type: "button", button: id, state_path: "vehicle.flight.settings.ifcs_esp.active", on: [true] });
  const draw = (values) => { app.state.replace(values); x.update(); return [x.node.classList.contains("on"), x.node.classList.contains("na"), x.node.getAttribute("aria-pressed")].join(); };
  const P = "vehicle.flight.settings.";
  assert.equal(draw({ [P + "ifcs_esp.active"]: true, [P + "ifcs_esp.enabled"]: true }), "true,false,true");
  assert.equal(draw({ [P + "ifcs_esp.enabled"]: true }), "false,false,false");
  assert.equal(draw({ [P + "gforce.enabled"]: true }), "false,true,false", "vaisseau sans ESP");
  assert.equal(x.node.title, "Non disponible sur ce vaisseau");
  assert.equal(draw({}), "false,false,false", "à pied : on ne sait pas, donc pas grisé");
  assert.equal(x.node.title, "");
});

test("aucun rôle dans l'accueil du PC : boutons et Keep Alive actifs", () => {
  const p = page();
  for (const w of [{ type: "button", button: Object.keys(HELLO.buttons)[0] }, { type: "keepalive" }]) {
    assert.ok(!p.makeWidget(w).node.disabled, w.type);
  }
  const btn = p.makeWidget({ type: "keepalive" }).node.one("btn");
  assert.ok(!btn.disabled);
  btn.fire("click");
  assert.equal(p.sent.at(-1).name, "keepalive");
});

test("Keep Alive : refus dit en clair avec le nouvel essai, touche envoyée sans parler de réussite", () => {
  const p = runPage(["perf-core.js", "ship.js", "widgets.js", "perf.js"], HELLO, "makeWidget, app");
  const show = (st) => {
    p.app.modes.keepalive = { on: true, next: new Date(Date.now() + 10000).toISOString(), ...st };
    return p.makeWidget({ type: "keepalive" }).node.one("ka-info");
  };
  const refused = show({ result: "FILTERED", retry: true });
  assert.match(refused.textContent, /nouvel essai dans 0:(10|09) · dernier geste : Refusé par le jeu/);
  assert.match(refused.className, /warn/);
  const sent = show({ result: "KEYS_SENT" });
  assert.match(sent.textContent, /prochain geste dans .* · dernier geste : touche envoyée/);
  assert.doesNotMatch(sent.className, /warn/);
  assert.match(show({ result: "OK" }).textContent, /accepté par le jeu/);
  assert.match(show({ result: "KEYS_SENT", gesture: "crouch" }).textContent, /dernier geste : accroupi, touche envoyée/);
  assert.match(show({ result: "OK", gesture: "flashlight" }).textContent, /dernier geste : torche, accepté par le jeu/);
  assert.doesNotMatch(show({}).textContent, /dernier geste/);
});

test("Keep Alive : le temps qui reste suit l'heure du PC, pas l'horloge de l'appareil", () => {
  const p = runPage(["perf-core.js", "ship.js", "widgets.js", "perf.js"], HELLO, "makeWidget");
  const info = (now, next) => {
    p.onMessage({ t: "mode", name: "keepalive", now, state: { on: true, next } });
    return p.makeWidget({ type: "keepalive" }).node.one("ka-info").textContent;
  };
  // Un PC réglé en 2020 : seul l'écart entre ses deux heures compte.
  assert.equal(info("2020-01-01T10:00:00Z", "2020-01-01T10:02:09.9Z"), "Actif · prochain geste dans 2:10");
  assert.equal(info("2020-01-01T10:00:00Z", "2020-01-01T10:00:00Z"), "Actif · geste en cours");
});

test("fiche du vaisseau : rien pour une valeur non publiée, un lien seulement en https", () => {
  const p = runPage(["ship.js"], HELLO, "statLines, combatSections, shipUrl, creditLink");
  const lines = (list) => list.map((l) => l.join(" : ")).join(" | ");
  assert.equal(lines(p.statLines({ size: "Small", min_crew: 1, max_crew: 2, cargo: 8, weapons: [{ count: 2, size: 3 }], missiles: [{ count: 4, size: 2 }] })),
    "Taille : Petit | Équipage : 1 à 2 | Soute : 8 SCU | Armes : 2 × S3 | Missiles : 4 × S2 (lanceurs)");
  const filled = p.combatSections({ hull_hp: 900, physical_resist: 25, quantum_spool: 4.5 }).map(([title, l]) => [title, lines(l.filter((x) => x[1]))]).filter((x) => x[1]);
  assert.equal(lines(filled), "Défense : Coque : 900 PV | Résistance de la coque : 25 % phys. | Voyage : Préparation du saut : 4,5 s");
  assert.equal(p.shipUrl("info", "AEGS_Gladius"), "/api/vaisseau/info?c=AEGS_Gladius");
  assert.equal(p.shipUrl("stats", "a&b", ""), "/api/vaisseau/stats?c=a%26b&n=");
  assert.equal(p.creditLink("RSI", "https://exemple.fr/x").href, "https://exemple.fr/x");
  assert.equal(p.creditLink("RSI", "javascript:x").href, undefined);
});

test("dessin : une seule fois par image, et seulement les cartes touchées", () => {
  const { app, onMessage, frame, frames } = page();
  const drawn = [];
  const card = (name, needs) => ({ needs, update: (changes) => drawn.push(name + (changes ? "" : "*")) });
  app.widgets = [card("vitesse", ["a.speed"]), card("fps", ["g.fps"]), card("deck")];
  onMessage({ t: "state", values: { "a.speed": 1, "g.fps": 60 } });
  onMessage({ t: "delta", values: { "a.speed": 2 } });
  assert.equal(frames.length, 1, "deux messages, une image");
  frame();
  assert.equal(drawn.splice(0).join(), "vitesse,fps,deck", "état complet : tout");
  onMessage({ t: "delta", values: { "a.speed": 3 } });
  onMessage({ t: "delta", values: { "a.speed": 4 } });
  frame();
  assert.equal(drawn.splice(0).join(), "vitesse,deck", "une carte sans chemins annoncés est toujours appelée");
  onMessage({ t: "mode", name: "keepalive", state: { on: true } });
  onMessage({ t: "delta", values: { "a.speed": 5 } });
  frame();
  assert.equal(drawn.splice(0).join(), "vitesse*,fps*,deck*", "automatisme : toute la page");
  frame();
  assert.equal(drawn.length, 0, "rien de neuf, rien à dessiner");
});

test("dessin : une carte en erreur fait tout redessiner la fois d'après", () => {
  const { app, onMessage, frame } = page();
  let broken = true;
  const drawn = [];
  app.widgets = [{ needs: ["a.x"], update() { if (broken) throw new Error("carte"); drawn.push("a"); } }, { needs: ["b.y"], update: () => drawn.push("b") }];
  onMessage({ t: "state", values: { "a.x": 1, "b.y": 1 } });
  assert.throws(frame, /carte/);
  broken = false;
  onMessage({ t: "delta", values: { "a.x": 2 } });
  frame();
  assert.equal(drawn.join(), "a,b", "la carte b n'avait pas eu son premier dessin");
});

test("liaison perdue : la page se redessine en entier tout de suite", () => {
  const { app, onMessage, frame } = page();
  const drawn = [];
  app.widgets = [{ needs: ["a.x"], update: (c) => drawn.push(c === undefined) }];
  onMessage({ t: "link", game: "stalled", message: "" });
  frame();
  assert.equal(drawn.join(), "true");
});
