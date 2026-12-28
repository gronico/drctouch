// DRCTouch : écrans de la page Cockpit (types « shield_map » et « quantum_drive » de layout.json).
// Les calculs sont dans widgets-core.js ; tous les dessins sont faits ici, sans image du jeu.
"use strict";

// Élément SVG avec ses attributs.
function cockpitSvg(tag, attrs) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

// Arc autour du vaisseau, en degrés depuis l'avant. Un tour complet s'arrête juste avant son départ :
// un arc SVG dont les deux bouts se touchent n'est pas dessiné.
function cockpitArc(from, to) {
  const at = (deg) => { const a = (deg * Math.PI) / 180; return `${(100 + 88 * Math.sin(a)).toFixed(2)} ${(100 - 88 * Math.cos(a)).toFixed(2)}`; };
  const end = Math.min(to, from + 359.9);
  return `M${at(from)}A88 88 0 ${end - from > 180 ? 1 : 0} 1 ${at(end)}`;
}

const COCKPIT_HULL = "M100 42L110 72L114 98L150 124V134L114 128L110 144L122 153V159H78V153L90 144L86 128L50 134V124L86 98L90 72Z";
const COCKPIT_PCT_AT = { front: [100, 34], back: [100, 178], left: [40, 105], right: [160, 105] };

// Boucliers : un arc par face autour du vaisseau vu de dessus, avec son pourcentage.
function makeShieldMap(w) {
  const c = valueCard(w, "shield_map");
  const svg = cockpitSvg("svg", { viewBox: "0 0 200 200", class: "ck-map", "aria-hidden": "true" }), ring = cockpitSvg("g", {});
  svg.append(cockpitSvg("path", { d: COCKPIT_HULL, class: "ck-hull" }), ring);
  c.node.append(svg);
  let arcs = [];
  // Le nombre de faces ne change qu'avec le vaisseau.
  const build = onChange((key) => {
    const faces = key ? WidgetsCore.shieldFaces(new Array(Number(key)).fill(0)) : [];
    arcs = faces.map((f) => {
      const d = cockpitArc(f.from, f.to), [x, y] = COCKPIT_PCT_AT[f.at];
      return { track: cockpitSvg("path", { d, class: "ck-track" }), arc: cockpitSvg("path", { d, pathLength: 100, class: "ck-arc" }), text: cockpitSvg("text", { x, y }) };
    });
    ring.replaceChildren(...arcs.flatMap((a) => [a.track, a.arc, a.text]));
  });
  return { node: c.node, update() {
    const faces = WidgetsCore.shieldFaces(get(w.path));
    c.set(faces.length ? `${Math.round((get(w.level) || 0) * 100)} %` : app.state.has("vehicle") ? "Pas de bouclier" : "—");
    build(faces.length);
    faces.forEach((f, i) => {
      const a = arcs[i], pct = Math.round(f.pct);
      setAttr(a.arc, "class", ("ck-arc " + f.level).trim());
      setAttr(a.arc, "stroke-dasharray", `${pct} 100`);
      setAttr(a.arc, "stroke-dashoffset", (pct - 100) / 2); // rempli depuis le milieu de la face
      setAttr(a.text, "class", f.level);
      setText(a.text, `${pct} %`);
    });
  } };
}

// Voyage quantique : état, destination, préparation et calibrage, puis temps et distance restants.
function makeQuantumDrive(w) {
  const c = valueCard(w, "quantum_drive");
  const line = (name) => {
    const row = el("div", "grp-row"), val = el("span", "grp-val");
    row.append(el("span", "grp-name", name), val);
    return { row, val };
  };
  const step = (name) => {
    const box = el("div", "ck-step"), l = line(name), bar = el("div", "bar"), fill = el("i");
    const width = onChange((v) => { fill.style.width = v; });
    bar.append(fill); box.append(l.row, bar); c.node.append(box);
    return (pct) => { setText(l.val, pct === null ? "—" : `${pct} %`); width((pct || 0) + "%"); };
  };
  const spool = step("Préparation"), calibration = step("Calibrage");
  const rows = el("div", "grp"), destination = line("Destination"), eta = line("Arrivée dans"), left = line("Distance");
  rows.append(destination.row, eta.row, left.row);
  c.node.append(rows);
  return { node: c.node, update() {
    const q = WidgetsCore.quantumDrive((k) => get(`${w.path}.${k}`));
    c.set(q.text);
    setClass(c.val, `val text ${q.level}`.trim());
    spool(q.spool); calibration(q.calibration);
    setText(destination.val, q.destination); setText(eta.val, q.eta); setText(left.val, q.distance);
  } };
}
