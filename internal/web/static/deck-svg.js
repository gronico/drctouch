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
  const f = DeckCore.fitText(t, base, width);
  setText(node, f.text);
  setAttr(node, "font-size", f.size);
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
// Couleur d'un niveau : blanc cassé, sauf quand un seuil est franchi.
const LEVEL_COLOR = { "": "var(--gauge)", warning: "var(--warn)", danger: "var(--bad)", critical: "var(--bad)" };

// Panneau ⚠ d'une action dangereuse, dessiné : le caractère deviendrait un émoji sur iPad.
function svSign(parent, x, y, size) {
  return sv("path", { d: "M12 2.5L23 21.5H1zM11 9v6.5h2V9zm0 8v2h2v-2z", "fill-rule": "evenodd", transform: `translate(${x} ${y}) scale(${size / 24})`, class: "dk-sign" }, parent);
}

// Niveau en bas d'une touche : une barre, ou parts segments. Rend draw(r, couleur) ; r nul (pas
// d'échelle) le cache.
function svLevel(parent, parts, box) {
  const { x, y, w, h, up } = { x: 7, y: 57, w: 58, h: 8, up: false, ...box };
  const g = sv("g", { opacity: 0 }, parent);
  if (parts === 1) {
    sv("rect", { x, y, width: w, height: h, rx: 2, class: "dk-bar-bg" }, g);
    const bar = sv("rect", { x, y, width: 0, height: h, rx: 2 }, g);
    return (r, color) => { setAttr(g, "opacity", r === null ? 0 : 1); setAttr(bar, "width", (w * (r || 0)).toFixed(1)); setAttr(bar, "fill", color); };
  }
  const step = (up ? h : w) / parts, segs = [];
  for (let i = 0; i < parts; i++) segs.push(sv("rect", up ? { x, y: y + h - (i + 1) * step + 0.5, width: w, height: step - 1.5, rx: 1 } : { x: x + i * step + 0.5, y, width: step - 1.5, height: h, rx: 1 }, g));
  return (r, color) => {
    setAttr(g, "opacity", r === null ? 0 : 1);
    segs.forEach((p, i) => { const lit = r !== null && (i + 0.5) / parts <= r; setAttr(p, "fill", lit ? color : "var(--raised-hi)"); });
  };
}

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
// Les touches de page et de dossier (local) ne font que changer de page sur l'appareil.
// long : automatisme du PC allumé ou éteint par un appui long (bindLong, buttons.js), ou, comme which, une
// fonction qui donne le bouton à presser. which null : l'appui court ne fait rien.
function bindPress(node, which, long) {
  let end = null; // appui en cours : la fonction qui le termine
  const press = (r) => {
    const def = (app.hello.buttons || {})[r.button];
    if (!def) { toast("Action indisponible : " + r.button.replace(/^sdk:/, "")); return null; }
    if (def.protect) node.style.setProperty("--hold", (def.hold_ms || 1500) + "ms");
    return startPress(node, r.button, def, () => { end = null; });
  };
  node.addEventListener("contextmenu", (ev) => ev.preventDefault());
  if (long) {
    const tap = (w) => () => { const r = w && w(), stop = r && press(r); if (stop) stop(); };
    bindLong(node, typeof long === "function" ? tap(long) : long, tap(which));
    return;
  }
  node.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    try { node.setPointerCapture(ev.pointerId); } catch (_) { /* pointeur synthétique */ }
    const r = which();
    if (!r) return;
    if (r.local) { r.local(); node.classList.add("flash-ok"); setTimeout(() => node.classList.remove("flash-ok"), 200); return; }
    if (end) return;
    end = press(r);
  });
  onPointerEnd(node, () => { if (end) end(); });
}
