// DRCTouch : onglet Deck. Un Stream Deck dans le navigateur, avec les profils
// de StarDeck (plugin Stream Deck officiel de CIG) importés par
// scripts/import-stardeck.py : touches vivantes (jauges, voyants,
// interrupteurs, instruments, mode maître, quantique…), molettes et bande
// tactile de la Tablette, pages PILOTE, BORD et À PIED choisies toutes seules selon la place du joueur, page DIVERS
// et ses cartes, ouverte à la main,
// zone Mode OP de PILOTE dont les touches suivent le mode opérateur,
// états OFFLINE et STALE, teinte rouge à la mort du personnage.
// Ce fichier tient l'état du Deck, ses pages et sa façade ; le dessin est dans deck-svg.js, les touches
// dans deck-keys.js, les molettes dans deck-dials.js, les calculs dans deck-core.js.
// Les textes venant du jeu passent par textContent, jamais en HTML brut.
"use strict";

const DECK_PAGE = { id: "deck", title: "Deck", icon: "deck" };
const DECK_MODEL_KEY = "drctouch.deck.modele";
const DECK_AUTO_KEY = "drctouch.deck.auto";
const DECK_PAGE_KEY = "drctouch.deck.page";

const deck = {
  data: null, loading: null, error: "",
  model: "", // modèle choisi à la main (deck.json personnalisé seulement) ; "" : d'après l'appareil
  auto: localStorage.getItem(DECK_AUTO_KEY) !== "0",
  page: localStorage.getItem(DECK_PAGE_KEY) || "",
  manual: null, // page ouverte à la main : { name, since, resolved }
  tracker: null, ctx: null, history: new Map(), dialTabs: {}, dialStyles: {},
  shape: "", // modèle et sens de la grille affichés (deckShape)
  group: "", // groupe d'émotes ouvert sous les touches d'À PIED ; "" : aucun
  deadSince: 0, healthWasZero: false, lastEventSeen: null,
};

// ---------- Données ----------

function loadDeckData() {
  if (deck.data || deck.loading) return deck.loading;
  deck.loading = fetch("/api/deck", { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error("deck.json absent (" + r.status + ")"); return r.json(); })
    .then((d) => {
      for (const m of d.decks || []) m.id = DeckCore.modelId(m.id);
      deck.data = d; deck.tracker = new DeckCore.Tracker(d.switch);
      deck.model = DeckCore.savedModel(d.decks || [], localStorage, DECK_MODEL_KEY);
      deck.shape = deckShape();
      if (app.hello && typeof buildTabs === "function") buildTabs(); // onglets des pages du Deck
      return d;
    })
    .catch((e) => { deck.error = e.message; deck.loading = null; throw e; });
  return deck.loading;
}

// Hauteur prise par le choix du modèle et l'espace dessous, quand il est affiché (deck.json personnalisé).
const DECK_HEAD_H = 56;
const deckPhone = () => LayoutCore.isPhone(!!window.matchMedia && window.matchMedia("(pointer: coarse)").matches, window.screen, viewSize());
const deckModel = () => {
  const ds = (deck.data && deck.data.decks) || [];
  return ds.find((d) => d.id === deck.model) || DeckCore.modelFor(ds, deckPhone());
};
// Page debout : la grille de Mobile se replie en hauteur (DeckCore.fold).
const deckPortrait = () => { const v = viewSize(); return LayoutCore.describe(v.w, v.h).orient === "portrait"; };
const deckPage = (m) => DeckCore.pageOf(deck.data.decks, m, deck.page);
function deckShape() {
  const m = deckModel();
  return m ? m.id + (m.fold > 0 && deckPortrait() ? ":debout" : "") : "";
}
// Écran tourné ou redimensionné : le Deck est refait si son modèle ou le sens de sa grille change, la
// page ouverte restant ouverte. Un doigt tient une touche : elle reste sous lui, le Deck est refait au
// relâchement (update de makeDeckPage). Renvoie true si le Deck vient d'être refait.
function deckFollowScreen() {
  if (!deck.data || held.any()) return false;
  const shape = deckShape();
  if (shape === deck.shape) return false;
  deck.shape = shape;
  if (app.hello) buildTabs(); // les pages changent avec le modèle
  if (app.page === "deck") showPage("deck");
  return app.page === "deck";
}
function deckScreenChanged() {
  if (!deckFollowScreen() && app.page === "deck" && fitDeck.apply) fitDeck.apply();
}
// Après screen.js, chargé avant : la page a déjà sa nouvelle disposition.
window.addEventListener("resize", deckScreenChanged);
window.addEventListener("drctouch-layout", deckScreenChanged);
const fieldOf = (id) => (deck.data.fields || {})[id];
const actionLabel = (name) => ((deck.data.actions || {})[name] || {}).label || String(name || "").toUpperCase();
const sdkButton = (name) => (name ? "sdk:" + name : "");

