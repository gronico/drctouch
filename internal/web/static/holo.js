// DRCTouch : modèle 3D du vaisseau (vue holographique), en WebGL sans bibliothèque.
"use strict";

// Modèles déjà décodés, par adresse : changer de page ne recharge rien.
const shipMeshes = new Map();
let shipWorker;
function loadShipMesh(url) {
  if (shipMeshes.has(url)) return shipMeshes.get(url);
  const p = new Promise((resolve, reject) => {
    if (!shipWorker) shipWorker = new Worker("/ship-worker.js");
    const onMsg = (e) => {
      if (e.data.url !== url) return;
      shipWorker.removeEventListener("message", onMsg);
      if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data);
    };
    shipWorker.addEventListener("message", onMsg);
    shipWorker.postMessage({ url });
  });
  p.catch(() => shipMeshes.delete(url));
  shipMeshes.set(url, p);
  return p;
}

const HOLO_VS = `attribute vec3 p; attribute vec3 n; uniform mat3 R; uniform float s, asp, dist; varying float f; varying float h;
void main() { vec3 q = R * (p * s); vec3 m = normalize(R * n); f = 1.0 - abs(m.z); h = max(dot(m, normalize(vec3(-0.4, 0.8, -0.5))), 0.0);
  float z = q.z + dist; gl_Position = vec4(q.x * 2.3 / asp, q.y * 2.3, z * 0.1, z); }`;
const HOLO_FS = `precision mediump float; varying float f; varying float h; uniform float t;
void main() { float line = 0.9 + 0.1 * sin(gl_FragCoord.y * 0.8 - t * 4.0);
  float a = (0.05 + 0.35 * f * f + 0.3 * h) * line; gl_FragColor = vec4(mix(vec3(0.95, 0.93, 0.90), vec3(1.0, 0.24, 0.18), f * f) * a, a); }`;

// Dessine le modèle en hologramme blanc acier, aux bords rouges, qui tourne (immobile si l'appareil
// demande moins de mouvement) ; un doigt le fait pivoter. Renvoie la fonction
// qui l'arrête : animation, écouteurs et ressources WebGL (programme, tampons). Le canvas garde
// son contexte et resservira pour le vaisseau suivant ; il faut arrêter le précédent d'abord.
// Page quittée, la vue s'arrête d'elle-même et rend aussi le contexte.
function holoView(canvas, mesh) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false });
  if (!gl) throw new Error("WebGL indisponible");
  const big = mesh.indices.length > 65535 * 3 || mesh.positions.length / 3 > 65535;
  if (big && !gl.getExtension("OES_element_index_uint")) throw new Error("modèle trop détaillé pour cet appareil");
  const undo = []; // ce que stop() défait
  let stopped = false, raf = 0;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    for (const f of undo.reverse()) f();
  };
  const prog = gl.createProgram();
  undo.push(() => { gl.useProgram(null); gl.deleteProgram(prog); });
  // Attaché puis marqué à effacer : le shader part avec son programme.
  const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); gl.attachShader(prog, o); gl.deleteShader(o); };
  sh(gl.VERTEX_SHADER, HOLO_VS); sh(gl.FRAGMENT_SHADER, HOLO_FS);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { stop(); throw new Error("shader refusé"); }
  gl.useProgram(prog);
  // Centre et taille du modèle.
  const P = mesh.positions; const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
  const c = mn.map((v, k) => (v + mx[k]) / 2);
  let r = 0; for (let i = 0; i < P.length; i += 3) r = Math.max(r, Math.hypot(P[i] - c[0], P[i + 1] - c[1], P[i + 2] - c[2]));
  const pos = new Float32Array(P.length); for (let i = 0; i < P.length; i++) pos[i] = P[i] - c[i % 3];
  const buf = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); undo.push(() => gl.deleteBuffer(b)); };
  const attr = (name, data) => {
    buf(gl.ARRAY_BUFFER, data);
    const l = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0);
    undo.push(() => gl.disableVertexAttribArray(l));
  };
  attr("p", pos); attr("n", mesh.normals);
  const idx = big ? mesh.indices : new Uint16Array(mesh.indices);
  buf(gl.ELEMENT_ARRAY_BUFFER, idx);
  // Cherchés une fois : getUniformLocation interroge le pilote graphique.
  const [uScale, uDist, uRot, uAspect, uTime] = ["s", "dist", "R", "asp", "t"].map((n) => gl.getUniformLocation(prog, n));
  gl.uniform1f(uScale, 1 / (r || 1)); gl.uniform1f(uDist, 2.6);
  gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.clearColor(0, 0, 0, 0);

  const still = !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let yaw = 0.7, pitch = 0.55, last = performance.now(), idleUntil = 0, drag = null;
  const on = (type, f) => { canvas.addEventListener(type, f); undo.push(() => canvas.removeEventListener(type, f)); };
  on("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} });
  on("pointermove", (e) => {
    if (!drag) return;
    yaw += (e.clientX - drag.x) * 0.01; pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - drag.y) * 0.01));
    drag = { x: e.clientX, y: e.clientY }; idleUntil = performance.now() + 3000;
  });
  const end = () => { drag = null; };
  on("pointerup", end); on("pointercancel", end);

  const frame = (now) => {
    if (stopped) return;
    if (!canvas.isConnected) { // page quittée : ce canvas ne resservira pas
      stop();
      // Le navigateur n'accepte qu'une quinzaine de contextes : rendu sans attendre son ménage.
      const ext = gl.getExtension("WEBGL_lose_context");
      if (ext) ext.loseContext();
      return;
    }
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!still && !drag && now > idleUntil) yaw += dt * 0.35;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) { raf = requestAnimationFrame(frame); return; } // caché : rien à dessiner
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, canvas.width, canvas.height);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    // Rotation : lacet autour de Y puis tangage autour de X (colonnes).
    gl.uniformMatrix3fv(uRot, false, [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy]);
    gl.uniform1f(uAspect, canvas.width / (canvas.height || 1)); gl.uniform1f(uTime, still ? 0 : now / 1000);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, idx.length, big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return stop;
}

