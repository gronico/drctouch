// DRCTouch : page MFD. Quatre écrans côte à côte, chacun montre l'un des écrans de layout.json
// (« screens ») et en change avec ‹ et ›. Calculs dans mfd-core.js. Ajoute ses cartes à WIDGETS.
"use strict";

const MFD_KEY = "drctouch.mfd";
const mfd = { levels: null }; // niveaux d'énergie estimés, gardés tant que l'application est ouverte
const MISSILE_KEEP_MS = 3000; // après la fin de l'alerte : un doigt déjà parti ne touche pas le bouton d'en dessous

// Appelée par onResult (buttons.js) pour chaque appui que le jeu a reçu.
function mfdPressed(button) {
  if (mfd.levels && mfd.levels.press(button)) render();
}

function makeMfd(w) {
  const node = el("div", "mfds span4"), screens = w.screens || [], ids = screens.map((s) => s.id);
  node.dataset.type = "mfd";
  let places = MfdCore.places(localStorage.getItem(MFD_KEY), w.slots, ids);

  const slots = places.map((_, i) => {
    const box = el("section", "mfd"), body = el("div", "mfd-body"), foot = el("div", "mfd-foot"), name = el("strong", "mfd-name");
    const arrow = (text, label, dir) => {
      const b = el("button", "btn mfd-step", text);
      b.setAttribute("aria-label", label);
      b.addEventListener("click", () => {
        held.endAll(); // un bouton retiré sous un autre doigt ne verrait jamais le relâchement
        places = MfdCore.step(places, i, dir, ids);
        localStorage.setItem(MFD_KEY, JSON.stringify(places));
        fill();
        render();
      });
      return b;
    };
    foot.append(arrow("‹", "Écran précédent", -1), name, arrow("›", "Écran suivant", 1));
    box.append(body, foot);
    node.append(box);
    return { id: null, box, body, name, widgets: [] };
  });

  // Refait seulement les places dont l'écran a changé.
  function fill() {
    slots.forEach((slot, i) => {
      if (slot.id === places[i]) return;
      const screen = screens.find((s) => s.id === places[i]);
      slot.id = screen.id;
      slot.box.dataset.screen = screen.id;
      setText(slot.name, screen.title);
      slot.widgets = (screen.widgets || []).map((x) => makeWidget(x)).filter(Boolean);
      slot.body.replaceChildren(...slot.widgets.map((x) => x.node));
    });
  }
  fill();
  const missile = w.missile && slots.length ? makeMissile(w.missile) : null;
  if (missile) slots[0].box.append(missile.node);
  return { node, update(changes) {
    for (const s of slots) updateWidgets(s.widgets, changes);
    if (missile) missile.update();
  } };
}

// Missile en approche : les contre-mesures recouvrent la première place, puis elle revient telle quelle.
// « Fermer » la rend tout de suite, jusqu'au prochain missile.
function makeMissile(w) {
  const node = el("section", "mfd-missile"), body = el("div", "mfd-body"), close = el("button", "btn", "Fermer");
  const kids = (w.widgets || []).map((x) => makeWidget(x)).filter(Boolean);
  let closed = false, timer = null;
  const show = (on) => {
    if (node.hidden === !on) return;
    held.endAll(); // le bouton tenu passe dessous ou disparaît : son relâchement se perdrait
    node.hidden = !on;
  };
  const stop = () => { clearTimeout(timer); timer = null; };
  close.addEventListener("click", () => { closed = true; stop(); show(false); });
  node.hidden = true;
  body.append(...kids.map((x) => x.node));
  node.append(el("strong", "mfd-missile-title", "Missile en approche"), body, close);
  return { node, update() {
    if (MfdCore.missile(get(w.path))) { stop(); if (!closed) show(true); }
    else { closed = false; if (!node.hidden && !timer) timer = setTimeout(() => { timer = null; show(false); }, MISSILE_KEEP_MS); }
    updateWidgets(kids);
  } };
}

