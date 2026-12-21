// DRCTouch : onglet Deck. Un Stream Deck dans le navigateur, avec les profils
// de StarDeck (plugin Stream Deck officiel de CIG) importés par
// scripts/import-stardeck.py : touches vivantes (jauges, voyants,
// interrupteurs, instruments, mode maître, quantique…), molettes et bande
// tactile des Stream Deck + et + XL, pages PILOT, SHIP, WEP, IFCS, SELF,
// SOCIAL, MINE, SALV, SCAN choisies toutes seules selon la place du joueur,
// états OFFLINE et STALE, teinte rouge à la mort du personnage.
// Chargé après app.js (el, send, app, toast, pending…) et deck-core.js.
// Les textes venant du jeu passent par textContent, jamais en HTML brut.
"use strict";

const DECK_PAGE = { id: "deck", title: "Deck", icon: "deck" };
const DECK_MODEL_KEY = "drctouch.deck.modele";
const DECK_AUTO_KEY = "drctouch.deck.auto";
const DECK_PAGE_KEY = "drctouch.deck.page";
const SVGNS = "http://www.w3.org/2000/svg";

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

const deckModel = () => {
  const ds = (deck.data && deck.data.decks) || [];
  return ds.find((d) => d.id === deck.model) || ds.find((d) => d.id === DeckCore.defaultDeck(ds, viewSize().w, viewSize().h - 120)) || ds[0];
};
const deckPage = (m) => m.pages.find((p) => p.name === deck.page) || m.pages[0];
const fieldOf = (id) => (deck.data.fields || {})[id];
const actionLabel = (name) => ((deck.data.actions || {})[name] || {}).label || String(name || "").toUpperCase();
const sdkButton = (name) => (name ? "sdk:" + name : "");

// Contexte de lecture : valeurs, préfixes présents, champs facultatifs du schéma.
let deckOptional = null;
function readCtx() {
  if (!deckOptional) {
    deckOptional = new Set(((app.hello && app.hello.debug && app.hello.debug.telemetry) || []).filter((x) => x.optional).map((x) => x.path));
  }
  return { values: app.values, present: DeckCore.presence(app.values), optional: deckOptional };
}

// ---------- Dessin SVG ----------

function sv(tag, attrs, parent) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
  if (parent) parent.append(n);
  return n;
}
function svText(parent, x, y, size, cls) {
  return sv("text", { x, y, "font-size": size, "text-anchor": "middle", class: cls || "" }, parent);
}
function setText(node, t) { t = String(t ?? ""); if (node.textContent !== t) node.textContent = t; }
function setAttr(node, k, v) { v = String(v); if (node.getAttribute(k) !== v) node.setAttribute(k, v); }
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
  let down = null;
  node.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    try { node.setPointerCapture(ev.pointerId); } catch (_) { /* pointeur synthétique */ }
    const r = which();
    if (!r) return;
    if (r.local) { r.local(); node.classList.add("flash-ok"); setTimeout(() => node.classList.remove("flash-ok"), 200); return; }
    if (ro) return;
    const def = (app.hello.buttons || {})[r.button];
    if (!def) { toast("Action indisponible : " + r.button.replace(/^sdk:/, "")); return; }
    down = { button: r.button, def };
    node.classList.add("pressed");
    if (def.protect) { node.classList.add("holding"); node.style.setProperty("--hold", (def.hold_ms || 1500) + "ms"); }
    if (navigator.vibrate) navigator.vibrate(15);
    const id = ++app.reqId;
    pending.set(id, node);
    pending.set(r.button, node);
    send({ t: "press", button: r.button, id });
  });
  const up = () => {
    if (!down) return;
    const d = down;
    down = null;
    node.classList.remove("pressed", "holding");
    if (d.def.protect || d.def.mode === "hold") send({ t: "release", button: d.button });
  };
  node.addEventListener("pointerup", up);
  node.addEventListener("pointercancel", up);
  node.addEventListener("lostpointercapture", up);
  node.addEventListener("contextmenu", (ev) => ev.preventDefault());
}

// ---------- Touches ----------

// Chaque fabrique renvoie { svg, update(rc), press? } ; rc = contexte de lecture.
function keyFrame(cls) {
  const svg = sv("svg", { viewBox: "0 0 72 72", class: "dk-svg " + (cls || ""), "aria-hidden": "true" });
  return svg;
}

