// DRCTouch : cartes « Performances et serveur » et « Courbes », sous les touches de DIVERS (DECK_CARDS, deck.js). Calculs, seuils et textes dans
// perf-core.js. Ajoute sa carte à WIDGETS. path : les mesures du jeu ; clock_path : l'heure du serveur.
"use strict";

WIDGETS.perf = (w) => {
  const node = card(w, "perf"), hint = el("p", "perf-hint"), grid = el("div", "perf");
  hint.hidden = true;
  node.append(hint, grid);
  const has = (group) => app.state.has(group ? `${w.path}.${group}` : w.path);
  const groups = () => PerfCore.groups({ read: (k) => get(`${w.path}.${k}`), has, clock: get(w.clock_path), memory: app.memory });
  const draw = groups().map((g) => {
    const box = el("div", "grp");
    box.append(el("div", "grp-title", g.title));
    grid.append(box);
    return g.rows.map(([name]) => {
      const row = el("div", "grp-row"), val = el("span", "grp-val"), set = valueText(val);
      row.append(el("span", "grp-name", name), val); box.append(row);
      return (m) => { set(m.text, m.unit); setClass(row, "grp-row " + m.level); setClass(val, "grp-val" + (m.text.length > 14 ? " long" : "")); };
    });
  });
  return { node, update() {
    const text = PerfCore.hint(has, !!app.link && app.link.state === "connected" && app.state.has("header"));
    setText(hint, text); hint.hidden = !text;
    groups().forEach((g, i) => g.rows.forEach(([, m], j) => draw[i][j](m)));
  } };
};

// Carte « Courbes » (DECK_CARDS, deck.js) : quatre courbes sur deux lignes, d'après les points gardés par le PC (app.perf).
// Le dessin s'étire avec la carte ; les nombres sont du texte à part, pour ne pas se déformer.
function makePerfCurves() {
  const node = card({ label: "Courbes, 10 dernières minutes", w: 4 }, "courbes"), grid = el("div", "curves");
  node.append(grid);
  const svgNode = (tag, attrs, parent) => { const n = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in attrs) n.setAttribute(k, attrs[k]); parent.append(n); return n; };
  const draw = PerfCore.CURVES.map((c) => {
    const box = el("div", "curve"), head = el("div", "curve-head"), val = el("span", "curve-val"), set = valueText(val), plot = el("div", "curve-plot"), axis = el("div", "curve-axis");
    head.append(el("span", "curve-name", c.title), val);
    const svg = svgNode("svg", { preserveAspectRatio: "none", "aria-hidden": "true" }, plot);
    const lines = {};
    for (const level of ["", "ok", "warn", "bad"]) lines[level] = svgNode("path", { class: "curve-line " + level, d: "" }, svg);
    const marks = keepRows(plot, () => { const n = el("div", "curve-mark"), text = el("span"); n.append(text); return { node: n, text }; }, (row, m) => {
      setClass(row.node, "curve-mark " + m.level); setText(row.text, m.text);
      if (row.at !== m.at) { row.at = m.at; row.node.style.bottom = m.at * 100 + "%"; }
    });
    for (const t of ["−10 min", "−5 min", "maintenant"]) axis.append(el("span", "", t));
    box.append(head, plot, axis); grid.append(box);
    return { set, val, svg, lines, marks };
  });
  let drawn; // points déjà dessinés : les valeurs du jeu arrivent bien plus souvent
  return { node, needs: [], update() {
    if (drawn === app.perf) return;
    drawn = app.perf;
    draw.forEach((d, i) => {
      const c = PerfCore.curve(i, app.perf);
      d.set(c.now.text, c.now.unit); setClass(d.val, "curve-val " + c.now.level);
      setAttr(d.svg, "viewBox", `0 0 ${(app.perf ? app.perf.kept : 2) - 1} 100`);
      d.marks(c.marks);
      for (const level in d.lines) setAttr(d.lines[level], "d", c.paths[level]);
    });
  } };
}