// Contexte de lecture : valeurs, groupes présents (values-core.js), champs facultatifs du schéma.
let deckOptional = null;
function readCtx() {
  if (!deckOptional) {
    deckOptional = new Set(((app.hello && app.hello.debug && app.hello.debug.telemetry) || []).filter((x) => x.optional).map((x) => x.path));
  }
  return { values: app.values, present: app.state, optional: deckOptional };
}

// ---------- Pages et changement automatique ----------

// Onglets de la barre principale : les pages du modèle choisi, sans les dossiers.
function deckPageTabs() {
  if (!deck.data) { const l = loadDeckData(); if (l) l.catch(() => {}); return []; }
  const m = deckModel();
  return m ? m.pages.filter((p) => !p.folder).map((p) => ({ name: p.name, label: p.label, icon: DECK_TAB_ICONS[p.name] })) : [];
}
// Onglet allumé : la page affichée, ou la page d'où vient le dossier ouvert.
function deckCurrentTab() {
  const m = deck.data && deckModel();
  if (!m) return "";
  return DeckCore.tabOf(m, deckPage(m));
}

// Ouvre une page du Deck. Choisie à la main (onglet ou touche), elle fait aussi
// revenir au Deck depuis Diagnostic ou Son.
function deckOpenPage(name, byHand) {
  const m = deckModel();
  if (!m || !m.pages.some((p) => p.name === name)) return;
  if (byHand) deck.manual = { name, since: Date.now(), resolved: deckResolved() };
  deck.page = name;
  localStorage.setItem(DECK_PAGE_KEY, name);
  if (app.page === "deck" || byHand) showPage("deck");
}

// Groupe d'émotes touché : ses touches apparaissent sous celles de la page, à la place du groupe ouvert avant ; le même, il se referme,
// sauf si un groupe doit rester ouvert (stay : Tablette).
function deckToggleGroup(name, stay) {
  if (stay && deck.group === name) return;
  held.endAll(); // une émote retirée sous un autre doigt ne verrait jamais le relâchement
  deck.group = deck.group === name ? "" : name;
  render();
  // Sur un téléphone, elles sont sous l'écran : la page défile jusqu'à elles, une fois dessinées.
  if (deck.group) requestAnimationFrame(() => { const all = document.querySelectorAll(".dk-key[data-group]"); if (all.length) all[all.length - 1].scrollIntoView({ block: "nearest" }); });
}

// Coupe ou rallume le changement de page automatique, depuis la pastille d'état du jeu
// (nav.js, toggleAuto). Gardé par appareil.
function deckSetAuto(on) {
  deck.auto = on;
  localStorage.setItem(DECK_AUTO_KEY, on ? "1" : "0");
  deck.manual = null;
  if (typeof updateAutoChip === "function") updateAutoChip();
  if (on) deckAutoSwitch(Date.now());
}

function deckResolved() {
  return deck.tracker ? DeckCore.pickPage(deckModel(), DeckCore.resolve(deck.data.switch, deck.tracker.seated)) : null;
}