const KEY_KINDS = {
  trigger(k) {
    const svg = keyFrame("dk-trigger");
    const name = k.game_action;
    const label = k.label || actionLabel(name);
    const act = (deck.data.actions || {})[name] || {};
    const cat = (act.category || "").toUpperCase();
    // Icône de l'action (assets.toml de StarDeck), en rouge pour les dangereuses ;
    // sans icône, le rond bleu.
    const glyph = DeckCore.actionGlyph(deck.data.actions, name);
    if (glyph) svIcon(svg, glyph, 20, 6, 32, act.danger ? "danger" : "");
    else {
      sv("circle", { cx: 36, cy: 26, r: 11, class: "dk-glyph" }, svg);
      sv("circle", { cx: 36, cy: 26, r: 4, class: "dk-glyph-dot" }, svg);
    }
    const t = svText(svg, 36, 52, 12, "dk-label");
    fitText(t, label, 12, 64);
    const c = svText(svg, 36, 65, 7, "dk-sub");
    setText(c, cat);
    const held = k.settings && k.settings.press_hold === "held";
    return { svg, title: label, press: () => ({ button: sdkButton(name) }), held, update() {} };
  },

  "state-toggle"(k) {
    const f = fieldOf(k.field) || {};
    const svg = keyFrame("dk-toggle");
    const lbl = svText(svg, 36, 14, 10, "dk-label");
    fitText(lbl, k.label || f.label || k.field, 10, 64);
    // Icône de l'action liée (comme les images d'état de StarDeck), teinte selon
    // l'état ; sans icône, l'interrupteur à glissière.
    const glyph = DeckCore.toggleGlyph(f, deck.data.actions);
    const track = glyph ? null : sv("rect", { x: 14, y: 26, width: 44, height: 20, rx: 10, class: "dk-track" }, svg);
    const knob = glyph ? null : sv("circle", { cx: 24, cy: 36, r: 7, class: "dk-knob" }, svg);
    if (glyph) svIcon(svg, glyph, 22, 20, 28, "dk-toggle-icon");
    const st = svText(svg, 36, 63, 10, "dk-state");
    let state = "unknown";
    return {
      svg, title: f.long || f.label,
      // Bascule : une seule action. Cycle (transformation) : sortir si rentré, rentrer sinon.
      press: () => (f.toggle ? { button: sdkButton(f.toggle) }
        : f.cycle ? { button: sdkButton(state === "on" || state === "deploying" ? f.cycle.back : f.cycle.forward) } : null),
      update(rc) {
        const s = DeckCore.toggleState(f, DeckCore.read(f, rc));
        state = s;
        svg.dataset.state = s;
        if (knob) setAttr(knob, "cx", s === "on" ? 48 : s === "deploying" || s === "retracting" ? 36 : 24);
        setText(st, { on: "ON", off: "OFF", deploying: "DÉPLOIE", retracting: "RENTRE", na: "N/I", unknown: "---" }[s]);
        void track;
      },
    };
  },

  gauge(k) {
    const f = fieldOf(k.field) || {};
    const st = k.settings || {};
    const visual = st.visual || "number";
    const svg = keyFrame("dk-gauge dk-vis-" + visual);
    const lbl = svText(svg, 36, 13, 10, "dk-label");
    fitText(lbl, st.label_text || f.label || k.field, 10, 64);
    let draw = () => {};
    if (visual === "progress") {
      const segs = st.progress_style === "segments";
      const side = st.progress_layout === "side";
      const box = side ? { x: 56, y: 18, w: 10, h: 48 } : { x: 6, y: 18, w: 60, h: 48 };
      sv("rect", { x: box.x, y: box.y, width: box.w, height: box.h, rx: 3, class: "dk-bar-bg" }, svg);
      const parts = [];
      const n = segs ? 10 : 1;
      for (let i = 0; i < n; i++) {
        const h = box.h / n;
        parts.push(sv("rect", { x: box.x + 1, y: box.y + box.h - (i + 1) * h + (segs ? 1 : 0), width: box.w - 2, height: segs ? h - 2 : 0, rx: 2, class: "dk-bar" }, svg));
      }
      draw = (r, color) => {
        if (segs) parts.forEach((p, i) => { setAttr(p, "opacity", r !== null && (i + 0.5) / n <= r ? 1 : 0.12); setAttr(p, "fill", color); });
        else { const h = Math.max(0, (r || 0) * (box.h - 2)); setAttr(parts[0], "y", box.y + box.h - 1 - h); setAttr(parts[0], "height", h); setAttr(parts[0], "fill", color); }
      };
    } else if (visual === "ring" || visual === "led_arc") {
      sv("path", { d: arcPath(36, 41, 22, -135, 135), class: "dk-ring-bg" }, svg);
      const arc = sv("path", { d: "", class: "dk-ring" }, svg);
      const leds = [];
      if (visual === "led_arc") for (let i = 0; i < 12; i++) {
        const a = -135 + (i + 0.5) * (270 / 12);
        leds.push(sv("circle", { cx: 36 + 22 * Math.sin((a * Math.PI) / 180), cy: 41 - 22 * Math.cos((a * Math.PI) / 180), r: 3, class: "dk-led" }, svg));
      }
      draw = (r, color) => {
        if (leds.length) { leds.forEach((l, i) => { setAttr(l, "opacity", r !== null && (i + 0.5) / 12 <= r ? 1 : 0.15); setAttr(l, "fill", color); }); return; }
        setAttr(arc, "d", r > 0 ? arcPath(36, 41, 22, -135, -135 + 270 * r) : "");
        setAttr(arc, "stroke", color);
      };
    } else if (visual === "graph") {
      const line = sv("polyline", { points: "", class: "dk-graph" }, svg);
      draw = (r, color) => {
        const h = deck.history.get(k.field) || [];
        const pts = h.map((v, i) => `${(6 + (i * 60) / Math.max(1, h.length - 1)).toFixed(1)},${(66 - v * 44).toFixed(1)}`);
        setAttr(line, "points", pts.join(" "));
        setAttr(line, "stroke", color);
      };
    }
    const big = visual === "number" || visual === "graph";
    const val = svText(svg, visual === "progress" && st.progress_layout === "side" ? 30 : 36, big ? 45 : visual === "progress" ? 48 : 47, big ? 20 : 14, "dk-value");
    return {
      svg, title: f.long || f.label,
      press: () => (st.press_kind === "game" && st.press_action ? { button: sdkButton(st.press_action) } : null),
      update(rc) {
        const raw = DeckCore.read(f, rc);
        const lv = DeckCore.level(f, raw, st);
        const color = st.accent_color && !lv ? st.accent_color : LEVEL_COLOR[lv];
        fitText(val, DeckCore.format(f, raw, "key"), big ? 20 : 14, visual === "progress" && st.progress_layout === "side" ? 46 : 64);
        svg.dataset.level = lv;
        draw(DeckCore.ratio(f, raw, st), color);
      },
    };
  },

  annunciator(k) {
    const f = fieldOf(k.field) || {};
    const svg = keyFrame("dk-ann");
    sv("rect", { x: 5, y: 5, width: 62, height: 62, rx: 6, class: "dk-lamp" }, svg);
    const t = svText(svg, 36, 44, 18, "dk-lamp-text");
    fitText(t, k.label || f.label || k.field, 18, 56);
    return {
      svg, title: f.long,
      update(rc) {
        const a = DeckCore.annunciator(DeckCore.read(f, rc));
        svg.dataset.lamp = a.lamp;
        svg.classList.toggle("flash", a.flash);
      },
    };
  },

  page(k, ctx) {
    const svg = keyFrame("dk-pagekey");
    const target = ctx.model.pages.find((p) => p.name === k.target);
    const arrow = !!(k.settings && k.settings.nav_arrow);
    const t = svText(svg, arrow ? 32 : 36, 42, 15, "dk-page-label");
    fitText(t, k.label || (target ? target.label : k.target), 15, arrow ? 52 : 62);
    if (arrow) sv("path", { d: "M61 30l6 6-6 6", class: "dk-arrow" }, svg);
    const pages = [k.target, ...(k.also || [])];
    return {
      svg, title: "Page " + (target ? target.label : k.target),
      press: () => ({ local: () => deckOpenPage(k.target, true) }),
      update() { svg.classList.toggle("current", pages.includes(deck.page)); },
    };
  },

  folder(k, ctx) {
    const svg = keyFrame("dk-folder");
    const target = ctx.model.pages.find((p) => p.name === k.target);
    // Comme la touche dossier de StarDeck (xtask folder_art.rs) : l'icône du
    // dossier au-dessus du nom, l'étiquette DOSSIER en haut à droite.
    const icon = DeckCore.iconHref(target && target.icon);
    if (icon) {
      sv("path", { d: "M8 5h3l1 1h4v5H8z", class: "dk-folder-tag" }, svg);
      setText(svText(svg, 44, 11, 7, "dk-sub"), "DOSSIER");
      svIcon(svg, icon, 22, 17, 28, "");
    } else sv("path", { d: "M20 22h12l4 5h16v20H20z", class: "dk-glyph" }, svg);
    const t = svText(svg, 36, 62, 11, "dk-label");
    fitText(t, target ? target.label : k.target, 11, 64);
    return { svg, title: "Dossier " + k.target, press: () => ({ local: () => deckOpenPage(k.target, true) }), update() {} };
  },

  back(k, ctx) {
    const svg = keyFrame("dk-folder dk-back");
    sv("path", { d: "M42 22l-14 14 14 14", class: "dk-arrow big" }, svg);
    const t = svText(svg, 36, 64, 9, "dk-sub");
    setText(t, "RETOUR");
    return { svg, title: "Retour", press: () => ({ local: () => deckOpenPage(ctx.page.parent, true) }), update() {} };
  },

  status() {
    const svg = keyFrame("dk-status");
    // Emblème de StarDeck en filigrane (touche Game de StarDeck), de la couleur de l'état.
    svIcon(svg, DeckCore.iconHref(DeckCore.EMBLEM), 14, 18, 44, "dk-emblem");
    const top = svText(svg, 36, 14, 9, "dk-label");
    setText(top, "JEU");
    const val = svText(svg, 36, 42, 13, "dk-value");
    const sub = svText(svg, 36, 62, 9, "dk-sub");
    return {
      svg, title: "Liaison et état du jeu",
      update(rc) {
        const link = (app.link && app.link.state) || "";
        let text = "HORS LIGNE", cls = "bad";
        if (link === "connected") {
          const gs = rc.values["game.state"];
          text = { IN_GAME: "EN JEU", LOADING: "CHARGEMENT", FRONT_END: "MENU" }[gs] || "EN LIGNE";
          cls = gs === "IN_GAME" ? "ok" : "warn";
          if (deckStale()) { text = "FIGÉ"; cls = "warn"; }
        } else if (link === "connecting") { text = "ATTENTE"; cls = "warn"; }
        fitText(val, text, 13, 62);
        svg.dataset.level = cls;
        const fps = rc.values["game.debug.fps"];
        setText(sub, typeof fps === "number" ? `${Math.round(fps)} FPS` : ($("#latency").textContent || ""));
      },
    };
  },

  boost(k) {
    const f = fieldOf("boost_reserves") || {}, fo = fieldOf("boost_output") || {}, fe = fieldOf("boost_engaged") || {}, fc = fieldOf("boost_critical") || {};
    const svg = keyFrame("dk-boost");
    const lbl = svText(svg, 30, 14, 10, "dk-label");
    setText(lbl, "BOOST");
    sv("rect", { x: 56, y: 6, width: 10, height: 60, rx: 3, class: "dk-bar-bg" }, svg);
    const segs = [];
    for (let i = 0; i < 10; i++) segs.push(sv("rect", { x: 57, y: 6 + 60 - (i + 1) * 6 + 1, width: 8, height: 4, rx: 1, class: "dk-bar" }, svg));
    const val = svText(svg, 30, 45, 18, "dk-value");
    const sub = svText(svg, 30, 63, 8, "dk-sub");
    return {
      svg, title: "Boost",
      update(rc) {
        const engaged = (DeckCore.read(fe, rc) || {}).v === true, crit = (DeckCore.read(fc, rc) || {}).v === true;
        const raw = DeckCore.read(engaged ? fo : f, rc);
        const r = DeckCore.ratio(f, raw) ?? 0;
        setText(val, raw ? Math.round(r * 100) + "%" : DeckCore.NO_DATA);
        setText(sub, engaged ? "SORTIE" : "RÉSERVE");
        const color = crit ? "var(--bad)" : engaged ? "var(--warn)" : "var(--dk-accent)";
        segs.forEach((p, i) => { setAttr(p, "opacity", (i + 0.5) / 10 <= r ? 1 : 0.12); setAttr(p, "fill", color); });
        svg.classList.toggle("pulse", crit);
      },
    };
  },

  "flight-instrument"(k) {
    const metric = (k.settings && k.settings.fi_metric) || "speed";
    const id = { speed: "speed", heading: "heading", alt: "alt", altitude: "alt", radar_alt: "radar_alt", vsi: "vsi", density: "atmo_density", atmo: "atmo_density", g: "g_current" }[metric] || metric;
    const f = fieldOf(id) || {};
    const svg = keyFrame("dk-fi");
    const lbl = svText(svg, 36, 13, 10, "dk-label");
    setText(lbl, f.label || metric.toUpperCase());
    const graphic = k.settings && k.settings.fi_display === "graphic";
    let tape = null;
    if (metric === "heading" || graphic) {
      sv("rect", { x: 6, y: 52, width: 60, height: 12, rx: 2, class: "dk-bar-bg" }, svg);
      tape = sv("rect", { x: 7, y: 53, width: 0, height: 10, rx: 2, class: "dk-bar" }, svg);
    }
    const val = svText(svg, 36, tape ? 40 : 44, 20, "dk-value");
    const unit = svText(svg, 36, 64, 9, "dk-sub");
    if (!tape) setText(unit, f.unit || "");
    return {
      svg, title: f.long,
      update(rc) {
        const raw = DeckCore.read(f, rc);
        fitText(val, DeckCore.format(f, raw, "key"), 20, 64);
        if (tape) {
          const v = raw && raw.t === "num" ? raw.v : 0;
          const r = metric === "heading" ? (((v % 360) + 360) % 360) / 360 : metric === "density" || metric === "atmo" ? Math.min(1, v / 1.3) : DeckCore.ratio(f, raw) ?? 0;
          setAttr(tape, "width", (58 * r).toFixed(1));
        }
      },
    };
  },

  "master-mode"(k) {
    const f = fieldOf("master_mode") || {};
    const press = (k.settings && k.settings.mm_press) || "cycle";
    const svg = keyFrame("dk-mm");
    const lbl = svText(svg, 36, 13, 10, "dk-label");
    setText(lbl, "MODE");
    const val = svText(svg, 36, 44, 20, "dk-value");
    const nav = sv("rect", { x: 10, y: 54, width: 24, height: 8, rx: 2, class: "dk-seg" }, svg);
    const scm = sv("rect", { x: 38, y: 54, width: 24, height: 8, rx: 2, class: "dk-seg" }, svg);
    let mode = "";
    return {
      svg, title: "Mode maître",
      press: () => {
        const a = press === "nav" ? "v_master_mode_set_nav" : press === "scm" || press === "stealth" ? "v_master_mode_set_scm"
          : press === "nav_scm" ? (mode === "NAVIGATION" ? "v_master_mode_set_scm" : "v_master_mode_set_nav") : "v_master_mode_cycle";
        return { button: sdkButton(a) };
      },
      update(rc) {
        const raw = DeckCore.read(f, rc);
        mode = raw && raw.t === "enum" ? raw.v : "";
        fitText(val, raw ? DeckCore.format(f, raw, "key") : "---", 20, 62);
        nav.classList.toggle("lit", mode === "NAVIGATION");
        scm.classList.toggle("lit", mode === "SCM");
        svg.classList.toggle("spooling", rc.values["vehicle.master_mode.spooled"] === false && !!raw);
      },
    };
  },

  "operator-mode"(k) {
    const SHORT = { INACTIVE: "OFF", FLIGHT: "VOL", COMBAT: "CANONS", TURRET: "TOUR", MISSILE: "MSL", SCANNING: "SCAN", MINING: "MINAGE", QUANTUM_NAVIGATION: "QT", REFUEL: "RAVIT", SALVAGE: "RÉCUP" };
    const SET = { flight: "v_set_flight_mode", guns: "v_set_guns_mode", scan: "v_set_scan_mode", mining: "v_set_mining_mode", quantum: "v_set_quantum_mode", salvage: "v_set_salvage_mode", refuel: "v_set_refuel_mode" };
    const p = (k.settings && k.settings.om_press) || "forward";
    const svg = keyFrame("dk-om");
    const lbl = svText(svg, 36, 13, 10, "dk-label");
    setText(lbl, "MODE OP");
    const val = svText(svg, 36, 44, 18, "dk-value");
    const sub = svText(svg, 36, 63, 8, "dk-sub");
    return {
      svg, title: "Mode opérateur",
      press: () => ({ button: sdkButton(SET[p] || (p === "back" ? "v_operator_mode_cycle_back" : "v_operator_mode_cycle_forward")) }),
      update(rc) {
        const v = rc.values["actor.state.operator_mode"];
        fitText(val, v ? SHORT[v] || v : "---", 18, 62);
        setText(sub, v ? (ENUM_FR[v] || v).toUpperCase() : "");
      },
    };
  },

  "quantum-drive"() {
    const svg = keyFrame("dk-qd");
    const lbl = svText(svg, 36, 13, 10, "dk-label");
    setText(lbl, "QUANTIQUE");
    sv("path", { d: arcPath(36, 40, 17, 0, 360), class: "dk-ring-bg" }, svg);
    const arc = sv("path", { d: "", class: "dk-ring" }, svg);
    const val = svText(svg, 36, 44, 11, "dk-value");
    const sub = svText(svg, 36, 68, 8, "dk-sub");
    const eta = fieldOf("qt_eta") || {};
    return {
      svg, title: "Moteur quantique",
      press: () => ({ button: sdkButton("v_toggle_qdrive_engagement") }),
      update(rc) {
        const s = rc.values["vehicle.quantum_travel.state"];
        const text = { OFF: "OFF", IDLE: "PRÊT", ALIGNING: "ALIGN", TRAVELING: "EN ROUTE", COOLDOWN: "REFROID" }[s] || (rc.present.has("vehicle") ? "OFF" : "---");
        setText(val, text);
        svg.dataset.state = text;
        const r = s === "ALIGNING" ? Number(rc.values["vehicle.quantum_travel.spool_ratio"] || 0) : s === "TRAVELING" ? 1 : 0;
        setAttr(arc, "d", r > 0 ? arcPath(36, 40, 17, 0, 360 * Math.min(1, r)) : "");
        const dest = rc.values["vehicle.quantum_travel.destination.display_name"];
        const left = DeckCore.read(eta, rc);
        fitText(sub, s === "TRAVELING" && left && left.v ? DeckCore.format(eta, left, "key") : dest || "", 8, 66);
      },
    };
  },

  pilot() {
    const svg = keyFrame("dk-pilot");
    const lbl = svText(svg, 36, 13, 10, "dk-label");
    setText(lbl, "CRIMESTAT");
    // Sceau CrimeStat du jeu (StarDeck keys/pilot.rs), le niveau dans son disque.
    svIcon(svg, DeckCore.iconHref(DeckCore.CRIME_SEAL), 19, 17, 34, "dk-seal");
    const lvl = svText(svg, 36, 42, 12, "dk-seal-level");
    const name = svText(svg, 36, 64, 10, "dk-sub");
    return {
      svg, title: "Pilote",
      update(rc) {
        const cs = Number(rc.values["actor.state.crime_stat"] || 0);
        setText(lvl, cs > 0 ? String(cs) : "");
        svg.dataset.level = cs >= 3 ? "danger" : cs >= 1 ? "warning" : "";
        fitText(name, rc.values["actor.state.player_name"] || "---", 10, 66);
      },
    };
  },

  mission() {
    const svg = keyFrame("dk-mission");
    const lbl = svText(svg, 36, 13, 10, "dk-label");
    setText(lbl, "MISSION");
    const val = svText(svg, 36, 42, 18, "dk-value");
    const sub = svText(svg, 36, 62, 9, "dk-sub");
    return {
      svg, title: "Contrat suivi",
      update(rc) {
        const p = "actor.state.tracked_contract.details.";
        const title = rc.values[p + "title"];
        if (!title) { setText(val, "---"); setText(sub, "AUCUN"); return; }
        const done = Number(rc.values[p + "objectives_completed"] || 0), total = Number(rc.values[p + "objectives_total"] || 0);
        setText(val, total ? `${done}/${total}` : String(done));
        const end = Number(rc.values[p + "ends_at_unix_ms"] || 0);
        fitText(sub, end ? DeckCore.duration((end - Date.now()) / 1000) : title, 9, 66);
      },
    };
  },

  navigation() {
    const svg = keyFrame("dk-nav");
    const lbl = svText(svg, 36, 13, 10, "dk-label");
    setText(lbl, "LIEU");
    const val = svText(svg, 36, 40, 12, "dk-value");
    const sub = svText(svg, 36, 60, 9, "dk-sub");
    return {
      svg, title: "Position",
      update(rc) {
        const loc = DeckCore.extract("LocationLocal", rc), sys = DeckCore.extract("LocationSystem", rc);
        fitText(val, loc ? loc.v : "---", 12, 64);
        fitText(sub, sys && loc && sys.v !== loc.v ? sys.v : "", 9, 64);
      },
    };
  },
};
KEY_KINDS.game = KEY_KINDS.status;

