// Zone « Performances et serveur » de DIVERS (perf-core.js, perf.js), sous Node : node --test tests/perf/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runPage, writes } from "../aide/faux-dom.mjs";

const { LIMITS, HINT, CURVES, health, groups, hint, addPoints, curve } = createRequire(import.meta.url)("../../internal/web/static/perf-core.js");
// La carte telle que DIVERS la pose sous ses touches (DECK_CARDS, deck.js).
const source = readFileSync(new URL("../../internal/web/static/deck.js", import.meta.url), "utf8").match(/^const PERF_PATHS = .*\nconst DECK_CARDS = \{[\s\S]*?^\};/m)[0];

const FULL = {
  fps: 72.4, frame_time_ms: 13.81, main_thread_ms: 11.2, render_thread_ms: 8.6, gpu_ms: 12.9,
  "vram.used_mb": 9870, "vram.budget_mb": 15360,
  "network.ping_ms": 38.4, "network.packet_loss_percent": 0.25, "network.bits_per_second_in": 1240000, "network.bits_per_second_out": 96000,
  "server.fps": 28.6, "server.min_frame_time_ms": 31.2, "server.max_frame_time_ms": 48.9, "server.hitch_count": 2,
  universe_time_unix_ms: Date.UTC(2991, 11, 20, 19, 49, 42), shard_name: "pub_euw1b_140", shard_id: "id-140",
};
// Lignes par nom : « valeur unité ».
function rows(values, { clock, memory = 0 } = {}) {
  const has = (g) => Object.keys(values).some((k) => g === "" || k.startsWith(g + "."));
  return Object.fromEntries(groups({ read: (k) => values[k], has, clock, memory }).flatMap((g) => g.rows).map(([name, m]) => [name, m]));
}
const said = (r) => Object.fromEntries(Object.entries(r).map(([k, m]) => [k, (m.text + " " + m.unit).trim()]));

test("chaque mesure avec son unité, en quatre groupes", () => {
  assert.deepEqual(groups({ read: () => undefined, has: () => false }).map((g) => g.title), ["Fluidité", "Serveur", "Réseau", "Mémoire et heures"]);
  assert.deepEqual(said(rows(FULL, { clock: Date.UTC(2026, 11, 29, 19, 5, 7), memory: 12.6e9 })), {
    FPS: "72", "Temps par image": "13.8 ms", Processeur: "11.2 ms", Rendu: "8.6 ms", "Carte graphique": "12.9 ms",
    "FPS du serveur": "28.6", "Image la plus courte": "31.2 ms", "Image la plus longue": "48.9 ms", "À-coups": "2", Shard: "pub_euw1b_140",
    Ping: "38 ms", Pertes: "0.3 %", "Débit reçu": "1.2 Mbit/s", "Débit envoyé": "96 kbit/s",
    "Mémoire vidéo": "9.6 / 15.0 Go", "Mémoire vive du jeu": "11.7 Go", "Heure du serveur": "19:05:07 UTC",
    "Date de l'univers": "20 déc. 2991", "Heure de l'univers": "19:49:42",
  });
});

test("rien reçu : un tiret partout, sans unité", () => {
  for (const [name, m] of Object.entries(rows({}))) assert.deepEqual(m, { text: "—", unit: "", level: "" }, name);
});

test("zéro omis par le jeu : zéro si son groupe est là, tiret pour une durée nulle", () => {
  const r = said(rows({ "network.ping_ms": 20, "server.fps": 30 }));
  assert.equal(r.Pertes, "0.0 %"); assert.equal(r["Débit envoyé"], "0 kbit/s"); assert.equal(r["À-coups"], "0");
  assert.equal(r["Image la plus courte"], "—"); assert.equal(r["Carte graphique"], "—");
});

