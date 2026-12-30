// DRCTouch : pages et onglets. Construit la barre, garde l'onglet actif en vue, suit le jeu quand
// le changement automatique est allumé, et ouvre une page avec son abonnement.
"use strict";

// ---------- Pages ----------

function pages() { return (app.hello && app.hello.layout && app.hello.layout.pages) || []; }
// Le Deck (deck.js) est l'affichage principal : de layout.json ne restent que les pages Personnage, Vaisseau et
// Diagnostic, puis l'onglet Son (son.js). Diagnostic est toujours là, même retirée de layout.json : elle montre aussi tout ce que
// DRCTouch reçoit et sait faire (debug.js).
// Nom trop long pour un onglet de téléphone ; le titre entier reste en info-bulle.
const TAB_SHORT = { perso: "Perso" };
const DECK_APP_PAGES = ["perso", "vaisseau", "diag"];
// Onglets de test : rayures rouges sur leur bouton (tab-test, style.css). Seule liste à modifier.
const TEST_TABS = ["perso", "vaisseau"];
function tabs() {
  const out = [DECK_PAGE, ...pages().filter((p) => DECK_APP_PAGES.includes(p.id))];
  if (!out.some((p) => p.id === DIAG_PAGE.id)) out.push(DIAG_PAGE);
  return [...out, SON_PAGE]; // Son en dernier : la CSS le pousse tout à droite, contre l'état du jeu
}

function pickPage() {
  const saved = localStorage.getItem(PAGE_KEY), known = (id) => tabs().some((p) => p.id === id);
  if (known(saved)) return saved;
  if (saved === "debug" && known("diag")) return "diag"; // ancien onglet Debug, réuni à Diagnostic
  return DECK_PAGE.id;
}

// Onglets : les pages du Deck (PILOT … SALV, SCAN selon le modèle), puis Personnage, Vaisseau, Diagnostic
// et Son en dernier. Reconstruite quand les profils du Deck
// arrivent ou que le modèle change (deck.js appelle buildTabs).
function buildTabs() {
  const nav = $("#tabs");
  nav.replaceChildren();
  const deckTabs = deckPageTabs();
  for (const t of deckTabs) {
    const b = el("button", "tab-deck", t.label);
    b.title = t.label; // nom caché quand la barre est compacte
    if (t.icon && PP_ICONS[t.icon]) b.prepend(svgIcon(t.icon));
    b.dataset.page = DECK_PAGE.id;
    b.dataset.deck = t.name;
    b.addEventListener("click", () => deckOpenPage(t.name, true));
    nav.append(b);
  }
  for (const p of tabs()) {
    if (deckTabs.length && p === DECK_PAGE) continue; // remplacé par ses pages
    const b = el("button", p.id === "son" ? "tab-son" : "", TAB_SHORT[p.id] || p.title);
    b.title = p.title; // nom caché quand la barre est compacte
    b.dataset.page = p.id;
    if (TEST_TABS.includes(p.id)) { b.classList.add("tab-test"); b.setAttribute("aria-label", p.title + ", onglet de test"); }
    if (PP_ICONS[p.icon || p.id]) b.prepend(svgIcon(p.icon || p.id));
    b.addEventListener("click", () => showPage(p.id));
    nav.append(b);
  }
  markTabs();
  fitTabs();
}

// Onglets à la taille de l'écran, comme les touches du Deck : ils se partagent la hauteur du rail
// (TabsCore.column) ou la largeur de la barre (TabsCore.fit), avec leur icône et leur nom ; recalculé
// à chaque changement de taille ou d'orientation.
function fitTabs() {
  const nav = $("#tabs"), html = document.documentElement;
  const n = nav.querySelectorAll("button").length;
  if (!n) return;
  const rail = html.dataset.nav === "rail", style = getComputedStyle(nav);
  const gap = parseFloat(rail ? style.rowGap : style.columnGap) || 0;
  // Deux lignes au plus, et seulement quand l'état du jeu a déjà la sienne (page debout).
  const lines = html.classList.contains("stacked") ? 2 : 1;
  const f = rail ? TabsCore.column(nav.clientHeight, n, gap, n - nav.querySelectorAll(".tab-deck").length)
    : TabsCore.fit(nav.clientWidth, n, gap, lines);
  nav.style.setProperty("--tab-w", rail ? "100%" : f.w + "px");
  nav.style.setProperty("--tab-h", rail ? f.h + "px" : "48px");
  nav.style.setProperty("--tab-ico", f.icon + "px");
  nav.style.setProperty("--tab-font", f.font + "px");
  nav.classList.toggle("tabs-compact", !!f.compact);
  nav.classList.toggle("tabs-paired", !!f.paired);
  nav.classList.toggle("tabs-lines", f.lines > 1);
  nav.classList.toggle("tabs-scroll", f.scroll);
}
// La place des onglets change aussi avec l'état du jeu affiché à côté (texte plus ou moins long).
if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => fitTabs()).observe($("#tabs"));

