// DRCTouch : petits outils de page, chargés avant les autres scripts.
// Les textes venant du jeu passent toujours par textContent, jamais innerHTML.
"use strict";

const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

// Écritures seulement si la valeur change : le jeu envoie des dizaines de valeurs par seconde, et
// réécrire le même texte ou la même classe relance quand même les calculs du navigateur.
function setText(node, t) { t = String(t ?? ""); if (node.textContent !== t) node.textContent = t; }
function setAttr(node, k, v) { v = String(v); if (node.getAttribute(k) !== v) node.setAttribute(k, v); }
function setClass(node, cls) { if (node.className !== cls) node.className = cls; }
// Pour le reste (styles, dessins) : f n'est appelée que si sa valeur diffère de la précédente.
function onChange(f) {
  let last;
  return (v) => { if (v !== last) { last = v; f(v); } };
}

// Nombre suivi de son unité en petit, créés une fois. L'unité est cachée quand elle est vide.
function valueText(node) {
  const text = document.createTextNode(""), unit = el("small");
  unit.hidden = true;
  node.append(text, unit);
  return (t, u) => { setText(text, t); setText(unit, u || ""); unit.hidden = !u; };
}

// Liste qui garde ses lignes : create() en fait une ({ node, … }), fill(ligne, élément) la remplit.
function keepRows(parent, create, fill) {
  const rows = [];
  return (items) => {
    while (rows.length < items.length) { const r = create(); rows.push(r); parent.append(r.node); }
    while (rows.length > items.length) rows.pop().node.remove();
    items.forEach((x, i) => fill(rows[i], x));
  };
}
