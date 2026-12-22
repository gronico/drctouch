// DRCTouch : la suite de la page Diagnostic, sous les cartes de layout.json. Elle montre en vrac
// tout ce que DRCTouch sait afficher ou déclencher, pour choisir ensuite où ranger chaque élément :
//   - toutes les valeurs de télémétrie du schéma du jeu, reçues ou non ;
//   - tous les boutons d'actions.json (natifs et raccourcis clavier simulés) ;
//   - toutes les actions natives du jeu (SDK), une par bouton ;
//   - les automatismes du PC, les réglages de cet appareil, la liaison et le journal.
// Chargé après dom.js, widgets.js et buttons.js, dont il reprend les outils (el, get, makeWidget…).
// Les textes venant du jeu passent par textContent, jamais en HTML brut.
"use strict";

// La page Diagnostic quand layout.json n'en a pas : cette suite reste toujours accessible.
const DIAG_PAGE = { id: "diag", title: "Diagnostic", widgets: [] };

const CATEGORY_FR = {
  spaceship_movement: "Vol", spaceship_power: "Énergie", spaceship_weapons: "Armes", spaceship_salvage: "Salvage",
  spaceship_mining: "Minage", spaceship_scanning: "Scan", spaceship_general: "Vaisseau", spaceship_docking: "Amarrage",
  spaceship_quantum: "Quantique", spaceship_radar: "Radar", spaceship_target_hailing: "Héler", seat_general: "Siège",
  lights_controller: "Feux", player: "Personnage", player_emotes: "Émotes", player_choice: "Choix",
  player_input_optical_tracking: "Suivi de la tête",
};

// Où chaque chemin et chaque bouton sert déjà, d'après layout.json.
function layoutUsage() {
  const paths = [], buttons = {}, states = {};
  const addPath = (p, title) => { if (p) paths.push([p, title]); };
  const addBtn = (b, title, w) => {
    if (!b) return;
    (buttons[b] ||= new Set()).add(title);
    if (w && w.state_path && !states[b]) states[b] = { state_path: w.state_path, on: w.on };
  };
  const walk = (w, title) => {
    for (const k of ["path", "state_path", "max_path", "level", "name_path"]) addPath(w[k], title);
    for (const x of w.items || []) addPath(x.path, title);
    if (w.type === "button") addBtn(w.button, title, w);
    if (w.type === "power_panel") {
      for (const x of w.strip || []) addPath(x.path, title);
      for (const c of w.columns || []) {
        addPath(c.state_path, title);
        for (const k of ["toggle", "up", "down", "max", "min"]) addBtn(c[k], title, k === "toggle" ? { state_path: c.state_path, on: [true] } : null);
      }
      const g = w.global || {};
      addPath(g.state_path, title);
      addBtn(g.power, title, { state_path: g.state_path, on: [true] });
      for (const k of ["reset", "throttle_up", "throttle_down"]) addBtn(g[k], title);
    }
    for (const x of w.widgets || []) walk(x, title);
  };
  for (const p of pages()) for (const w of p.widgets || []) walk(w, p.title);
  // Un widget peut lire tout un groupe (« vehicle.power ») : un chemin est
  // utilisé par une page si elle lit ce chemin ou l'un de ses parents.
  const pagesOf = (path) => {
    const out = new Set();
    for (const [p, title] of paths) if (path === p || path.startsWith(p + ".")) out.add(title);
    return [...out];
  };
  return { pagesOf, buttonPages: (b) => [...(buttons[b] || [])], states };
}

// Valeur affichée telle que reçue, sans unité ni arrondi de page.
function debugValue(info, v) {
  if (v === undefined) {
    if (info.kind === "list") return ["vide", "absent"];
    if (info.optional) return ["inconnu", "absent"];
    return [info.kind === "bool" ? "non (absent)" : info.kind === "string" ? "« » (absent)" : info.kind === "enum" ? "— (absent)" : "0 (absent)", "absent"];
  }
  if (Array.isArray(v) || (v && typeof v === "object")) return [JSON.stringify(v), ""];
  if (typeof v === "boolean") return [v ? "oui" : "non", ""];
  if (info.kind === "enum" && ENUM_FR[v]) return [`${v} (${ENUM_FR[v]})`, ""];
  return [String(v), ""];
}

function debugSection(title, cls) {
  const node = el("div", "w span4 dbg " + (cls || ""));
  node.dataset.type = "debug";
  const head = el("div", "lbl", title);
  node.append(head);
  return { node, head };
}

