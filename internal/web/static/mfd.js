// DRCTouch : page MFD. Quatre écrans côte à côte, chacun montre l'un des écrans de layout.json
// (« screens ») et en change avec ‹ et ›. Calculs dans mfd-core.js. Ajoute ses cartes à WIDGETS.
"use strict";

const MFD_KEY = "drctouch.mfd";
const mfd = { levels: null }; // niveaux d'énergie estimés, gardés tant que l'application est ouverte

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
  return { node, update(changes) { for (const s of slots) updateWidgets(s.widgets, changes); } };
}

// Jauges verticales côte à côte, pour les niveaux que le jeu mesure (carburants, boost, coque…).
function makeLevels(w) {
  const node = card(w, "levels"), row = el("div", "lv-row");
  node.append(row);
  const cols = (w.items || []).map((x) => {
    const col = el("div", "lv-col"), val = el("strong", "lv-val"), tube = el("div", "lv-tube"), fill = el("i");
    tube.append(fill);
    col.append(val, tube, el("span", "lv-name", x.label));
    row.append(col);
    return { x, col, val, height: onChange((v) => { fill.style.height = v; }) };
  });
  return { node, update() {
    for (const c of cols) {
      const g = readGauge({ max: 1, ...c.x });
      setText(c.val, g.pct === null ? "—" : `${Math.round(g.pct)} %`);
      c.height((g.pct || 0).toFixed(1) + "%");
      setClass(c.col, "lv-col " + g.level);
    }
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

// Énergie : une colonne de segments par système réglable, voyants pour les autres.
function makePowerLevels(w) {
  const node = card(w, "power_levels"), cols = el("div", "pl-cols"), side = el("div", "pl-side"), parts = [];
  const g = w.global || {};
  if (!mfd.levels) mfd.levels = new MfdCore.Levels(w.columns, g.reset);
  const btn = (button, text, more) => {
    const b = button && makeButton({ button, text, cls: "pl-btn", ...more });
    if (b) parts.push(b);
    return b ? b.node : el("span");
  };
  const columns = (w.columns || []).map((c) => {
    const col = el("div", "pl-col"), head = el("div", "pl-head"), tower = el("div", "pl-tower"), text = el("strong", "pl-text");
    const segments = Array.from({ length: MfdCore.SEGMENTS }, () => el("i"));
    head.append(svgIcon(c.icon), el("span", "", c.label));
    tower.append(...segments);
    const steps = el("div", "pl-pair"), ends = el("div", "pl-pair");
    const step = { cls: "pl-btn pl-step" };
    steps.append(btn(c.down, "−", step), btn(c.up, "+", step));
    ends.append(btn(c.min, "MIN"), btn(c.max, "MAX"));
    col.append(head, tower, text, steps, ends, btn(c.toggle, "ON / OFF", { state_path: c.state_path, on: [true] }));
    cols.append(col);
    return { c, col, text, segments };
  });
  const lamps = el("ul", "list");
  const lines = (w.items || []).map((x) => {
    const li = el("li"), dot = el("span", "dot");
    li.append(el("span", "", x.label), dot);
    lamps.append(li);
    return { x, dot };
  });
  side.append(lamps, btn(g.reset, "Répartition égale"));
  cols.append(side);
  node.append(cols, el("p", "pl-note", "≈ : niveau estimé d'après tes appuis ici, le jeu ne le donne pas. MIN ou MAX pour le caler."));
  return { node, update() {
    mfd.levels.board(get(w.path));
    for (const p of parts) p.update();
    for (const { c, col, text, segments } of columns) {
      const on = get(c.state_path) === true, l = mfd.levels.read(c.toggle, on);
      setClass(col, "pl-col" + (on ? "" : " off") + (l.text === "?" ? " unknown" : ""));
      setText(text, l.text);
      segments.forEach((s, i) => s.classList.toggle("lit", i < l.lit));
    }
    for (const { x, dot } of lines) dot.classList.toggle("on", WidgetsCore.lampOn(get(x.path), x));
  } };
}

Object.assign(WIDGETS, { mfd: makeMfd, levels: makeLevels, shield_faces: makeShieldFaces, power_levels: makePowerLevels });