// Champs lus par une touche, pour l'abonnement.
function keyNeeds(k) {
  const f = (id) => DeckCore.needs(fieldOf(id));
  switch (k.kind) {
    case "gauge": case "state-toggle": case "annunciator": return f(k.field);
    case "boost": return ["vehicle.flight.instruments.boost"];
    case "flight-instrument": return ["vehicle.flight.instruments"];
    case "master-mode": return ["vehicle.master_mode"];
    case "operator-mode": return ["actor.state.operator_mode"];
    case "quantum-drive": return ["vehicle.quantum_travel"];
    case "pilot": return ["actor.state.crime_stat", "actor.state.player_name"];
    case "mission": return ["actor.state.tracked_contract"];
    case "navigation": return ["actor.state.location"];
    case "status": case "game": return ["game"];
  }
  return [];
}

// ---------- Molettes (Stream Deck + et + XL) ----------
// Sur le + XL, seules les bandes tactiles sont dessinées (pas de ◀ ● ▶) et elles
// sont plus hautes ; l'appui de molette passe par le titre de la bande.

// Onglets de chaque molette, comme dans StarDeck. Chaque onglet renvoie des
// lignes [libellé, texte] (bande tactile : texte complet, avec unités).
const DIALS = {
  "encoder-pilot": { title: "PILOTE", tabs: {
    PILOT: (rc) => [["Nom", rc.values["actor.state.player_name"] || "---"], ["CrimeStat", String(rc.values["actor.state.crime_stat"] || 0)],
      ["Solde", fmtField("uec", rc)]],
    LAW: (rc) => [["Juridiction", fmtField("jurisdiction", rc)], ["Zone", fmtField("armistice_zone", rc)]],
    SEAT: (rc) => [["Rôle", enumFr(rc.values["actor.state.crew_role"])], ["Déplacement", enumFr(rc.values["actor.state.locomotion"])],
      ["Siège", rc.values["actor.state.seat_name"] || "---"]],
  }, needs: ["actor.state"] },
  "encoder-navigation": { title: "NAVIGATION", tabs: {
    LOC: (rc) => {
      const h = rc.values["actor.state.location.hierarchy"];
      const names = Array.isArray(h) ? h.map((n) => (n && (n.display_name || n.id)) || "") : [];
      return names.length ? names.slice(-3).map((n, i, a) => [i === a.length - 1 ? "Lieu" : i === 0 && a.length === 3 ? "Système" : "Corps", n]) : [["Lieu", "---"]];
    },
    QT: (rc) => [["Quantique", fmtField("qt_state", rc)], ["Destination", fmtField("qt_dest", rc)], ["Arrivée", fmtField("qt_eta", rc)], ["Distance", fmtField("qt_dist", rc)]],
  }, needs: ["actor.state.location", "vehicle.quantum_travel"],
  push: () => ({ button: sdkButton("v_set_quantum_mode") }) },
  "encoder-mission": { title: "MISSION", tabs: {
    MSN: (rc) => {
      const p = "actor.state.tracked_contract.details.";
      if (!rc.values[p + "title"]) return [["Contrat", "aucun contrat suivi"]];
      const end = Number(rc.values[p + "ends_at_unix_ms"] || 0);
      return [["Contrat", rc.values[p + "title"]], ["Donneur", rc.values[p + "giver_name"] || "---"],
        ["Objectifs", `${rc.values[p + "objectives_completed"] || 0} / ${rc.values[p + "objectives_total"] || 0}`],
        ["Reste", end ? DeckCore.duration((end - Date.now()) / 1000) : "—"]];
    },
    OBJ: (rc) => [["Objectif", rc.values["actor.state.tracked_contract.details.current_objective.text"] || "---"]],
  }, needs: ["actor.state.tracked_contract"] },
  "encoder-instruments": { title: "INSTRUMENTS", tabs: {
    ALL: (rc) => ["heading", "speed", "alt", "g_current"].map((id) => [fieldOf(id).label, fmtField(id, rc)]),
    HDG: (rc) => [["Cap", fmtField("heading", rc)]],
    SPD: (rc) => [["Vitesse", fmtField("speed", rc)], ["Vit. verticale", fmtField("vsi", rc)]],
    ALT: (rc) => [["Altitude", fmtField("alt", rc)], ["Alt. radar", fmtField("radar_alt", rc)]],
    ATM: (rc) => [["Densité", fmtField("atmo_density", rc)]],
    G: (rc) => [["G", fmtField("g_current", rc)], ["G max", fmtField("g_max", rc)]],
  }, needs: ["vehicle.flight.instruments"],
  push: () => ({ button: sdkButton("v_ifcs_reset_gmeter_max") }) },
  "encoder-game": { title: "JEU", tabs: {
    STATE: (rc) => [["Liaison", (LINK_TEXT[(app.link || {}).state] || ["—"])[0]], ["État", enumFr(rc.values["game.state"])], ["Mode", rc.values["game.game_mode"] || "---"]],
    PERF: (rc) => [["FPS", fmtField("fps", rc)], ["Trame", fmtField("frame_ms", rc)]],
    LOAD: (rc) => [["Principal", fmtField("main_ms", rc)], ["Rendu", fmtField("render_ms", rc)], ["GPU", fmtField("gpu_ms", rc)]],
    NET: (rc) => [["Ping", fmtField("ping", rc)], ["Pertes", fmtField("packet_loss", rc)], ["FPS serveur", fmtField("server_fps", rc)]],
  }, needs: ["game"] },
  "encoder-ship": { title: "VAISSEAU", tabs: {
    ALL: (rc) => [["Boucliers", fmtField("shields", rc)], ["Coque", fmtField("hull", rc)], ["H2", fmtField("h2_fuel", rc)], ["QT", fmtField("qt_fuel", rc)]],
    DEF: (rc) => [["Avant", fmtField("shield_front", rc)], ["Arrière", fmtField("shield_back", rc)], ["Gauche", fmtField("shield_left", rc)], ["Droite", fmtField("shield_right", rc)]],
    FUEL: (rc) => [["Hydrogène", fmtField("h2_fuel", rc)], ["Quantique", fmtField("qt_fuel", rc)]],
    ARMS: (rc) => [["Armes prêtes", `${fmtField("wpn_ready_count", rc)} / ${fmtField("wpn_total_count", rc)}`], ["Leurres", fmtField("wpn_decoys", rc)], ["Bruit", fmtField("wpn_noise", rc)]],
  }, needs: ["vehicle.shields", "vehicle.health", "vehicle.flight.instruments", "weapons", "vehicle.name", "vehicle.manufacturer"],
  // Titre de la bande : logo du constructeur et nom du vaisseau (onglet ALL de StarDeck).
  head: (rc) => ({ logo: DeckCore.makerLogo(rc.values["vehicle.name"], rc.values["vehicle.manufacturer"]), text: rc.values["vehicle.name"] || "" }) },
};