// État d'un automatisme du PC, en clair.
function modeText(s) {
  if (!s) return "état pas encore reçu";
  const t = (iso) => { const d = Date.parse(iso); return d > 0 ? new Date(d).toLocaleTimeString("fr-FR") : ""; };
  const parts = [s.on ? "actif" : "arrêté"];
  if (s.on && t(s.next)) parts.push("prochain : " + t(s.next));
  if (t(s.last)) parts.push("dernier : " + t(s.last));
  if (s.result) parts.push("résultat : " + ((RESULT_TEXT[s.result] || [s.result])[0]));
  return parts.join(" · ");
}

// Ajoute la suite à la page Diagnostic (root). shown : types des cartes déjà au-dessus. Ce sont des
// centaines d'éléments : à l'ouverture (later), ils arrivent après la première image des cartes.
function addDebugSections(root, shown, later) {
  const widgets = app.widgets; // showPage en met une autre à chaque changement de page
  const add = () => {
    if (app.widgets !== widgets) return; // page quittée entre-temps
    const more = makeDebugSections(shown);
    root.append(...more.map((w) => w.node));
    widgets.push(...more);
    render();
    renderEvents();
  };
  if (later) requestAnimationFrame(() => setTimeout(add));
  else add();
}

// Les sections, dans l'ordre, sans répéter la liaison ni le journal s'ils sont dans shown.
function makeDebugSections(shown) {
  const dbg = (app.hello && app.hello.debug) || {};
  const buttons = app.hello.buttons || {};
  const use = layoutUsage();
  const widgets = [];
  const filterables = []; // { node, text, present?, groups }
  let query = "", onlyPresent = false;
  // Zones (sections, titres de groupe) masquées quand le filtre n'y laisse rien.
  let zones = [];
  const filterable = (f) => { f.groups = zones.slice(); filterables.push(f); };

  const applyFilter = () => {
    const q = query.trim().toLowerCase();
    let shown = 0;
    const visible = new Map();
    for (const f of filterables) {
      const hide = (q && !f.text.includes(q)) || (onlyPresent && f.present && !f.present());
      f.node.hidden = hide;
      for (const g of f.groups) visible.set(g, (visible.get(g) || 0) + (hide ? 0 : 1));
      if (!hide) shown++;
    }
    for (const [g, n] of visible) g.hidden = n === 0;
    count.textContent = q || onlyPresent ? `${shown} élément(s) affiché(s) sur ${filterables.length}` : `${filterables.length} éléments`;
  };

  // --- Barre de recherche ---
  const bar = debugSection("Tout ce que DRCTouch peut afficher ou déclencher", "dbg-bar");
  const intro = el("p", "dbg-note", "Tout est ici en vrac. Repère ce que tu veux garder et dis où le ranger. " +
    "Les boutons agissent vraiment dans le jeu (les commandes dangereuses demandent un appui long).");
  const search = el("input", "dbg-search");
  search.type = "search"; search.placeholder = "Filtrer : nom, chemin, valeur, page…"; search.autocomplete = "off";
  const only = el("label", "dbg-check"), box = el("input");
  box.type = "checkbox"; only.append(box, document.createTextNode(" Seulement les valeurs reçues"));
  const count = el("span", "dbg-count");
  const tools = el("div", "dbg-tools");
  tools.append(search, only, count);
  const version = el("p", "dbg-version", "DRCTouch " + ((app.hello && app.hello.version) || "—"));
  bar.node.prepend(version);
  bar.node.append(intro, tools);
  search.addEventListener("input", () => { query = search.value; applyFilter(); });
  box.addEventListener("change", () => { onlyPresent = box.checked; applyFilter(); });
  // « Seulement les valeurs reçues » : à refaire quand des valeurs arrivent ou disparaissent.
  widgets.push({ node: bar.node, update(changes) { if (onlyPresent && (!changes || changes.all || changes.keys.size)) applyFilter(); } });

  // --- Liaison, appareil, compteurs ---
  const info = debugSection("Liaison et appareil", "dbg-info");
  const infoRows = el("div", "grp");
  info.node.append(infoRows);
  const liveActs = dbg.game_actions || [];
  const infoItems = [
    ["Liaison", () => { const l = app.link || {}; return (LINK_TEXT[l.state] || [l.state || "—"])[0] + (l.message ? ` (${l.message})` : ""); }],
    ["Latence", () => $("#latency").textContent || "—"],
    ["Version du serveur", () => (app.hello && app.hello.version) || "—"],
    ["Appareil", () => { const d = app.hello.device || {}; return `${d.name || "—"} (${d.role === "control" ? "boutons" : "lecture seule"})`; }],
    ["Suivi automatique du mode", () => (app.follow ? "oui" : "non")],
    ["Valeurs reçues en ce moment", () => String(Object.keys(app.values).length)],
    ["Dernière mise à jour", () => (app.lastUpdate ? `il y a ${Math.round((Date.now() - app.lastUpdate) / 100) / 10} s` : "jamais")],
    ["Valeurs possibles (schéma)", () => String((dbg.telemetry || []).length)],
    ["Actions natives connues", () => String((dbg.actions || []).length)],
    ["Actions proposées par le jeu", () => (liveActs.length ? String(liveActs.length) : "liste pas encore reçue")],
    ["Boutons d'actions.json", () => String(Object.keys(buttons).filter((b) => !b.startsWith("sdk:")).length)],
    ["Événements reçus", () => String(app.events.length)],
  ].filter(([label]) => label !== "Liaison" || !shown.includes("link")).map(([label, f]) => {
    const row = el("div", "grp-row"), val = el("span", "grp-val");
    row.append(el("span", "grp-name", label), val); infoRows.append(row);
    return { f, val };
  });
  widgets.push({ node: info.node, update() { for (const x of infoItems) setText(x.val, x.f()); } });

  // --- Automatismes du PC ---
  const MODE_FR = { keepalive: "Keep Alive (lampe / accroupi toutes les 2 à 3 min)", autoping: "Ping radar automatique (toutes les 3 s)" };
  const modes = debugSection("Automatismes du PC", "dbg-modes");
  zones = [modes.node];
  const modeGrid = el("div", "dbg-grid");
  modes.node.append(modeGrid);
  const modeParts = (dbg.modes || []).map((name) => {
    const cell = el("div", "dbg-cell"), b = el("button", "btn", MODE_FR[name] || name), st = el("div", "dbg-meta");
    if (app.hello.device.role !== "control") b.disabled = true;
    b.addEventListener("click", () => send({ t: "mode", name, on: !(app.modes[name] && app.modes[name].on), id: ++app.reqId }));
    cell.append(b, st, el("div", "dbg-meta", `mode « ${name} »`));
    modeGrid.append(cell);
    filterable({ node: cell, text: `${name} ${MODE_FR[name] || ""} automatisme`.toLowerCase() });
    return { name, b, st };
  });
  widgets.push({ node: modes.node, needs: [], update() { // message « mode » : toute la page se redessine
    for (const m of modeParts) {
      const s = app.modes[m.name];
      m.b.classList.toggle("on", !!(s && s.on));
      setText(m.st, modeText(s));
    }
  } });

  // --- Réglages de cet appareil seulement ---
  if (typeof fingers !== "undefined") {
    const local = debugSection("Cet appareil", "dbg-local");
    zones = [local.node];
    const grid = el("div", "dbg-grid"), cell = el("div", "dbg-cell"), b = el("button", "btn check", "Afficher les appuis"), sw = el("span", "sw");
    sw.setAttribute("aria-hidden", "true");
    b.append(sw);
    const update = () => { b.classList.toggle("on", fingers.on); setAttr(b, "aria-pressed", fingers.on); };
    b.addEventListener("click", () => { setFingers(!fingers.on); update(); });
    cell.append(b, el("div", "dbg-meta", "un rond sous chaque doigt, pour filmer l'écran"));
    grid.append(cell);
    local.node.append(grid);
    filterable({ node: cell, text: "afficher les appuis doigt rond filmer vidéo cet appareil" });
    widgets.push({ node: local.node, needs: [], update });
  }

  // --- Télémétrie : toutes les valeurs du schéma, puis celles reçues en plus ---
  const tel = dbg.telemetry || [];
  const telSec = debugSection(`Télémétrie : ${tel.length} valeurs possibles`, "dbg-tel");
  telSec.node.append(el("p", "dbg-note", "Chemin, valeur reçue, type et pages qui l'utilisent déjà. « absent » : le jeu n'envoie pas les valeurs nulles ou fausses ; « inconnu » : valeur facultative pas encore connue."));
  const table = el("div", "dbg-table");
  telSec.node.append(table);
  let groupHead = null;
  const rows = new Map(); // chemin → ligne
  const ignored = new Set(); // groupes vides reçus : pas de ligne
  let group = "";
  const addRow = (info) => {
    const top = info.path.split(".")[0];
    if (top !== group && !info.extra) { group = top; groupHead = el("div", "dbg-group", top); table.append(groupHead); }
    zones = [telSec.node, info.extra ? extraHead : groupHead];
    const row = el("div", "dbg-row"), path = el("code", "dbg-path", info.path), val = el("span", "dbg-val"), meta = el("div", "dbg-meta");
    const where = use.pagesOf(info.path);
    const bits = [info.kind + (info.optional ? ", facultatif" : "")];
    if (info.enum && info.enum.length) bits.push("valeurs : " + info.enum.join(", "));
    if (info.item && info.item.length) bits.push("champs : " + info.item.join(", "));
    bits.push(where.length ? "pages : " + where.join(", ") : "sur aucune page");
    meta.textContent = bits.join(" · ");
    row.append(path, val, meta);
    if (info.doc) row.append(el("div", "dbg-doc", info.doc));
    if (!where.length) row.classList.add("unused");
    table.append(row);
    const r = { info, row, val, last: null, flip: false };
    filterable({ node: row, get text() { return (info.path + " " + bits.join(" ") + " " + (info.doc || "") + " " + val.textContent).toLowerCase(); }, present: () => get(info.path) !== undefined });
    rows.set(info.path, r);
  };
  for (const info of tel) addRow(info);
  // Valeurs reçues que le schéma ne liste pas (schéma plus récent côté jeu…).
  const extraHead = el("div", "dbg-group", "reçues hors schéma");
  extraHead.hidden = true;
  table.append(extraHead);
  const addExtras = (paths) => {
    let added = false;
    for (const k of paths) {
      const v = app.values[k];
      if (v === undefined || rows.has(k) || ignored.has(k)) continue;
      if (v && typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length) { ignored.add(k); continue; } // groupe vide
      extraHead.hidden = false;
      addRow({ extra: true, path: k, kind: Array.isArray(v) ? "list" : typeof v === "boolean" ? "bool" : typeof v === "number" ? "number" : "string" });
      added = true;
    }
    if (added) applyFilter();
  };
  const updateRow = (r) => {
    const [text, cls] = debugValue(r.info, get(r.info.path));
    if (text === r.last) return;
    const changed = r.last !== null;
    r.last = text;
    r.val.textContent = text;
    r.val.className = "dbg-val " + cls;
    // Éclair au changement : deux classes à la même animation, en alternance, la relancent sans
    // forcer le navigateur à recalculer la page (des centaines de lignes).
    if (changed) { r.flip = !r.flip; r.row.classList.toggle("chg", r.flip); r.row.classList.toggle("chg2", !r.flip); }
  };
  widgets.push({ node: telSec.node, update(changes) {
    const all = !changes || changes.all;
    addExtras(all ? Object.keys(app.values) : changes.keys);
    if (all) for (const r of rows.values()) updateRow(r);
    else for (const k of changes.keys) if (rows.has(k)) updateRow(rows.get(k));
  } });

  // --- Boutons d'actions.json ---
  const cfg = Object.keys(buttons).filter((b) => !b.startsWith("sdk:")).sort((a, b) => (buttons[a].label || a).localeCompare(buttons[b].label || b, "fr"));
  const cellFor = (id, metaBits) => {
    const st = use.states[id] || {};
    const b = makeWidget({ type: "button", button: id, state_path: st.state_path, on: st.on });
    if (!b) return null;
    const cell = el("div", "dbg-cell"), meta = el("div", "dbg-meta", metaBits.filter(Boolean).join(" · "));
    cell.append(b.node, meta);
    filterable({ node: cell, text: (id + " " + (buttons[id].label || "") + " " + meta.textContent).toLowerCase() });
    return { cell, b };
  };
  const PROTECT_FR = { hold: "appui long", confirm: "appui long + confirmation" };
  const cfgMeta = (id) => {
    const d = buttons[id], where = use.buttonPages(id);
    return [`« ${id} »`, d.native ? "natif " + d.native : "", d.keys ? (d.native ? "sinon touches " : "touches ") + d.keys : "",
      d.prefer === "keys" ? "touches d'abord" : "", d.mode === "hold" ? "maintenir" : "", PROTECT_FR[d.protect] || "",
      d.hold_ms && d.keys && !d.native ? `touche tenue ${d.hold_ms} ms` : "", where.length ? "pages : " + where.join(", ") : "sur aucune page"];
  };
  const buttonSection = (title, ids, note) => {
    const sec = debugSection(`${title} : ${ids.length}`, "dbg-btns");
    zones = [sec.node];
    if (note) sec.node.append(el("p", "dbg-note", note));
    const grid = el("div", "dbg-grid");
    sec.node.append(grid);
    const parts = [];
    for (const id of ids) { const c = cellFor(id, cfgMeta(id)); if (c) { grid.append(c.cell); parts.push(c.b); } }
    widgets.push({ node: sec.node, update(changes) { updateWidgets(parts, changes); } });
  };
  buttonSection("Boutons DRCTouch avec action du jeu (actions.json)", cfg.filter((id) => buttons[id].native),
    "Action native du jeu, avec les touches de secours quand elles existent.");
  buttonSection("Raccourcis clavier simulés (actions.json, touches seulement)", cfg.filter((id) => !buttons[id].native),
    "Le PC tape la touche dans Star Citizen, qui doit être au premier plan.");

  // --- Actions natives du jeu (SDK), par catégorie ---
  const acts = dbg.actions || [];
  const live = new Map(liveActs.map((a) => [a.name, a]));
  const byNative = {};
  for (const id of cfg) if (buttons[id].native) (byNative[buttons[id].native] ||= []).push(id);
  const sdk = debugSection(`Actions du jeu (SDK officiel) : ${acts.length}`, "dbg-sdk");
  const refresh = el("button", "btn dbg-refresh", "Relire la liste du jeu");
  refresh.addEventListener("click", () => { if (app.ws) app.ws.close(); }); // reconnexion : nouveau hello
  sdk.node.append(el("p", "dbg-note", liveActs.length
    ? `Le jeu en propose ${liveActs.length} en ce moment. Une action qu'il ne propose pas (vaisseau, siège, menu…) répond « Action indisponible ».`
    : "La liste du jeu n'était pas encore reçue à la connexion : « Relire la liste du jeu » une fois le jeu lancé."), refresh);
  const cats = new Map();
  for (const a of acts) { const c = a.category || "autre"; if (!cats.has(c)) cats.set(c, []); cats.get(c).push(a); }
  const sdkParts = [];
  for (const [cat, list] of [...cats.entries()].sort((a, b) => (CATEGORY_FR[a[0]] || a[0]).localeCompare(CATEGORY_FR[b[0]] || b[0], "fr"))) {
    const head = el("div", "dbg-group", `${CATEGORY_FR[cat] || cat} (${cat}) : ${list.length}`);
    const grid = el("div", "dbg-grid");
    sdk.node.append(head, grid);
    zones = [sdk.node, head, grid];
    for (const a of list) {
      const d = buttons[a.button] || {};
      const also = (byNative[a.name] || []).map((id) => buttons[id].label || id);
      const c = cellFor(a.button, [
        liveActs.length ? (live.has(a.name) ? "proposée par le jeu" : "non proposée en ce moment") : "",
        a.holdable ? "maintenable (maintenir le doigt)" : "", PROTECT_FR[d.protect] || "",
        also.length ? "déjà en bouton : " + also.join(", ") : "pas encore de bouton DRCTouch",
      ]);
      if (!c) continue;
      if (liveActs.length && !live.has(a.name)) c.cell.classList.add("absent");
      grid.append(c.cell); sdkParts.push(c.b);
    }
  }
  // Actions que le jeu propose mais que ce serveur ne connaissait pas au démarrage.
  const unknown = liveActs.filter((a) => !acts.some((x) => x.name === a.name));
  if (unknown.length) {
    const head = el("div", "dbg-group", `Proposées par le jeu, sans bouton (redémarre DRCTouch pour les avoir) : ${unknown.length}`);
    const ul = el("ul", "list");
    zones = [sdk.node, head, ul];
    for (const a of unknown) {
      const li = el("li");
      li.append(el("code", "", a.name), el("span", "dbg-meta", (CATEGORY_FR[a.category] || a.category || "") + (a.holdable ? " · maintenable" : "")));
      ul.append(li);
      filterable({ node: li, text: (a.name + " " + (a.category || "")).toLowerCase() });
    }
    sdk.node.append(head, ul);
  }
  widgets.push({ node: sdk.node, update(changes) { updateWidgets(sdkParts, changes); } });

  // --- Journal ---
  if (!shown.includes("events")) {
    const evSec = debugSection("Journal des événements", "dbg-events");
    const evList = el("ul", "list events");
    evSec.node.append(evList);
    widgets.push({ node: evSec.node, events: evList, update() {} });
  }

  applyFilter();
  return widgets;
}
