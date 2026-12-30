// DRCTouch : interrupteurs à bascule, un dessin par marque de vaisseau, sans DOM (testé sous Node).
// Chaque dessin tient dans un cadre de 100 x 84 et reprend les commandes du cockpit de la marque.
// Un nœud est [balise, attributs, enfants] : deck-svg.js le pose avec sv(), sans HTML brut.
// Ni filtre ni style en ligne : lueurs et ombres sont des dégradés, légers pour une tablette.
"use strict";

(function (root) {
  const n = (tag, attrs, kids) => (kids ? [tag, attrs, kids] : [tag, attrs]);
  const u = (id) => `url(#bk-${id})`;
  const rect = (x, y, width, height, rx, fill, more) => n("rect", { x, y, width, height, rx, fill, ...more });
  const disc = (cx, cy, r, fill, more) => n("circle", { cx, cy, r, fill, ...more });
  const oval = (cx, cy, rx, ry, fill, more) => n("ellipse", { cx, cy, rx, ry, fill, ...more });
  const path = (d, fill, more) => n("path", { d, fill, ...more });
  const line = (d, stroke, w, more) => n("path", { d, fill: "none", stroke, "stroke-width": w, "stroke-linecap": "round", "stroke-linejoin": "round", ...more });
  const group = (transform, kids, more) => n("g", { transform, ...more }, kids);
  const box = (x, y, w, h) => `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
  const rbox = (x, y, w, h, r) => `M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`;

  // Tube allumé : traits empilés, du halo large au cœur clair.
  const neon = (d, color, core, w) => [line(d, color, w * 3.6, { opacity: 0.12 }), line(d, color, w * 2.2, { opacity: 0.25 }), line(d, color, w), line(d, core, w * 0.42)];
  // Le même dessin vers le haut (marche) ou vers le bas (arrêt).
  const turn = (on, kids) => (on ? kids : [group("matrix(1 0 0 -1 0 84)", kids)]);
  // Ombre portée d'une pièce : toujours vers le bas et la droite.
  const cast = (on, d, dx = 2.5, dy = 3.5) => [group(on ? `translate(${dx} ${dy})` : `matrix(1 0 0 -1 ${dx} ${84 + dy})`, [path(d, "#000", { opacity: 0.28, stroke: "#000", "stroke-width": 2.5, "stroke-linejoin": "round" }), path(d, "#000", { opacity: 0.35 })])];
  const screw = (x, y, light, dark, r = 2.6) => [disc(x + 0.4, y + 0.6, r + 0.5, "#000", { opacity: 0.5 }), disc(x, y, r, dark), disc(x - 0.3, y - 0.4, r * 0.78, light), line(`M${x - r * 0.6} ${y + r * 0.45}L${x + r * 0.6} ${y - r * 0.45}`, dark, 0.9)];
  // Plaque vissée : ombre, corps, arête claire en haut, arête sombre en bas.
  const plate = (x, y, w, h, r, fill, light, dark) => [path(rbox(x + 1, y + 1.5, w, h, r), "#000", { opacity: 0.45 }), path(rbox(x, y, w, h, r), fill), line(rbox(x + 0.8, y + 0.8, w - 1.6, h - 1.6, r - 0.6), dark, 1), line(`M${x + 1} ${y + r + 4}V${y + r}Q${x + 1} ${y + 1} ${x + r} ${y + 1}H${x + w - r}`, light, 1.1, { opacity: 0.8 })];
  // Écrou à six pans : chaque pan a sa teinte, la lumière vient d'en haut à gauche.
  const nut = (cx, cy, R, r, tones) => tones.map((t, i) => {
    const p = (k, q) => `${(cx + q * Math.cos((k * Math.PI) / 3)).toFixed(1)} ${(cy + q * Math.sin((k * Math.PI) / 3)).toFixed(1)}`;
    return path(`M${p(i, R)}L${p(i + 1, R)}L${p(i + 1, r)}L${p(i, r)}Z`, t, { stroke: t, "stroke-width": 0.4 });
  });
  const lamp = (x, y, w, h, r, on, fill, off) => [path(rbox(x - 2, y - 2, w + 4, h + 4, r + 1.5), "#050606"), line(rbox(x - 2, y - 2, w + 4, h + 4, r + 1.5), "#fff", 0.8, { opacity: 0.25 }), path(rbox(x, y, w, h, r), on ? fill : off), path(rbox(x + 1.5, y + 1.2, w - 3, h * 0.36, r * 0.7), "#fff", { opacity: on ? 0.38 : 0.08 })];

  const LEVER = "M25.6 45L22.6 12Q22.2 3 30 3T37.4 12L34.4 45Z";

  const ART = {
    // Anvil : levier chromé dans une bague gravée (rangée WPN).
    ANVL: (on, nd) => ({
      nodes: [...plate(2, 1.5, 56, 80, 6, u("plate"), "#7d8a86", "#050807"), ...screw(8, 7.5, "#a7a394", "#2b2d29"), ...screw(52, 7.5, "#a7a394", "#2b2d29"), ...screw(8, 75.5, "#a7a394", "#2b2d29"), ...screw(52, 75.5, "#a7a394", "#2b2d29"),
        disc(30.5, 43.5, 21.5, "#000", { opacity: 0.45 }), disc(30, 42, 21, u("ring")), disc(30, 42, 17.5, "#0b0f0e"), disc(30, 42, 16, u("well")),
        line("M23.5 32.5L30 26.5L36.5 32.5M23.5 51.5L30 57.5L36.5 51.5", "#b9b09a", 2.4, { opacity: 0.75 }),
        ...nut(30, 42, 11.5, 7, ["#5b5950", "#3b3a34", "#6d6a5f", "#c9c5b5", "#f1eddd", "#a5a192"]),
        ...(nd ? [disc(30, 42, 7, "#1a1d1b"), disc(30, 42, 5, "#3f3e38")] : [...cast(on, LEVER), ...turn(on, [path(LEVER, u("steel")), oval(30, 10, 6, 5.5, u("tip")), oval(30, 45, 5.5, 3, "#2a2b27"), line("M25.4 38H34.6", "#3a3a34", 1)])])],
      icon: { x: 63, y: 9, size: 31, ink: on ? "#b4fff5" : "#8fa7a2" }, word: { x: 79, y: 60, size: 16, ink: on ? "#a8fff2" : "#a9bfba" }, halo: [79, 25],
    }),
    // Aegis : basculeur noir étroit cerclé de rose, entre deux crochets.
    AEGS: (on, nd) => ({
      nodes: [...plate(1.5, 1, 56, 82, 4, u("plate"), "#8ea3ad", "#0a0f12"), line("M11 9H6.5V75H11M48 9H52.5V75H48", "#0b1013", 2.2), line("M11.5 9.8H7.3V75.8", "#7f949e", 0.7, { opacity: 0.6 }),
        path(rbox(12.5, 4, 34, 76, 6), "#020304"),
        ...(on ? neon(rbox(14.5, 6, 30, 72, 4.5), "#ff3563", "#ffd0da", 2.8) : [line(rbox(14.5, 6, 30, 72, 4.5), nd ? "#4a2029" : "#8c2c44", 2.6)]),
        path(rbox(17.5, 9, 24, 66, 2), "#07090a"),
        ...(nd ? [path(rbox(18.5, 28, 22, 28, 2), "#161c20")] : on ? [path(box(18.5, 45, 22, 29), u("low")), oval(29.5, 70, 12, 7, u("halo")), rect(22, 67.5, 15, 3.6, 1.2, "#ff9db1"), path("M18.5 47H40.5L38.5 52H20.5Z", "#000", { opacity: 0.55 }), path("M18.5 12Q18.5 10 20.5 10H38.5Q40.5 10 40.5 12V41L38 48H21L18.5 41Z", u("cap")), path("M18.5 41H40.5L38 48H21Z", "#3f4c54"), line("M20 11.2H39", "#a9bac3", 1.1), line("M22 19H37M22 23.5H37M22 28H37", "#000", 1.6, { opacity: 0.7 }), line("M22 20H37M22 24.5H37M22 29H37", "#6f828c", 0.6)]
          : [path(box(18.5, 10, 22, 30), u("high")), rect(22, 13.5, 15, 3.4, 1.2, "#4b1b27"), path("M20.5 35H38.5L40.5 40H18.5Z", "#000", { opacity: 0.5 }), path("M21 36H38L40.5 43V72Q40.5 74 38.5 74H20.5Q18.5 74 18.5 72V43Z", u("cap")), path("M21 36H38L40.5 43H18.5Z", "#66777f"), line("M22 54H37M22 58.5H37M22 63H37", "#000", 1.6, { opacity: 0.7 }), line("M22 55H37M22 59.5H37M22 64H37", "#5c6d76", 0.6)])],
      icon: { x: 63, y: 9, size: 31, ink: on ? "#fff" : "#8fa5ae" }, word: { x: 79, y: 60, size: 16, ink: on ? "#ff9db1" : "#a9bdc5" }, halo: [79, 25],
    }),
    // Argo : basculeur cuivré dans un cadre à coins blancs (GEAR), témoin bleu.
    ARGO: (on, nd) => ({
      nodes: [line("M20 3.5H6.5V31M6.5 53V80.5H20M36 3.5H49.5V31M49.5 53V80.5H36", "#000", 4, { opacity: 0.35 }), line("M20 3.5H6.5V31M6.5 53V80.5H20M36 3.5H49.5V31M49.5 53V80.5H36", "#fff5df", 2.5, { opacity: nd ? 0.45 : 1 }),
        path(rbox(11, 8, 34, 68, 5), "#060403"), line(rbox(11.5, 8.5, 33, 67, 5), "#8a8f86", 0.9, { opacity: 0.55 }),
        ...(nd ? [path(rbox(14.5, 25, 27, 34, 3), "#33271e")] : on ? [oval(28, 28, 26, 26, u("halo")), path("M14.5 43H41.5V71Q41.5 73 39.5 73H16.5Q14.5 73 14.5 71Z", u("low")), path("M14.5 43H41.5L39.5 49H16.5Z", "#000", { opacity: 0.4 }), path("M14.5 13Q14.5 11 16.5 11H39.5Q41.5 11 41.5 13V44H14.5Z", u("lit")), path("M14.5 39.5H41.5V44H14.5Z", "#ffd9b0", { opacity: 0.75 }), path(rbox(17, 13, 22, 9, 3), "#fff", { opacity: 0.4 }), line("M20 28H36M20 32H36", "#7a2c05", 1.3, { opacity: 0.55 })]
          : [path("M16.5 11H39.5Q41.5 11 41.5 13V41H14.5V13Q14.5 11 16.5 11Z", u("high")), path("M16.5 35H39.5L41.5 41H14.5Z", "#000", { opacity: 0.4 }), path("M14.5 40H41.5V71Q41.5 73 39.5 73H16.5Q14.5 73 14.5 71Z", u("copper")), path("M14.5 40H41.5V44.5H14.5Z", "#d59a72", { opacity: 0.6 }), line("M20 55H36M20 59H36", "#1d0f07", 1.3, { opacity: 0.7 })]),
        ...(on ? [oval(76.5, 25, 25, 23, u("halo2"))] : []), ...lamp(60, 10, 33, 30, 3, on, u("cyan"), "#1d2422")],
      icon: { x: 64.5, y: 13, size: 24, ink: on ? "#03262c" : "#a3aca0" }, word: { x: 77, y: 62, size: 17, ink: on ? "#fff27a" : "#d5d2bd" },
    }),
    // Consolidated Outland : palette bleu acier sur métal clair, entre deux barres.
    CNOU: (on, nd) => {
      const d = "M26.5 45L19 11Q18 4 24 4H37Q43 4 42 11L34.5 45Z";
      const post = (x) => [rect(x + 1.5, 13, 7, 60, 3.5, "#000", { opacity: 0.35 }), rect(x, 11, 7, 60, 3.5, u("post")), disc(x + 3.5, 14.5, 1.2, "#7f8c94"), disc(x + 3.5, 67.5, 1.2, "#7f8c94")];
      return {
        nodes: [...plate(1.5, 1, 58, 82, 8, u("plate"), "#ffffff", "#6d7a82"), ...[18, 26, 34, 50, 58, 66, 74].map((y) => line(`M5 ${y}H56`, "#5d6a72", 0.5, { opacity: 0.22 })),
          disc(31, 44, 15.5, "#000", { opacity: 0.3 }), disc(30.5, 42, 15, u("rim")), disc(30.5, 42, 12.5, "#1c2429"), disc(30.5, 42, 10.5, u("ball")),
          ...post(5), ...post(49),
          ...(nd ? [disc(30.5, 42, 5, "#4c5860")] : [...cast(on, d), ...turn(on, [path(d, u("blade")), path("M26.5 45L19 11Q18.4 6 21.5 4.6L28.5 45Z", "#fff", { opacity: 0.3 }), path("M34.5 45L42 11Q42.6 6 39.5 4.6L32.5 45Z", "#04101c", { opacity: 0.45 }), path("M20 13H41L42 11Q43 4 37 4H24Q18 4 19 11Z", "#a9c6e2", { opacity: 0.55 }), line("M22.5 6.5H38.5", "#f3f9ff", 1.3), oval(30.5, 45, 4.5, 2.5, "#16222e")])])],
        icon: { x: 65, y: 9, size: 30, ink: on ? "#6ff6fb" : "#9fb1b8" }, word: { x: 80, y: 60, size: 15, ink: on ? "#5ff4fa" : "#c2d1d5" }, halo: [80, 24],
      };
    },
    // Drake : levier sur écrou à six pans, touche rétroéclairée orange (CPLD, GEAR).
    DRAK: (on, nd) => ({
      nodes: [...plate(1.5, 1.5, 57, 80, 4, u("plate"), "#8d7446", "#050301"), line("M9 70L20 66M42 14L51 11M8 26L13 24", "#a98d58", 0.6, { opacity: 0.35 }), ...screw(7.5, 7.5, "#97804f", "#2a1f0f"), ...screw(52.5, 7.5, "#97804f", "#2a1f0f"), ...screw(7.5, 75.5, "#97804f", "#2a1f0f"), ...screw(52.5, 75.5, "#97804f", "#2a1f0f"),
        disc(31.5, 44.5, 22, "#000", { opacity: 0.5 }), disc(30, 42, 21.5, u("washer")), disc(30, 42, 19.5, "#1a1209"),
        ...nut(30, 42, 18.5, 11.5, ["#6b5833", "#3f3219", "#5d4b2a", "#b89c64", "#e8cf95", "#a1864f"]), disc(30, 42, 11.3, "#0a0603"), disc(30, 42, 9.5, u("well")),
        ...(nd ? [disc(30, 42, 6.5, "#4c3e24"), line("M26 44.5L34 39.5", "#1c140a", 1.5)] : [...cast(on, LEVER), ...turn(on, [path(LEVER, u("brass")), line("M25 34H35M24.7 31H35.3", "#1c1307", 0.9, { opacity: 0.6 }), oval(30, 10, 6.2, 5.8, u("tip")), oval(30, 45, 5.5, 3, "#1a1209")])]),
        ...(on ? [oval(80.5, 26, 26, 25, u("halo"))] : []), path(rbox(62, 7, 37, 38, 6), "#040201"), line(rbox(62.5, 7.5, 36, 37, 6), "#7d6337", 0.9), path(rbox(64.5, 9.5, 32, 33, 4), on ? u("key") : u("dark")), on ? line(rbox(65.3, 10.3, 30.4, 31.4, 3.5), "#fff6dd", 1.4) : line("M67 11H94", "#8f7440", 0.8, { opacity: 0.6 })],
      icon: { x: 67.5, y: 13, size: 26, ink: on ? "#2a1402" : "#d9a548" }, word: { x: 80.5, y: 63, size: 17, ink: on ? "#ffe08a" : "#dcae62" },
    }),
    // Crusader : levier couché dans une bague lumineuse ouverte (PIP, ESP).
    CRUS: (on, nd) => {
      const d = "M50 21L88 18.5Q97 18.5 97 26.5T88 34L50 32Q46 26.5 50 21Z";
      const ring = "M57 9A18.5 18.5 0 1 0 57 44";
      const top = [oval(51, 29, 23, 22, "#000", { opacity: 0.35 }), disc(50, 26.5, 21.5, u("rim")), disc(50, 26.5, 19, "#0a0c0f"), ...(on ? neon(ring, "#7fe4ff", "#f4ffff", 3) : [line(ring, nd ? "#3c4a52" : "#8fa6b1", 2.8)]), disc(50, 26.5, 12, u("well")), line("M41 22A10 10 0 0 1 59 22", "#7a2a2c", 1.2, { opacity: 0.7 })];
      const lever = nd ? [disc(50, 26.5, 6, "#333d43")] : [group("translate(1.5 5)", [path(d, "#000", { opacity: 0.4 })]), path(d, u("bat")), line("M57 22.5L89 20.8", "#eaf6fb", 1.5, { opacity: 0.85 }), path("M57 20.6L62 20.3V32.6L57 32.3Z", u("steel")), oval(92, 26.3, 4, 6.5, "#fff", { opacity: 0.12 })];
      return {
        nodes: [...(on || nd ? [...top, ...lever] : [group("matrix(-1 0 0 1 100 0)", [...top, ...lever])]), path(rbox(7, 53.5, 86, 29, 9), "#030405"), line(rbox(7.5, 54, 85, 28, 9), "#76858e", 0.9, { opacity: 0.6 }), path(rbox(10, 55.5, 80, 9, 5), "#fff", { opacity: 0.07 })],
        icon: { x: 17, y: 56, size: 24, ink: on ? "#d6ffff" : "#a3b1ba" }, word: { x: 66, y: 68, size: 17, ink: on ? "#c3fefd" : "#c0cdd4" },
      };
    },
    // Kruger : tête ronde qui s'incline, arc de lumière ivoire.
    KRIG: (on, nd) => {
      const y = on ? 38 : nd ? 42 : 46;
      return {
        nodes: [disc(50, 45, 36, "#000", { opacity: 0.5 }), disc(50, 42, 34, u("base")), disc(50, 42, 31, "#040504"),
          ...(on ? [oval(50, 14, 46, 24, u("halo")), ...neon("M15.5 37A35 35 0 0 1 84.5 37", "#fff3c4", "#fff", 4.6)] : [line("M15.5 47A35 35 0 0 0 84.5 47", nd ? "#45423a" : "#a8a290", nd ? 2.5 : 3.2)]),
          oval(50, y + (on ? 4 : -2), 29, 28, "#000"), oval(50, y, 28.5, 27.5, u(on ? "domeup" : "domedown")), oval(50, y, 24.5, 23.5, u("face")), line(on ? "M29 28A27 26 0 0 1 71 28" : "M30 62A27 26 0 0 0 70 62", "#fff", 1.2, { opacity: on ? 0.55 : 0.28 }), oval(40, y - 17, 10, 3.5, "#fff", { opacity: on ? 0.22 : 0.1 })],
        icon: { x: 36.5, y: y - 21, size: 27, ink: on ? "#fffdf0" : "#b5af9c" }, word: { x: 50, y: y + 14, size: 14, ink: on ? "#7cf0dc" : "#c6c1af" },
      };
    },
    // Mirai : barreau de lumière penché dans une rainure, rose vif en marche.
    MRAI: (on, nd) => {
      const d = on ? "M17.5 66L33 18" : "M31 65L19.5 31";
      return {
        nodes: [path("M25 5H99.5L77.5 83.5H3Z", "#000", { opacity: 0.45 }), path("M24 2.5H98L76 81H2Z", u("panel")), line("M24.5 3.5H97", "#c9a3b8", 1.1, { opacity: 0.75 }), line("M3 80.2H75.6L97.5 3", "#0b0710", 1.2), line("M49 3L27 80.5", "#0a0610", 2.2), line("M50.4 4L28.6 80.5", "#8a6a80", 0.7, { opacity: 0.6 }), ...[0, 1, 2].map((i) => line(`M${80 - i * 4} 76L${84 - i * 4} 62`, "#0a0610", 1.5, { opacity: 0.6 })),
          line(d, "#050308", 8.5), line(d, "#6b5062", 9.6, { opacity: 0.35 }), line(d, "#08050c", 7.6),
          ...(nd ? [line(d, "#3a2d3a", 3)] : on ? [oval(25, 42, 22, 38, u("halo")), ...neon(d, "#ff38c0", "#fff0fa", 4.6)] : [line(d, "#7d6876", 4.4), line(d, "#d9c3d2", 1.5, { opacity: 0.85 })])],
        icon: { x: 52, y: 9, size: 30, ink: on ? "#fff" : "#b9a6c0" }, word: { x: 59, y: 62, size: 16, ink: on ? "#ff9ddd" : "#c6b5cc" }, halo: [67, 24],
      };
    },
    // Origin : manette laquée rouge dans son logement en métal (QUANTUM).
    ORIG: (on, nd) => {
      const d = "M31 7C43 7 48.5 15 46.5 26L39.5 50Q37.5 57 31 57T22.5 50L15.5 26C13.5 15 19 7 31 7Z";
      return {
        nodes: [path("M32 3.5L59 19V69L32 84.5L6 69V19Z", "#000", { opacity: 0.4 }), path("M31 1L58 16.5V67.5L31 83L4 67.5V16.5Z", u("metal")), line("M4.5 66V16.8L31 1.7L57.5 16.8", "#fff", 1.2), path("M31 7L52.5 19.5V64.5L31 77L9.5 64.5V19.5Z", u("tray")), line("M10 64V19.8L31 7.6L52 19.8", "#171b26", 1.6, { opacity: 0.8 }), line("M10.5 64.5L31 76.3L51.5 64.5", "#e6effb", 0.9, { opacity: 0.7 }),
          ...(nd ? [path("M31 25C40 25 43 31 43 42S40 59 31 59 19 53 19 42 22 25 31 25Z", "#574b5c"), line("M23 42H39", "#2c2632", 1.5)] : [...cast(on, d, 2, 4), ...(on ? turn(on, neon(d, "#5fe6ff", "#d8fbff", 1.8)) : []), ...turn(on, [path(d, u(on ? "red" : "redoff"))]), on ? path("M31 9.5C40 9.5 44.5 14 44 21C38 17 24 17 18 21C17.5 14 22 9.5 31 9.5Z", "#fff", { opacity: 0.42 }) : path("M23.5 33Q25 29.5 31 29.5T38.5 33L41 42Q31 38 21 42Z", "#fff", { opacity: 0.2 }), line(on ? "M23 47H39" : "M23 37H39", "#4d0714", 1.4, { opacity: 0.6 })]),
          ...(on ? neon("M80 12V29", "#5fe6ff", "#effdff", 2.6) : [line("M80 12V29", "#66768d", 2.6)])],
        icon: { x: 19, y: on ? 15 : nd ? 30 : 46, size: 24, ink: on ? "#fff" : "#f0ccd3" }, word: { x: 80, y: 48, size: 18, ink: on ? "#a8f5ff" : "#c9d6e8" },
      };
    },
    // RSI : basculeur à pans coupés, liseré bleu, pinces chromées.
    RSI: (on, nd) => {
      const o = "M26 2H74L86.5 14.5V69.5L74 82H26L13.5 69.5V14.5Z";
      return {
        nodes: [group("translate(1 2)", [path(o, "#000", { opacity: 0.45 })]), path(o, u("shell")), ...(on ? neon("M27 4.2H73L84.3 15.5V68.5L73 79.8H27L15.7 68.5V15.5Z", "#4f7dff", "#dbe6ff", 1.9) : [line("M27 4.2H73L84.3 15.5V68.5L73 79.8H27L15.7 68.5V15.5Z", nd ? "#2a3560" : "#3d55a6", 1.8)]), path("M31 9H69L78 18V66L69 75H31L22 66V18Z", "#030406"), line("M22.5 65.5L31 74.3H69L77.5 65.5", "#7a86a8", 0.9, { opacity: 0.6 }),
          path("M16.5 32H24L27 37V47L24 52H16.5Z", u("chrome")), path("M83.5 32H76L73 37V47L76 52H83.5Z", u("chrome")), line("M18 33.3H23.6M76.4 33.3H82", "#fff", 0.9),
          ...(nd ? [path(rbox(31, 25, 38, 34, 3), "#191c26"), line(rbox(31, 25, 38, 34, 3), "#4a4f60", 1, { "stroke-dasharray": "3 3" })] : on ? [path("M29.5 43H70.5V67L66.5 72H33.5L29.5 67Z", u("low")), path("M29.5 43H70.5L68 49H32Z", "#000", { opacity: 0.5 }), oval(50, 13, 30, 13, u("halo")), path("M34 11H66L71.5 16.5V44H28.5V16.5Z", u("cap")), line("M34.5 11.8H65.5", "#d4d9ee", 1.1), path("M28.5 40H71.5V44H28.5Z", "#9298b4", { opacity: 0.6 }), rect(37, 13.5, 26, 3.6, 1.5, "#ffc94a"), rect(41, 14.3, 18, 1.4, 0.7, "#fff6d8")]
            : [path("M33.5 12H66.5L70.5 17V41H29.5V17Z", u("high")), path("M32 35H68L70.5 41H29.5Z", "#000", { opacity: 0.5 }), path("M28.5 40H71.5V67.5L66 73H34L28.5 67.5Z", u("cap")), path("M28.5 40H71.5V44.5H28.5Z", "#a7adc6", { opacity: 0.55 }), rect(37, 67, 26, 3.2, 1.5, "#1b1e29")])],
        icon: { x: 38, y: on ? 18.5 : nd ? 29 : 44, size: 24, ink: on ? "#fff" : "#b9bfd0" }, word: { x: 50, y: on ? 60 : nd ? 68 : 26, size: 14, ink: on ? "#ffc94a" : "#c9cfdc" },
      };
    },
    // Banu : deux perles de verre reliées, l'allumée passe d'un bout à l'autre.
    BANU: (on, nd) => {
      const o = "M17 2.5H69L97.5 42L69 81.5H17L2.5 62V22Z", [x, y] = on ? [63, 30] : [36, 55], [a, b] = on ? [29, 61] : [67, 23];
      return {
        nodes: [path(o, u("glass")), path("M18 4H68L78 18Q40 22 5 40V23Z", "#fff", { opacity: 0.05 }), line("M20 8H66L90.5 42L66 76H20L8 59.5V24.5Z", "#ff7a4a", 1.5, { "stroke-dasharray": "0.5 2.8", opacity: on ? 0.95 : 0.55 }), ...(on ? neon(o, "#ffc9a0", "#fffaf0", 1.9) : [line(o, nd ? "#6b4636" : "#a8755a", 1.9)]),
          ...(nd ? [disc(50, 37, 15, "#2a130d"), line("M50 22A15 15 0 1 1 49.9 22Z", "#8a5a42", 1.5, { "stroke-dasharray": "3 4" })] : [line(`M${x} ${y}L${a} ${b}`, "#000", 4.5, { opacity: 0.5 }), line(`M${x} ${y}L${a} ${b}`, on ? "#ffd9b0" : "#9c6a50", 1.9), disc(a, b, 5.5, "#000", { opacity: 0.6 }), disc(a, b, 4.6, on ? "#ff8a52" : "#7a4029"), disc(a - 1.3, b - 1.5, 1.3, "#fff", { opacity: 0.6 }),
            ...(on ? [disc(x, y, 31, u("halo"))] : []), disc(x, y, 20.5, "#0c0504"), disc(x, y, 20, "none", { stroke: on ? "#fff3d8" : "#8a5a42", "stroke-width": 1.3 }), disc(x, y, 17, u(on ? "bead" : "beadoff")), oval(x - 4, y - 10, 8.5, 4, "#fff", { opacity: on ? 0.5 : 0.16 })])],
        icon: { x: nd ? 39 : x - 11.5, y: nd ? 26 : y - 10.5, size: nd ? 22 : 23, ink: on ? "#2a0c02" : "#ffc7aa" }, word: on ? { x: 62, y: 66, size: 15, ink: "#f6f47a" } : nd ? { x: 50, y: 66, size: 14, ink: "#dba48e" } : { x: 33, y: 23, size: 15, ink: "#ffb091" },
      };
    },
    // Gatac : le signe en S (HDLT) se referme en losange (L-GR) autour d'un cristal.
    GAMA: (on, nd) => {
      const parts = on ? ["M9 36L24.5 13", "M36.5 13L52 36", "M52 48L36.5 71", "M24.5 71L9 48"] : ["M41 6L23 25", "M18.5 31.5L42 45.5", "M18.5 40.5L42 54.5", "M38 61L20 79"];
      return {
        nodes: [path(rbox(2.5, 2.5, 57, 81, 9), "#000", { opacity: 0.4 }), path(rbox(1.5, 1, 57, 81, 9), u("glass")), line(rbox(2.2, 1.7, 55.6, 79.6, 8.5), "#8f6bd6", 0.9, { opacity: 0.55 }), path("M10 2.5H50Q57 2.5 57 9V26Q30 24 3 44V9Q3 2.5 10 2.5Z", "#fff", { opacity: 0.045 }),
          ...(on ? [oval(30, 42, 32, 42, u("halo"))] : []), ...parts.flatMap((d) => (on ? neon(d, "#a65cff", "#fff", 5) : [line(d, "#07050d", 7), line(d, nd ? "#35294f" : "#8a6cc4", 4.6), line(d, nd ? "#35294f" : "#d6c4f7", 1.2, { opacity: 0.7 })])),
          ...(on ? [disc(30.5, 42, 17, u("halo2")), path("M30.5 30L30.5 42L22 42Z", "#eaffff"), path("M30.5 30L39 42H30.5Z", "#8df5ff"), path("M22 42H30.5V54Z", "#5fd6ee"), path("M39 42H30.5V54Z", "#2fa3c4")] : [])],
        icon: { x: 64, y: 9, size: 30, ink: on ? "#fff" : "#b3a2da" }, word: { x: 79, y: 60, size: 15, ink: on ? "#8df5ff" : "#c0b1e2" }, halo: [79, 24],
      };
    },
    // MISC : touche qui coulisse dans un double contour sable, témoin turquoise (CPLD, ESP).
    MISC: (on, nd) => {
      const y = on ? 14 : nd ? 26 : 37;
      return {
        nodes: [path(rbox(4, 4.5, 94, 78, 4), "#000", { opacity: 0.4 }), path(rbox(3, 3, 94, 78, 4), u("plate")), line("M9 4H96", "#b8a868", 0.9, { opacity: 0.7 }), rect(3, 3, 5, 78, 1.5, u("ivory")),
          path(rbox(13.5, 7, 47, 70, 12), "#0d0c08"), line(rbox(14.2, 7.7, 45.6, 68.6, 11.5), "#f0dc8c", 1.3, { opacity: nd ? 0.45 : 1 }), line(rbox(17.3, 10.8, 39.4, 62.4, 9), "#f0dc8c", 1.1, { opacity: nd ? 0.35 : 0.75 }), path(rbox(18.5, 12, 37, 12, 7), "#000", { opacity: 0.6 }), line("M37 20V66", "#3a3525", 2.5),
          ...(on ? [oval(37, 30, 29, 27, u("halo"))] : []), path(rbox(21, y + 3, 34, 33, 7), "#000", { opacity: 0.5 }), path(rbox(20, y, 34, 33, 7), on ? u("lit") : u("cap"), { opacity: nd ? 0.5 : 1 }), line(`M26 ${y + 1.2}H48`, "#fff", 1.3, { opacity: on ? 0.9 : 0.35 }), line(`M25 ${y + 32}H49`, "#000", 1.2, { opacity: 0.35 }),
          ...(on ? [oval(78.5, 27, 17, 23, u("halo2"))] : []), path(rbox(71.5, 13, 14, 28, 6), "#080906"), path(rbox(73.5, 15, 10, 24, 4), on ? u("jewel") : "#23221a"), rect(75, 16.5, 3, 13, 1.5, "#fff", { opacity: on ? 0.75 : 0.12 })],
        icon: { x: 24.5, y: y + 4, size: 25, ink: on ? "#2a2300" : "#e8dcaa" }, word: { x: 78.5, y: 59, size: 16, ink: on ? "#4fe0d2" : "#d2c9ab" },
      };
    },
    // Esperia : curseur rouge le long de l'arc lumineux de la manette des gaz.
    ESPR: (on, nd) => {
      const y = on ? 4 : nd ? 25 : 46, arc = "M20 5Q3 42 20 79";
      return {
        nodes: [line(arc, "#000", 11, { opacity: 0.6 }), line(arc, "#5a1a14", 9), line(arc, "#1b0504", 6.5), ...(nd ? [] : on ? neon(arc, "#ff4a36", "#ffe3dc", 5) : [line("M13.5 63Q15.5 71 20 79", "#b8351f", 4.6)]),
          path(rbox(28, 2.5, 70, 79, 3), "#0a0304"), line("M29 14H97M29 28H97M29 42H97M29 56H97M29 70H97M42 3V81M56 3V81M70 3V81M84 3V81", "#ff3a28", 0.7, { opacity: 0.28 }), rect(24, 40.5, 74, 3, 1.5, "#000"),
          ...(on ? [oval(62, y + 17, 46, 28, u("halo"))] : []), path(rbox(26, y + 3, 72, 34, 4), "#000", { opacity: 0.55 }), path(rbox(25.5, y, 72, 34, 4), on ? u("lit") : u("cap"), { opacity: nd ? 0.6 : 1 }), line(rbox(26.3, y + 0.8, 70.4, 32.4, 3.5), on ? "#ffc4b8" : nd ? "#6d352d" : "#ffe6e1", 1.5, nd ? { "stroke-dasharray": "4 3" } : {}), path(rbox(28.5, y + 2.5, 66, 10, 2.5), "#fff", { opacity: on ? 0.28 : 0.07 })],
        icon: { x: 31, y: y + 4.5, size: 25, ink: on ? "#1e0202" : "#ffd9d2" }, word: { x: 76, y: y + 17.5, size: 17, ink: on ? "#1e0202" : "#ffe6e1" },
      };
    },
    // Greycat : grosse touche d'engin sur plaque kaki boulonnée.
    GRIN: (on, nd) => {
      const o = "M14 1.5H86L98.5 14V70L86 82.5H14L1.5 70V14Z";
      return {
        nodes: [group("translate(1 1.5)", [path(o, "#000", { opacity: 0.5 })]), path(o, u("plate")), line("M2.3 69V14.3L14.3 2.3H85.7", "#d3d2ac", 1.2, { opacity: 0.8 }), line("M2.3 70L14.3 81.7H85.7L97.7 69.7V14.5", "#15140c", 1.2), line("M88 58L95 51M88 64L95 57M5 27L12 20", "#c9c89f", 0.7, { opacity: 0.4 }), ...screw(9.5, 42, "#b7b590", "#29281a", 3.2), ...screw(90.5, 42, "#b7b590", "#29281a", 3.2),
          path(rbox(16, 5, 68, 73, 5), "#050504"), line(rbox(16.5, 5.5, 67, 72, 5), "#8b8968", 0.9, { opacity: 0.5 }),
          ...(nd ? [path(rbox(20, 9, 60, 40, 4), "#24272c"), line(rbox(20, 9, 60, 40, 4), "#5b606a", 1.2, { "stroke-dasharray": "4 3" }), path(rbox(20, 52, 60, 22, 4), "#1b1d1a")] : on ? [oval(50, 28, 44, 32, u("halo")), path(rbox(20, 10.5, 60, 39, 4), u("lit")), line(rbox(20.9, 11.4, 58.2, 37.2, 3.5), "#fffce8", 1.7), path(rbox(23.5, 14, 53, 11, 3), "#fff", { opacity: 0.35 }), path(rbox(20, 51, 60, 24, 4), "#23262c"), path(rbox(20, 51, 60, 19.5, 4), u("steel")), line("M24 52.2H76", "#e2e6ec", 1.1, { opacity: 0.8 })]
            : [path(rbox(20, 8, 60, 42, 4), "#2a2e35"), path(rbox(20, 8, 60, 37, 4), u("steel")), line("M24 9.2H76", "#f1f4f8", 1.3, { opacity: 0.85 }), line("M20 45.5H80", "#15171b", 1.1), path(rbox(20, 53.5, 60, 21, 4), "#16181c"), line("M24 54.3H76", "#000", 1.5)])],
        icon: { x: 36.5, y: on ? 17 : nd ? 15 : 13, size: 27, ink: on ? "#241600" : "#fffce8" }, word: { x: 50, y: on ? 61.5 : 64.5, size: 16, ink: on ? "#ffe0a0" : "#d5d3ae" },
      };
    },
    // Tumbril : poignée de laiton moletée dans une glissière, plaque olive vissée.
    TMBL: (on, nd) => {
      const y = on ? 11 : nd ? 32 : 53;
      return {
        nodes: [...plate(1.5, 1.5, 61, 80, 4, u("plate"), "#b3ae7a", "#14130a"), ...screw(8, 8, "#a7a273", "#24220f", 3.2), ...screw(56, 8, "#a7a273", "#24220f", 3.2), ...screw(8, 75.5, "#a7a273", "#24220f", 3.2), ...screw(56, 75.5, "#a7a273", "#24220f", 3.2),
          line("M15 21H21M43 21H49M15 42H21M43 42H49M15 63H21M43 63H49", "#e2d79a", 1.5, { opacity: 0.55 }), rect(25.5, 8, 13, 68, 6.5, "#050402"), line("M26 70V14Q26 8.5 32 8.5T38 14", "#000", 1.5), line("M38.3 14V70Q38 75.5 32 75.5", "#9d9868", 0.9, { opacity: 0.7 }),
          rect(10, y + 4.5, 46, 20, 6, "#000", { opacity: 0.45 }), ...(on ? [oval(32, y + 10, 34, 20, u("halo"))] : []), rect(8.5, y, 47, 20.5, 6.5, u(on ? "brass" : "worn"), { opacity: nd ? 0.5 : 1 }), line(`M14 ${y + 3}H50`, "#fff", 1.4, { opacity: on ? 0.75 : 0.25 }), ...[0, 1, 2, 3, 4, 5, 6].map((i) => line(`M${20 + i * 4} ${y + 4.5}V${y + 16}`, "#170f03", 1.3, { opacity: 0.55 })), ...[0, 1, 2, 3, 4, 5, 6].map((i) => line(`M${21.3 + i * 4} ${y + 4.5}V${y + 16}`, "#fff", 0.5, { opacity: 0.3 })),
          ...(on ? [disc(82, 75, 11, u("halo"))] : []), disc(82, 75, 6, "#0c0b05"), disc(82, 75, 4.6, on ? "#fffbe8" : "#35311f"), disc(80.7, 73.5, 1.4, "#fff", { opacity: on ? 0.9 : 0.25 })],
        icon: { x: 67, y: 6, size: 30, ink: on ? "#fff0c0" : "#b8af86" }, word: { x: 82, y: 53, size: 16, ink: on ? "#ffe9b0" : "#c5bb90" },
      };
    },
    // Aopoa : cristal à facettes, pointe en haut et turquoise en marche.
    XNAA: (on, nd) => {
      const up = on || nd, Y = (y) => (up ? y : 84 - y), t = (a, b, c, fill) => path(`M${a[0]} ${Y(a[1])}L${b[0]} ${Y(b[1])}L${c[0]} ${Y(c[1])}Z`, fill, { stroke: fill, "stroke-width": 0.4 });
      const T = [42, 3], L = [4, 62], R = [80, 62], a = [23, 32.5], b = [61, 32.5], m = [42, 62], c = [42, 42];
      const tones = on ? ["#e6fffc", "#7cf0e8", "#a6f8f1", "#4bd3ce", "#3fcfca", "#27adad"] : nd ? ["#10161e", "#0c1118", "#0e141b", "#0b1016", "#0a0e14", "#090c12"] : ["#1a2430", "#26323f", "#1f2a36", "#36454f", "#2b3843", "#4a5b66"];
      return {
        nodes: [...(on ? [oval(42, 40, 50, 46, u("halo"))] : []), t(T, a, c, tones[0]), t(T, b, c, tones[1]), t(a, L, c, tones[2]), t(b, R, c, tones[3]), t(L, m, c, tones[4]), t(R, m, c, tones[5]),
          line(`M42 ${Y(3)}L80 ${Y(62)}H4Z`, on ? "#f2ffff" : nd ? "#55636e" : "#dbe6ec", 1.6, nd ? { "stroke-dasharray": "4 4" } : {}), ...(nd ? [] : [line(`M42 ${Y(3)}V${Y(42)}L4 ${Y(62)}M42 ${Y(42)}L80 ${Y(62)}`, "#fff", 0.6, { opacity: on ? 0.7 : 0.25 })]),
          ...[0, 1, 2].map((i) => path(`M${85 + i * 5} ${18 + i * 6}V${58 + i * 4}l3.4 3.4V${21.4 + i * 6}Z`, on ? u("slat") : u("slatoff"), { opacity: nd ? 0.3 : 1 }))],
        icon: { x: 30, y: up ? 35 : 25, size: 24, ink: on ? "#012224" : "#e3edf2" }, word: { x: 42, y: up ? 75 : 10.5, size: 15, ink: on ? "#8ff5ee" : "#d2dfe5" },
      };
    },
    // Vanduul : griffe de chitine, incandescente et dressée en marche.
    VNCL: (on, nd) => {
      const d = "M8 80C-3 48 10 17 45 2C36 22 37 43 50 62C40 74 24 82 8 80Z";
      return {
        nodes: [...cast(on || nd, d, 2.5, 3), ...(on ? [oval(26, 44, 38, 46, u("halo"))] : []), ...turn(on || nd, [path(d, u(on ? "hot" : "cold")), path("M8 80C-3 48 10 17 45 2C22 20 12 46 18 79Q13 80.5 8 80Z", on ? "#fff2d8" : "#c96a52", { opacity: on ? 0.35 : 0.14 }), ...["M14 66Q28 66 45 57", "M10.5 54Q26 53 40.5 45", "M12 42Q25 40 37.8 33", "M17 30Q27 28 38 22"].map((k) => line(k, on ? "#7a1408" : "#0c0202", 1.7, { opacity: 0.6 })), line(d, on ? "#ffc4a4" : nd ? "#5a2018" : "#a83c28", 1.5, nd ? { "stroke-dasharray": "4 4" } : {}),
          ...[0, 1, 2, 3, 4].map((i) => path(`M${[46, 44, 44.5, 47, 52][i]} ${15 + i * 10.5}l8 -2.6q2 2.4 1 5.2l-8 2.6q-1.6 -2.4 -1 -5.2Z`, on ? u("bone") : nd ? "#2a0d0a" : "#4f1812", { stroke: on ? "#ffe9d0" : "#7a2a1e", "stroke-width": 0.6 }))])],
        icon: { x: 63, y: 9, size: 31, ink: on ? "#fff0e6" : "#c98d7a" }, word: { x: 79, y: 60, size: 17, ink: on ? "#ffb08a" : "#e0a08e" }, halo: [79, 25],
      };
    },
  };

  // Dégradés : v (vertical), h (horizontal), r (rond, attributs en plus possibles).
  const fade = (c, o) => ["r", [[0, c, o], [0.45, c, o * 0.42], [1, c, 0]]];
  const steel = (a, b, c, d) => ["h", [[0, d], [0.16, c], [0.34, a], [0.5, b], [0.74, d], [0.9, c], [1, d]]];
  const DEFS = {
    ANVL: { halo: fade("#7fe6da", 0.55), plate: ["v", [[0, "#3a4643"], [0.12, "#1f2725"], [1, "#0c100f"]]], ring: ["v", [[0, "#f0e9d6"], [0.45, "#8f8877"], [0.55, "#5d584c"], [1, "#b5ad99"]]], well: ["r", [[0, "#2b3331"], [1, "#070a09"]]], steel: steel("#fffef6", "#d8d3c4", "#a7a292", "#4f4c44"), tip: ["r", [[0, "#ffffff"], [0.5, "#d9d5c8"], [1, "#777366", 0]], { cx: 0.38, cy: 0.35 }] },
    AEGS: { halo: fade("#ff2f5b", 0.5), plate: ["v", [[0, "#5d6f79"], [0.1, "#3a474f"], [1, "#1c2429"]]], cap: ["v", [[0, "#4c5a63"], [0.15, "#232b30"], [1, "#0d1113"]]], low: ["v", [[0, "#030405"], [1, "#2b1218"]]], high: ["v", [[0, "#0a0c0e"], [1, "#1a2024"]]] },
    ARGO: { halo: fade("#ff8a3c", 0.5), halo2: fade("#4fe0f4", 0.6), lit: ["v", [[0, "#ffe2bf"], [0.25, "#ff9d55"], [1, "#d0560f"]]], low: ["v", [[0, "#1a0c05"], [1, "#6d3413"]]], high: ["v", [[0, "#20120b"], [1, "#4a2a19"]]], copper: ["v", [[0, "#a8704c"], [0.2, "#855334"], [1, "#402313"]]], cyan: ["r", [[0, "#f0ffff"], [0.45, "#74ecf8"], [1, "#1597ae"]]] },
    CNOU: { halo: fade("#3fe8f0", 0.5), plate: ["v", [[0, "#ffffff"], [0.12, "#dbe1e6"], [0.5, "#aab5bd"], [0.85, "#cdd5da"], [1, "#8c989f"]]], rim: ["v", [[0, "#7a868d"], [1, "#f4f7f9"]]], ball: ["r", [[0, "#ffffff"], [0.4, "#a9b5bc"], [1, "#2d383f"]], { cx: 0.36, cy: 0.3 }], blade: ["v", [[0, "#8fb4d8"], [0.3, "#5a82aa"], [1, "#27435f"]]], post: ["h", [[0, "#8d999f"], [0.35, "#ffffff"], [0.65, "#e3e8eb"], [1, "#7a868d"]]] },
    DRAK: { halo: fade("#ff8a2e", 0.65), plate: ["v", [[0, "#4a3a21"], [0.1, "#2b2012"], [1, "#100a04"]]], washer: ["v", [[0, "#d9c08a"], [0.5, "#6f5a34"], [1, "#a48a58"]]], well: ["r", [[0, "#33260f"], [1, "#080502"]]], brass: steel("#fff0c4", "#c9a964", "#8a6f3e", "#2f230f"), tip: ["r", [[0, "#fff6dc"], [0.5, "#c9a964"], [1, "#6d5530", 0]], { cx: 0.38, cy: 0.35 }], key: ["r", [[0, "#ff9a2e"], [0.6, "#ffb14d"], [1, "#fff0cf"]]], dark: ["v", [[0, "#2e210f"], [1, "#120b04"]]] },
    CRUS: { rim: ["v", [[0, "#8d9aa3"], [0.5, "#46525a"], [1, "#1c2327"]]], well: ["r", [[0, "#3a1415"], [0.7, "#120809"], [1, "#050506"]]], bat: ["v", [[0, "#aab7c0"], [0.2, "#434d54"], [0.55, "#14181b"], [0.85, "#07090a"], [1, "#39434a"]]], steel: ["v", [[0, "#ffffff"], [0.3, "#b4c0c8"], [0.6, "#4a555c"], [1, "#a3b0b8"]]] },
    KRIG: { halo: fade("#fff3c4", 0.4), base: ["v", [[0, "#5b605b"], [0.5, "#1a1d1b"], [1, "#3b3f3c"]]], domeup: ["v", [[0, "#8b918b"], [0.3, "#2c302d"], [1, "#070807"]]], domedown: ["v", [[0, "#0a0b0a"], [0.6, "#1f2220"], [1, "#555b56"]]], face: ["r", [[0, "#1e211f"], [0.75, "#101211"], [1, "#060706"]], { cy: 0.35 }] },
    MRAI: { halo: fade("#ff38c0", 0.5), panel: ["v", [[0, "#5c4252"], [0.12, "#3a2836"], [1, "#1a1220"]]] },
    ORIG: { metal: ["h", [[0, "#dfe8f4"], [0.2, "#ffffff"], [0.45, "#9aabc2"], [0.75, "#d3deed"], [1, "#66748b"]]], tray: ["v", [[0, "#2a2f3e"], [0.5, "#566279"], [1, "#a9b8cd"]]], red: ["v", [[0, "#ff8d98"], [0.3, "#ea2f4d"], [0.75, "#b5172f"], [1, "#7a0b1f"]]], redoff: ["v", [[0, "#b04a5c"], [0.4, "#8e2438"], [1, "#4a0d1a"]]] },
    RSI: { halo: fade("#ffb42e", 0.55), shell: ["v", [[0, "#4a5474"], [0.12, "#28304a"], [1, "#121726"]]], chrome: ["v", [[0, "#ffffff"], [0.3, "#9aa3b3"], [0.5, "#3d4554"], [0.55, "#e9edf5"], [1, "#7c8596"]]], cap: ["v", [[0, "#8e94b0"], [0.12, "#575c78"], [1, "#2b2e40"]]], low: ["v", [[0, "#07080c"], [1, "#2a2e3f"]]], high: ["v", [[0, "#0b0d12"], [1, "#1c202b"]]] },
    BANU: { halo: fade("#ff7a3a", 0.6), glass: ["v", [[0, "#34160f"], [0.5, "#170a07"], [1, "#250f0a"]]], bead: ["r", [[0, "#ffe3c4"], [0.45, "#ff9a5e"], [1, "#c9440f"]], { cx: 0.42, cy: 0.35 }], beadoff: ["r", [[0, "#8f523a"], [1, "#3a1a10"]], { cx: 0.42, cy: 0.35 }] },
    GAMA: { halo: fade("#8f45ff", 0.42), halo2: fade("#6ff0ff", 0.6), glass: ["v", [[0, "#2c2145"], [0.4, "#150f24"], [1, "#0b0813"]]] },
    MISC: { halo: fade("#f0d84a", 0.42), halo2: fade("#2fe0d2", 0.65), plate: ["v", [[0, "#7a6c3e"], [0.12, "#5a4f2b"], [1, "#322d19"]]], ivory: ["h", [[0, "#fffbe6"], [1, "#c9bb82"]]], lit: ["v", [[0, "#ffffff"], [0.25, "#fff3b0"], [1, "#e0b92a"]]], cap: ["v", [[0, "#8a8060"], [0.15, "#5d5640"], [1, "#322d1c"]]], jewel: ["v", [[0, "#dcfffb"], [0.4, "#3ff0e0"], [1, "#12968c"]]] },
    ESPR: { halo: fade("#ff2a18", 0.55), lit: ["v", [[0, "#ff9484"], [0.3, "#ff4a36"], [1, "#d3240f"]]], cap: ["v", [[0, "#3d1512"], [1, "#120506"]]] },
    GRIN: { halo: fade("#ffc04a", 0.5), plate: ["v", [[0, "#6f6d4c"], [0.12, "#4c4a33"], [1, "#2a291a"]]], lit: ["v", [[0, "#fff3c0"], [0.35, "#ffc64f"], [1, "#e28a0e"]]], steel: ["v", [[0, "#aab2be"], [0.15, "#747c89"], [1, "#454c57"]]] },
    TMBL: { halo: fade("#ffcf70", 0.5), plate: ["v", [[0, "#7c7850"], [0.1, "#56533a"], [1, "#2c2b19"]]], brass: ["v", [[0, "#fff6d6"], [0.2, "#f0c872"], [0.55, "#b8842c"], [0.85, "#6a4a16"], [1, "#a07a3a"]]], worn: ["v", [[0, "#b5ab82"], [0.2, "#857a54"], [0.6, "#544c30"], [1, "#2c2816"]]] },
    XNAA: { halo: fade("#2fe0d8", 0.55), slat: ["h", [[0, "#ffffff"], [1, "#4fe0d8"]]], slatoff: ["h", [[0, "#dfe8ee"], [1, "#4d5963"]]] },
    VNCL: { halo: fade("#ff4a20", 0.55), hot: ["r", [[0, "#fff0cc"], [0.3, "#ff9a5a"], [0.7, "#e03c18"], [1, "#7a1408"]], { cx: 0.45, cy: 0.4, r: 0.7 }], cold: ["r", [[0, "#7a3324"], [0.6, "#43140e"], [1, "#1c0605"]], { cx: 0.4, cy: 0.35, r: 0.8 }], bone: ["v", [[0, "#fff6e0"], [1, "#ff9a5a"]]] },
  };

  // Dégradés d'une marque, à poser une fois dans la page.
  function defs(maker) {
    return Object.entries(DEFS[maker] || {}).map(([id, [kind, stops, more]]) => {
      const kids = stops.map(([offset, color, opacity]) => n("stop", { offset, "stop-color": color, ...(opacity === undefined ? {} : { "stop-opacity": +opacity.toFixed(3) }) }));
      if (kind === "r") return n("radialGradient", { id: "bk-" + id, ...more }, kids);
      return n("linearGradient", { id: "bk-" + id, x1: 0, y1: 0, x2: kind === "h" ? 1 : 0, y2: kind === "h" ? 0 : 1 }, kids);
    });
  }

  // Dessin d'un interrupteur : state vaut « on », « off » ou « nd » (absent du vaisseau).
  // Rend { nodes, icon: { x, y, size, ink }, word: { x, y, size, ink } }, ou null sans dessin de marque.
  function art(maker, state) {
    const draw = ART[maker];
    if (!draw) return null;
    const on = state === "on", { nodes, icon, word, halo } = draw(on, state === "nd");
    return { nodes: on && halo ? [...nodes, oval(halo[0], halo[1], 23, 23, u("halo"))] : nodes, icon, word };
  }

  const api = { MAKERS: Object.keys(ART), art, defs };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BasculeCore = api;
})(typeof self !== "undefined" ? self : this);
