// Page MFD, sous Node : node --test tests/mfd/
// Places des écrans, niveaux d'énergie estimés et faces de boucliers (mfd-core.js), puis la page et l'écran
// Quantique avec un faux document (mfd.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runPage, writes } from "../aide/faux-dom.mjs";

const { under } = createRequire(import.meta.url)("../../internal/web/static/values-core.js");
const { places, step, Levels, faces, ring, climb, compass, missile, SEGMENTS } = createRequire(import.meta.url)("../../internal/web/static/mfd-core.js");
const json = (name) => JSON.parse(readFileSync(new URL("../../internal/config/defaults/" + name, import.meta.url), "utf8"));
const layout = json("layout.json");
const MFD = layout.pages.find((p) => p.id === "mfd").widgets[0];
const IDS = ["a", "b", "c", "d", "e"];

test("places : choix gardé s'il est valable, sinon celui de layout.json", () => {
  assert.deepEqual(places('["e","d","c","b"]', ["a", "b", "c", "d"], IDS), ["e", "d", "c", "b"]);
  for (const bad of [null, "", "{", "3", '["a"]', '["a","a","b","c"]', '["a","b","c","disparu"]']) {
    assert.deepEqual(places(bad, ["d", "a", "b", "c"], IDS), ["d", "a", "b", "c"], String(bad));
  }
  assert.deepEqual(places(null, ["c", "inconnu", "c"], IDS), ["c", "a", "b", "d"], "places manquantes remplies");
  assert.deepEqual(places(null, undefined, ["a", "b"]), ["a", "b"], "moins d'écrans que de places");
});

test("écran Quantique : septième écran, sans changer ceux du départ ni un choix déjà gardé", () => {
  const ids = MFD.screens.map((s) => s.id);
  assert.equal(ids.join(), "energie,etat,armes,pilotage,vol,quantique,boucliers");
  assert.deepEqual(places(null, MFD.slots, ids), ["energie", "etat", "armes", "pilotage"]);
  for (const kept of [["boucliers", "vol", "energie", "etat"], ["armes", "pilotage", "boucliers", "energie"]]) {
    assert.deepEqual(places(JSON.stringify(kept), MFD.slots, ids), kept, "choix fait avant cet écran");
  }
});

test("changer d'écran : jamais deux fois le même, tous accessibles depuis chaque place", () => {
  assert.deepEqual(step(["a", "b", "c", "d"], 0, -1, IDS), ["e", "b", "c", "d"]);
  assert.deepEqual(step(["a", "b", "c", "d"], 0, 1, IDS), ["b", "a", "c", "d"], "échange");
  let now = ["a", "b", "c", "d"];
  const seen = new Set();
  for (let i = 0; i < IDS.length; i++) { now = step(now, 2, 1, IDS); seen.add(now[2]); assert.equal(new Set(now).size, 4); }
  assert.equal(seen.size, IDS.length);
});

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
  assert.deepEqual(levels("wmin").read("w", true), { text: "MIN", lit: 0 });
  assert.deepEqual(levels("wmin", "w-", "w+", "w+", "w+", "w-").read("w", true), { text: "≈ 2", lit: 2 });
  assert.deepEqual(levels("wmax", "w+").read("w", true), { text: "MAX", lit: SEGMENTS });
  assert.deepEqual(levels("wmax", "w-", "w-", "w-", "w+").read("w", true), { text: "≈ MAX − 2", lit: SEGMENTS - 2 });
  const many = Array(20).fill("w+");
  assert.deepEqual(levels("wmin", ...many).read("w", true), { text: "≈ 20", lit: SEGMENTS }, "plus de segments que l'écran n'en dessine");
  assert.equal(levels("wmin", "w+").read("s", true).text, "?", "chaque système a son compte");
});

test("répartition égale ou autre vaisseau : niveaux oubliés ; système coupé : dit comme tel", () => {
  const l = levels("wmin", "w+");
  assert.deepEqual(l.read("w", false), { text: "Coupé", lit: 0 });
  assert.equal(l.read("w", true).text, "≈ 1", "rallumé : le compte revient");
  l.board(undefined);
  l.board("AEGS_Gladius");
  assert.equal(l.read("w", true).text, "≈ 1", "vaisseau pas encore reçu, puis le même");
  l.board("DRAK_Cutlass");
  assert.equal(l.read("w", true).text, "?");
  assert.equal(levels("wmin", "reset").read("w", true).text, "?");
});

