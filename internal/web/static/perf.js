// DRCTouch : carte « Performances et serveur », sous les touches de DIVERS (DECK_CARDS, deck.js). Calculs, seuils et textes dans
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
