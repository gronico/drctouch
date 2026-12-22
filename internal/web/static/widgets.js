// DRCTouch : cartes des pages de layout.json, une par type de widget. Chaque fabrique renvoie
// { node, update } ; update relit l'état du jeu et ne reçoit rien.
"use strict";

// ---------- Widgets ----------

// Seuils au format du catalogue officiel de CIG : { warning, danger, critical }.
// « low » se déclenche à la valeur ou en dessous, « high » à la valeur ou au-dessus.
function level(v, w) {
  if (typeof v !== "number") return "";
  const hit = (t, cmp) => t !== undefined && cmp(v, t);
  for (const [name, cls] of [["critical", "bad"], ["danger", "bad"], ["warning", "warn"]]) {
    if (w.low && hit(w.low[name], (a, b) => a <= b)) return cls;
    if (w.high && hit(w.high[name], (a, b) => a >= b)) return cls;
  }
  return "";
}
// Valeur affichée : multipliée par « scale » ; « sentinel » = valeur qui veut
// dire « pas de mesure » (ex. altitude dans l'espace).
const shown = (v, w) => (typeof v === "number" && w.scale ? v * w.scale : v);
const isSentinel = (v, w) => typeof v === "number" && w.sentinel !== undefined && (Math.abs(v) >= w.sentinel || !Number.isFinite(v));
const availPath = (p) => p.slice(0, -".active".length) + ".enabled";

const fmt = (v, w) => {
  if (isSentinel(v, w)) return "—";
  v = shown(v, w);
  if (v === undefined || v === null) return w.optional ? "—" : fmtNum(0, w);
  if (typeof v === "number") return fmtNum(v, w);
  if (typeof v === "boolean") return v ? "oui" : "non";
  return String(v);
};
function fmtNum(v, w) {
  const d = w.digits ?? 1;
  return w.thousands ? Math.round(v).toLocaleString("fr-FR") : v.toFixed(d);
}
// Le jeu omet les valeurs nulles : un chemin absent vaut 0 / faux, sauf « optional ».
const get = (path) => app.values[path];
const sub = (prefix) => {
  const out = {};
  for (const [k, v] of Object.entries(app.values)) if (k.startsWith(prefix + ".")) out[k.slice(prefix.length + 1)] = v;
  return out;
};
const ENUM_FR = {
  SEATED: "Assis", ON_FOOT: "À pied", EVA: "EVA", NAVIGATION: "NAV", SCM: "SCM", STEALTH: "Furtif",
  FLIGHT: "Vol", COMBAT: "Combat", TURRET: "Tourelle", MISSILE: "Missiles", SCANNING: "Scan", MINING: "Minage",
  QUANTUM_NAVIGATION: "Navigation quantique", REFUEL: "Ravitaillement", SALVAGE: "Salvage", INACTIVE: "Inactif",
  OFF: "Éteint", IDLE: "Prêt", ALIGNING: "Alignement", TRAVELING: "En route", COOLDOWN: "Refroidissement",
  OPENED: "Ouvertes", CLOSED: "Fermées", LOCKED: "Verrouillées", UNLOCKED: "Déverrouillées",
  DEPLOYED: "Sorti", RETRACTED: "Rentré", DEPLOYING: "Sortie…", RETRACTING: "Rentrée…",
  FRONT_END: "Menu", LOADING: "Chargement", IN_GAME: "En jeu",
};
const EVENT_FR = {
  ACTOR_SPAWN: "Apparition", ACTOR_DEAD: "Mort", ACTOR_ENTER_SEAT: "Assis", ACTOR_LEAVE_SEAT: "Debout",
  ACTOR_RESPAWN: "Réapparition", ACTOR_DOWNED: "À terre", TAKEOFF: "Décollage", LANDING: "Atterrissage",
  GEAR_DEPLOYED: "Train sorti", GEAR_RETRACTED: "Train rentré", QUANTUM_STARTED: "Saut quantique",
  QUANTUM_ARRIVED: "Arrivée quantique", SHIELDS_DOWN: "Boucliers tombés", MASTER_MODE: "Mode",
  OPERATOR_MODE: "Mode opérateur", VEHICLE_ENTERED: "Vaisseau", VEHICLE_LEFT: "Sortie du vaisseau",
  ARMISTICE_ENTERED: "Zone d'armistice", ARMISTICE_LEFT: "Fin d'armistice",
};

function card(w, type) {
  const node = el("div", "w" + (w.w > 1 ? " span" + w.w : ""));
  node.dataset.type = type;
  node.append(el("div", "lbl", w.label || ""));
  return node;
}

