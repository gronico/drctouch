// DRCTouch : chasseur générique de l'écran des boucliers, en hologramme hors d'un vaisseau et vu de dessus à bord d'un vaisseau sans modèle 3D :
// couleurs, maillage et projection, sans DOM (chasseur.js le dessine).
// Repère du maillage : x à droite, y vers l'avant, z en haut. Longueur 214, envergure 206.
"use strict";
const ChasseurCore = (() => {
  // Par marque du thème : clair (hi), couleur du thème (ac), fond (dk).
  const COLORS = {
    DRC: { hi: "#f3eee6", ac: "#ff6a2a", dk: "#0a0b0d" },
    ANVL: { hi: "#d9fff8", ac: "#7fe6da", dk: "#071110" },
    AEGS: { hi: "#ffffff", ac: "#72d5e4", dk: "#0a1115" },
    ARGO: { hi: "#fff8d0", ac: "#fff27a", dk: "#1c201d" },
    CNOU: { hi: "#ffffff", ac: "#3fe8f0", dk: "#14191c" },
    DRAK: { hi: "#fff3b0", ac: "#ffb53c", dk: "#140d04" },
    KRIG: { hi: "#f7f3e4", ac: "#6fe3d0", dk: "#060706" },
    MRAI: { hi: "#d8f6ff", ac: "#5fe6fb", dk: "#070520" },
    ORIG: { hi: "#ffffff", ac: "#9fc4f2", dk: "#140f14" },
    RSI: { hi: "#dbe6ff", ac: "#6f97ff", dk: "#0b1019" },
    BANU: { hi: "#fff3a8", ac: "#ff8a5a", dk: "#120b0a" },
    GAMA: { hi: "#ffffff", ac: "#c79aff", dk: "#0d0b13" },
    CRUS: { hi: "#e6fbff", ac: "#58d8ff", dk: "#10161b" },
    MISC: { hi: "#fff6dc", ac: "#f0dc8c", dk: "#1a1918" },
    ESPR: { hi: "#ffd9d2", ac: "#ff6a58", dk: "#0d0607" },
    GRIN: { hi: "#fdf8a5", ac: "#ffc04a", dk: "#0b0b08" },
    TMBL: { hi: "#fff0c0", ac: "#e0b04a", dk: "#1b1a11" },
    XNAA: { hi: "#ffffff", ac: "#5cf0e6", dk: "#04060a" },
    VNCL: { hi: "#ffe0d0", ac: "#ff7a54", dk: "#0d0405" },
  };
  const colors = (maker) => COLORS[maker] || COLORS.DRC;

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const mean = (l) => l.reduce((s, p) => [s[0] + p[0] / l.length, s[1] + p[1] / l.length, s[2] + p[2] / l.length], [0, 0, 0]);
  const normal = (p) => {
    let n = [0, 0, 0];
    for (let i = 1; i < p.length - 1; i++) { const c = cross(sub(p[i], p[0]), sub(p[i + 1], p[0])); n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]]; }
    return unit(n);
  };

  // Sections : octogone, rectangle, losange (aile), anneau (tuyère).
  const oct = (x, y, z, w, t, b, c = 0.45) => [[x - w * c, y, z + t], [x + w * c, y, z + t], [x + w, y, z + t * 0.25], [x + w, y, z - b * 0.35],
    [x + w * c, y, z - b], [x - w * c, y, z - b], [x - w, y, z - b * 0.35], [x - w, y, z + t * 0.25]];
  const box = (x, y, z, w, t, b) => [[x - w, y, z + t], [x + w, y, z + t], [x + w, y, z - b], [x - w, y, z - b]];

  // Une pièce : tronçons entre des sections de même nombre de points, faces tournées vers l'extérieur.
  function piece(kind, rings, caps = [true, true]) {
    const faces = [];
    const add = (p, from) => { const n = normal(p); if (dot(n, sub(mean(p), from)) < 0) { p = [...p].reverse(); n.forEach((v, i) => { n[i] = -v; }); } faces.push({ p, n, kind }); };
    for (let i = 0; i < rings.length - 1; i++) {
      const a = rings[i], b = rings[i + 1], from = mean([mean(a), mean(b)]);
      a.forEach((_, k) => { const m = (k + 1) % a.length; add([a[k], a[m], b[m], b[k]], from); });
    }
    if (caps[0]) add(rings[0], mean(rings[1]));
    if (caps[1]) add(rings[rings.length - 1], mean(rings[rings.length - 2]));
    return faces;
  }

  function pieces() {
    const out = [];
    const put = (kind, rings, caps) => out.push(piece(kind, rings, caps));
    put("corps", [oct(0, 112, -2, 1.6, 1, 1), oct(0, 98, -1.5, 6, 3, 3), oct(0, 76, -1, 10, 6, 5), oct(0, 52, 0, 13.5, 9, 7), oct(0, 24, 0, 17, 12, 9),
      oct(0, -8, 0, 20, 14, 10), oct(0, -44, 0, 20, 13, 10), oct(0, -72, 0, 16, 10, 8), oct(0, -84, 0, 12, 7, 6)]);
    put("verre", [oct(0, 72, 5, 2.5, 1.4, 0.5), oct(0, 60, 7, 6, 5.5, 0.5), oct(0, 44, 9, 7.4, 8, 0.5), oct(0, 28, 11, 6.6, 6.5, 0.5), oct(0, 16, 12.6, 4, 1.6, 0.5)]);
    put("dos", [box(0, 14, 13, 3, 3.4, 1), box(0, -20, 14, 4, 5, 1), box(0, -60, 11, 3, 4.5, 1), box(0, -78, 8, 1.6, 2, 1)]);
    for (const s of [1, -1]) {
      put("flanc", [box(s * 27, 40, -1, 6, 5, 6), box(s * 28, 34, -1, 7.5, 7, 7), box(s * 29, 4, -1, 8.5, 8.5, 7.5), box(s * 28, -40, -1, 8.5, 8.5, 7), box(s * 26, -66, -1, 7, 7, 6)]);
      const c = (x, ya, yb, z, t) => [[x, ya, z], [x, (ya + yb) / 2 + 2, z + t], [x, yb, z], [x, (ya + yb) / 2 + 2, z - t]];
      put("aile", [c(s * 10, 74, 54, -1, 1.3), c(s * 31, 58, 48, -2.5, 0.585)]);
      const w = (x, ya, yb, z, t) => [[x, ya, z], [x, ya - (ya - yb) * 0.35, z + t], [x, yb, z], [x, ya - (ya - yb) * 0.35, z - t]];
      put("aile", [w(s * 35, 18, -58, -1, 4.2), w(s * 62, -8, -60, -3, 3), w(s * 98, -36, -66, -7, 1.7)]);
      put("arme", [oct(s * 62, 26, -7, 1.1, 1.1, 1.1), oct(s * 62, 4, -7, 1.4, 1.4, 1.4), oct(s * 62, 2, -7, 3.2, 3, 3), oct(s * 62, -34, -7, 3.4, 3, 3), oct(s * 62, -42, -7, 2, 2, 2)]);
      put("arme", [oct(s * 99, -12, -7, 0.9, 0.9, 0.9), oct(s * 99, -24, -7, 3.2, 3, 3), oct(s * 99, -62, -7, 3.8, 3.6, 3.6), oct(s * 99, -76, -7, 2.4, 2.4, 2.4)]);
      const ring = (y, r) => Array.from({ length: 12 }, (_, i) => { const a = Math.PI / 2 - (i + 0.5) * Math.PI / 6; return [s * 17 + r * Math.cos(a), y, r * 0.86 * Math.sin(a)]; });
      const m = piece("moteur", [ring(-62, 9), ring(-74, 11.5), ring(-92, 11), ring(-102, 8.6)], [true, false]);
      m.push({ p: ring(-102, 8.6), n: [0, -1, 0], kind: "feu" });
      out.push(m);
      const d = (x, z, ya, yb, t) => [[x, ya, z], [x + t, ya - (ya - yb) * 0.35, z], [x, yb, z], [x - t, ya - (ya - yb) * 0.35, z]];
      put("derive", [d(s * 27, 6, -34, -74, 1.6), d(s * 41, 34, -66, -86, 0.7)]);
    }
    return out;
  }

  // Arêtes vives de chaque face : bord d'une seule face, ou angle marqué entre deux faces.
  function mesh() {
    const key = (p) => p.map((v) => v.toFixed(1)).join();
    const list = pieces();
    list.forEach((faces) => {
      const edges = new Map();
      const each = (f, cb) => f.p.forEach((a, i) => { const b = f.p[(i + 1) % f.p.length]; if (key(a) !== key(b)) cb([key(a), key(b)].sort().join("|"), i); });
      for (const f of faces) each(f, (k) => edges.set(k, [...(edges.get(k) || []), f.n]));
      for (const f of faces) { f.c = mean(f.p); f.vives = []; each(f, (k, i) => { const n = edges.get(k); if (n.length < 2 || dot(n[0], n[1]) < 0.93) f.vives.push(i); }); }
    });
    return list;
  }

  // Ordre des pièces : fuselage, verrière, arête dorsale, puis par côté flanc, moustache, aile, canon, nacelle, moteur, dérive.
  const UNDER_WING = [6, 13];
  const LIGHT = unit([-0.5, 0.62, 0.7]);
  // Place les faces visibles : points à l'écran (mêmes unités, y vers le bas), profondeur, lumière 0..1, bord 0..1.
  // persp : distance de l'œil, 0 pour une vue sans perspective.
  function project(list, yaw, pitch, persp) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const turn = ([x, y, z]) => { const X = x * cy - y * sy, Y = x * sy + y * cy; return [X, Y * cp + z * sp, z * cp - Y * sp]; };
    const eye = [0, 0, persp || 1e6];
    const parts = list.map((faces) => {
      const seen = [];
      let depth = -Infinity;
      for (const f of faces) {
        const n = turn(f.n), c = turn(f.c);
        depth = Math.max(depth, c[2]);
        if (dot(n, sub(eye, c)) <= 0) continue;
        const pts = f.p.map((q) => { const t = turn(q), k = persp ? persp / (persp - t[2]) : 1; return [t[0] * k, -t[1] * k]; });
        seen.push({ kind: f.kind, pts, z: c[2], light: Math.max(0, dot(n, LIGHT)), rim: 1 - Math.min(1, Math.abs(n[2])), vives: f.vives });
      }
      seen.sort((a, b) => a.z - b.z);
      return { kind: faces[0].kind, faces: seen, z: depth };
    });
    // De la plus lointaine à la plus proche ; la verrière et l'arête dorsale suivent le fuselage, le canon passe sous son aile.
    parts[1].z = parts[0].z + 0.01; parts[2].z = parts[0].z + 0.02;
    for (const i of UNDER_WING) parts[i].z = parts[i - 1].z - 0.01;
    return parts.filter((p) => p.faces.length).sort((a, b) => a.z - b.z);
  }
  return { MAKERS: Object.keys(COLORS), colors, mesh, project };
})();
if (typeof module !== "undefined") module.exports = ChasseurCore;