// Noms affichés des onglets des molettes (les clés restent celles de StarDeck,
// utilisées par le réglage fd_start de deck.json).
const DIAL_TAB_FR = {
  PILOT: "PILOTE", LAW: "LOI", SEAT: "SIÈGE", LOC: "LIEU", QT: "QT", MSN: "CONTRAT", OBJ: "OBJECTIF",
  ALL: "TOUT", HDG: "CAP", SPD: "VIT", ALT: "ALT", ATM: "ATM", G: "G",
  STATE: "ÉTAT", PERF: "PERF", LOAD: "CHARGE", NET: "RÉSEAU", DEF: "BCL", FUEL: "CARB", ARMS: "ARMES",
};

function fmtField(id, rc) {
  const f = fieldOf(id);
  return f ? DeckCore.format(f, DeckCore.read(f, rc), "touch") : "—";
}
const enumFr = (v) => (v ? ENUM_FR[v] || String(v).replace(/_/g, " ") : "---");

function makeDial(d, key, knobs = true) {
  const def = DIALS[d.dial];
  const node = el("div", "dk-dial");
  node.dataset.dial = d.dial;
  if (!def) { node.append(el("div", "dk-strip", d.dial)); return { node, update() {} }; }
  const tabNames = Object.keys(def.tabs);
  const start = (d.settings && d.settings.fd_start && tabNames.find((t) => t.toLowerCase() === d.settings.fd_start)) || tabNames[0];
  if (!deck.dialTabs[key]) deck.dialTabs[key] = start;
  const strip = el("div", "dk-strip");
  const head = el("div", "dk-strip-tabs");
  const tabBtns = tabNames.map((t) => {
    const b = el("button", "dk-tab", DIAL_TAB_FR[t] || t);
    b.addEventListener("click", () => { deck.dialTabs[key] = t; render(); });
    head.append(b);
    return b;
  });
  const body = el("div", "dk-strip-body");
  const title = el("div", "dk-strip-title", def.title);
  strip.append(title, head, body);
  let shownHead = null;
  // Titre vivant (VAISSEAU) : logo teinté dans un petit SVG, puis le texte.
  const setHead = (h) => {
    const sig = h.logo + "|" + h.text;
    if (sig === shownHead) return;
    shownHead = sig;
    const parts = [];
    if (h.logo) {
      const s = sv("svg", { viewBox: "0 0 48 16", class: "dk-strip-logo", "aria-hidden": "true" });
      svIcon(s, h.logo, 0, 0, 48, "", 16, "xMinYMid");
      parts.push(s);
    }
    parts.push(document.createTextNode(h.text || def.title));
    title.replaceChildren(...parts);
  };
  const turn = (dir) => {
    const i = tabNames.indexOf(deck.dialTabs[key]);
    deck.dialTabs[key] = tabNames[(i + dir + tabNames.length) % tabNames.length];
    render();
  };
  // Glisser sur la bande tactile = tourner la molette.
  let sx = null;
  strip.addEventListener("pointerdown", (e) => { sx = e.clientX; });
  strip.addEventListener("pointerup", (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 30) turn(e.clientX < sx ? 1 : -1); sx = null; });
  node.append(strip);
  if (knobs) {
    const knob = el("div", "dk-knob-row");
    const left = el("button", "dk-turn", "◀"), right = el("button", "dk-turn", "▶"), push = el("button", "dk-push", "");
    left.setAttribute("aria-label", "Tourner à gauche"); right.setAttribute("aria-label", "Tourner à droite");
    push.setAttribute("aria-label", def.push ? "Appuyer sur la molette" : "Molette");
    left.addEventListener("click", () => turn(-1));
    right.addEventListener("click", () => turn(1));
    if (def.push) bindPress(push, def.push); else push.disabled = true;
    knob.append(left, push, right);
    node.append(knob);
  } else if (def.push) {
    // Sans bouton de molette (+ XL) : l'appui passe par le titre de la bande.
    title.classList.add("dk-strip-push");
    title.setAttribute("role", "button");
    title.setAttribute("aria-label", def.title + " : appuyer sur la molette");
    bindPress(title, def.push);
  }
  let rows = [];
  return {
    node, needs: def.needs,
    update(rc) {
      const tab = deck.dialTabs[key];
      if (def.head) setHead(def.head(rc));
      tabBtns.forEach((b, i) => b.setAttribute("aria-current", tabNames[i] === tab ? "true" : "false"));
      const lines = def.tabs[tab](rc);
      if (rows.length !== lines.length) {
        rows = lines.map(() => { const r = el("div", "dk-line"), a = el("span", "dk-line-l"), b = el("span", "dk-line-v"); r.append(a, b); return { r, a, b }; });
        body.replaceChildren(...rows.map((x) => x.r));
      }
      lines.forEach(([l, v], i) => { setText(rows[i].a, l); setText(rows[i].b, v); });
    },
  };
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

