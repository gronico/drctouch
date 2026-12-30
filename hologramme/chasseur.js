// DRCTouch : dessin du chasseur générique sur un canvas 2D (hologramme hors vaisseau).
"use strict";
const fighterRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const fighterMix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.max(0, Math.min(1, t)));
const fighterCss = (c, a) => `rgba(${c.map(Math.round).join()},${a})`;

// Le chasseur seul. o : yaw, pitch, persp, scale (px par unité), x, y (centre), px (épaisseur d'un trait de 1),
// colors { hi, ac, dk } : clair, couleur du thème, fond ; plan : vue de dessus, sombre à contour clair.
function drawFighter(g, mesh, o) {
  const hi = fighterRgb(o.colors.hi), ac = fighterRgb(o.colors.ac), dk = fighterRgb(o.colors.dk);
  const X = (q) => o.x + q[0] * o.scale, Y = (q) => o.y + q[1] * o.scale;
  const path = (f) => { f.pts.forEach((q, i) => (i ? g.lineTo(X(q), Y(q)) : g.moveTo(X(q), Y(q)))); g.closePath(); };
  const color = (f) => {
    if (o.plan) return f.kind === "feu" ? ac : fighterMix(dk, ac, f.kind === "verre" ? 0.38 : 0.06 + 0.15 * f.light);
    if (f.kind === "feu") return hi;
    if (f.kind === "verre") return fighterMix(ac, hi, 0.55 + 0.4 * f.light);
    return fighterMix(fighterMix(dk, ac, 0.25 + 0.75 * f.light), hi, Math.max(0, f.light - 0.72) * 1.6 + f.rim * f.rim * 0.35);
  };
  g.save();
  g.lineJoin = "round"; g.lineCap = "round";
  for (const p of ChasseurCore.project(mesh, o.yaw, o.pitch, o.persp)) {
    // Contour clair de la pièce, puis ses faces par-dessus.
    g.beginPath(); p.faces.forEach(path); g.strokeStyle = fighterCss(hi, 1); g.lineWidth = 2.6 * o.px; g.stroke();
    for (const f of p.faces) {
      g.beginPath(); path(f); g.fillStyle = g.strokeStyle = fighterCss(color(f), 1); g.lineWidth = 0.5 * o.px; g.fill(); g.stroke();
      if (!f.vives.length) continue;
      g.beginPath(); for (const i of f.vives) { const a = f.pts[i], b = f.pts[(i + 1) % f.pts.length]; g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); }
      g.strokeStyle = fighterCss(hi, 0.6); g.lineWidth = 0.8 * o.px; g.stroke();
    }
  }
  g.restore();
}

// Tout l'écran hors vaisseau, dans un repère W × 360 agrandi de k : projecteur, faisceau, chasseur à l'angle yaw.
// ship : canvas à part de même taille que g.canvas, pour ne rayer que le vaisseau.
function drawHologram(g, ship, mesh, W, k, yaw, colors) {
  const ac = fighterRgb(colors.ac), hi = fighterRgb(colors.hi), dk = fighterRgb(colors.dk), cx = W / 2, cy = 282, flat = 0.27;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height); g.setTransform(k, 0, 0, k, 0, 0);
  // Lueur du socle.
  g.save(); g.translate(cx, cy); g.scale(1, 60 / 225);
  const glow = g.createRadialGradient(0, 0, 0, 0, 0, 225);
  glow.addColorStop(0, fighterCss(hi, 0.5)); glow.addColorStop(0.5, fighterCss(ac, 0.2)); glow.addColorStop(1, fighterCss(ac, 0));
  g.fillStyle = glow; g.beginPath(); g.arc(0, 0, 225, 0, 2 * Math.PI); g.fill(); g.restore();
  // Anneaux et graduations, qui tournent avec le chasseur.
  const ring = (r, a, w, dash) => { g.beginPath(); g.setLineDash(dash || []); g.ellipse(cx, cy, r, r * flat, 0, 0, 2 * Math.PI); g.strokeStyle = fighterCss(ac, a); g.lineWidth = w; g.stroke(); g.setLineDash([]); };
  ring(212, 0.9, 2); ring(170, 0.45, 1.1, [6, 5]); ring(112, 0.6, 1.2); ring(52, 0.9, 1.8);
  g.beginPath();
  for (let i = 0; i < 48; i++) { const a = i * Math.PI / 24 + yaw, r = i % 4 ? 196 : 188, c = Math.cos(a), s = Math.sin(a) * flat; g.moveTo(cx + r * c, cy + r * s); g.lineTo(cx + 204 * c, cy + 204 * s); }
  g.strokeStyle = fighterCss(ac, 0.8); g.lineWidth = 1.4; g.stroke();
  // Faisceau.
  const beam = g.createLinearGradient(0, 296, 0, 40);
  beam.addColorStop(0, fighterCss(ac, 0.42)); beam.addColorStop(0.55, fighterCss(ac, 0.1)); beam.addColorStop(1, fighterCss(ac, 0));
  g.beginPath(); g.moveTo(cx - 52, cy); g.lineTo(cx - 209, 40); g.lineTo(cx + 209, 40); g.lineTo(cx + 52, cy); g.ellipse(cx, cy, 52, 14, 0, 0, Math.PI); g.closePath(); g.fillStyle = beam; g.fill();
  // Chasseur, rayé de fines lignes de balayage.
  const s = ship.getContext("2d");
  s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, ship.width, ship.height);
  drawFighter(s, mesh, { yaw, pitch: 1.02, persp: 430, scale: 1.42 * k, x: cx * k, y: 148 * k, px: k, colors });
  s.globalCompositeOperation = "source-atop"; s.fillStyle = fighterCss(dk, 0.2);
  for (let y = 0; y < ship.height; y += 3 * k) s.fillRect(0, y, ship.width, 1.4 * k);
  s.globalCompositeOperation = "source-over";
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.95; g.drawImage(ship, 0, 0); g.globalAlpha = 1;
}
