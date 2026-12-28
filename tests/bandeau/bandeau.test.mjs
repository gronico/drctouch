// Bandeau du haut (band-core.js, band.js), sous Node : node --test tests/bandeau/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { runPage } from "../aide/faux-dom.mjs";

const { place, mission, left, PATHS } = createRequire(import.meta.url)("../../internal/web/static/band-core.js");
const LOC = "actor.state.location.", D = "actor.state.tracked_contract.details.";
const from = (values) => (k) => values[k];
const at = (names, armistice) => from({ [LOC + "hierarchy"]: names, [LOC + "armistice_zone"]: armistice });

test("lieu : le plus précis en grand, le chemin en petit", () => {
  const p = place(at([{ id: "stanton", display_name: "Stanton" }, { id: "crusader" }, { id: "x", display_name: "Orison" }], true));
  assert.deepEqual(p, { name: "Orison", path: "Stanton > crusader", known: true, armistice: true }, "sans nom affiché : l'identifiant");
  assert.deepEqual(place(at([{ display_name: "Stanton" }], false)), { name: "Stanton", path: "", known: true, armistice: false });
});

test("lieu inconnu : dit, sans armistice supposée", () => {
  for (const names of [undefined, [], [{}]]) assert.deepEqual(place(at(names)), { name: "Lieu inconnu", path: "", known: false, armistice: false });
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
  const node = p.document.querySelector("#band"), tag = (c) => node.all("band-tag").find((t) => t.className.split(" ").includes(c));
  const show = (o, link = "connected") => { p.app.link = { state: link }; p.app.state.replace(o); p.render(); p.frame(); };
  show({ [LOC + "hierarchy"]: [{ display_name: "Stanton" }, { display_name: "Orison" }], [LOC + "armistice_zone"]: true, [D + "title"]: "Livraison" });
  assert.match(node.textContent, /Orison.*Stanton.*Armistice.*Livraison/);
  assert.equal(tag("safe").hidden, false);
  assert.equal(tag("time").hidden, true);
  assert.equal(node.classList.contains("off"), false);
  show({}, "retrying");
  assert.match(node.textContent, /Lieu inconnu.*Aucune mission suivie/);
  assert.equal(node.all("none").length, 2);
  assert.equal(tag("safe").hidden, true);
  assert.equal(node.classList.contains("off"), true);
  assert.deepEqual(PATHS, ["actor.state.location", "actor.state.tracked_contract"]);
});
