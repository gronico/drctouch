// DRCTouch : onglet Deck. Un Stream Deck dans le navigateur, avec les profils
// de StarDeck (plugin Stream Deck officiel de CIG) importés par
// scripts/import-stardeck.py : touches vivantes (jauges, voyants,
// interrupteurs, instruments, mode maître, quantique…), molettes et bande
// tactile des Stream Deck + et + XL, pages PILOT, SHIP, WEP, IFCS, SELF,
// SOCIAL, MINE, SALV, SCAN choisies toutes seules selon la place du joueur,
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
  model: localStorage.getItem(DECK_MODEL_KEY) || "",
  auto: localStorage.getItem(DECK_AUTO_KEY) !== "0",
  page: localStorage.getItem(DECK_PAGE_KEY) || "",
  manual: null, // page ouverte à la main : { name, since, resolved }
  tracker: null, ctx: null, history: new Map(), dialTabs: {}, dialStyles: {},
  deadSince: 0, healthWasZero: false, lastEventSeen: null,
};

// ---------- Données ----------

function loadDeckData() {
  if (deck.data || deck.loading) return deck.loading;
  deck.loading = fetch("/api/deck", { cache: "no-cache" })
    .then((r) => { if (!r.ok) throw new Error("deck.json absent (" + r.status + ")"); return r.json(); })
    .then((d) => {
      deck.data = d; deck.tracker = new DeckCore.Tracker(d.switch);
      if (app.hello && typeof buildTabs === "function") buildTabs(); // onglets des pages du Deck
      return d;
    })
    .catch((e) => { deck.error = e.message; deck.loading = null; throw e; });
  return deck.loading;
}

// Hauteur prise sur la page du Deck par le choix du modèle et l'espace dessous.
const DECK_HEAD_H = 56;
// Marges de la page du Deck, en haut et en bas (style.css) : pour l'estimation, avant tout dessin.
const DECK_PAD = 8;
const deckModel = () => {
  const ds = (deck.data && deck.data.decks) || [];
  const chosen = ds.find((d) => d.id === deck.model);
  if (chosen) return chosen;
  const v = viewSize(), room = LayoutCore.room(v.w, v.h);
  return ds.find((d) => d.id === DeckCore.defaultDeck(ds, room.w, room.h - DECK_HEAD_H - DECK_PAD)) || ds[0];
};
const deckPage = (m) => m.pages.find((p) => p.name === deck.page) || m.pages[0];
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
  const p = deckPage(m);
  return p.folder && p.parent ? p.parent : p.name;
}