test("nom du shard, sinon son identifiant ; mémoire vidéo sans budget ; débit qui change d'unité", () => {
  assert.equal(rows({ shard_id: "id-140" }).Shard.text, "id-140");
  assert.equal(said(rows({ "vram.used_mb": 2048 }))["Mémoire vidéo"], "2.0 Go");
  const rate = (n) => said(rows({ "network.bits_per_second_in": n }))["Débit reçu"];
  assert.deepEqual([999499, 999500, 25e6].map(rate), ["999 kbit/s", "1.0 Mbit/s", "25.0 Mbit/s"]);
});

test("seuils : la limite elle-même est encore bonne", () => {
  const { serverFps, ping, loss } = LIMITS;
  assert.deepEqual([30, 20, 19.9, 10, 9.9, 0].map((v) => health(v, serverFps)), ["ok", "ok", "warn", "warn", "bad", "bad"]);
  assert.deepEqual([0, 150, 151, 250, 251].map((v) => health(v, ping)), ["ok", "ok", "warn", "warn", "bad"]);
  assert.deepEqual([0, 1, 1.1, 5, 5.1].map((v) => health(v, loss)), ["ok", "ok", "warn", "warn", "bad"]);
  const r = rows({ ...FULL, "server.fps": 8, "network.ping_ms": 200 });
  assert.deepEqual([r["FPS du serveur"].level, r.Ping.level, r.Pertes.level, r.FPS.level], ["bad", "warn", "ok", ""]);
});

test("phrase d'aide : seulement si le jeu envoie des trames sans ces mesures", () => {
  assert.equal(hint(() => false, true), HINT); assert.match(HINT, /Game Telemetry Debug Info/);
  assert.equal(hint(() => false, false), ""); assert.equal(hint(() => true, true), "");
});

test("carte de DIVERS : dessinée, mise à jour sans rien réécrire pour les mêmes valeurs, mémoire reçue à part", () => {
  const p = runPage(["perf-core.js", "ship.js", "widgets.js", "perf.js"], { device: {}, buttons: {} }, `card: (() => { const makeAlertSettings = () => null;\n${source}\nreturn DECK_CARDS.perf(); })()`);
  const w = p.card, row = (name) => w.node.all("grp-row").find((r) => r.one("grp-name").textContent === name);
  assert.deepEqual([...w.paths].sort(), ["game.debug", "header.game_time_unix_ms"], "chemins demandés au PC");
  for (const p of w.paths) assert.ok(w.needs.some((n) => p === n || p.startsWith(n + ".")), p + " redessine la carte");
  p.app.link = { state: "connected" };
  p.onMessage({ t: "state", values: { "header.game_time_unix_ms": Date.UTC(2026, 11, 29, 19, 5, 7), "game.state": "IN_GAME" } });
  w.update();
  assert.equal(w.node.one("perf-hint").hidden, false); assert.equal(row("FPS").one("grp-val").textContent, "—");
  p.onMessage({ t: "delta", values: Object.fromEntries(Object.entries({ ...FULL, "server.fps": 5 }).map(([k, v]) => ["game.debug." + k, v])) });
  p.onMessage({ t: "memory", game: 12.6e9 });
  w.update();
  assert.equal(w.node.one("perf-hint").hidden, true);
  assert.equal(row("Mémoire vive du jeu").one("grp-val").textContent, "11.7Go");
  assert.ok(row("FPS du serveur").className.includes("bad"));
  const before = writes.n; w.update(); assert.equal(writes.n, before, "mêmes valeurs : rien réécrit");
  p.onMessage({ t: "memory", game: 0 }); w.update();
  assert.equal(row("Mémoire vive du jeu").one("grp-val").textContent, "—", "jeu fermé");
});

// Courbes : un point réunit les quatre mesures, dans l'ordre de CURVES.
const line = (i, ...values) => curve(i, { kept: 5, points: values.map((v) => { const p = [null, null, null, null]; p[i] = v; return p; }) });

test("courbes : FPS du serveur, FPS du jeu, ping, image la plus longue", () => {
  assert.deepEqual(CURVES.map((c) => c.title), ["FPS du serveur", "FPS du jeu", "Ping", "Image la plus longue"]);
  const points = [[28.64, 72.4, 38.4, 48.9]];
  assert.deepEqual(CURVES.map((_, i) => { const { now } = curve(i, { kept: 300, points }); return (now.text + " " + now.unit + " " + now.level).trim(); }), ["28.6  ok", "72", "38 ms ok", "48.9 ms"]);
});