// Appelé à chaque mise à jour : suit la place du joueur (avec les délais de
// StarDeck) et change de page. Une page ouverte à la main reste jusqu'au
// prochain changement de place (« stay »), ou revient après return_s (« return »).
function deckAutoSwitch(now) {
  // Un doigt tient une touche : elle reste sous lui, la page changera au relâchement.
  if (!deck.tracker || held.any()) return;
  const changed = deck.tracker.observe(app.values, now, (group) => app.state.hasUnder(group));
  if (!deck.auto) return;
  const want = deckResolved();
  const rules = deck.data.switch || {};
  if (deck.manual) {
    const expired = rules.manual === "return" && now - deck.manual.since > (rules.return_s || 30) * 1000;
    if (!changed && !expired) return;
    if (rules.manual === "hold" && !expired) return;
    deck.manual = null;
  }
  if (want && want !== deck.page) deckOpenPage(want, false);
}

// Personnage mort : événement ACTOR_DEAD (ou santé tombée à zéro) jusqu'au
// prochain ACTOR_SPAWN / ACTOR_RESPAWN, ou au plus dead_timeout_s (30 s).
function deckLife(now) {
  const ev = app.events[0];
  if (ev && ev !== deck.lastEventSeen) {
    deck.lastEventSeen = ev;
    if (ev.type === "ACTOR_DEAD") deck.deadSince = now;
    if (ev.type === "ACTOR_SPAWN" || ev.type === "ACTOR_RESPAWN") deck.deadSince = 0;
  }
  const h = app.values["actor.vitals.health.current"];
  if (typeof h === "number" || "actor.vitals.health.max" in app.values) {
    const zero = !(h > 0) && app.values["actor.vitals.health.max"] > 0;
    if (zero && !deck.healthWasZero) deck.deadSince = now;
    if (!zero && deck.healthWasZero) deck.deadSince = 0;
    deck.healthWasZero = zero;
  }
  const limit = ((deck.data && deck.data.switch && deck.data.switch.dead_timeout_s) || 30) * 1000;
  if (deck.deadSince && now - deck.deadSince > limit) deck.deadSince = 0;
  return deck.deadSince > 0;
}

// État de la façade : « offline », « stale » (figée) ou « live » (DeckCore.faceState).
function deckFaceState() {
  const rules = (deck.data && deck.data.switch) || {};
  return DeckCore.faceState(app.link && app.link.state, app.lastMessage, Date.now(), rules.stale_s);
}
const deckStale = () => deckFaceState() === "stale";

// ---------- Page ----------

// Profils illisibles (deck.json abîmé) ou PC injoignable : délai avant de les redemander.
const DECK_RETRY_MS = 10000;

