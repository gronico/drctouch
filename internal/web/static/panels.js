// DRCTouch : masquer des panneaux au doigt (pages Personnage et Vaisseau). Réglage par appareil ; les
// panneaux restants prennent la place libérée. Calculs dans panels-core.js.
"use strict";

const PANELS_KEY = "drctouch.panneaux";
const PANELS_PAGES = ["perso", "vaisseau"]; // Diagnostic montre tout, par principe
const panels = { hidden: PanelsCore.parse(localStorage.getItem(PANELS_KEY)), editing: false, shown: [], lost: 0 };

function togglePanel(page, key) {
  panels.hidden = PanelsCore.toggle(panels.hidden, page, key);
  localStorage.setItem(PANELS_KEY, JSON.stringify(panels.hidden));
  showPage(page);
}

// Appelé par showPage pour une page de layout.json ; null si ses panneaux ne se masquent pas. again :
// même page redessinée. add(cartes, nœud) dit si le panneau est à montrer, et le prépare.
function makePanels(page, again) {
  panels.shown = [];
  panels.lost = 0;
  if (!again) panels.editing = false;
  $("#page").classList.toggle("editing", panels.editing && PANELS_PAGES.includes(page.id));
  if (!PANELS_PAGES.includes(page.id)) return null;

  const off = panels.hidden[page.id] || [], bar = el("div", "panels-bar"), back = el("div", "panels-back");
  if (page.id === "perso" && typeof wheelButton === "function") bar.append(wheelButton("Roue d'émotes", "emotes"));
  const edit = el("button", "chip panels-edit", panels.editing ? "Terminer" : "Choisir les panneaux");
  edit.setAttribute("aria-pressed", String(panels.editing));
  edit.addEventListener("click", () => { panels.editing = !panels.editing; showPage(page.id); });
  bar.append(edit);
  if (panels.editing) bar.append(el("span", "panels-note", "Touche un panneau pour le masquer."), back);
  return {
    node: bar,
    add(widgets, node) {
      const key = PanelsCore.key(widgets), label = PanelsCore.label(widgets, app.hello.buttons);
      if (off.includes(key)) {
        panels.lost++;
        const b = el("button", "chip", "+ " + label);
        b.setAttribute("aria-label", "Réafficher : " + label);
        b.addEventListener("click", () => togglePanel(page.id, key));
        back.append(b);
        return false;
      }
      node.dataset.panel = key;
      panels.shown.push({ node, span: node.classList.contains("cmds") ? 4 : widgets[0].w || 1 });
      return true;
    },
  };
}

// Les panneaux restants remplissent leur ligne. Rien à faire tant que rien n'est masqué, ni sur la page
// Vaisseau avec son modèle : elle a sa propre disposition (style.css, 6).
function growPanels() {
  if (!panels.lost || !panels.shown.length || panels.shown.some((p) => p.node.dataset.type === "ship")) return;
  const cols = getComputedStyle($("#page")).gridTemplateColumns.split(" ").length;
  const spans = PanelsCore.grow(panels.shown.map((p) => (p.span >= 4 ? cols : p.span)), cols);
  panels.shown.forEach((p, i) => { p.node.style.gridColumn = "span " + spans[i]; });
}
for (const type of ["resize", "drctouch-rotation"]) window.addEventListener(type, growPanels);

// Pendant le choix, un toucher masque le panneau au lieu d'actionner ce qu'il contient.
const panelUnder = (ev) => (panels.editing && ev.target.closest ? ev.target.closest("[data-panel]") : null);
for (const type of ["pointerdown", "touchstart", "mousedown"]) {
  $("#page").addEventListener(type, (ev) => { if (panelUnder(ev)) ev.stopPropagation(); }, { capture: true, passive: true });
}
$("#page").addEventListener("click", (ev) => {
  const node = panelUnder(ev);
  if (!node) return;
  ev.preventDefault();
  ev.stopPropagation();
  togglePanel(app.page, node.dataset.panel);
}, true);
