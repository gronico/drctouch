// Chasseur générique de l'écran des boucliers (chasseur-core.js, chasseur.js), sous Node : node --test tests/vaisseau/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { Node, run } from "../aide/faux-dom.mjs";

const require = createRequire(import.meta.url), { MAKERS, colors, mesh, project } = require("../../internal/web/static/chasseur-core.js"), { SKINS } = require("../../internal/web/static/skin-core.js");
const pieces = mesh(), round = (v) => String(Math.round(v * 1000) + 0), key = (p) => p.map(round).join();
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => a.map((v, i) => v - b[i]);

test("maillage fermé : chaque arête borde exactement deux faces de sa pièce", () => {
  for (const faces of pieces) {
    const edges = new Map();
    for (const f of faces) f.p.forEach((a, i) => { const id = [key(a), key(f.p[(i + 1) % f.p.length])].sort().join("|"); edges.set(id, (edges.get(id) || 0) + 1); });
    assert.deepEqual([...new Set(edges.values())], [2], faces[0].kind);
  }
});

test("normales vers l'extérieur : unitaires, et leur somme pondérée par l'aire est nulle", () => {
  for (const faces of pieces) {
    const sum = [0, 0, 0];
    for (const { p, n } of faces) {
      assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-9);
      let v = [0, 0, 0]; for (let i = 1; i < p.length - 1; i++) v = v.map((x, j) => x + cross(sub(p[i], p[0]), sub(p[i + 1], p[0]))[j]);
      n.forEach((x, i) => { sum[i] += x * Math.hypot(...v); });
    }
    assert.ok(Math.hypot(...sum) < 1e-6, faces[0].kind + " : " + sum);
  }
  const body = pieces[0]; assert.ok(body.at(-2).n[1] > 0.99 && body.at(-1).n[1] < -0.99, "le nez devant, la queue derrière");
});

test("symétrique : la moitié gauche est l'image de la droite", () => {
  const points = pieces.flat().flatMap((f) => f.p), side = (s) => [...new Set(points.map(([x, y, z]) => key([s * x, y, z])))].sort();
  assert.deepEqual(side(-1), side(1));
});

test("le chasseur tient dans l'écran sous tous les angles ; vu de dessus, dans la place du vaisseau", () => {
  const reach = (yaw, pitch, persp) => project(pieces, yaw, pitch, persp).flatMap((p) => p.faces.flatMap((f) => f.pts));
  for (let a = 0; a < 72; a++) for (const [x, y] of reach((a * Math.PI) / 36, 1.02, 430)) {
    assert.ok(Math.abs(x * 1.42) < 233 && 148 + y * 1.42 > 0 && 148 + y * 1.42 < 359, "angle " + a);
  }
  for (const [x, y] of reach(0, 0, 0)) assert.ok(Math.abs(x * 0.86) <= 95 && Math.abs(4 + y * 0.86) <= 94); // sous AVANT, au-dessus d'ARRIÈRE
});

test("couleurs : une par thème, claires sur sombre ; DRC pour une marque inconnue", () => {
  assert.deepEqual([...MAKERS].sort(), ["DRC", ...Object.keys(SKINS)].sort());
  const light = (h) => [1, 3, 5].reduce((s, i) => s + parseInt(h.slice(i, i + 2), 16), 0);
  for (const m of MAKERS) { const c = colors(m); for (const h of Object.values(c)) assert.match(h, /^#[0-9a-f]{6}$/); assert.ok(light(c.hi) > light(c.ac) && light(c.ac) > light(c.dk) + 150, m); }
  assert.equal(colors("XXXX"), colors("DRC"));
});

// Écran : un faux canvas, les images jouées une à une.
function screen({ still = false, size = [466, 359] } = {}) {
  const frames = [], drawn = [], observers = [], state = { maker: "DRC", size };
  class Canvas extends Node {
    get clientWidth() { return this.hidden ? 0 : state.size[0]; } get clientHeight() { return this.hidden ? 0 : state.size[1]; }
    getContext() { return this.g = this.g || new Proxy({ canvas: this }, { get: (o, k) => (k in o ? o[k] : k.startsWith("create") ? () => ({ addColorStop() {} }) : () => {}), set: () => true }); }
  }
  const makeHologram = run(["chasseur-core.js", "chasseur.js"], {
    document: { createElement: (t) => new Canvas(t) }, el: (t, c) => { const n = new Canvas(t); n.className = c; return n; }, setAttr: (n, k, v) => n.setAttribute(k, v),
    window: { devicePixelRatio: 3, matchMedia: () => ({ matches: still }) }, requestAnimationFrame: (f) => frames.push(f), ResizeObserver: class { constructor(f) { observers.push(f); } observe() {} }, drawn,
  }, `drawHologram = (g, ship, mesh, W, k, yaw, colors) => drawn.push({ yaw, k, ac: colors.ac });
drawFighter = (g, mesh, o) => drawn.push({ plan: o.plan, scale: o.scale, ac: o.colors.ac });
makeHologram;`);
  const holo = makeHologram(() => state.maker);
  return { holo, drawn, frames, state, resized: () => observers.forEach((f) => f()), play: (now) => { for (const f of frames.splice(0)) f(now); } };
}

test("hologramme : tourne lentement, 25 images par seconde au plus ; s'arrête à bord, caché ou hors de la page", () => {
  const e = screen(); assert.ok(e.holo.node.hidden); assert.equal(e.frames.length, 0);
  e.holo.show("hors"); e.holo.show("hors"); assert.equal(e.frames.length, 1, "une seule boucle");
  e.play(1000); assert.deepEqual([e.drawn[0].yaw, e.drawn[0].k], [2.45, 2], "angle de départ, densité limitée à 2");
  e.play(1016); e.play(1032); assert.equal(e.drawn.length, 1); e.play(1050); assert.equal(e.drawn.length, 2); assert.ok(Math.abs(e.drawn[1].yaw - 2.45 - 0.05 * 0.35) < 1e-9);
  e.state.maker = "ANVL"; e.play(1100); assert.equal(e.drawn.at(-1).ac, colors("ANVL").ac, "autre thème");
  e.state.size = [0, 0]; e.play(1200); assert.equal(e.frames.length, 0, "caché : plus rien ne tourne"); e.state.size = [466, 359]; e.resized(); assert.equal(e.frames.length, 1, "de nouveau à l'écran");
  const n = e.drawn.length; e.holo.show(""); e.play(1300); assert.equal(e.drawn.length, n, "à bord d'un vaisseau dessiné"); assert.equal(e.frames.length, 0); assert.ok(e.holo.node.hidden);
});

test("chasseur vu de dessus et mouvement réduit : une seule image, refaite à un changement de thème ou de taille", () => {
  const e = screen(); e.holo.show("plan"); e.play(0); assert.ok(e.drawn[0].plan); assert.equal(e.frames.length, 0);
  e.holo.node.redraw(); e.play(9); assert.equal(e.drawn.length, 2); e.resized(); e.play(20); assert.equal(e.drawn.length, 3); assert.equal(e.frames.length, 0);
  const s = screen({ still: true }); s.holo.show("hors"); s.play(5000); assert.deepEqual([s.drawn.length, s.drawn[0].yaw, s.frames.length], [1, 2.45, 0]);
});