// Instruments de vol : vitesse verticale au milieu, cap en ruban dessous, mesures (« items ») de chaque
// côté, états (« strip ») en bas. Pas d'horizon : le jeu ne donne ni l'assiette ni l'inclinaison.
function makeFlight(w) {
  const node = card(w, "flight"), box = el("div", "fl-box"), items = w.items || [], half = Math.ceil(items.length / 2);
  const cell = (parent, x) => {
    const c = el("div", "fl-cell"), val = el("strong");
    c.append(el("span", "", x.label), val);
    parent.append(c);
    return { x, c, set: valueText(val) };
  };
  const side = (list) => { const col = el("div", "fl-side"); box.append(col); return list.map((x) => cell(col, x)); };
  const scale = el("div", "fl-climb"), bar = el("i", "fl-bar"), climb = onChange((v) => { bar.style.top = v; });
  for (const t of MfdCore.CLIMB_TICKS) {
    const tick = el("span", t ? "" : "zero", String(Math.abs(t)));
    tick.style.top = MfdCore.climb(t).toFixed(1) + "%";
    scale.append(tick);
  }
  scale.append(bar);
  const left = side(items.slice(0, half));
  box.append(scale);
  const cells = [...left, ...side(items.slice(half))];

  const tape = el("div", "fl-tape"), marks = el("div", "fl-marks"), heading = el("strong");
  const mark = () => { const n = el("span"); return { node: n, x: onChange((v) => { n.style.left = v; }) }; };
  const draw = keepRows(marks, mark, (r, m) => { r.x(m.x.toFixed(1) + "%"); setText(r.node, m.label); setClass(r.node, m.label ? "named" : ""); });
  tape.append(marks, heading);
  const strip = el("div", "fl-strip"), states = (w.strip || []).map((x) => cell(strip, x));
  node.append(box, tape, strip);

  return { node, update() {
    const aboard = app.state.hasUnder(w.path), v = aboard ? get(w.path + ".vertical_speed_indicator") || 0 : 0, h = get(w.path + ".heading") || 0;
    for (const c of cells) {
      const m = aboard ? WidgetsCore.measure(get(c.x.path), c.x) : { text: "—", unit: "", level: "" };
      c.set(m.text, m.unit);
      setClass(c.c, "fl-cell " + m.level);
    }
    climb(MfdCore.climb(v).toFixed(1) + "%");
    setClass(node, "w" + (w.w > 1 ? " span" + w.w : "") + (aboard ? "" : " off"));
    draw(aboard ? MfdCore.compass(h) : []);
    setText(heading, aboard ? `${String(Math.round(h) % 360).padStart(3, "0")}°` : "—");
    for (const s of states) s.set(WidgetsCore.enumText(get(s.x.path)));
  } };
}

