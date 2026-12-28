// Vue 3D du vaisseau (holo.js), sous Node avec un faux canvas et un faux WebGL :
//   node --test tests/vaisseau/
// Le canvas ressert d'un vaisseau à l'autre : chaque vue doit rendre tout ce qu'elle a pris.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../../internal/web/static/holo.js", import.meta.url), "utf8");

// Faux navigateur : images demandées, écouteurs du canvas, ressources WebGL en vie.
function setup({ link = true, reduced = false } = {}) {
  const frames = new Map();
  let frameId = 0;
  const live = { program: new Set(), shader: new Set(), buffer: new Set() };
  const attribs = new Set(), draws = [], turns = [];
  let current = null, lookups = 0, lost = 0;
  const make = (kind) => () => { const o = { kind }; live[kind].add(o); return o; };
  const gl = new Proxy({
    createProgram: make("program"), createShader: make("shader"), createBuffer: make("buffer"),
    deleteProgram: (o) => { assert.notEqual(current, o, "programme effacé alors qu'il sert encore"); live.program.delete(o); },
    deleteShader: (o) => live.shader.delete(o), deleteBuffer: (o) => live.buffer.delete(o),
    getProgramParameter: () => link,
    // Contexte rendu : le programme et les tampons doivent déjà l'être.
    getExtension: (name) => (name === "WEBGL_lose_context" ? { loseContext() { assert.equal(live.program.size + live.buffer.size, 0); lost++; } } : {}),
    getAttribLocation: (_, name) => ["p", "n"].indexOf(name), getUniformLocation: (_, name) => { lookups++; return name; },
    enableVertexAttribArray: (l) => attribs.add(l), disableVertexAttribArray: (l) => attribs.delete(l),
    uniformMatrix3fv: (l, tr, m) => turns.push(Array.from(m).join()),
    useProgram: (o) => { current = o; }, drawElements: () => { assert.ok(current && live.program.has(current)); draws.push(current); },
  }, { get: (o, k) => (k in o ? o[k] : /^[A-Z_0-9]+$/.test(String(k)) ? k : () => {}) });
  const listeners = new Map();
  let contexts = 0;
  const canvas = {
    isConnected: true, clientWidth: 300, clientHeight: 200, width: 0, height: 0,
    getContext: () => { contexts++; return gl; }, setPointerCapture() {},
    addEventListener: (t, f) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t).add(f); },
    removeEventListener: (t, f) => listeners.get(t).delete(f),
  };
  const ctx = vm.createContext({
    window: { devicePixelRatio: 1, matchMedia: (q) => ({ matches: reduced && /prefers-reduced-motion: reduce/.test(q) }) }, performance: { now: () => 0 }, Math, Float32Array, Uint16Array,
    requestAnimationFrame: (f) => { frames.set(++frameId, f); return frameId; }, cancelAnimationFrame: (id) => frames.delete(id),
  });
  const holoView = vm.runInContext(source + "\nholoView;", ctx);
  return {
    canvas, live, attribs, draws, turns, holoView, frames,
    contexts: () => contexts, lookups: () => lookups, lost: () => lost,
    fire: (type, e) => { for (const f of listeners.get(type) || []) f({ pointerId: 1, ...e }); },
    listening: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
    // Une image à l'écran : toutes les animations demandées jusque-là.
    tick(now) { const fs = [...frames.values()]; frames.clear(); draws.length = 0; for (const f of fs) f(now); return draws.length; },
  };
}
const mesh = () => ({ positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), normals: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) });
const count = (e) => ({ program: e.live.program.size, shader: e.live.shader.size, buffer: e.live.buffer.size });

test("une vue dessine à chaque image et ne garde pas ses shaders à part", () => {
  const e = setup();
  e.holoView(e.canvas, mesh());
  for (let i = 1; i <= 5; i++) assert.equal(e.tick(i * 16), 1, `image ${i}`);
  assert.deepEqual(count(e), { program: 1, shader: 0, buffer: 3 });
  assert.equal(e.listening(), 4);
});

test("les variables du programme sont cherchées une fois, pas à chaque image", () => {
  const e = setup();
  e.holoView(e.canvas, mesh());
  const before = e.lookups();
  assert.equal(before, 5);
  for (let i = 1; i <= 10; i++) e.tick(i * 16);
  assert.equal(e.lookups(), before);
});

test("arrêt : plus d'image, plus d'écouteur, tout est rendu", () => {
  const e = setup();
  const stop = e.holoView(e.canvas, mesh());
  e.tick(16);
  stop();
  assert.equal(e.frames.size, 0, "aucune image demandée");
  assert.equal(e.tick(32), 0);
  assert.equal(e.listening(), 0);
  assert.deepEqual(count(e), { program: 0, shader: 0, buffer: 0 });
  assert.equal(e.attribs.size, 0);
  stop(); // deux fois sans erreur
});

test("dix changements de vaisseau : une seule animation, sur le même canvas", () => {
  const e = setup();
  let stop = () => {};
  for (let i = 1; i <= 10; i++) {
    stop();
    stop = e.holoView(e.canvas, mesh());
    assert.equal(e.tick(i * 16), 1, `${i} vaisseaux ouverts, un seul dessiné`);
    assert.deepEqual(count(e), { program: 1, shader: 0, buffer: 3 });
    assert.equal(e.listening(), 4);
    assert.deepEqual([...e.attribs].sort(), [0, 1]);
  }
  assert.equal(e.contexts(), 10, "le contexte du canvas est redemandé, jamais perdu");
  assert.equal(e.lost(), 0);
});

test("page quittée : la vue s'arrête d'elle-même et rend son contexte", () => {
  const e = setup();
  e.holoView(e.canvas, mesh());
  e.canvas.isConnected = false;
  assert.equal(e.tick(16), 0);
  assert.equal(e.lost(), 1);
  assert.equal(e.frames.size, 0);
  assert.equal(e.listening(), 0);
  assert.deepEqual(count(e), { program: 0, shader: 0, buffer: 0 });
});

test("canvas caché (page MFD sur téléphone) : rien n'est dessiné, et la vue reprend quand il revient", () => {
  const e = setup();
  e.holoView(e.canvas, mesh());
  e.canvas.clientWidth = 0;
  assert.equal(e.tick(16), 0);
  e.canvas.clientWidth = 300;
  assert.equal(e.tick(32), 1);
});

test("programme refusé : erreur, et rien ne reste", () => {
  const e = setup({ link: false });
  assert.throws(() => e.holoView(e.canvas, mesh()), /shader refusé/);
  assert.deepEqual(count(e), { program: 0, shader: 0, buffer: 0 });
  assert.equal(e.frames.size, 0);
  assert.equal(e.listening(), 0);
});

test("le modèle tourne tout seul, sauf si l'appareil demande moins de mouvement", () => {
  const views = [false, true].map((reduced) => {
    const e = setup({ reduced });
    e.holoView(e.canvas, mesh());
    for (let i = 1; i <= 5; i++) e.tick(i * 16);
    return e;
  });
  assert.equal(new Set(views[0].turns).size, 5, "un angle de plus à chaque image");
  assert.equal(new Set(views[1].turns).size, 1, "immobile");
  // Le doigt, lui, le fait toujours pivoter.
  views[1].fire("pointerdown", { clientX: 0, clientY: 0 });
  views[1].fire("pointermove", { clientX: 40, clientY: 0 });
  views[1].tick(100);
  assert.equal(new Set(views[1].turns).size, 2);
});