// Coupe ou rallume le changement de page automatique : bouton Auto du Deck, ou pastille
// d'état du jeu (app.js, toggleAuto). Gardé par appareil.
function deckSetAuto(on) {
  deck.auto = on;
  localStorage.setItem(DECK_AUTO_KEY, on ? "1" : "0");
  document.querySelectorAll(".dk-auto").forEach((b) => b.setAttribute("aria-pressed", String(on)));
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
  if (!deck.tracker) return;
  const changed = deck.tracker.observe(app.values, now);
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

// STALE : liaison établie mais aucune donnée fraîche depuis stale_s (5 s).
function deckStale() {
  const s = ((deck.data && deck.data.switch && deck.data.switch.stale_s) || 5) * 1000;
  return app.link && app.link.state === "connected" && app.lastUpdate > 0 && Date.now() - app.lastUpdate > s;
}

// ---------- Page ----------

function makeDeckPage() {
  const widgets = [];
  const node = el("div", "w span4 dk-wrap");
  node.dataset.type = "deck";
  if (!deck.data) {
    node.append(el("p", "dk-loading", deck.error ? "Mode Deck indisponible : " + deck.error : "Chargement des profils…"));
    const again = () => { if (app.page === "deck") showPage("deck"); };
    loadDeckData().then(again, again);
    return { widgets: [{ node, update() {} }], paths: ["actor.state", "game"] };
  }
  const m = deckModel();
  const page = deckPage(m);
  deck.page = page.name;

  // Barre : modèle, pages, automatique.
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
  // Les pages du Deck sont dans la barre principale (buildTabs dans app.js).
  const auto = el("button", "chip dk-auto", "Auto");
  auto.title = "Changer de page selon la place du joueur (pilote, équipage, à pied, minage, salvage, scan)";
  auto.setAttribute("aria-pressed", String(deck.auto));
  auto.addEventListener("click", () => deckSetAuto(!deck.auto));
  const info = el("span", "dk-info");
  bar.append(sel, auto, info);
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
    b.append(r.svg);
    b.title = r.title || "";
    b.setAttribute("aria-label", r.title || k.kind);
    if (r.press) bindPress(b, r.press, ["page", "folder", "back"].includes(k.kind)); else b.classList.add("passive");
    for (const p of keyNeeds(k)) needs.add(p);
    keys.push({ node: b, r, k });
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
    update() {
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
      for (const x of keys) x.r.update(rc);
      for (const d of dials) d.update(rc);
      const offline = !app.link || app.link.state !== "connected";
      const stale = !offline && deckStale();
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
    const page = $("#page");
    const w = (page ? page.clientWidth : viewSize().w) - 24;
    const h = viewSize().h - (($("#bar") || {}).offsetHeight || 60) - 90;
    // En unités de touche (DeckCore.faceUnits) : touches, espaces, bord, molettes.
    const { across, down } = DeckCore.faceUnits(m);
    const k = Math.max(40, Math.min(150, Math.floor(Math.min(w / across, h / down))));
    face.style.setProperty("--k", k + "px");
  };
  // Avant l'insertion dans la page, #page a déjà sa largeur : on calcule tout de suite.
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

// Icônes des onglets : grille de touches pour le Deck, et celles des pages.
if (typeof PP_ICONS !== "undefined") {
  Object.assign(PP_ICONS, {
    "deck-pilote": '<svg viewBox="0 0 24 24"><path d="M9 2h6a2 2 0 012 2v5a2 2 0 01-2 2h-2v6h-2v-6H9a2 2 0 01-2-2V4a2 2 0 012-2zm1 3v2h4V5zM4 18h16v4H4z"/></svg>',
    "deck-bord": '<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="M12 3a10 10 0 0110 10v6H2v-6A10 10 0 0112 3zm0 2a8 8 0 00-8 8v4h16v-4a8 8 0 00-8-8zM11 14.3l4.6-5.4 1.4 1.2-4.6 5.5a1.6 1.6 0 11-1.4-1.3zM5 12h2v1.5H5zM17 12h2v1.5h-2zM11.2 6h1.6v2h-1.6z"/></svg>',
    "deck-armes": '<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="M12 4a8 8 0 110 16 8 8 0 010-16zm0 2a6 6 0 100 12 6 6 0 000-12zM11 1h2v6h-2zM11 17h2v6h-2zM1 11h6v2H1zM17 11h6v2h-6zM12 10.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3z"/></svg>',
    "deck-ifcs": '<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="M6 6h12v12H6zm3 3v6h6V9zM8 2h2v3H8zM14 2h2v3h-2zM8 19h2v3H8zM14 19h2v3h-2zM2 8h3v2H2zM2 14h3v2H2zM19 8h3v2h-3zM19 14h3v2h-3z"/></svg>',
    "deck-a-pied": '<svg viewBox="0 0 24 24"><path d="M13.5 2a2.2 2.2 0 110 4.4 2.2 2.2 0 010-4.4zM10.8 7.4l3.2.6 1.5 3.4 3 1.4-.8 1.8-3.6-1.6-.8-1.6-.9 3.6 2.6 2.6V23h-2v-4.7l-2.6-2.4L9 23H7l2.3-9.3-1.6.8V18h-2v-4.8z"/></svg>',
    "deck-social": '<svg viewBox="0 0 24 24"><path d="M2 3h13a1 1 0 011 1v8a1 1 0 01-1 1H7l-4 3.5V13H2a1 1 0 01-1-1V4a1 1 0 011-1zM18 7h4a1 1 0 011 1v8a1 1 0 01-1 1h-1v3.5L17 17h-7a1 1 0 01-1-1v-1h8a2 2 0 002-2V7z"/></svg>',
    "deck-scan": '<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="M12 2a10 10 0 110 20 10 10 0 010-20zm0 2a8 8 0 100 16 8 8 0 000-16zm0 3a5 5 0 110 10 5 5 0 010-10zm0 2a3 3 0 100 6 3 3 0 000-6zM12 11l7.1-7.1 1.4 1.4L13.4 12.4A1.5 1.5 0 1112 11z"/></svg>',
  });
  PP_ICONS.deck = '<svg viewBox="0 0 24 24"><path d="M3 5h5v5H3zM9.5 5h5v5h-5zM16 5h5v5h-5zM3 11.5h5v5H3zM9.5 11.5h5v5h-5zM16 11.5h5v5h-5zM5 19a2 2 0 104 0 2 2 0 00-4 0zM15 19a2 2 0 104 0 2 2 0 00-4 0z"/></svg>';
}

// Pastille d'état du jeu : montre l'état du bouton Auto dès que le Deck est chargé.
if (typeof updateAutoChip === "function") updateAutoChip();