test("points reçus : tout à l'ouverture, puis à la suite, les plus anciens oubliés", () => {
  const p = (n) => [n, null, null, null];
  let data = addPoints(null, { first: true, kept: 3, points: [p(1), p(2)] });
  data = addPoints(data, { first: false, kept: 3, points: [p(3), p(4)] });
  assert.deepEqual(data, { kept: 3, points: [p(2), p(3), p(4)] });
  assert.deepEqual(addPoints(data, { first: true, kept: 3, points: [] }), { kept: 3, points: [] }, "DRCTouch relancé : tout est oublié");
});

test("tracé : dernier point à droite, une couleur par niveau, coupé par une mesure inconnue", () => {
  assert.deepEqual(line(0, 30, 15, 6).paths, { ok: "M2 0.0h0", warn: "M2 0.0L3 50.0", bad: "M3 50.0L4 80.0", "": "" });
  assert.equal(line(0, 30, 30, 30).paths.ok, "M2 0.0h0L3 0.0L4 0.0");
  assert.equal(line(1, 60, null, 30).paths[""], "M2 0.0h0M4 50.0h0");
  assert.deepEqual(line(1, 60, null).now, { text: "—", unit: "", level: "" }, "mesure perdue : un tiret, pas l'ancienne valeur");
  for (const nothing of [null, { kept: 300, points: [] }]) assert.deepEqual(curve(2, nothing).paths, { ok: "", warn: "", bad: "", "": "" });
});

test("échelle : elle grandit avec la courbe, sans dépasser le cadre", () => {
  assert.deepEqual([20, 30, 31, 500].map((v) => line(0, v).top), [30, 30, 60, 120]);
  assert.equal(line(0, 500).paths.ok, "M4 0.0h0", "hors échelle : collée en haut");
  const texts = (i, v) => line(i, v).marks.map((m) => m.text).join(" ");
  assert.equal(texts(0, 30), "0 10 20 30"); assert.equal(texts(1, 100), "0 60 120"); assert.equal(texts(2, 40), "0 150 250 300");
  assert.equal(texts(2, 2000), "0   3000", "graduations trop proches : le trait reste, sans son nombre");
  assert.deepEqual(line(2, 40).marks.map((m) => m.level), ["", "warn", "bad", ""]);
  assert.deepEqual(line(0, 30).marks.map((m) => m.level), ["", "bad", "warn", ""]);
});

test("carte des courbes : dessinée sans rien reçu, puis seulement à chaque nouveau point", () => {
  const p = runPage(["perf-core.js", "ship.js", "widgets.js", "perf.js"], { device: {}, buttons: {} }, `card: (() => { const makeAlertSettings = () => null;\n${source}\nreturn DECK_CARDS.courbes(); })()`);
  const w = p.card, values = () => w.node.all("curve-val").map((n) => n.textContent), server = (level) => w.node.all("curve")[0].all("curve-line").find((n) => n.getAttribute("class") === "curve-line " + level).getAttribute("d");
  w.update();
  assert.equal(w.node.all("curve").length, 4); assert.deepEqual(values(), ["—", "—", "—", "—"]);
  p.onMessage({ t: "perf", first: true, kept: 300, points: [[28.6, 72, 38, 48.9]] }); w.update();
  assert.deepEqual(values(), ["28.6", "72", "38ms", "48.9ms"]); assert.match(server("ok"), /^M299 /);
  const before = writes.n; w.update(); assert.equal(writes.n, before, "aucun nouveau point : rien réécrit");
  p.onMessage({ t: "perf", first: false, kept: 300, points: [[8, 72, 38, 48.9]] }); w.update();
  assert.match(server("ok"), /^M298 /); assert.match(server("bad"), /^M298 .*L299 /);
  assert.ok(w.node.one("curve-val").className.includes("bad"));
});