// État du vaisseau, comme l'écran du même nom dans le cockpit : jauges sur les côtés (la première
// moitié de « items » à gauche), boucliers en anneau au milieu, avec leur total, autour du modèle 3D de la
// page Vaisseau (« ship ») ; l'icône d'un vaisseau tant qu'il n'est pas là.
function makeShipStatus(w) {
  const node = card(w, "ship_status"), box = el("div", "st-box"), items = w.items || [], half = Math.ceil(items.length / 2);
  const side = (list) => {
    const col = el("div", "st-side");
    box.append(col);
    return list.map((x) => {
      const cell = el("div", "st-level"), val = el("strong"), tube = el("div", "st-tube"), fill = el("i");
      tube.append(fill);
      cell.append(val, tube, el("span", "", x.label));
      col.append(cell);
      return { x, cell, val, height: onChange((v) => { fill.style.height = v; }) };
    });
  };
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), mid = el("div", "st-ring"), sum = el("div", "st-sum"), total = el("strong");
  svg.setAttribute("viewBox", "0 0 100 100");
  // Le modèle tourne : c'est ce mot qui dit où est l'avant de l'anneau.
  const front = document.createElementNS(NS, "text");
  front.setAttribute("x", "50");
  front.setAttribute("y", "15");
  front.textContent = "AVANT";
  const arcsBox = document.createElementNS(NS, "g"), ship = w.ship ? makeShip(w.ship) : null, model = el("div", "st-ship");
  svg.append(arcsBox, front);
  model.append(svgIcon("vaisseau"));
  if (ship) model.append(ship.node);
  const arc = () => {
    const g = document.createElementNS(NS, "g"), track = document.createElementNS(NS, "path"), level = document.createElementNS(NS, "path");
    track.setAttribute("class", "st-track");
    level.setAttribute("pathLength", "100");
    g.append(track, level);
    return { node: g, track, level };
  };
  const draw = keepRows(arcsBox, arc, (r, f) => {
    const g = WidgetsCore.gauge(f.value, 1, {});
    setAttr(r.track, "d", f.d);
    setAttr(r.level, "d", f.d);
    // Bouts francs : une face à zéro ne laisse aucun point allumé.
    setAttr(r.level, "stroke-dasharray", `${g.pct.toFixed(1)} 200`);
    setAttr(r.level, "class", "st-arc " + g.level);
  });
  const left = side(items.slice(0, half));
  sum.append(el("span", "", "Boucliers"), total);
  mid.append(svg, model, sum);
  box.append(mid);
  const levels = [...left, ...side(items.slice(half))];
  node.append(box);
  return { node, update() {
    for (const c of levels) {
      const g = readGauge({ max: 1, ...c.x });
      setText(c.val, g.pct === null ? "—" : `${Math.round(g.pct)} %`);
      c.height((g.pct || 0).toFixed(1) + "%");
      setClass(c.cell, "st-level " + g.level);
    }
    const arcs = MfdCore.ring(get(w.path));
    draw(arcs);
    setAttr(front, "visibility", arcs.length > 1 ? "visible" : "hidden");
    if (ship) ship.update();
    setText(total, arcs.length ? `${Math.round((get(w.level) || 0) * 100)} %` : "—");
  } };
}

// Boucliers face par face, chacune à sa place autour du vaisseau ; le niveau global au centre.
function makeShieldFaces(w) {
  const node = card(w, "shield_faces"), ring = el("div", "sf-ring"), total = el("strong", "sf-total"), box = el("div", "sf-faces");
  ring.append(box, total);
  node.append(ring);
  const face = () => {
    const f = el("div"), val = el("strong"), name = el("span"), bar = el("div", "bar"), fill = el("i");
    bar.append(fill);
    f.append(name, val, bar);
    return { node: f, val, name, bar, width: onChange((v) => { fill.style.width = v; }) };
  };
  const draw = keepRows(box, face, (r, f) => {
    const g = WidgetsCore.gauge(f.value, 1, {});
    setClass(r.node, "sf-face " + f.side);
    setText(r.name, f.label);
    setText(r.val, `${Math.round(g.pct)} %`);
    setClass(r.bar, "bar" + (g.level === "bad" ? " low" : g.level === "warn" ? " mid" : ""));
    r.width(g.pct.toFixed(1) + "%");
  });
  return { node, update() {
    const faces = MfdCore.faces(get(w.path));
    draw(faces);
    // Une seule face : la même valeur que le total.
    setText(total, faces.length > 1 ? `${Math.round((get(w.level) || 0) * 100)} %` : faces.length ? "" : "Aucun bouclier");
  } };
}

// Voyage quantique : état du moteur, préparation et calibrage en barres, puis destination, temps et
// distance restants.
function makeQuantumDrive(w) {
  const c = valueCard(w, "quantum_drive");
  const line = (parent, name) => {
    const row = el("div", "grp-row"), val = el("span", "grp-val");
    row.append(el("span", "grp-name", name), val);
    parent.append(row);
    return val;
  };
  const step = (name) => {
    const box = el("div", "qd-step"), val = line(box, name), bar = el("div", "bar"), fill = el("i");
    const width = onChange((v) => { fill.style.width = v; });
    bar.append(fill); box.append(bar); c.node.append(box);
    return (pct) => { setText(val, pct === null ? "—" : `${pct} %`); width((pct || 0) + "%"); };
  };
  const spool = step("Préparation"), calibration = step("Calibrage"), rows = el("div", "grp");
  const destination = line(rows, "Destination"), eta = line(rows, "Arrivée dans"), left = line(rows, "Distance");
  c.node.append(rows);
  return { node: c.node, update() {
    const q = WidgetsCore.quantumDrive((k) => get(`${w.path}.${k}`));
    c.set(q.text);
    setClass(c.val, `val text ${q.level}`.trim());
    spool(q.spool); calibration(q.calibration);
    setText(destination, q.destination); setText(eta, q.eta); setText(left, q.distance);
  } };
}

