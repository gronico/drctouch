// Zone « Performances et serveur » de DIVERS (perf-core.js, perf.js), sous Node : node --test tests/perf/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runPage, writes } from "../aide/faux-dom.mjs";

const { LIMITS, HINT, health, groups, hint } = createRequire(import.meta.url)("../../internal/web/static/perf-core.js");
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
