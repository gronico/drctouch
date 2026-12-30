// Vaisseau vu de dessus (ship.js : makeShipTop, holo.js : holoTop) pour l'écran des boucliers :
//   node --test tests/vaisseau/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { Node, run } from "../aide/faux-dom.mjs";

const wait = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

function setup(answers) {
  const asked = [], drawn = [], timers = [], paints = [];
  class Canvas extends Node { getContext() { return { drawImage: (p) => paints.push(p), fillRect() {}, set fillStyle(c) { paints.push(c); } }; } }
  const look = { color: "rgb(1, 2, 3)" }, node = (tag) => { const n = tag === "canvas" ? new Canvas(tag) : new Node(tag); n.isConnected = true; return n; };
  const makeShipTop = run(["ship.js"], {
    get: () => null, el: (tag, cls) => { const n = node(tag); if (cls) n.className = cls; return n; }, setAttr: (n, k, v) => n.setAttribute(k, v),
    getComputedStyle: () => look, requestAnimationFrame() {}, console: { warn() {} }, setTimeout: (f, ms) => { timers.push([f, ms]); return timers.length; }, answers, asked, drawn,
  }, `var fetch = (url) => { asked.push(url); return Promise.resolve({ ok: true, json: () => answers(asked.length) }); };
var loadShipMesh = (ctm) => Promise.resolve("maille " + ctm);
var holoTop = (mesh) => { drawn.push(mesh); return "image de " + mesh; };
makeShipTop;`);
  const make = () => { const ready = [], t = makeShipTop((r) => ready.push(r)); return { ...t, ready }; };
  return { makeShipTop: make, asked, drawn, timers, paints, look };
}

test("vu de dessus : rien d'abord, puis le modèle, dessiné une fois par vaisseau et à la couleur du thème", async () => {
  const e = setup(() => ({ ctm: "a.ctm" })), top = e.makeShipTop(), [canvas] = top.node.childNodes;
  top.update("ANVL_Arrow", "Arrow"); assert.ok(canvas.hidden); assert.equal(top.ready.at(-1), false, "le chasseur prend la place");
  await wait(); assert.ok(!canvas.hidden); assert.equal(top.ready.at(-1), true); assert.equal(e.asked.length, 1); assert.match(e.asked[0], /modele.*ANVL_Arrow/); assert.deepEqual(e.paints, ["image de maille a.ctm", "rgb(1, 2, 3)"]);
  top.update("ANVL_Arrow", "Arrow"); assert.equal(e.paints.length, 2, "même vaisseau : rien à refaire");
  e.look.color = "red"; top.node.redraw(); assert.equal(e.paints.at(-1), "red", "autre thème : reteinté"); assert.equal(e.drawn.length, 1);
  const again = e.makeShipTop(); again.update("ANVL_Arrow", "Arrow"); assert.ok(!again.node.childNodes[0].hidden, "déjà dessiné"); assert.equal(e.asked.length, 1);
  top.update("", ""); assert.ok(canvas.hidden, "à pied"); assert.equal(top.ready.at(-1), false); await wait(); assert.equal(e.asked.length, 1);
});

test("vu de dessus : une panne se retente ; un vaisseau quitté entre-temps est oublié", async () => {
  const e = setup((n) => (n === 1 ? { error: "hors ligne" } : { ctm: "b.ctm" })), top = e.makeShipTop(), canvas = top.node.childNodes[0];
  top.update("MISC_Hull", "Hull"); await wait(); assert.ok(canvas.hidden); assert.equal(e.timers[0][1], 35e3);
  e.timers[0][0](); await wait(); assert.ok(!canvas.hidden); assert.equal(e.asked.length, 2);
  top.update("RSI_Zeus", "Zeus"); top.update("", ""); await wait(); assert.ok(canvas.hidden, "arrivé trop tard");
});

const source = readFileSync(new URL("../../internal/web/static/holo.js", import.meta.url), "utf8");
function top({ link = true, webgl = true } = {}) {
  const seen = { lost: 0, draws: 0, uniforms: {}, copied: 0 };
  const gl = new Proxy({
    getProgramParameter: () => link, getUniformLocation: (_, n) => n, getAttribLocation: () => 0, drawElements: () => seen.draws++,
    uniform3f: (n, ...v) => { seen.uniforms[n] = v; }, uniform1f: (n, v) => { seen.uniforms[n] = v; }, getExtension: () => ({ loseContext: () => seen.lost++ }),
  }, { get: (o, k) => (k in o ? o[k] : /^[A-Z_0-9]+$/.test(String(k)) ? k : () => ({})) });
  const document = { createElement: () => ({ getContext: (kind) => (kind === "2d" ? { drawImage: () => seen.copied++ } : webgl ? gl : null) }) };
  const { holoTop, HOLO_NOSE } = vm.runInContext(source + "\n({ holoTop, HOLO_NOSE });", vm.createContext({ window: {}, document, Math, Float32Array, Uint16Array }));
  return { seen, HOLO_NOSE, draw: () => holoTop({ positions: new Float32Array([-2, 0, -5, 2, 1, 5, 0, 0, 3]), normals: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) }, 512) };
}

test("image vue de dessus : le vaisseau entier, centré, et le contexte WebGL rendu, même en panne", () => {
  const e = top(), picture = e.draw(), { c, s, nose } = e.seen.uniforms;
  assert.deepEqual([picture.width, picture.height, e.seen.draws, e.seen.copied, e.seen.lost], [512, 512, 1, 1, 1]);
  assert.deepEqual(c, [0, 0.5, 0]); assert.ok(Math.abs(s[2] * 5 - 0.86) < 1e-9 && s[0] === s[2] && s[0] * 2 < 1, "mêmes proportions, dans l'image");
  assert.equal(nose, e.HOLO_NOSE); assert.equal(nose, -1, "nez en haut : côté des Z négatifs dans les modèles de RSI");
  const bad = top({ link: false }); assert.throws(bad.draw, /shader refusé/); assert.equal(bad.seen.lost, 1);
  assert.throws(top({ webgl: false }).draw, /WebGL/);
});
