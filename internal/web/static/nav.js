// DRCTouch : pages et onglets. Construit la barre, garde l'onglet actif en vue, suit le jeu quand
// le changement automatique est allumé, et ouvre une page avec son abonnement.
"use strict";

// ---------- Pages ----------

function pages() { return (app.hello && app.hello.layout && app.hello.layout.pages) || []; }
// Avec l'onglet Deck (deck.js), le Deck est l'affichage principal : de layout.json
// ne restent que les pages Vaisseau et Diagnostic, puis les onglets Son (son.js)
// et Debug (debug.js).
// Sans deck.js, toutes les pages de layout.json sont affichées comme avant.
const DECK_APP_PAGES = ["vaisseau", "diag"];
const hasDeck = () => typeof DECK_PAGE !== "undefined";
function tabs() {
  const kept = hasDeck() ? pages().filter((p) => DECK_APP_PAGES.includes(p.id)) : pages();
  const out = hasDeck() ? [DECK_PAGE, ...kept] : [...kept];
  if (typeof DEBUG_PAGE !== "undefined") out.push(DEBUG_PAGE);
  // Son en dernier : la CSS le pousse tout à droite, contre l'état du jeu.
  if (typeof SON_PAGE !== "undefined") out.push(SON_PAGE);
  return out;
}

function pickPage() {
  const saved = localStorage.getItem(PAGE_KEY);
  if (tabs().find((p) => p.id === saved)) return saved;
  return hasDeck() ? DECK_PAGE.id : (pages()[0] || {}).id;
}

// Barre des onglets : les pages du Deck (PILOT … SALV, SCAN selon le modèle),
// puis Vaisseau, Diagnostic, Debug, et Son tout à droite. Reconstruite quand les profils du Deck
// arrivent ou que le modèle change (deck.js appelle buildTabs).
function buildTabs() {
  const nav = $("#tabs");
  nav.replaceChildren();
  // Avec le Deck, le suivi du mode opérateur est fait par son bouton Auto.
  $("#follow").hidden = hasDeck();
  const deckTabs = hasDeck() && typeof deckPageTabs === "function" ? deckPageTabs() : [];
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
    const b = el("button", p.id === "son" ? "tab-son" : "", p.title);
    b.title = p.title; // nom caché quand la barre est compacte
    b.dataset.page = p.id;
    if (PP_ICONS[p.icon || p.id]) b.prepend(svgIcon(p.icon || p.id));
    b.addEventListener("click", () => {
      if (app.follow) setFollow(false); // un choix manuel fige la page
      showPage(p.id);
    });
    nav.append(b);
  }
  markTabs();
  fitTabs();
}

// Onglets à la taille de la barre, comme les touches du Deck : ils se partagent la largeur
// (TabsCore.fit) et rétrécissent avec leur icône et leur nom ; recalculé à chaque
// changement de taille, d'orientation ou de rotation.
function fitTabs() {
  const nav = $("#tabs");
  const n = nav.querySelectorAll("button").length;
  if (!n) return;
  const gap = parseFloat(getComputedStyle(nav).columnGap) || 0;
  const f = TabsCore.fit(nav.clientWidth, n, gap);
  nav.style.setProperty("--tab-w", f.w + "px");
  nav.style.setProperty("--tab-ico", f.icon + "px");
  nav.style.setProperty("--tab-font", f.font + "px");
  nav.classList.toggle("tabs-compact", f.compact);
  nav.classList.toggle("tabs-scroll", f.scroll);
}

// Onglet actif : pour le Deck, celui de la page affichée (ou de la page d'un dossier ouvert).
function markTabs() {
  const cur = app.page === "deck" && typeof deckCurrentTab === "function" ? deckCurrentTab() : "";
  document.querySelectorAll("#tabs button").forEach((b) => {
    const on = b.dataset.deck ? cur === b.dataset.deck : b.dataset.page === app.page;
    b.setAttribute("aria-current", on ? "page" : "false");
  });
}

function setFollow(on) {
  app.follow = on;
  localStorage.setItem(FOLLOW_KEY, on ? "1" : "0");
  $("#follow").setAttribute("aria-pressed", String(on));
  if (typeof updateAutoChip === "function" && $("#link")) updateAutoChip();
  if (on) maybeFollow();
}
$("#follow").addEventListener("click", () => setFollow(!app.follow));
setFollow(app.follow);