// Énergie, comme l'écran du cockpit : une colonne de segments par système. Celles que DRCTouch règle ont
// − + MIN MAX, et un toucher sur les segments coupe ou rallume le système ; les autres (« items ») n'ont
// qu'un segment, allumé ou non.
function makePowerLevels(w) {
  const node = card(w, "power_levels"), cols = el("div", "pl-cols"), parts = [];
  const g = w.global || {};
  if (!mfd.levels) mfd.levels = new MfdCore.Levels(w.columns, g.reset);
  const btn = (button, text, more) => {
    const b = button && makeButton({ button, text, cls: "pl-btn", ...more });
    if (b) parts.push(b);
    return b ? b.node : el("span");
  };
  const column = (x, tower, n) => {
    const col = el("div", "pl-col"), name = el("div", "pl-name"), text = el("strong", "pl-text");
    const segments = Array.from({ length: n }, () => el("i"));
    tower.classList.add("pl-tower");
    tower.append(...segments);
    name.append(svgIcon(x.icon), el("span", "", x.label));
    col.append(tower, name, text);
    return { x, col, text, segments };
  };
  const columns = (w.columns || []).map((c) => {
    const out = column(c, btn(c.toggle, "", { state_path: c.state_path, on: [true] }), MfdCore.SEGMENTS);
    const pair = (...nodes) => { const p = el("div", "pl-pair"); p.append(...nodes); out.col.append(p); };
    pair(btn(c.down, "−", { cls: "pl-btn pl-step" }), btn(c.up, "+", { cls: "pl-btn pl-step" }));
    pair(btn(c.min, "MIN"), btn(c.max, "MAX"));
    cols.append(out.col);
    return out;
  });
  const rest = el("div", "pl-rest"), others = el("div", "pl-others"), plant = el("div", "pl-plant"), state = el("strong");
  const lamps = (w.items || []).map((x) => {
    const out = column(x, el("div"), 1);
    others.append(out.col);
    return out;
  });
  plant.append(el("span", "", "Centrale"), state);
  rest.append(others, plant, btn(g.reset, "Répartition égale"));
  cols.append(rest);
  node.append(cols, el("p", "pl-note", "≈ estimé d'après tes appuis ici : le jeu ne le donne pas. MIN ou MAX pour caler."));
  return { node, update() {
    mfd.levels.board(get(w.path));
    for (const p of parts) p.update();
    for (const c of columns) {
      const on = get(c.x.state_path) === true, l = mfd.levels.read(c.x.toggle, on);
      setClass(c.col, "pl-col" + (on ? "" : " off") + (l.unknown ? " unknown" : ""));
      setText(c.text, l.text);
      c.segments.forEach((s, i) => s.classList.toggle("lit", i < l.lit));
    }
    for (const c of lamps) {
      const on = WidgetsCore.lampOn(get(c.x.path), c.x);
      setClass(c.col, "pl-col" + (on ? "" : " off"));
      setText(c.text, on ? "Actif" : "Coupé");
      c.segments[0].classList.toggle("lit", on);
    }
    const on = get(g.state_path) === true;
    setText(state, on ? "En ligne" : "Coupée");
    setClass(plant, "pl-plant" + (on ? " on" : ""));
  } };
}

Object.assign(WIDGETS, { mfd: makeMfd, ship_status: makeShipStatus, shield_faces: makeShieldFaces, power_levels: makePowerLevels, flight: makeFlight, quantum_drive: makeQuantumDrive });