function makeDeckPage() {
  const widgets = [];
  const node = el("div", "w span4 dk-wrap");
  node.dataset.type = "deck";
  if (!deck.data) {
    const failed = () => "Mode Deck indisponible : " + deck.error;
    const note = el("p", "dk-loading", deck.error ? failed() : "Chargement des profils…");
    node.append(note);
    const again = () => { if (app.page === "deck") showPage("deck"); };
    // Après un refus : le dire, et ne redemander que plus tard, tant que cette page est affichée.
    loadDeckData().then(again, () => { setText(note, failed()); setTimeout(() => { if (node.isConnected) again(); }, DECK_RETRY_MS); });
    return { widgets: [{ node, update() {} }], paths: ["actor.state", "game"] };
  }
  const m = DeckCore.fold(deckModel(), deckPortrait());
  const page = deckPage(m);
  deck.page = page.name;
  const groups = page.groups || [], stay = page.keys.some((k) => k.kind === "group-tabs" && k.always_open);
  if (!groups.some((g) => g.name === deck.group)) deck.group = stay && groups.length ? groups[0].name : ""; // Tablette : le premier est déjà ouvert

  // Les pages du Deck sont dans la barre principale (buildTabs dans nav.js). Le changement
  // de page automatique se coupe et se rallume par la pastille d'état du jeu (toggleAuto).
  const face = el("div", "dk-face");
  const size = DeckCore.pageGrid(m, page);
  face.style.setProperty("--cols", size.columns);
  face.style.setProperty("--rows", DeckCore.gridRows(m, page));
  deckNoPower();
  const { grid, keys, setMode } = deckKeys(m, page), { row, dials } = deckDials(m, page);
  face.append(grid);
  if (row) face.append(row);
  const choice = DeckCore.ownModels(deck.data.decks);
  if (choice) node.append(deckModelSelect());
  node.append(face);
  const cards = (page.cards || []).filter((c) => DECK_CARDS[c]).map((c) => DECK_CARDS[c]());
  for (const c of cards) { c.node.classList.add("dk-below"); c.node.style.setProperty("--cols", size.columns); }
  fitDeck([face, ...cards.map((c) => c.node)], m, page, choice ? DECK_HEAD_H : 0);

  const history = deckHistory(keys);
  widgets.push({
    node,
    // Une touche se redessine si l'un de ses chemins a changé (updateWidgets, app.js) ; sans
    // changes, toutes.
    update(changes) {
      const now = Date.now();
      if (deckFollowScreen()) return; // page remplacée
      deckAutoSwitch(now);
      if (app.page !== "deck" || deck.page !== page.name) return; // page remplacée
      // Zone Mode OP : elle suit le jeu même quand le changement de page automatique est coupé. Un doigt
      // tient une touche : la place du joueur n'est pas relue (deckAutoSwitch), la zone attend donc aussi.
      if (setMode(deckOperator(), deckSeat(), deckNoPower())) changes = null; // touches neuves : tout redessiner
      const rc = readCtx();
      history(now, rc);
      const due = (x) => !changes || x.clock || ValuesCore.touches(changes, x.needs);
      for (const x of keys) if (due(x)) x.r.update(rc);
      for (const d of dials) if (due(d)) d.update(rc);
      const state = deckFaceState();
      face.classList.toggle("offline", state === "offline");
      face.classList.toggle("stale", state === "stale");
      face.classList.toggle("dead", deckLife(now));
    },
  });
  widgets.push(...cards);
  const needs = new Set(["actor.state", "actor.vitals.health", "vehicle.type", "vehicle.power", "vehicle.flight.instruments.altitude", "game"]);
  for (const d of dials) for (const p of d.needs || []) needs.add(p);
  // Toutes les touches de la zone Mode OP, affichées ou non : changer de mode ne change pas l'abonnement.
  for (const k of DeckCore.pageKeys(page)) for (const p of keyNeeds(k)) needs.add(p);
  for (const c of cards) for (const p of c.paths || []) needs.add(p);
  // id : le PC envoie la mémoire vive du jeu à la page qui montre les performances (PerfPage, internal/hub).
  return { widgets, paths: [...needs], id: (page.cards || []).includes("perf") ? "divers" : "deck" };
}

// Cartes sous les touches d'une page (« cards » dans deck.json : DIVERS), larges comme la grille.
const PERF_PATHS = ["game.debug", "header.game_time_unix_ms"];
const DECK_CARDS = {
  perf: () => ({ ...WIDGETS.perf({ type: "perf", label: "Performances et serveur", path: PERF_PATHS[0], clock_path: PERF_PATHS[1], w: 4 }), needs: ["game.debug", "header"], paths: PERF_PATHS }),
  alertes: () => makeAlertSettings(),
  courbes: () => makePerfCurves(),
};