// Jauge ronde de 0 à 100 % (santé, oxygène, faim, soif).
function makeRing(w) {
  const NS = "http://www.w3.org/2000/svg", R = 42, C = 2 * Math.PI * R;
  const node = card(w, "ring"), wrap = el("div", "ring"), svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  const circle = (cls) => { const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", 50); c.setAttribute("cy", 50); c.setAttribute("r", R); c.setAttribute("class", cls); svg.append(c); return c; };
  circle("ring-track");
  const arc = circle("ring-arc");
  arc.setAttribute("stroke-dasharray", C.toFixed(2));
  arc.setAttribute("stroke-dashoffset", C.toFixed(2));
  const val = el("div", "ring-val");
  wrap.append(svg, val); node.append(wrap);
  return { node, update() {
    const v = get(w.path);
    const max = w.max_path ? get(w.max_path) : w.max || 1;
    if (v === undefined && w.optional) { val.textContent = "—"; arc.setAttribute("stroke-dashoffset", C.toFixed(2)); return; }
    const pct = max ? Math.max(0, Math.min(100, ((v || 0) / max) * 100)) : 0;
    val.textContent = String(Math.round(pct));
    val.append(el("small", "", "%"));
    arc.setAttribute("stroke-dashoffset", (C * (1 - pct / 100)).toFixed(2));
    const lv = w.low || w.high ? level(pct, w) : pct < 20 ? "bad" : pct < 40 ? "warn" : "";
    wrap.className = "ring " + lv;
  } };
}

// Lignes « nom … valeur » (cartes groupées, et lignes en plus sous la position).
// Chaque ligne est comme un widget value, ou un voyant avec « kind »: "indicator".
function groupRows(items, node) {
  const rows = el("div", "grp");
  node.append(rows);
  const lines = (items || []).map((x) => {
    const row = el("div", "grp-row"), name = el("span", "grp-name", x.label || ""), val = el("span", "grp-val");
    row.append(name, val); rows.append(row);
    return { x, row, val };
  });
  return () => {
    for (const { x, row, val } of lines) {
      const v = get(x.path);
      if (x.kind === "indicator") {
        const on = (x.on || [true]).includes(v ?? false), dot = el("span", "dot" + (on ? " on" : ""));
        val.replaceChildren(dot, document.createTextNode(on ? "oui" : "non"));
        row.className = "grp-row";
        continue;
      }
      val.textContent = fmt(v, x);
      if (x.unit && (v !== undefined || !x.optional) && !isSentinel(v, x)) val.append(el("small", "", x.unit));
      row.className = "grp-row " + (isSentinel(v, x) ? "" : level(shown(v, x), x));
    }
  };
}

function makeWidget(w) {
  switch (w.type) {
    case "heading": return { node: el("div", "heading", w.label), update() {} };
    case "ship": return makeShip(w);
    case "value": case "enum": {
      const node = card(w, w.type), val = el("div", "val");
      node.append(val);
      return { node, update() {
        const v = get(w.path);
        val.textContent = w.type === "enum" ? (ENUM_FR[v] || v || "—") : fmt(v, w);
        if (w.unit && (v !== undefined || !w.optional) && !isSentinel(v, w)) val.append(el("small", "", w.unit));
        val.className = "val " + (isSentinel(v, w) ? "" : level(shown(v, w), w));
      } };
    }
    case "gauge": {
      if (w.style === "ring") return makeRing(w);
      const node = card(w, "gauge"), val = el("div", "val"), bar = el("div", "bar"), fill = el("i");
      bar.append(fill); node.append(val, bar);
      return { node, update() {
        const v = get(w.path);
        const max = w.max_path ? get(w.max_path) : w.max || 1;
        if (v === undefined && w.optional) { val.textContent = "—"; fill.style.width = "0"; return; }
        const pct = max ? Math.max(0, Math.min(100, ((v || 0) / max) * 100)) : 0;
        val.textContent = `${Math.round(pct)} %`;
        fill.style.width = pct + "%";
        // Seuils officiels si la page en donne (en %), sinon 20 % et 40 %.
        const lv = w.low || w.high ? level(pct, w) : pct < 20 ? "bad" : pct < 40 ? "warn" : "";
        bar.className = "bar" + (lv === "bad" ? " low" : lv === "warn" ? " mid" : "");
      } };
    }
    case "group": {
      // Plusieurs mesures dans la même carte : une ligne « nom … valeur » chacune.
      // Style « inline » : les mesures côte à côte, en grand, comme des cases
      // (ex. Instruments de vol : cap, altitude radar, vitesse verticale, G).
      const node = card(w, "group");
      if (w.style === "inline") node.classList.add("inline");
      const rows = groupRows(w.items, node);
      return { node, update: rows };
    }
    case "indicator": {
      const node = card(w, "indicator"), val = el("div", "val"), dot = el("span", "dot"), txt = el("span");
      val.append(dot, txt); node.append(val);
      return { node, update() {
        const on = (w.on || [true]).includes(get(w.path) ?? false);
        dot.className = "dot" + (on ? " on" : "");
        txt.textContent = on ? "oui" : "non";
      } };
    }
    case "shields": {
      const node = card(w, "shields"), val = el("div", "val"), faces = el("div", "faces");
      node.append(val, faces);
      return { node, update() {
        const level = get(w.level) || 0;
        val.textContent = `${Math.round(level * 100)} %`;
        const f = get(w.path) || [];
        faces.replaceChildren(...f.map((x) => { const i = el("i"); i.style.opacity = 0.15 + 0.85 * Math.max(0, Math.min(1, x || 0)); return i; }));
      } };
    }
    case "annunciators": {
      const node = card(w, "annunciators"), grid = el("div", "ann");
      const keys = w.only || ["pwr", "wpn", "thr", "shld", "cool", "qdrv", "radr", "prox", "hit", "misl"];
      const spans = keys.map((k) => { const s = el("span", "", k.toUpperCase()); grid.append(s); return [k, s]; });
      node.append(grid);
      return { node, update() { for (const [k, s] of spans) s.className = get(`${w.path}.${k}`) || "OFF"; } };
    }
    case "power": {
      const node = card(w, "power"), list = el("ul", "list");
      const names = { powerplants: "Centrale", engines: "Moteurs", weapons: "Armes", coolers: "Refroidisseurs",
        life_support: "Support vie", gravity_generators: "Gravité", sensors: "Capteurs", shield_generators: "Gén. boucliers", shield_emitters: "Émetteurs" };
      const rows = Object.entries(names).map(([k, n]) => {
        const li = el("li"), dot = el("span", "dot"); li.append(el("span", "", n), dot); list.append(li); return [k, dot];
      });
      node.append(list);
      return { node, update() { for (const [k, d] of rows) d.className = "dot" + (get(`${w.path}.${k}`) ? " on" : ""); } };
    }
    case "weapons": {
      const node = card(w, "weapons"), list = el("ul", "list");
      node.append(list);
      return { node, update() {
        const ws = get(w.path) || [];
        list.replaceChildren(...ws.map((x) => {
          const li = el("li"), dot = el("span", "dot" + (x.ready_to_fire ? " on" : ""));
          li.append(el("span", "", (x.name || "").replace(/_\d+$/, "").replace(/_/g, " ")), dot);
          if (!x.contained_in_preset) li.style.opacity = 0.5;
          return li;
        }));
      } };
    }
    case "countermeasures": {
      const node = card(w, "countermeasures"), list = el("ul", "list");
      node.append(list);
      return { node, update() {
        const cm = get(w.path) || [];
        list.replaceChildren(...cm.map((c) => {
          const li = el("li");
          li.append(el("span", "", c.type === "DECOY" ? "Leurres" : "Bruit"), el("strong", "", String(c.amount || 0)));
          return li;
        }));
      } };
    }
    case "quantum": {
      const node = card(w, "quantum"), val = el("div", "val"), info = el("div", "lbl");
      node.append(val, info);
      return { node, update() {
        const q = sub(w.path);
        val.textContent = ENUM_FR[q.state] || q.state || "—";
        const parts = [];
        if (q["destination.display_name"]) parts.push(q["destination.display_name"]);
        if (q.eta_seconds !== undefined) parts.push(`${Math.round(q.eta_seconds)} s`);
        if (q.remaining_distance_m !== undefined) parts.push(`${(q.remaining_distance_m / 1e6).toFixed(1)} Mm`);
        if (q.state === "ALIGNING") parts.push(`calibrage ${Math.round((q.calibration_ratio || 0) * 100)} %`);
        info.textContent = parts.join(" · ");
      } };
    }
    case "location": {
      const node = card(w, "location"), val = el("div", "val"), info = el("div", "lbl");
      val.style.fontSize = "18px"; node.append(val, info);
      const rows = w.items ? groupRows(w.items, node) : () => {};
      return { node, update() {
        rows();
        const h = get(`${w.path}.hierarchy`) || [];
        val.textContent = h.map((x) => x.display_name || x.id).join(" › ") || "—";
        info.textContent = get(`${w.path}.jurisdiction.display_name`) || "";
      } };
    }
    case "contract": {
      const node = card(w, "contract"), title = el("div", "val"), obj = el("div"), prog = el("div", "lbl");
      // Lignes en plus (pilote, solde, CrimeStat) au-dessus du contrat.
      const rows = w.items ? groupRows(w.items, node) : () => {};
      if (w.items) node.append(el("div", "lbl sub-lbl", w.contract_label || "Contrat suivi"));
      title.style.fontSize = "18px"; node.append(title, obj, prog);
      return { node, update() {
        rows();
        const c = sub(`${w.path}.details`);
        title.textContent = c.title || "Aucun contrat suivi";
        obj.textContent = c["current_objective.text"] || "";
        const parts = [];
        if (c.objectives_total) parts.push(`${c.objectives_completed || 0}/${c.objectives_total} objectifs`);
        if (c.ends_at_unix_ms) parts.push("fin " + new Date(c.ends_at_unix_ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }));
        if (c.giver_name) parts.push(c.giver_name);
        prog.textContent = parts.join(" · ");
      } };
    }
    case "events": {
      const node = card(w, "events"), list = el("ul", "list events");
      node.append(list);
      return { node, events: list, update() {} };
    }
    case "link": {
      const node = card(w, "link"), val = el("div", "val");
      node.append(val);
      return { node, update() {
        val.textContent = (LINK_TEXT[app.link && app.link.state] || ["—"])[0];
        val.title = (app.link && app.link.message) || "";
      } };
    }
    case "button": return makeButton(w);
    case "power_panel": return makePowerPanel(w);
    case "keepalive": return makeKeepAlive(w);
    case "ship_stats": return makeShipStats(w);
    case "panel": {
      // Zone encadrée qui regroupe des boutons (ou d'autres widgets) sous un titre.
      const node = card(w, "panel"), grid = el("div", "panel-grid");
      const kids = (w.widgets || []).map((x) => makeWidget(x)).filter(Boolean);
      for (const k of kids) grid.append(k.node);
      node.append(grid);
      return { node, update() { for (const k of kids) k.update(); } };
    }
    case "stack": {
      // Pile : plusieurs cartes l'une sous l'autre dans une seule case de la
      // grille ; elles se partagent sa hauteur (ex. Position et Communication).
      const node = el("div", "stack" + (w.w > 1 ? " span" + w.w : ""));
      node.dataset.type = "stack";
      const kids = (w.widgets || []).map((x) => makeWidget(x)).filter(Boolean);
      for (const k of kids) node.append(k.node);
      return { node, update() { for (const k of kids) k.update(); } };
    }
  }
  return null;
}

