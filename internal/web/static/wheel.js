// DRCTouch : roue d'actions du vaisseau et d'émotes, par-dessus la page. On choisit une catégorie au
// centre, puis une action autour (contenu et géométrie dans wheel-core.js). Chaque part est un bouton
// sdk:<action> comme une touche du Deck, avec les mêmes icônes.
"use strict";

const WHEEL_C = 200; // centre du dessin, dans un carré de 400
const wheel = { kind: "", category: { emotes: 0, ship: 0 } };

// Bouton qui ouvre la roue ; kind imposé (émotes), ou choisi selon la place du joueur.
function wheelButton(label, kind) {
  const b = el("button", "chip wheel-open", label);
  b.prepend(svgIcon("roue"));
  b.addEventListener("click", () => openWheel(kind || WheelCore.kindFor(get("actor.state.locomotion"), app.state.hasUnder("vehicle"))));
  return b;
}

function openWheel(kind) {
  if (!deck.data) { toast("Profils du Deck en cours de chargement"); return; }
  wheel.kind = kind;
  $("#wheel").hidden = false;
  drawWheel();
}
function closeWheel() {
  held.endAll(); // une part retirée sous le doigt ne verrait jamais le relâchement
  $("#wheel").hidden = true;
  $("#wheel-box").replaceChildren();
}

function drawWheel() {
  const menu = WheelCore.menu(wheel.kind, app.hello && app.hello.buttons), box = $("#wheel-box");
  const at = Math.min(wheel.category[wheel.kind], menu.length - 1);
  const kinds = el("div", "wheel-kinds");
  for (const [kind, label] of [["ship", "Vaisseau"], ["emotes", "Émotes"]]) {
    const b = el("button", "chip", label);
    b.setAttribute("aria-pressed", String(kind === wheel.kind));
    b.addEventListener("click", () => { held.endAll(); wheel.kind = kind; drawWheel(); });
    kinds.append(b);
  }
  const svg = sv("svg", { viewBox: "0 0 400 400", class: "wheel-svg", role: "group", "aria-label": "Roue d'actions" });
  box.replaceChildren(kinds, svg);
  if (!menu.length) { setText(svText(svg, WHEEL_C, WHEEL_C, 14, "wheel-name"), "Aucune action connue"); return; }

  WheelCore.sectors(menu.length, 42, 104, WHEEL_C).forEach((s, i) => {
    const g = wheelPart(svg, s, "wheel-cat" + (i === at ? " current" : ""), menu[i].label);
    fitText(svText(g, s.x, s.y + 4, 12, "wheel-name"), menu[i].label, 12, 52);
    g.addEventListener("click", () => { held.endAll(); wheel.category[wheel.kind] = i; drawWheel(); });
  });
  const actions = menu[at].actions;
  WheelCore.sectors(actions.length, 110, 197, WHEEL_C).forEach((s, i) => {
    const label = actionLabel(actions[i]), glyph = DeckCore.actionGlyph(deck.data.actions, actions[i]);
    const g = wheelPart(svg, s, "wheel-act", label);
    if (glyph) svIcon(g, glyph, s.x - 16, s.y - 25, 32);
    fitText(svText(g, s.x, s.y + (glyph ? 22 : 4), 12, "wheel-name"), label, 12, 76);
    bindPress(g, () => ({ button: sdkButton(actions[i]) }));
  });
  const close = sv("g", { class: "wheel-close", role: "button", "aria-label": "Fermer la roue" }, svg);
  sv("circle", { cx: WHEEL_C, cy: WHEEL_C, r: 37 }, close);
  setText(svText(close, WHEEL_C, WHEEL_C + 4, 11, "wheel-name"), "FERMER");
  close.addEventListener("click", closeWheel);
}

function wheelPart(svg, sector, cls, label) {
  const g = sv("g", { class: cls, role: "button", "aria-label": label }, svg);
  sv("path", { d: sector.path, class: "wheel-shape" }, g);
  return g;
}

// Un toucher à côté de la roue la ferme.
$("#wheel").addEventListener("click", (ev) => { if (ev.target === $("#wheel")) closeWheel(); });
