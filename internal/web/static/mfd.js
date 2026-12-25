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

// État du vaisseau, comme l'écran du même nom dans le cockpit : jauges sur les côtés (la première
// moitié de « items » à gauche), boucliers en anneau au milieu, avec leur total.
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
  const arc = () => {
    const g = document.createElementNS(NS, "g"), track = document.createElementNS(NS, "path"), level = document.createElementNS(NS, "path");
    track.setAttribute("class", "st-track");
    level.setAttribute("pathLength", "100");
    g.append(track, level);
    return { node: g, track, level };
  };
  const draw = keepRows(svg, arc, (r, f) => {
    const g = WidgetsCore.gauge(f.value, 1, {});
    setAttr(r.track, "d", f.d);
    setAttr(r.level, "d", f.d);
    // Bouts francs : une face à zéro ne laisse aucun point allumé.
    setAttr(r.level, "stroke-dasharray", `${g.pct.toFixed(1)} 200`);
    setAttr(r.level, "class", "st-arc " + g.level);
  });
  const left = side(items.slice(0, half));
  sum.append(svgIcon("vaisseau"), total, el("span", "", "Boucliers"));
  mid.append(svg, sum);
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
      setClass(c.col, "pl-col" + (on ? "" : " off") + (l.text === "?" ? " unknown" : ""));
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

Object.assign(WIDGETS, { mfd: makeMfd, ship_status: makeShipStatus, shield_faces: makeShieldFaces, power_levels: makePowerLevels });
