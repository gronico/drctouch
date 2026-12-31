// DRCTouch : panneaux masqués par page, sans DOM (testé sous Node : tests/panneaux). panels.js dessine.
"use strict";

(function (root) {
  // Nom stable d'un panneau, d'après ses cartes de layout.json : il survit à un changement d'ordre.
  function key(widgets) {
    const name = (w) => w.button || w.path || w.label || (w.widgets || []).map(name).join("+");
    const first = widgets[0];
    return widgets.length > 1 ? "cmds:" + name(widgets.find((w) => w.button) || first) : first.type + ":" + (first.label || name(first));
  }
  // Nom affiché : le titre, sinon ceux des cartes empilées, sinon « Commandes ». buttons : libellés des boutons.
  function label(widgets, buttons) {
    const first = widgets[0];
    if (first.label) return first.label;
    if (first.widgets) return first.widgets.map((w) => w.label).filter(Boolean).join(", ") || "Panneau";
    if (widgets.length === 1 && first.button) return ((buttons || {})[first.button] || {}).label || first.button;
    return "Commandes";
  }

  // Réglage gardé : { page: [clés masquées] }. Illisible : rien n'est masqué.
  function parse(text) {
    try {
      const out = {}, saved = JSON.parse(text || "{}");
      for (const [page, keys] of Object.entries(saved)) if (Array.isArray(keys)) out[page] = keys.filter((k) => typeof k === "string");
      return out;
    } catch (_) { return {}; }
  }
  function toggle(hidden, page, k) {
    const keys = hidden[page] || [];
    return { ...hidden, [page]: keys.includes(k) ? keys.filter((x) => x !== k) : [...keys, k] };
  }

  // Largeurs (en colonnes) agrandies pour remplir chaque ligne de cols colonnes. La grille pose les
  // panneaux dans l'ordre et passe à la ligne quand le suivant ne tient pas ; le reste de la ligne est
  // réparti, une colonne chacun, en commençant par le premier.
  function grow(spans, cols) {
    const out = [];
    let row = [];
    const flush = () => {
      const used = row.reduce((a, b) => a + b, 0);
      for (let left = cols - used, i = 0; row.length && left > 0; left--, i++) row[i % row.length]++;
      out.push(...row);
      row = [];
    };
    for (const s of spans) {
      const span = Math.max(1, Math.min(cols, s));
      if (row.reduce((a, b) => a + b, 0) + span > cols) flush();
      row.push(span);
    }
    flush();
    return out;
  }

  const api = { key, label, parse, toggle, grow };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PanelsCore = api;
})(typeof window !== "undefined" ? window : globalThis);
