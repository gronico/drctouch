// Habillage d'après le constructeur du vaisseau (skin-core.js, skin.js), sous Node : node --test tests/habillage/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const { PATHS, SKINS, HOLD_MS, Skin } = createRequire(import.meta.url)("../../internal/web/static/skin-core.js");
const from = (values) => (k) => values[k];
const ship = (name, manufacturer, cls) => from({ "vehicle.name": name, "vehicle.manufacturer": manufacturer, "vehicle.class_name": cls });
const shown = (get, live = true) => new Skin().next(get, live, 0);
const HORNET = ship("Anvil F7C Hornet Mk II", "Anvil Aerospace", "ANVL_Hornet_F7C_Mk2"), NONE = from({});

test("Anvil reconnu à son nom, à son constructeur ou à sa classe", () => {
  for (const get of [HORNET, ship("Anvil Carrack"), ship("ANVL Arrow"), ship("Hornet", "Anvil Aerospace"), ship(undefined, undefined, "ANVL_Carrack"), ship("", "", "ANVL_Arrow")]) assert.equal(shown(get), "anvil");
});

test("Aegis reconnu, et passage d'un habillage à l'autre sans repasser par les couleurs de DRCTouch", () => {
  const gladius = ship("Aegis Gladius", "Aegis Dynamics", "AEGS_Gladius"), s = new Skin();
  for (const get of [gladius, ship("Gladius", "Aegis Dynamics"), ship("", "", "AEGS_Sabre")]) assert.equal(shown(get), "aegis");
  assert.deepEqual([s.next(HORNET, true, 0), s.next(NONE, true, 500), s.next(gladius, true, 1000), s.next(HORNET, true, 1001)], ["anvil", "anvil", "aegis", "anvil"]);
});

test("Argo reconnu, et chaque habillage de la table a son bloc de couleurs", () => {
  for (const get of [ship("Argo MOLE", "Argo Astronautics", "ARGO_MOLE"), ship("MOLE", "Argo Astronautics"), ship("", "", "ARGO_RAFT")]) assert.equal(shown(get), "argo");
  const css = readFileSync(new URL("../../internal/web/static/style.css", import.meta.url), "utf8");
  for (const skin of Object.values(SKINS)) assert.ok(css.includes(`html[data-skin="${skin}"] {`), skin);
});

test("Consolidated Outland, en deux mots, reconnu à son nom, son constructeur ou sa classe", () => {
  for (const get of [ship("Consolidated Outland Mustang Alpha", "Consolidated Outland", "CNOU_Mustang_Alpha"), ship("Mustang Alpha", "Consolidated Outland"), ship("C.O. Nomad", "Consolidated Outland"), ship("CO Nomad", "Consolidated Outland"), ship("Consolidated Outland Nomad"), ship("", "", "CNOU_Nomad")]) assert.equal(shown(get), "consolidated");
});

test("Drake reconnu", () => {
  for (const get of [ship("Drake Cutlass Black", "Drake Interplanetary", "DRAK_Cutlass_Black"), ship("Cutlass Black", "Drake Interplanetary"), ship("Drake Clipper"), ship("", "", "DRAK_Clipper")]) assert.equal(shown(get), "drake");
});

test("autre constructeur, à pied, jeu pas connecté : couleurs de DRCTouch", () => {
  for (const get of [ship("RSI_Aurora_MR_1001", "Roberts Space Industries", "RSI_Aurora_MR"), ship("Greycat PTV", "Greycat Industrial"), ship("", "", "Anvilla_X"), NONE]) assert.equal(shown(get), "");
  assert.equal(shown(HORNET, false), "");
});

test("changer de vaisseau : tout de suite dans les deux sens", () => {
  const s = new Skin();
  assert.equal(s.next(HORNET, true, 0), "anvil");
  assert.equal(s.next(ship("Greycat PTV"), true, 1), "");
  assert.equal(s.next(HORNET, true, 2), "anvil");
});

test("valeur absente un instant : aucun clignotement ; absente pour de bon : retour à la normale", () => {
  const s = new Skin();
  s.next(HORNET, true, 0);
  assert.equal(s.next(NONE, true, 1000), "anvil");
  assert.equal(s.next(HORNET, false, 1000 + HOLD_MS - 1), "anvil", "jeu coupé un instant");
  assert.equal(s.next(HORNET, true, 5000), "anvil", "revenue : l'attente repart de zéro");
  assert.equal(s.next(NONE, true, 9000), "anvil");
  assert.equal(s.next(NONE, true, 9000 + HOLD_MS), "", "descendu du vaisseau");
  assert.equal(s.next(NONE, true, 99999), "");
});

test("chaque habillage de la table a ses couleurs dans style.css, et l'inverse", () => {
  const css = readFileSync(new URL("../../internal/web/static/style.css", import.meta.url), "utf8");
  assert.deepEqual([...new Set([...css.matchAll(/data-skin="([a-z]+)"/g)].map((m) => m[1]))].sort(), Object.values(SKINS).sort());
});

test("la page : attribut posé puis retiré sans recharger, chemins demandés sur toutes les pages", () => {
  const nav = readFileSync(new URL("../../internal/web/static/nav.js", import.meta.url), "utf8");
  assert.match(nav, /SkinCore\.PATHS/);
  assert.deepEqual(PATHS, ["vehicle.name", "vehicle.manufacturer", "vehicle.class_name"]);
  // skin.js seul, avec une horloge à la main.
  let now = 0;
  const html = { dataset: {} }, app = { always: [], link: { state: "connected" } };
  let values = { "vehicle.manufacturer": "Anvil Aerospace" };
  const source = readFileSync(new URL("../../internal/web/static/skin.js", import.meta.url), "utf8");
  const onChange = (f) => { let last; return (v) => { if (v !== last) { last = v; f(v); } }; };
  new Function("onChange", "document", "SkinCore", "app", "get", "Date", source)(onChange, { documentElement: html }, { Skin }, app, (k) => values[k], { now: () => now });
  app.always[0].update();
  assert.equal(html.dataset.skin, "anvil");
  values = {}; app.always[0].update(); now = HOLD_MS; app.always[0].update();
  assert.ok(!("skin" in html.dataset), "à pied : plus d'attribut, donc plus aucune règle d'habillage");
});