// Le même modèle vu de dessus, nez en haut, immobile (écran des boucliers) : dessiné une seule fois, en blanc plus ou moins opaque, et rendu
// dans un simple canevas ; le contexte WebGL est rendu tout de suite, rien ne tourne ensuite.
// Dans les modèles de RSI, Y monte ; le nez est du côté des Z négatifs (vu dans le jeu) : -1 ; 1 pour l'autre sens.
const HOLO_NOSE = -1;
const TOP_VS = `attribute vec3 p; attribute vec3 n; uniform vec3 c, s; uniform float nose; varying vec3 m;
void main() { vec3 q = (p - c) * s; m = n * vec3(nose, 1.0, nose); gl_Position = vec4(-q.x * nose, q.z * nose, -q.y, 1.0); }`;
const TOP_FS = `precision mediump float; varying vec3 m;
void main() { vec3 n = normalize(m); if (n.y < 0.0) n = -n; float rim = 1.0 - n.y;
  float l = max(dot(n, normalize(vec3(0.55, 0.75, 0.45))), 0.0); gl_FragColor = vec4(1.0, 1.0, 1.0, min(1.0, 0.16 + 0.6 * l * l + 0.4 * rim * rim)); }`;
function holoTop(mesh, size) {
  const canvas = document.createElement("canvas"), picture = document.createElement("canvas");
  canvas.width = canvas.height = picture.width = picture.height = size;
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error("WebGL indisponible");
  try {
    const P = mesh.positions, big = mesh.indices.length > 65535 * 3 || P.length / 3 > 65535;
    if (big && !gl.getExtension("OES_element_index_uint")) throw new Error("modèle trop détaillé pour cet appareil");
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, TOP_VS], [gl.FRAGMENT_SHADER, TOP_FS]]) { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); gl.attachShader(prog, o); }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("shader refusé");
    gl.useProgram(prog);
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < mn[k]) mn[k] = P[i]; if (P[i] > mx[k]) mx[k] = P[i]; }
    const half = mn.map((v, k) => (mx[k] - v) / 2 || 1), fit = Math.min(0.98 / half[0], 0.86 / half[2]); // un peu moins haut que large : les « + » de l'avant et de l'arrière restent libres
    gl.uniform3f(gl.getUniformLocation(prog, "c"), ...mn.map((v, k) => (v + mx[k]) / 2));
    gl.uniform3f(gl.getUniformLocation(prog, "s"), fit, 0.98 / half[1], fit);
    gl.uniform1f(gl.getUniformLocation(prog, "nose"), HOLO_NOSE);
    for (const [name, data] of [["p", P], ["n", mesh.normals]]) {
      const l = gl.getAttribLocation(prog, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0);
    }
    const idx = big ? mesh.indices : new Uint16Array(mesh.indices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.viewport(0, 0, size, size); gl.clearColor(0, 0, 0, 0); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, idx.length, big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
    picture.getContext("2d").drawImage(canvas, 0, 0);
    return picture;
  } finally {
    const ext = gl.getExtension("WEBGL_lose_context");
    if (ext) ext.loseContext();
  }
}
