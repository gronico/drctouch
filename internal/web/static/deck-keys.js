// DRCTouch : touches du Deck, une fabrique par type (profils de StarDeck, deck.json).
// Chacune renvoie { svg, title, update(rc), press? } ; rc = contexte de lecture (readCtx, deck.js).
"use strict";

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
    return { svg, title: label, press: () => ({ button: sdkButton(name) }), update() {} };
  },

  "state-toggle"(k) {
    const f = fieldOf(k.field) || {};
    const svg = keyFrame("dk-toggle");
    const lbl = svText(svg, 36, 14, 10, "dk-label");
    fitText(lbl, k.label || f.label || k.field, 10, 64);
    // Icône de l'action liée (comme les images d'état de StarDeck), teinte selon
    // l'état ; sans icône, l'interrupteur à glissière.
    const glyph = DeckCore.toggleGlyph(f, deck.data.actions);
    if (!glyph) sv("rect", { x: 14, y: 26, width: 44, height: 20, rx: 10, class: "dk-track" }, svg);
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
        } else if (link === "connecting") { text = "ATTENTE"; cls = "warn"; }
        if (deckStale()) { text = "FIGÉ"; cls = "warn"; }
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
        const q = DeckCore.quantum(s, rc.present.has("vehicle"));
        setText(val, q.text);
        svg.dataset.state = q.state; // la couleur suit l'état, pas le texte affiché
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

// Touche qui change aussi sans nouvelle valeur du jeu : liaison et latence, compte à rebours du
// contrat, courbe qui avance.
function keyRunsOnClock(k) {
  return ["status", "game", "mission"].includes(k.kind) || (k.kind === "gauge" && !!k.settings && k.settings.visual === "graph");
}