// Changement automatique d'interface : avec le Deck, son bouton Auto (pages selon la place
// du joueur) ; sans le Deck, le suivi du mode opérateur (#follow).
function autoOn() {
  return hasDeck() && typeof deckSetAuto === "function" ? deck.auto : app.follow;
}
// Un appui sur la pastille d'état du jeu (« Jeu connecté ») coupe ou rallume ce changement
// automatique. Coupé : bord en pointillé et « auto coupé » sous l'état.
function toggleAuto() {
  if (hasDeck() && typeof deckSetAuto === "function") deckSetAuto(!deck.auto);
  else setFollow(!app.follow);
  updateAutoChip();
  toast(autoOn() ? "Changement automatique d'interface rallumé" : "Changement automatique d'interface coupé");
}
function updateAutoChip() {
  const chip = $("#link"), on = autoOn();
  chip.dataset.auto = on ? "on" : "off";
  chip.setAttribute("aria-pressed", String(on));
  const msg = (app.link && app.link.message) || "";
  chip.title = (msg ? msg + "\n" : "") + (on ? "Touche pour couper le changement automatique d'interface" : "Changement automatique coupé : touche pour le rallumer");
}
$("#link").addEventListener("click", toggleAuto);

function maybeFollow() {
  const f = app.hello && app.hello.layout && app.hello.layout.follow;
  // Le Deck change de page lui-même (règles de StarDeck) et les pages suivies
  // (Vol, Minage…) n'existent plus quand il est là.
  if (hasDeck() || !app.follow || !f) return;
  const target = f.pages[app.values[f.path]];
  if (target && target !== app.page) showPage(target);
}

// Garde l'onglet actif visible dans la barre (téléphone debout : les onglets défilent).
function revealTab() {
  const b = document.querySelector('#tabs button[aria-current="page"]');
  if (b && b.scrollIntoView) b.scrollIntoView({ block: "nearest", inline: "nearest" });
}
function showPage(id) {
  const p = tabs().find((x) => x.id === id);
  if (!p) return;
  held.endAll(); // un bouton retiré sous le doigt ne verrait pas le relâchement (press-core.js)
  pending.clear(); // réponses à venir : plus de bouton à faire clignoter
  app.page = id;
  localStorage.setItem(PAGE_KEY, id);
  markTabs();
  revealTab();
  const root = $("#page");
  root.replaceChildren();
  root.dataset.page = id;
  const special = (typeof DEBUG_PAGE !== "undefined" && p === DEBUG_PAGE) ? makeDebugPage
    : (typeof DECK_PAGE !== "undefined" && p === DECK_PAGE) ? makeDeckPage
    : (typeof SON_PAGE !== "undefined" && p === SON_PAGE) ? makeSonPage : null;
  if (special) {
    const d = special();
    app.widgets = d.widgets;
    for (const w of app.widgets) root.append(w.node);
    send({ t: "subscribe", page: id, paths: d.paths });
    render();
    renderEvents();
    return;
  }
  app.widgets = p.widgets.map((w) => makeWidget(w)).filter(Boolean);
  if (p.note) root.append(el("p", "page-note", p.note));
  for (const w of app.widgets) root.append(w.node);

  // Abonnement : uniquement les chemins utilisés par cette page.
  const paths = new Set();
  // Une zone (« panel ») ou une pile (« stack ») contient d'autres widgets : on les compte aussi.
  const flat = (ws) => ws.flatMap((w) => (w.type === "panel" || w.type === "stack" ? [w, ...flat(w.widgets || [])] : [w]));
  const all = flat(p.widgets);
  for (const w of all) for (const k of ["path", "state_path", "max_path", "level", "name_path"]) if (w[k]) paths.add(w[k]);
  // Pour un réglage { enabled, active }, il faut aussi « enabled » (système installé ?).
  for (const w of all) if (w.state_path && w.state_path.endsWith(".active")) paths.add(availPath(w.state_path));
  // Lignes des cartes groupées (et lignes en plus sous la position ou le contrat).
  for (const w of all) for (const x of w.items || []) paths.add(x.path);
  for (const w of all) if (w.type === "power_panel") {
    for (const x of w.strip || []) paths.add(x.path);
    for (const c of w.columns || []) paths.add(c.state_path);
    if (w.global && w.global.state_path) paths.add(w.global.state_path);
  }
  const follow = app.hello.layout.follow;
  if (follow) paths.add(follow.path);
  send({ t: "subscribe", page: id, paths: [...paths] });
  render();
  renderEvents();
}