// Onglet actif : pour le Deck, celui de la page affichée (ou de la page d'un dossier ouvert).
function markTabs() {
  const cur = app.page === "deck" ? deckCurrentTab() : "";
  document.querySelectorAll("#tabs button").forEach((b) => {
    const on = b.dataset.deck ? cur === b.dataset.deck : b.dataset.page === app.page;
    b.setAttribute("aria-current", on ? "page" : "false");
  });
}

// Un appui sur la pastille d'état du jeu (« Jeu connecté ») coupe ou rallume ce changement
// automatique. Coupé : bord en pointillé et « auto coupé » sous l'état.
function toggleAuto() {
  deckSetAuto(!deck.auto);
  toast(deck.auto ? "Changement automatique d'interface rallumé" : "Changement automatique d'interface coupé");
}
function updateAutoChip() {
  const chip = $("#link"), on = deck.auto;
  chip.dataset.auto = on ? "on" : "off";
  chip.setAttribute("aria-pressed", String(on));
  const msg = (app.link && app.link.message) || "";
  chip.title = (msg ? msg + "\n" : "") + (on ? "Touche pour couper le changement automatique d'interface" : "Changement automatique coupé : touche pour le rallumer");
}
$("#link").addEventListener("click", toggleAuto);

// Garde l'onglet actif visible quand la liste défile.
function revealTab() {
  const b = document.querySelector('#tabs button[aria-current="page"]');
  if (b && b.scrollIntoView) b.scrollIntoView({ block: "nearest", inline: "nearest" });
}
// Chemins lus sur toutes les pages, pour les alertes, le saut quantique, les bandeaux et l'habillage.
function everywhere() {
  return [...AlertsCore.PATHS, ...JumpCore.PATHS, ...BandCore.PATHS, ...SkinCore.PATHS];
}
function showPage(id) {
  const p = tabs().find((x) => x.id === id);
  if (!p) return;
  held.endAll(); // un bouton retiré sous le doigt ne verrait jamais le relâchement (press-core.js)
  pending.clear(); // réponses à venir : plus de bouton à faire clignoter
  const again = app.page === id; // même page redessinée après une reconnexion
  app.page = id;
  localStorage.setItem(PAGE_KEY, id);
  markTabs();
  revealTab();
  const root = $("#page");
  root.replaceChildren();
  if (!again) root.scrollTop = 0; // sinon la page s'ouvre là où la précédente avait défilé
  root.dataset.page = id;
  const special = p === DECK_PAGE ? makeDeckPage : p === SON_PAGE ? makeSonPage : null;
  if (special) {
    const d = special();
    app.widgets = d.widgets;
    for (const w of app.widgets) root.append(w.node);
    send({ t: "subscribe", page: id, paths: [...new Set([...d.paths, ...everywhere()])] });
    render();
    renderEvents();
    return;
  }
  const made = p.widgets.map((w) => ({ type: w.type, def: w, widget: makeWidget(w) })).filter((m) => m.widget);
  app.widgets = [];
  if (p.note) root.append(el("p", "page-note", p.note));
  // Panneaux que cet appareil masque (panels.js) : ni posés, ni redessinés.
  const choice = makePanels(p, again);
  if (choice) root.append(choice.node);
  for (const z of LayoutCore.zones(made.map((m) => m.type))) {
    const part = made.slice(z.from, z.to), box = z.cmds ? el("div", "cmds") : part[0].widget.node;
    if (z.cmds) for (const m of part) box.append(m.widget.node);
    if (choice && !choice.add(part.map((m) => m.def), box)) continue;
    root.append(box);
    app.widgets.push(...part.map((m) => m.widget));
  }
  if (choice) growPanels();

  // Abonnement : uniquement les chemins utilisés par cette page. Diagnostic montre tout l'état :
  // préfixe vide.
  const everything = id === DIAG_PAGE.id;
  const paths = new Set([...p.widgets.flatMap((w) => WidgetsCore.paths(w)), ...everywhere()]);
  send({ t: "subscribe", page: id, paths: everything ? [""] : [...paths] });
  render();
  renderEvents();
  if (everything) addDebugSections(root, made.map((m) => m.type), !again);
}