// Ouvre une page du Deck. Choisie à la main (onglet ou touche), elle fait aussi
// revenir au Deck depuis Vaisseau, Diagnostic ou Debug.
function deckOpenPage(name, byHand) {
  const m = deckModel();
  if (!m || !m.pages.some((p) => p.name === name)) return;
  if (byHand) deck.manual = { name, since: Date.now(), resolved: deckResolved() };
  deck.page = name;
  localStorage.setItem(DECK_PAGE_KEY, name);
  if (app.page === "deck" || byHand) showPage("deck");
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
  return deck.tracker ? DeckCore.pickPage(deckModel(), DeckCore.resolve(deck.data.switch, deck.tracker.published)) : null;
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
  const m = deckModel();
  const page = deckPage(m);
  deck.page = page.name;

  // Barre : modèle et état.
  const bar = el("div", "dk-bar");
  const sel = el("select", "dk-model");
  sel.setAttribute("aria-label", "Modèle de Stream Deck");
  for (const d of deck.data.decks) {
    const o = el("option", "", d.label + (d.encoders ? ` (${d.columns}×${d.rows} + ${d.encoders} molettes)` : ` (${d.columns}×${d.rows})`));
    o.value = d.id;
    if (d.id === m.id) o.selected = true;
    sel.append(o);
  }
  sel.addEventListener("change", () => {
    deck.model = sel.value;
    localStorage.setItem(DECK_MODEL_KEY, sel.value);
    buildTabs(); // les pages changent avec le modèle
    showPage("deck");
  });
  // Les pages du Deck sont dans la barre principale (buildTabs dans nav.js). Le changement
  // de page automatique se coupe et se rallume par la pastille d'état du jeu (toggleAuto).
  const info = el("span", "dk-info");
  bar.append(sel, info);
  node.append(bar);

  // Façade du Stream Deck.
  const face = el("div", "dk-face");
  face.style.setProperty("--cols", m.columns);
  face.style.setProperty("--rows", m.rows);
  const grid = el("div", "dk-grid");
  const keys = [];
  const ctx = { model: m, page };
  const byPos = new Map(page.keys.map((k) => [k.x + "," + k.y, k]));
  if (page.folder && !byPos.has("0,0")) byPos.set("0,0", { x: 0, y: 0, kind: "back" });
  const needs = new Set(["actor.state", "actor.vitals.health", "vehicle.type", "vehicle.flight.instruments.altitude", "game"]);
  for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.columns; x++) {
    const k = byPos.get(x + "," + y);
    const b = el("button", "dk-key");
    b.dataset.x = x; b.dataset.y = y;
    const make = k && KEY_KINDS[k.kind];
    if (!make) { b.classList.add("empty"); b.disabled = true; b.setAttribute("aria-label", "Touche vide"); grid.append(b); continue; }
    const r = make(k, ctx);
    b.dataset.kind = k.kind;
    if (r.danger) b.classList.add("danger");
    b.append(r.svg);
    b.title = r.title || "";
    b.setAttribute("aria-label", r.title || k.kind);
    if (r.press) bindPress(b, r.press, ["page", "folder", "back"].includes(k.kind)); else b.classList.add("passive");
    const reads = keyNeeds(k);
    for (const p of reads) needs.add(p);
    keys.push({ r, k, needs: reads, clock: keyRunsOnClock(k) });
    grid.append(b);
  }
  face.append(grid);

  // Molettes et bande tactile.
  const dials = [];
  const dl = DeckCore.dialLayout(m);
  if (dl) {
    const row = el("div", "dk-dials");
    row.classList.toggle("no-knobs", !dl.knobs);
    row.style.setProperty("--dials", m.encoders);
    row.style.setProperty("--strip", dl.strip);
    for (let i = 0; i < m.encoders; i++) {
      const d = (page.dials || []).find((x) => x.at === i);
      if (!d) { row.append(el("div", "dk-dial empty")); continue; }
      const dial = makeDial(d, m.id + ":" + page.name + ":" + i, dl.knobs);
      for (const p of dial.needs || []) needs.add(p);
      dials.push(dial);
      row.append(dial.node);
    }
    face.append(row);
  }
  node.append(face);
  fitDeck(face, m);

  let lastHist = 0;
  widgets.push({
    node,
    // Une touche se redessine si l'un de ses chemins a changé (updateWidgets, app.js) ; sans
    // changes, toutes.
    update(changes) {
      const now = Date.now();
      deckAutoSwitch(now);
      if (app.page !== "deck" || deck.page !== page.name) return; // page remplacée
      const rc = readCtx();
      // Historique des jauges « graph » : un point toutes les 500 ms.
      if (now - lastHist > 500) {
        lastHist = now;
        for (const x of keys) if (x.k.kind === "gauge" && x.k.settings && x.k.settings.visual === "graph") {
          const f = fieldOf(x.k.field), r = DeckCore.ratio(f, DeckCore.read(f, rc), x.k.settings);
          const h = deck.history.get(x.k.field) || [];
          h.push(r ?? 0);
          if (h.length > Number(x.k.settings.graph_points || 30)) h.shift();
          deck.history.set(x.k.field, h);
        }
      }
      const due = (x) => !changes || x.clock || ValuesCore.touches(changes, x.needs);
      for (const x of keys) if (due(x)) x.r.update(rc);
      for (const d of dials) if (due(d)) d.update(rc);
      const state = deckFaceState(), offline = state === "offline", stale = state === "stale";
      face.classList.toggle("offline", offline);
      face.classList.toggle("stale", stale);
      face.classList.toggle("dead", deckLife(now));
      const pl = deck.tracker ? deck.tracker.published : null;
      const where = pl && pl.regime !== "unknown"
        ? { on_foot: "à pied", eva: "en EVA", vehicle_atmo: "en vaisseau (atmosphère)", vehicle_space: "en vaisseau (espace)" }[pl.regime] +
          (pl.seat ? ", " + { pilot: "pilote", gunner: "artilleur", crew: "équipage" }[pl.seat] : "") +
          (pl.operator ? " · " + enumFr(pl.operator).toLowerCase() : "")
        : "place inconnue";
      setText(info, (offline ? "HORS LIGNE · " : stale ? "FIGÉ · " : "") + where + (deck.manual ? " · page choisie à la main" : ""));
    },
  });
  return { widgets, paths: [...needs] };
}

// Taille des touches : la façade tient dans la largeur et la hauteur disponibles.
function fitDeck(face, m) {
  const apply = () => {
    // #page a déjà sa taille : tout l'écran moins le rail ou la barre des onglets. Ses marges ne sont pas
    // à prendre : en plein écran sur iPad, l'une d'elles laisse la place de la croix de Safari.
    const page = $("#page"), s = getComputedStyle(page), px = (side) => parseFloat(s["padding" + side]) || 0;
    const w = page.clientWidth - px("Left") - px("Right"), h = page.clientHeight - px("Top") - px("Bottom") - DECK_HEAD_H;
    // En unités de touche (DeckCore.faceUnits) : touches, espaces, bord, molettes.
    const { across, down } = DeckCore.faceUnits(m);
    const k = Math.max(40, Math.min(150, Math.floor(Math.min(w / across, h / down))));
    face.style.setProperty("--k", k + "px");
    // Page étroite : les flèches des molettes se recouvriraient. On tourne alors en glissant sur la bande.
    face.classList.toggle("tight", !DeckCore.knobsFit(m, w, k));
  };
  // Calculé tout de suite, avant l'insertion dans la page.
  apply();
  fitDeck.apply = apply;
  if (!fitDeck.bound) {
    fitDeck.bound = true;
    window.addEventListener("resize", () => { if (app.page === "deck" && fitDeck.apply) fitDeck.apply(); });
    window.addEventListener("drctouch-rotation", () => { if (app.page === "deck" && fitDeck.apply) fitDeck.apply(); });
  }
}

// Icônes des onglets des pages du Deck, dans le style des autres onglets
// (24×24, formes pleines). MINAGE et RÉCUP reprennent celles des anciennes pages.
const DECK_TAB_ICONS = {
  "Flight": "deck-pilote", "Ship": "deck-bord", "Ship Weapons": "deck-armes", "Ship IFCS": "deck-ifcs",
  "On Foot": "deck-a-pied", "Social": "deck-social", "Mining": "minage", "Salvage": "salvage", "Scanning": "deck-scan",
};

// Pastille d'état du jeu : montre si le changement automatique est coupé dès que le Deck est chargé.
if (typeof updateAutoChip === "function") updateAutoChip();