test("boucliers : une, deux ou quatre faces, dans l'ordre du jeu", () => {
  const names = (list) => faces(list).map((f) => `${f.label} ${f.value}`).join(", ");
  assert.equal(names([0.5]), "Bulle 0.5");
  assert.equal(names([1, 0.4]), "Avant 1, Arrière 0.4");
  assert.equal(names([1, 0.4, 0, 0.8]), "Avant 1, Arrière 0.4, Gauche 0, Droite 0.8");
  assert.equal(names(undefined), "");
});

test("anneau des boucliers : un arc par face, avant en haut, gauche à gauche", () => {
  const start = (list, side) => ring(list).find((f) => f.side === side).d.match(/^M(\S+) (\S+)A.* (\S+) (\S+)$/).slice(1).map(Number);
  const mid = ([x1, y1, x2, y2]) => [(x1 + x2) / 2, (y1 + y2) / 2];
  const four = [1, 1, 1, 1];
  assert.ok(mid(start(four, "front"))[1] < 30 && mid(start(four, "back"))[1] > 70);
  assert.ok(mid(start(four, "left"))[0] < 30 && mid(start(four, "right"))[0] > 70);
  assert.equal(ring([0.5]).length, 1);
  assert.match(ring([0.5])[0].d, / 0 1 1 /, "bulle : presque un tour complet");
  assert.deepEqual(ring([]), []);
});

test("vitesse verticale : stable au milieu, montée en haut, bornée", () => {
  assert.deepEqual([0, undefined, 100, 5000, -100, -5000].map(climb), [50, 50, 0, 0, 100, 100]);
  assert.equal(climb(25), 25);
  assert.ok(climb(-5) - 50 > 10, "une descente lente se voit");
});

test("cap : le nord au milieu à 0°, sans trou en passant 360°", () => {
  const at = (h) => compass(h).filter((m) => m.label).map((m) => `${m.label} ${m.x}`).join();
  assert.equal(at(0), "NO 12.5,N 50,NE 87.5");
  assert.equal(at(360), at(0));
  assert.deepEqual(compass(350).map((m) => m.deg), [300, 315, 330, 345, 0, 15, 30, 45]);
});

test("missile : mêmes états que l'alerte sur tout l'écran", () => {
  assert.deepEqual(["MINOR_ON", "MAJOR_FLASHING", "NOMINAL", "OFF", undefined].map(missile), [true, true, false, false, false]);
});

// ---------- Page dessinée ----------

const open = () => {
  const p = runPage(["mfd-core.js", "ship.js", "power.js", "widgets.js", "mfd.js"], { device: {}, buttons: json("actions.json").buttons, layout }, "makeWidget");
  const x = p.makeWidget(MFD);
  p.app.widgets = [x];
  const draw = (values) => { p.app.state.replace(values); x.update(); };
  return { ...p, x, draw, titles: () => x.node.all("mfd-name").map((n) => n.textContent).join() };
};
const ON = { "vehicle.class_name": "AEGS_Gladius", "vehicle.power.weapons": true, "vehicle.power.engines": true, "vehicle.power.shield_generators": true };

test("page : quatre écrans, ‹ et › en changent, abonnement à tous les écrans", () => {
  const p = open();
  assert.equal(p.titles(), "Énergie,État,Armes,Pilotage");
  assert.ok(p.x.needs.includes("vehicle.shields.faces"), "écran Boucliers, pas encore montré");
  p.x.node.all("mfd-step")[0].fire("click");
  assert.equal(p.titles(), "Boucliers,État,Armes,Pilotage");
  p.draw({ "vehicle.shields.level": 0.7, "vehicle.shields.faces": [1, 0.4] });
  assert.equal(p.x.node.all("sf-face").length, 2);
  assert.equal(p.x.node.one("sf-total").textContent, "70 %");
});

