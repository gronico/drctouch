// Dessin des cartes de layout.json (widgets.js, buttons.js, power.js, cockpit.js, mfd.js, ship.js) et boucle de dessin
// (app.js), sous Node avec un faux document : node --test tests/cartes/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runPage, writes } from "../aide/faux-dom.mjs";

const require = createRequire(import.meta.url);
const { under } = require("../../internal/web/static/values-core.js");
const json = (name) => JSON.parse(readFileSync(new URL("../../internal/config/defaults/" + name, import.meta.url), "utf8"));
const layout = json("layout.json");
const HELLO = { device: {}, buttons: { ...json("actions.json").buttons }, layout };
const page = () => runPage(["mfd-core.js", "perf-core.js", "ship.js", "power.js", "cockpit.js", "widgets.js", "mfd.js", "perf.js"], HELLO, "makeWidget, get");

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
const every = (ws, f) => { for (const w of ws || []) { f(w); every(w.widgets, f); for (const s of w.screens || []) every(s.widgets, f); if (w.missile) every(w.missile.widgets, f); } };

test("chaque carte de layout.json se dessine, et ne lit que les chemins qu'elle annonce", () => {
  const { app, makeWidget } = page();
  let read = new Set(), cards = 0;
  for (const values of [FLYING, {}]) {
    app.state.replace({ ...values });
    app.state.values = new Proxy(app.state.values, { get: (o, k) => { if (typeof k === "string") read.add(k); return o[k]; } });
    for (const p of layout.pages) every(p.widgets, (w) => {
      const name = `${p.id}, ${w.type} « ${w.label || w.button || ""} »`;
      read = new Set();
      const x = makeWidget(w);
      assert.ok(x && x.node && x.needs, `${name} : pas de carte`);
      x.update();
      for (const path of read) assert.ok(x.needs.some((n) => under(path, n)), `${name} lit ${path} sans l'annoncer`);
      cards++;
    });
  }
  assert.ok(cards > 200, `${cards} cartes`);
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

test("carte des boucliers : un arc par face, refaits quand le vaisseau change", () => {
  const { app, makeWidget } = page();
  const x = makeWidget({ type: "shield_map", path: "vehicle.shields.faces", level: "vehicle.shields.level" });
  const draw = (values) => { app.state.replace(values); x.update(); return [x.node.one("val").textContent, x.node.all("ck-arc").map((a) => a.getAttribute("stroke-dasharray")).join()].join(" | "); };
  assert.equal(draw({ "vehicle.name": "Gladius", "vehicle.shields.level": 0.6, "vehicle.shields.faces": [1, 0.3] }), "60 % | 100 100,30 100");
  const [front, back] = x.node.all("ck-arc");
  assert.equal(front.getAttribute("class"), "ck-arc");
  assert.equal(back.getAttribute("class"), "ck-arc warn");
  assert.equal(back.getAttribute("stroke-dashoffset"), "-35", "rempli depuis le milieu de la face");
  assert.equal(draw({ "vehicle.name": "Gladius", "vehicle.shields.level": 0.5, "vehicle.shields.faces": [1, 0] }), "50 % | 100 100,0 100");
  assert.equal(x.node.all("ck-arc")[0], front, "même vaisseau : les mêmes arcs");
  assert.equal(draw({ "vehicle.name": "Clipper", "vehicle.shields.faces": [0, 0, 0, 0] }), "0 % | 0 100,0 100,0 100,0 100");
  assert.equal(draw({ "vehicle.name": "Sans bouclier" }), "Pas de bouclier | ");
  assert.equal(draw({}), "— | ", "à pied");
});

test("moteur quantique : les barres suivent la préparation, vides pendant le voyage", () => {
  const { app, makeWidget } = page();
  const x = makeWidget({ type: "quantum_drive", path: "vehicle.quantum_travel" });
  const Q = "vehicle.quantum_travel.";
  const draw = (values) => { app.state.replace(values); x.update(); return [x.node.one("val").textContent, ...x.node.all("bar").map((b) => b.childNodes[0].style.width), ...x.node.all("grp-val").map((v) => v.textContent)].join(" | "); };
  assert.equal(draw({ [Q + "state"]: "ALIGNING", [Q + "spool_ratio"]: 1, [Q + "calibration_ratio"]: 0.4, [Q + "destination.display_name"]: "Orison" }), "Alignement | 100% | 40% | 100 % | 40 % | Orison | — | —");
  assert.equal(draw({ [Q + "state"]: "TRAVELING", [Q + "eta_seconds"]: 125, [Q + "remaining_distance_m"]: 4e9 }), "En route | 0% | 0% | — | — | — | 2:05 | 4.0 Gm");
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
  const p = runPage(["mfd-core.js", "perf-core.js", "ship.js", "power.js", "cockpit.js", "widgets.js", "mfd.js", "perf.js"], HELLO, "makeWidget, app");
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
