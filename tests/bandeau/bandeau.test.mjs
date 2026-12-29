// Bandeaux du haut et du bas (band-core.js, band.js), sous Node : node --test tests/bandeau/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { runPage } from "../aide/faux-dom.mjs";

const { place, mission, pilot, game, left, PATHS } = createRequire(import.meta.url)("../../internal/web/static/band-core.js");
const LOC = "actor.state.location.", D = "actor.state.tracked_contract.details.";
const from = (values) => (k) => values[k];
const at = (names, armistice, law) => from({ [LOC + "hierarchy"]: names, [LOC + "armistice_zone"]: armistice, [LOC + "jurisdiction.display_name"]: law });

test("lieu : le plus précis en grand, le chemin en petit", () => {
  const p = place(at([{ id: "stanton", display_name: "Stanton" }, { id: "crusader" }, { id: "x", display_name: "Orison" }], true, "UEE"));
  assert.deepEqual(p, { name: "Orison", path: "Stanton > crusader", known: true, law: "UEE", zone: "Armistice", safe: true }, "sans nom affiché : l'identifiant");
  assert.deepEqual(place(at([{ display_name: "Stanton" }], false)), { name: "Stanton", path: "", known: true, law: "", zone: "Zone libre", safe: false });
  assert.equal(place(at([{ display_name: "Crusader" }, { display_name: "Orison" }], false, "crusader")).law, "", "juridiction déjà dans le lieu : pas répétée");
  assert.equal(place(at([{ display_name: "Orison" }])).zone, "Zone libre", "valeur fausse non transmise par le jeu");
  assert.equal(place(from({ [LOC + "jurisdiction.id"]: "uee" })).law, "uee", "sans nom affiché : l'identifiant");
});

test("bas : CrimeStat coloré comme sur sa touche, solde en français, rien d'inventé avant les données", () => {
  const p = (crime, uec) => pilot(from({ "actor.state.crime_stat": crime, "actor.state.uec_balance": uec }));
  assert.deepEqual([0, 1, 2, 3, 5].map((n) => p(n, 1).level), ["", "warn", "warn", "bad", "bad"]);
  assert.equal(p(2, "1284355").uec.replace(/\s/g, " "), "1 284 355 aUEC");
  assert.deepEqual(p(undefined, 0), { crime: "0", level: "", uec: "0 aUEC" });
  assert.deepEqual(p(), { crime: "—", level: "", uec: "—" });
});

test("jeu : liaison et état en un mot, avec leur couleur, puis FPS ou latence", () => {
  const g = (state, link = "connected", stale = false, fps) => Object.values(game(from({ "game.state": state, "game.debug.fps": fps }), link, stale, "12 ms")).join(" | ");
  assert.deepEqual(["IN_GAME", "LOADING", "FRONT_END", undefined].map((s) => g(s)), ["EN JEU | ok | 12 ms", "CHARGEMENT | warn | 12 ms", "MENU | warn | 12 ms", "EN LIGNE | warn | 12 ms"]);
  assert.equal(g("IN_GAME", "connected", false, 59.6), "EN JEU | ok | 60 FPS", "les FPS passent avant la latence");
  assert.equal(g("IN_GAME", "stalled", true), "FIGÉ | warn | 12 ms");
  assert.equal(g(undefined, "connecting"), "ATTENTE | warn | ");
  for (const link of ["", "retrying"]) assert.equal(g("IN_GAME", link), "HORS LIGNE | bad | ", "coupé : pas d'ancienne mesure");
});

test("lieu inconnu : dit, sans armistice supposée", () => {
  for (const names of [undefined, [], [{}]]) assert.deepEqual(place(at(names)), { name: "Lieu inconnu", path: "", known: false, law: "", zone: "", safe: false });
});

test("mission : titre, objectif, avancement et temps restant", () => {
  const now = 1e12, all = { [D + "title"]: "Livraison", [D + "current_objective.text"]: "Livrer la caisse", [D + "giver_name"]: "Covalex", [D + "objectives_total"]: 5, [D + "ends_at_unix_ms"]: now + 725000 };
  assert.deepEqual(mission(from(all), now), { title: "Livraison", objective: "Livrer la caisse", steps: "0/5", left: "12:05", known: true });
  assert.equal(mission(from({ ...all, [D + "objectives_completed"]: 3 }), now).steps, "3/5");
  assert.equal(mission(from({ ...all, [D + "current_objective.text"]: "" }), now).objective, "Covalex", "sans objectif : le donneur");
  assert.deepEqual(mission(from({ [D + "title"]: "Patrouille" }), now), { title: "Patrouille", objective: "", steps: "", left: "", known: true });
  assert.deepEqual(mission(from({ [D + "objectives_total"]: 5 }), now), { title: "Aucune mission suivie", objective: "", steps: "", left: "", known: false });
});

test("temps restant : heures, minutes, échéance absente ou dépassée", () => {
  assert.deepEqual([3725, 3600, 3599, 5, 0, -10].map((s) => left(1e12 + s * 1000, 1e12)), ["1 h 02", "1 h 00", "59:59", "0:05", "", ""]);
  assert.equal(left(undefined, 1e12), "");
});

test("page : lieu et mission écrits, étiquettes vides cachées, atténué hors ligne", () => {
  const p = runPage(["jump-core.js", "band-core.js", "jump.js", "band.js"], { device: {}, buttons: {} }, "drawBand");
  const node = p.document.querySelector("#band"), foot = p.document.querySelector("#foot"), tag = (c) => node.all("band-tag").find((t) => t.className.split(" ").includes(c));
  const show = (o, link = "connected") => { p.app.link = { state: link }; p.app.state.replace(o); p.render(); p.frame(); };
  show({ [LOC + "hierarchy"]: [{ display_name: "Stanton" }, { display_name: "Orison" }], [LOC + "armistice_zone"]: true, [D + "title"]: "Livraison", "actor.state.crime_stat": 3, "actor.state.uec_balance": 50, "game.state": "IN_GAME", "game.debug.fps": 60 });
  assert.match(node.textContent, /Orison.*Armistice.*Stanton.*Livraison/);
  assert.equal(node.one("band-zone").classList.contains("safe"), true);
  assert.equal(node.one("band-law").hidden, true, "juridiction absente : rien");
  assert.match(foot.textContent, /CrimeStat3JeuEN JEU60 FPSSolde50 aUEC/);
  assert.equal(foot.one("bad").textContent, "3");
  assert.equal(foot.one("ok").textContent, "EN JEU");
  assert.equal(tag("time").hidden, true);
  assert.equal(node.classList.contains("off"), false);
  show({}, "retrying");
  assert.match(node.textContent, /Lieu inconnu.*Aucune mission suivie/);
  assert.equal(node.all("none").length, 2);
  assert.equal(node.one("band-sub").hidden, true, "ni zone, ni juridiction, ni chemin : pas de ligne");
  assert.equal(node.classList.contains("off"), true);
  assert.equal(foot.classList.contains("off"), true);
  assert.match(foot.textContent, /CrimeStat—JeuHORS LIGNESolde—/);
  assert.equal(foot.one("bad").textContent, "HORS LIGNE");
  assert.deepEqual(PATHS, ["actor.state.location", "actor.state.tracked_contract", "actor.state.crime_stat", "actor.state.uec_balance", "game.state", "game.debug.fps"]);
});