test("page : les niveaux mesurés par le jeu, et « — » sans réservoir quantique", () => {
  const p = open(), values = () => p.x.node.all("st-level").map((n) => n.childNodes[0].textContent).join();
  p.draw({ "vehicle.flight.instruments.hydrogen_fuel": 0.1, "vehicle.shields.level": 0.8, "vehicle.shields.faces": [1, 0.6], "vehicle.health": 0.97 });
  assert.equal(values(), "10 %,—,97 %,0 %");
  assert.ok(p.x.node.all("st-level")[0].classList.contains("bad"));
  assert.equal(p.x.node.all("st-arc").length, 2, "un arc par face");
  assert.match(p.x.node.one("st-sum").textContent, /80 %/);
  p.draw({});
  assert.equal(p.x.node.all("st-arc").length, 0);
  assert.match(p.x.node.one("st-sum").textContent, /—/, "sans bouclier");
});

test("page : le modèle 3D de la page Vaisseau est au milieu de l'anneau", () => {
  const p = open(), front = () => p.x.node.one("st-ring").childNodes[0].childNodes[1];
  assert.ok(p.x.needs.includes("vehicle.name"));
  p.draw({ "vehicle.class_name": "AEGS_Gladius", "vehicle.name": "Gladius", "vehicle.shields.faces": [1, 0.6] });
  const box = p.x.node.one("st-ship");
  assert.equal(box.all("holo").length, 1);
  assert.match(box.textContent, /Chargement du modèle 3D/, "cherché dès que le vaisseau est connu");
  assert.equal(front().textContent, "AVANT");
  assert.equal(front().getAttribute("visibility"), "visible");
  p.draw({ "vehicle.class_name": "AEGS_Gladius", "vehicle.shields.faces": [1] });
  assert.equal(front().getAttribute("visibility"), "hidden", "une bulle n'a pas d'avant");
});

test("page : un système que DRCTouch ne règle pas n'a qu'un segment, allumé ou non", () => {
  const p = open(), others = () => p.x.node.one("pl-others").all("pl-col").map((n) => `${n.all("lit").length} ${n.one("pl-text").textContent}`).join();
  p.draw({ "vehicle.power.life_support": true, "vehicle.quantum_travel.state": "OFF" });
  assert.equal(others(), "0 Coupé,1 Actif,0 Coupé,0 Coupé");
  p.draw({ "vehicle.quantum_travel.state": "IDLE" });
  assert.equal(others(), "1 Actif,0 Coupé,0 Coupé,0 Coupé");
});

test("page : seul un appui reçu par le jeu fait bouger le niveau estimé", () => {
  const p = open();
  const text = () => p.x.node.one("pl-text").textContent;
  const answer = (button, status) => { p.onMessage({ t: "result", button, status, via: "keys" }); p.frame(); };
  p.draw(ON);
  p.frame();
  assert.equal(text(), "?");
  answer("weapons_min", "KEYS_SENT");
  assert.equal(text(), "MIN");
  answer("weapons_up", "KEYS_SENT");
  answer("weapons_up", "NOT_FOREGROUND");
  answer("weapons_up", "DEBOUNCED");
  assert.equal(text(), "≈ 1");
  assert.equal(p.x.node.one("pl-tower").all("lit").length, 1);
  p.draw({ ...ON, "vehicle.power.weapons": false });
  assert.equal(text(), "Coupé");
});

test("page : missile en approche, les contre-mesures recouvrent la première place", () => {
  const p = open(), panel = p.x.node.one("mfd-missile"), close = panel.childNodes.at(-1);
  const missile = (state) => p.draw({ "vehicle.annunciators.misl": state, "weapons.countermeasures": [{ type: "DECOY", amount: 24 }] });
  missile("NOMINAL");
  assert.ok(panel.hidden);
  missile("MAJOR_FLASHING");
  assert.ok(!panel.hidden);
  assert.match(panel.textContent, /Leurres.*Bruit.*24/);
  missile("NOMINAL");
  assert.ok(!panel.hidden, "reste un instant : un doigt déjà parti ne touche pas le bouton d'en dessous");
  p.later();
  assert.ok(panel.hidden);
  missile("MAJOR_FLASHING");
  close.fire("click");
  missile("MAJOR_ON");
  assert.ok(panel.hidden, "fermé jusqu'au prochain missile");
  missile("NOMINAL");
  missile("MINOR_ON");
  assert.ok(!panel.hidden);
});

