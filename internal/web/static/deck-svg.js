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
// Texte qui tient dans la touche : taille réduite pour les mots longs. Un habillage a sa police, donc ses largeurs, et ses
// dessins autour des noms et des valeurs (SkinCore.LOOKS, themes.css) : node.fit garde de quoi les refaire à un changement de thème.
function fitText(node, t, base, width) {
  node.fit = [t, base, width];
  drawText(node, deckLook());
}
const deckLook = () => (typeof theme !== "undefined" && typeof SkinCore !== "undefined" && SkinCore.LOOKS && SkinCore.LOOKS[theme.shown]) || null;
// node.room : sa place selon l'habillage ; node.like : un texte plus long dont il prend la taille ; node.place : le pose, une fois sa taille connue.
function drawText(node, look) {
  const [t, base, wide] = node.fit, width = node.room ? node.room(look) : wide, cls = String(node.getAttribute("class") || "");
  const label = cls.includes("dk-label"), half = !!(node.parentNode && node.parentNode.dataset && String(node.parentNode.getAttribute("class")).includes("dk-half"));
  const room = !look || node.wide ? width : width >= 66 && !label ? 63 : label && !half && look.label ? Math.min(width, look.label) : cls.includes("dk-name") && look.name ? Math.min(width, look.name) : cls.includes("dk-other") && look.long ? Math.min(width, look.long) : width;
  const lead = look && look.zeros && node.field ? SkinCore.leadingZeros(node.field, String(t)) : "", quote = look && look.quote && node.quote && t !== DeckCore.NO_DATA;
  const fit = (s) => DeckCore.fitText(s, base, room, look && { scale: half ? Math.min(1, look.scale) : look.scale, em: (s) => textEm(s, look) }, node.min);
  const f = fit(quote ? "›" + t + "‹" : lead + (t ?? ""));
  if (node.like) f.size = Math.min(f.size, fit(node.like).size);
  if (lead && f.text.startsWith(lead)) {
    if (node.textContent !== f.text || !node.lead) { const z = sv("tspan", { class: "dk-zeros" }); z.textContent = lead; node.replaceChildren(z, f.text.slice(lead.length)); }
  } else if (node.lead) node.replaceChildren(f.text); else setText(node, f.text);
  node.lead = lead;
  setAttr(node, "font-size", f.size);
  if (node.place) node.place(look, f.size);
  if (look || node.dress) dressText(node, look, f, { label, half, value: cls.includes("dk-value"), room });
}
// Largeur d'un texte, police 1, chaque chiffre compté large comme un 0 : la taille ne change pas à chaque valeur. Mesurée une fois la police chargée ; avant, une moyenne.
const textWidths = new Map();
let textRuler;
function textEm(text, look) {
  const spacing = [...text].length * look.ls, face = `"DRC ${look.font}"`;
  if (textRuler === undefined) { const c = document.createElement("canvas"); textRuler = (c.getContext && c.getContext("2d")) || null; }
  if (!textRuler || !document.fonts || !document.fonts.check(`600 20px ${face}`)) return [...text].length * look.char + spacing;
  const key = look.font + "|" + text;
  if (!textWidths.has(key)) {
    if (textWidths.size > 3000) textWidths.clear();
    textRuler.font = `600 100px ${face}, "Bahnschrift", sans-serif`;
    textWidths.set(key, textRuler.measureText(text.replace(/\d/g, "0")).width / 100);
  }
  return textWidths.get(key) + spacing;
}
// Dessins d'un habillage : derrière un nom, languette, bande, plaque ou trait (tag) ; derrière une valeur, sa plaque.
function dressText(node, look, f, { label, half, value, room }) {
  if (!node.dress) {
    if ((!label && !value) || !node.parentNode) return;
    const back = sv("path", { class: value ? "dk-plate" : "dk-tag" }), top = label ? sv("path", { class: "dk-tag-top" }) : null;
    node.parentNode.insertBefore(back, node); if (top) node.parentNode.insertBefore(top, node);
    node.dress = { back, top, x: node.getAttribute("x"), anchor: node.getAttribute("text-anchor") };
  }
  const { back, top } = node.dress, y = Number(node.getAttribute("y")), w = look ? textEm(f.text, look) * f.size : 0;
  if (label && !half) { // la languette aligne son nom à gauche
    const tab = look && look.tag === "tab";
    setAttr(node, "x", tab ? 5 : node.dress.x); setAttr(node, "text-anchor", tab ? "start" : node.dress.anchor);
  }
  const x = Number(node.getAttribute("x")), anchor = node.getAttribute("text-anchor"), left = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
  const box = (l, t, r, b) => `M${l.toFixed(1)} ${t.toFixed(1)}H${r.toFixed(1)}V${b.toFixed(1)}H${l.toFixed(1)}Z`;
  let d = "", line = "";
  if (look && value) {
    const wide = look.plate && anchor === "middle" ? room / 2 - 1 : 0;
    if (f.text) d = wide ? box(x - wide, y - f.size * 0.86, x + wide, y + f.size * 0.16) : box(left - 2, y - f.size * 0.86, left + w + 2, y + f.size * 0.16);
  } else if (look && f.text) {
    const kind = half ? look.half : look.tag, c = Number(node.dress.x), R = c === 36 ? 72 : 2 * c - 4;
    if (kind === "tab") d = `M0 0H${R - 8}L${R} 8V18H0Z`;
    else if (kind === "line") d = box(c - R * 0.43, 17.2, c + R * 0.43, 18.3);
    else if (kind === "band") { d = box(0, 3.5, R, 18); line = `M0 3.5H${R}`; }
    else if (kind === "box") d = box(left - 3, y - f.size * 0.98, left + w + 3, y + f.size * 0.3);
    else if (kind === "bar") d = box(left - 4.5, y - f.size * 0.9, left - 2.8, y + f.size * 0.15);
    else if (kind === "dot") d = box(left - 7, y - f.size * 0.62, left - 2.4, y - f.size * 0.62 + 4.6);
  }
  setAttr(back, "d", d); if (top) setAttr(top, "d", line);
}
// Logo de la marque en haut de PILOTE (themes.css) et, dans quatre cases, son nom dessous, réduit pour y tenir (--em : sa largeur, police 1).
function makeLogo(high) {
  const logo = el("span", high ? "dk-logo high" : "dk-logo"), lines = [["dk-logo-name", 0.16], ["dk-logo-sub", 0.09]];
  setAttr(logo, "aria-hidden", "true");
  logo.redraw = () => {
    const look = deckLook(), names = high && look ? SkinCore.LOGO_NAMES[theme.shown] : [];
    logo.replaceChildren(...names.map((text, i) => {
      const [cls, spacing] = lines[i], line = el("span", cls, text);
      line.style.setProperty("--em", (textEm(text, look) + text.length * (spacing - look.ls)).toFixed(3));
      return line;
    }));
  };
  logo.redraw();
  return logo;
}
// Autre thème (skin.js) : textes du Deck refaits à la nouvelle police, tout de suite puis une fois la police chargée.
function deckSkinChanged() {
  const look = deckLook(), redraw = () => { if (deckLook() === look && document.querySelectorAll) for (const n of document.querySelectorAll(".dk-svg text, .dk-logo")) if (n.fit) drawText(n, look); else if (n.redraw) n.redraw(); };
  redraw();
  if (document.querySelectorAll) for (const n of document.querySelectorAll(".dk-bascule, .dk-shields-ship, .dk-holo")) if (n.redraw) n.redraw(); // dessins propres à la marque, ou à sa couleur
  if (typeof loadSwitches === "function") loadSwitches(switchMaker()); // deck-keys.js
  if (look && document.fonts && document.fonts.load) document.fonts.load(`600 20px "DRC ${look.font}"`).then(redraw, () => {});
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
const LEVEL_COLOR = { "": "var(--gauge)", warning: "var(--warn)", danger: "var(--bad-gauge, var(--bad))", critical: "var(--bad-gauge, var(--bad))" };

// Panneau ⚠ d'une action dangereuse, dessiné : le caractère deviendrait un émoji sur iPad.
function svSign(parent, x, y, size) {
  return sv("path", { d: "M12 2.5L23 21.5H1zM11 9v6.5h2V9zm0 8v2h2v-2z", "fill-rule": "evenodd", transform: `translate(${x} ${y}) scale(${size / 24})`, class: "dk-sign" }, parent);
}

// Niveau en bas d'une touche : une barre, ou parts segments. Rend draw(r, couleur) ; r nul (pas
// d'échelle) le cache.
function svLevel(parent, parts, box) {
  const { x, y, w, h, up } = { x: 7, y: 57, w: 58, h: 8, up: false, ...box };
  const g = sv("g", { opacity: 0, class: "dk-level" + (up ? " up" : "") }, parent);
  if (parts === 1) {
    sv("rect", { x, y, width: w, height: h, rx: 2, class: "dk-bar-bg" }, g);
    const bar = sv("rect", { x, y, width: 0, height: h, rx: 2 }, g);
    sv("path", { d: `M${x} ${y + h / 2}H${x + w}`, "stroke-width": h, class: "dk-bar-cut" }, g); // crans d'un habillage
    return (r, color) => { setAttr(g, "opacity", r === null ? 0 : 1); setAttr(bar, "width", (w * (r || 0)).toFixed(1)); setAttr(bar, "fill", color); };
  }
  const step = (up ? h : w) / parts, segs = [];
  for (let i = 0; i < parts; i++) segs.push(sv("rect", up ? { x, y: y + h - (i + 1) * step + 0.5, width: w, height: step - 1.5, rx: 1 } : { x: x + i * step + 0.5, y, width: step - 1.5, height: h, rx: 1 }, g));
  return (r, color) => {
    setAttr(g, "opacity", r === null ? 0 : 1);
    segs.forEach((p, i) => { const lit = r !== null && (i + 0.5) / parts <= r; setAttr(p, "fill", lit ? color : "var(--track, var(--raised-hi))"); });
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

// Presse un bouton du PC depuis une touche ; rend la fonction qui relâche, null si le bouton n'existe pas.
function deckPress(node, button, onEnd) {
  const def = (app.hello.buttons || {})[button];
  if (!def) { toast("Action indisponible : " + button.replace(/^sdk:/, "")); return null; }
  if (def.protect) node.style.setProperty("--hold", (def.hold_ms || 1500) + "ms");
  return startPress(node, button, def, onEnd);
}
// Relie une touche à un bouton DRCTouch (« sdk:<action> ») : même protocole
// que les autres boutons (press, release, confirmation, appui long protégé).
// Les touches de page et de dossier (local) ne font que changer de page sur l'appareil.
// long : automatisme du PC allumé ou éteint par un appui long (bindLong, buttons.js), ou, comme which, une
// fonction qui donne le bouton à presser. which null : l'appui court ne fait rien ; long absent, avec slide : l'appui long non plus. slide { button(sens), steady } : bouton tenu en glissant ; { levels… } : voir bindLong.
function bindPress(node, which, long, slide) {
  let end = null; // appui en cours : la fonction qui le termine
  const press = (r) => deckPress(node, r.button, () => { end = null; });
  node.addEventListener("contextmenu", (ev) => ev.preventDefault());
  if (long || slide) {
    const tap = (w) => () => { const r = w && w(), stop = r && press(r); if (stop) stop(); };
    bindLong(node, typeof long === "function" ? tap(long) : long, tap(which), slide && (slide.levels ? slide : { press: (sense) => press(slide.button(sense)), steady: slide.steady }));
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
