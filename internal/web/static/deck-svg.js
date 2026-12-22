// DRCTouch : dessin des touches du Deck en SVG (textes, icônes de CIG, arcs), et leur appui.
// Les textes venant du jeu passent par textContent, jamais en HTML brut.
"use strict";

const SVGNS = "http://www.w3.org/2000/svg";

function sv(tag, attrs, parent) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
  if (parent) parent.append(n);
  return n;
}
function svText(parent, x, y, size, cls) {
  return sv("text", { x, y, "font-size": size, "text-anchor": "middle", class: cls || "" }, parent);
}
// Texte qui tient dans la touche : taille réduite pour les mots longs.
function fitText(node, t, base, width) {
  setText(node, t);
  const n = String(t || "").length;
  const size = n * base * 0.62 > width ? Math.max(8, Math.floor(width / (n * 0.62))) : base;
  setAttr(node, "font-size", size);
}
// Icône de CIG (sc-icons/, copie de tools/sc-icons de StarDeck), teintée :
// sa silhouette (canal alpha) masque un carré de la couleur de la classe,
// comme les tuiles de StarDeck (xtask assets.rs, silhouette puis teinte).
// La couleur vient du CSS (.dk-icon-ink), donc des états de la touche.
let deckMaskSeq = 0;
function svIcon(parent, href, x, y, size, cls, height = size, align = "xMidYMid") {
  const g = sv("g", { class: "dk-icon " + (cls || "") }, parent);
  const id = "dk-icon-" + (++deckMaskSeq);
  const box = { x, y, width: size, height };
  const mask = sv("mask", { id, "mask-type": "alpha", maskUnits: "userSpaceOnUse", ...box }, g);
  sv("image", { href, ...box, preserveAspectRatio: align + " meet" }, mask);
  sv("rect", { ...box, mask: `url(#${id})`, class: "dk-icon-ink" }, g);
  return g;
}
const LEVEL_COLOR = { "": "var(--dk-accent)", warning: "var(--warn)", danger: "var(--bad)", critical: "var(--bad)" };

// Arc de cercle de a0 à a1 (degrés, 0 = en haut, sens horaire).
function arcPath(cx, cy, r, a0, a1) {
  const p = (a) => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)];
  if (a1 - a0 >= 359.99) a1 = a0 + 359.99;
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

// ---------- Appuis ----------

// Relie une touche à un bouton DRCTouch (« sdk:<action> ») : même protocole
// que les autres boutons (press, release, confirmation, appui long protégé).
// Les touches de page et de dossier (local) marchent aussi en lecture seule :
// elles ne font que changer de page sur l'appareil.
function bindPress(node, which, navOnly) {
  const ro = !app.hello || app.hello.device.role !== "control";
  if (ro && !navOnly) node.classList.add("ro");
  let end = null; // appui en cours : la fonction qui le termine
  node.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    try { node.setPointerCapture(ev.pointerId); } catch (_) { /* pointeur synthétique */ }
    const r = which();
    if (!r) return;
    if (r.local) { r.local(); node.classList.add("flash-ok"); setTimeout(() => node.classList.remove("flash-ok"), 200); return; }
    if (ro || end) return;
    const def = (app.hello.buttons || {})[r.button];
    if (!def) { toast("Action indisponible : " + r.button.replace(/^sdk:/, "")); return; }
    if (def.protect) node.style.setProperty("--hold", (def.hold_ms || 1500) + "ms");
    end = startPress(node, r.button, def, () => { end = null; });
  });
  onPointerEnd(node, () => { if (end) end(); });
  node.addEventListener("contextmenu", (ev) => ev.preventDefault());
}