test("page : instruments de vol, et rien d'inventé hors d'un vaisseau", () => {
  const p = open(), x = p.makeWidget(MFD.screens.find((s) => s.id === "vol").widgets.find((w) => w.type === "flight"));
  const draw = (values) => { p.app.state.replace(values); x.update(); return x.node.all("fl-cell").map((c) => c.childNodes[1].textContent).join(); };
  const flying = { "vehicle.flight.instruments.speed": 142.4, "vehicle.flight.instruments.heading": 359.8, "vehicle.flight.instruments.vertical_speed_indicator": -100, "vehicle.flight.instruments.radar_altitude": 1e6, "vehicle.flight.state.gear": "DEPLOYED" };
  assert.equal(draw(flying), "142m/s,0.0,—,-100m/s,Sorti,—,—");
  assert.equal(x.node.one("fl-bar").style.top, "100.0%");
  assert.equal(x.node.one("fl-tape").childNodes[1].textContent, "000°");
  assert.equal(draw({}), "—,—,—,—,—,—,—");
  assert.equal(x.node.one("fl-marks").childNodes.length, 0);
});

// Écran Quantique seul, ses cartes dessinées. show : état, barres, lignes, puis carburant ; on : boutons allumés.
const Q = "vehicle.quantum_travel.", FUEL = "vehicle.flight.instruments.quantum_fuel";
const ALIGNING = { "actor.state.operator_mode": "QUANTUM_NAVIGATION", [Q + "state"]: "ALIGNING", [Q + "spool_ratio"]: 1, [Q + "calibration_ratio"]: 0.4, [Q + "destination.display_name"]: "Orison", [FUEL]: 0.45 };
const TRAVELING = { [Q + "state"]: "TRAVELING", [Q + "spool_ratio"]: 1, [Q + "calibration_ratio"]: 1, [Q + "eta_seconds"]: 125, [Q + "remaining_distance_m"]: 4e9, [FUEL]: 0.15 };
const quantum = () => {
  const p = open(), x = p.makeWidget({ type: "stack", widgets: MFD.screens.find((s) => s.id === "quantique").widgets });
  const [, drive, side] = x.node.childNodes, [fuel, mode, jump] = side.childNodes;
  const draw = (values) => { p.app.state.replace({ ...values }); x.update(); };
  const show = () => [drive.one("val").textContent, ...drive.all("bar").map((b) => b.childNodes[0].style.width), ...drive.all("grp-val").map((v) => v.textContent), fuel.one("val").textContent].join(" | ");
  return { ...p, x, drive, fuel, draw, show, on: () => [mode, jump].map((b) => b.classList.contains("on")).join() };
};

test("écran Quantique : préparation, voyage, puis rien de reçu", () => {
  const s = quantum();
  s.draw(ALIGNING);
  assert.equal(s.show(), "Alignement | 100% | 40% | 100 % | 40 % | Orison | — | — | 45 %");
  assert.ok(s.drive.one("val").classList.contains("warn"));
  assert.ok(s.fuel.one("bar").classList.contains("mid"), "50 % ou moins");
  assert.equal(s.on(), "true,true");
  s.draw(TRAVELING);
  assert.equal(s.show(), "En route | 0% | 0% | — | — | — | 2:05 | 4.0 Gm | 15 %");
  assert.ok(!s.drive.one("val").classList.contains("warn"));
  assert.ok(s.fuel.one("bar").classList.contains("low"), "20 % ou moins");
  assert.equal(s.on(), "false,true");
  s.draw({});
  assert.equal(s.show(), "— | 0% | 0% | — | — | — | — | — | —", "à pied, ou vaisseau sans moteur quantique");
  assert.equal(s.on(), "false,false");
});

test("écran Quantique : ne lit que les chemins annoncés, redessiner n'écrit rien", () => {
  const s = quantum(), read = new Set();
  for (const values of [ALIGNING, TRAVELING, {}]) {
    s.draw(values);
    const before = writes.n;
    s.app.state.values = new Proxy(s.app.state.values, { get: (o, k) => { if (typeof k === "string") read.add(k); return o[k]; } });
    s.x.update();
    assert.equal(writes.n, before, values[Q + "state"] || "rien de reçu");
  }
  assert.ok(read.has(Q + "calibration_ratio") && read.has(FUEL), [...read].join());
  for (const path of read) assert.ok(s.x.needs.some((n) => under(path, n)), path + " lu sans être annoncé");
  assert.ok(open().x.needs.includes("vehicle.quantum_travel"), "abonné même quand l'écran n'est pas montré");
});