// Choix du modèle, gardé par appareil : « Automatique » d'abord, avec le modèle que l'appareil prendrait.
function deckModelSelect() {
  const sel = el("select", "dk-model");
  sel.setAttribute("aria-label", "Modèle du Deck");
  const auto = el("option", "", `Automatique (${DeckCore.modelFor(deck.data.decks, deckPhone()).label})`);
  auto.value = "";
  sel.append(auto);
  for (const model of deck.data.decks) {
    const d = DeckCore.fold(model, deckPortrait()); // la grille telle qu'elle est affichée
    const o = el("option", "", d.label + (d.encoders && d.id !== "tablette" ? ` (${d.columns}×${d.rows} + ${d.encoders} molettes)` : ` (${d.columns}×${d.rows})`));
    o.value = d.id;
    if (d.id === deck.model) o.selected = true;
    sel.append(o);
  }
  sel.addEventListener("change", () => {
    deck.model = sel.value;
    if (sel.value) localStorage.setItem(DECK_MODEL_KEY, sel.value);
    else localStorage.removeItem(DECK_MODEL_KEY);
    deck.shape = deckShape();
    buildTabs(); // les pages changent avec le modèle
    showPage("deck");
  });
  return sel;
}

// Mode opérateur et siège retenus pour la place du joueur, avec les délais du changement de page (DeckCore.Tracker).
const deckOperator = () => (deck.tracker ? deck.tracker.published.operator : null);
const deckSeat = () => (deck.tracker ? deck.tracker.published.seat : null);
// Énergie du vaisseau coupée, relue seulement quand aucun doigt ne tient une touche : elle reste sous lui.
function deckNoPower() {
  if (!held.any()) deck.noPower = DeckCore.powerOff(readCtx());
  return deck.noPower;
}

// Une touche de la grille ; live : ce qui se redessine, { r, k, needs, clock }, null pour une place vide.
function deckKey(k, x, y, ctx) {
  const group = !!k && ["annunciators", "flight-core", "mode-tabs", "power-circuit", "switch-row", "action-row", "weapon-rack", "shield-screen", "vitals-strip", "group-tabs", "countermeasures", "salvage-head"].includes(k.kind); // pas un bouton : à lire, ou un bloc qui a ses zones à toucher (zones)
  const b = el(group ? "div" : "button", "dk-key");
  if (ctx.draw) b.dataset.slot = x; else { b.dataset.x = x; b.dataset.y = y; } // slot : place dans un bloc
  const make = k && KEY_KINDS[ctx.draw || k.kind]; // draw : un autre dessin pour la touche, dans un bloc
  if (!make) { b.classList.add("empty"); b.disabled = true; b.setAttribute("aria-label", "Touche vide"); return { b, k, live: null }; }
  const r = make(k, ctx);
  b.dataset.kind = k.kind;
  if (r.danger) b.classList.add("danger");
  if (r.danger && !r.sign) b.classList.add("unsigned"); // hachures, mais lettrage du thème
  if (r.cap) b.classList.add("cap"); // grande touche en photo (themes.css)
  b.append(r.svg);
  b.title = r.title || "";
  b.setAttribute("aria-label", r.title || k.kind);
  if (group) b.setAttribute("role", "group");
  for (const z of r.zones || []) bindPress(z.node, z.press || null, z.long, z.slide);
  if (r.press || r.long || r.slide) bindPress(b, r.press, r.long || k.long, r.slide);
  if (!r.press && k.kind !== "trigger") b.classList.add("passive"); // se lit ; seuls un appui long ou un glissé peuvent agir
  return { b, k, live: { r, k, needs: keyNeeds(k), clock: keyRunsOnClock(k) } };
}