// ---------- Keep Alive ----------

// Toutes les 2 à 3 minutes (au hasard), lampe ou accroupi ou les deux, joué
// par le PC même si la tablette se met en veille : le jeu ne passe ni en
// pause ni en veille.
const KA_TEXT = "Arrêté. Active la lampe et accroupis le personnage au hasard toutes les 2 à 3 minutes.";
function makeKeepAlive(w) {
  const node = card(w, "keepalive");
  const btn = el("button", "btn ka-btn", "KEEP ALIVE");
  const info = el("div", "ka-info", KA_TEXT); // texte affiché tout de suite, avant la première mise à jour
  node.append(btn, info);
  if (app.hello.device.role !== "control") btn.disabled = true;
  btn.addEventListener("click", () => {
    const on = !(app.modes.keepalive && app.modes.keepalive.on);
    if (navigator.vibrate) navigator.vibrate(15);
    send({ t: "mode", name: "keepalive", on, id: ++app.reqId });
  });
  const show = () => {
    const st = app.modes.keepalive || {};
    btn.classList.toggle("on", !!st.on);
    if (!st.on) { info.textContent = KA_TEXT; info.className = "ka-info"; return; }
    const left = Math.max(0, Math.round((Date.parse(st.next) - Date.now()) / 1000));
    let txt = `Actif · prochain geste dans ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    const bad = st.result && st.result !== "OK";
    if (bad) txt += " · dernier geste : " + ((RESULT_TEXT[st.result] || [st.result])[0]);
    info.textContent = txt;
    info.className = "ka-info" + (bad ? " warn" : "");
  };
  // Compte à rebours chaque seconde, tant que la carte est affichée.
  const timer = setInterval(() => (node.isConnected ? show() : clearInterval(timer)), 1000);
  show(); // l'explication s'affiche tout de suite, sans attendre la première seconde
  return { node, update: show };
}