// Grille des touches. keys : celles qui se redessinent. setMode met dans la zone Mode OP les touches
// d'un mode opérateur, sous la page celles du groupe d'émotes ouvert, et vide la place de celles qui n'y servent pas (DeckCore.keyShown), sans toucher
// aux autres ; il renvoie true si une touche a changé. Un bloc qui a ses propres touches (setMode, keys : bloc MODE OP) refait les siennes.
function deckKeys(m, page) {
  const grid = el("div", "dk-grid"), keys = [], cells = new Map(), ctx = { model: m, page };
  if (DeckCore.hasTabs(page)) grid.classList.add("tabbed"); // 1re rangée plus haute : les onglets, puis les touches du mode
  const { columns } = DeckCore.pageGrid(m, page), rows = DeckCore.gridRows(m, page), zone = DeckCore.zonePlaces(page), { span, tall, covered } = DeckCore.wideKeys(page.keys, columns, zone);
  const back = { x: 0, y: 0, kind: "back" }, groups = new Map((page.groups || []).map((g) => [g.name, DeckCore.groupKeys(page, columns, g)]));
  let mode = null, hidden = "", opened = "";
  const lives = () => [...cells.values()].map((c) => c.live).filter(Boolean);
  const drawBlocks = (redo, ...place) => {
    const changed = redo | lives().filter((l) => l.r.setMode && l.r.setMode(...place, (k, draw) => deckKey(k, k.x, k.y, { ...ctx, draw }))).length;
    if (changed) keys.splice(0, keys.length, ...lives().flatMap((l) => (l.r.keys ? [l, ...l.r.keys()] : [l])));
    return !!changed;
  };
  const setMode = (operator, seat, noPower) => {
    // Sans énergie, la zone revient aux touches de la page, sans celles du mode.
    const next = noPower ? "" : DeckCore.zoneMode(page, operator);
    const all = DeckCore.modeKeys(page, next), shown = all.filter((k) => DeckCore.keyShown(k, operator, seat, page, noPower));
    const without = all.filter((k) => !shown.includes(k)).map((k) => k.x + "," + k.y).join(" ");
    const open = groups.has(deck.group) ? deck.group : "", extra = groups.get(open) || [];
    if (next === mode && without === hidden && open === opened) return drawBlocks(false, operator, seat, noPower);
    mode = next; hidden = without; opened = open;
    const byPos = new Map([...shown, ...extra].map((k) => [k.x + "," + k.y, k]));
    const bottom = Math.max(rows, ...extra.map((k) => k.y + 1)); // Mobile : des rangées de plus, le temps du groupe
    for (const [at, c] of cells) if (Number(at.split(",")[1]) >= bottom) { c.b.remove(); cells.delete(at); }
    if (page.folder && !byPos.has("0,0")) byPos.set("0,0", back);
    for (let y = 0; y < bottom; y++) for (let x = 0; x < columns; x++) {
      const at = x + "," + y, old = cells.get(at);
      if (covered.has(at)) continue; // sous une touche large
      if (old && old.k === byPos.get(at)) { if (zone.has(at)) old.b.dataset.zone = mode || "defaut"; continue; }
      const cell = deckKey(byPos.get(at), x, y, ctx);
      if (span.has(at)) { cell.b.style.setProperty("--w", span.get(at)); cell.b.classList.add("wide"); } // garde sa largeur, même vide
      const row = byPos.get(at), slots = row && row.kind === "switch-row" ? row.fields.length : 0;
      if (slots && slots < span.get(at)) { cell.b.style.setProperty("--slots", slots); cell.b.classList.add("centered"); } // une case par interrupteur, pas plus
      if (tall.has(at)) { cell.b.style.setProperty("--h", tall.get(at)); cell.b.classList.add("tall"); } // et sa hauteur
      if (zone.has(at)) cell.b.dataset.zone = mode || "defaut";
      if (extra.includes(cell.k)) cell.b.dataset.group = open;
      if (old) old.b.replaceWith(cell.b); else grid.append(cell.b);
      cells.set(at, cell);
    }
    drawBlocks(true, operator, seat, noPower);
    drawLogo();
    return true;
  };
  // Décor des habillages (themes.css), à regarder, jamais à toucher : il s'efface quand un mode met ses touches à sa place.
  const place = DeckCore.logoPlace(page, columns, (x, y) => y < rows && !covered.has(x + "," + y) && !page.keys.some((k) => k.x === x && k.y === y));
  const logo = place === null ? null : makeLogo(place.high);
  const drawLogo = () => {
    if (!logo) return;
    const b = cells.get(place.x + ",0"), show = !b.k && !cells.get(place.x + 1 + ",0").k;
    b.b.classList.toggle("has-logo", show);
    if (show) b.b.append(logo); else logo.remove();
  };
  setMode(deckOperator(), deckSeat(), deck.noPower);
  return { grid, keys, setMode };
}

// Molettes et bande tactile ; row est null sur un modèle ou une page sans molettes.
function deckDials(m, page) {
  const dl = DeckCore.dialLayout(m, page), dials = [];
  if (!dl) return { row: null, dials };
  const row = el("div", "dk-dials");
  row.classList.toggle("no-knobs", !dl.knobs);
  row.classList.toggle("low", dl.low);
  row.style.setProperty("--strip", dl.strip);
  // Bandes tactiles seules : celles de la page se partagent toute la largeur, sans trou. Avec des boutons,
  // chaque molette garde sa place.
  const places = dl.knobs ? Array.from({ length: m.encoders }, (_, i) => page.dials.find((x) => x.at === i)) : [...page.dials].sort((a, b) => a.at - b.at);
  row.style.setProperty("--dials", places.length);
  for (const [i, d] of places.entries()) {
    if (!d) { row.append(el("div", "dk-dial empty")); continue; }
    const dial = makeDial(d, m.id + ":" + page.name + ":" + i, dl.knobs);
    dials.push(dial);
    row.append(dial.node);
  }
  return { row, dials };
}

// Historique des jauges « graph » : un point toutes les 500 ms.
function deckHistory(keys) {
  let last = 0;
  return (now, rc) => {
    if (now - last <= 500) return;
    last = now;
    for (const { k } of keys) {
      if (k.kind !== "gauge" || !k.settings || k.settings.visual !== "graph") continue;
      const f = fieldOf(k.field), h = deck.history.get(k.field) || [];
      h.push(DeckCore.ratio(f, DeckCore.read(f, rc), k.settings) ?? 0);
      if (h.length > Number(k.settings.graph_points || 30)) h.shift();
      deck.history.set(k.field, h);
    }
  };
}

// Taille des touches : la façade tient dans la largeur et la hauteur disponibles, head px en moins
// pour le choix du modèle. nodes : la façade, puis les cartes de la page, qui suivent la même taille.
function fitDeck(nodes, m, page, head) {
  const apply = () => {
    // #page a déjà sa taille : tout l'écran moins le rail ou la barre des onglets. Ses marges ne sont pas
    // à prendre : en plein écran sur iPad, l'une d'elles laisse la place de la croix de Safari.
    const box = $("#page"), s = getComputedStyle(box), px = (side) => parseFloat(s["padding" + side]) || 0;
    const w = box.clientWidth - px("Left") - px("Right"), h = box.clientHeight - px("Top") - px("Bottom") - head;
    const k = DeckCore.keySize(m, page, w, h);
    for (const n of nodes) n.style.setProperty("--k", k + "px");
    // Page étroite : les flèches des molettes se recouvriraient. On tourne alors en glissant sur la bande.
    nodes[0].classList.toggle("tight", !DeckCore.knobsFit(m, w, k));
  };
  // Calculé tout de suite, avant l'insertion dans la page.
  apply();
  fitDeck.apply = apply; // refait par deckScreenChanged
}

// Icônes des onglets des pages du Deck, dans le style des autres onglets
// (24×24, formes pleines). Les pages retirées gardent la leur pour un deck.json personnalisé.
const DECK_TAB_ICONS = {
  "Flight": "deck-pilote", "Ship": "deck-bord", "Ship Weapons": "deck-armes", "Ship IFCS": "deck-ifcs",
  "On Foot": "deck-a-pied", "Misc": "deck-divers", "Social": "deck-social", "Mining": "minage", "Salvage": "salvage", "Scanning": "deck-scan",
};

// Pastille d'état du jeu : montre si le changement automatique est coupé dès que le Deck est chargé.
if (typeof updateAutoChip === "function") updateAutoChip();
