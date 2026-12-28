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
  if (s.on && t(s.next)) parts.push((s.retry ? "nouvel essai : " : "prochain : ") + t(s.next));
  if (t(s.last)) parts.push("dernier : " + t(s.last));
  if (GESTURE_FR[s.gesture]) parts.push("geste : " + GESTURE_FR[s.gesture]);
  if (s.result) parts.push("résultat : " + modeResult(s).text);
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
  const hello = app.hello || {}, dbg = hello.debug || {}, buttons = hello.buttons || {};
  // Ce que les sections partagent : la liste du serveur, les boutons, les pages qui les utilisent, le filtre.
  const ctx = { dbg, buttons, use: layoutUsage(), filter: makeDebugFilter(),
    // Boutons d'actions.json, par nom ; et actions que le jeu propose en ce moment.
    ids: Object.keys(buttons).filter((b) => !b.startsWith("sdk:")).sort((a, b) => (buttons[a].label || a).localeCompare(buttons[b].label || b, "fr")),
    live: dbg.game_actions || [] };
  const native = (id) => !!buttons[id].native;
  const widgets = [
    debugBar(ctx),
    debugInfo(ctx, shown),
    debugModes(ctx),
    ...(typeof fingers !== "undefined" ? [debugLocal(ctx)] : []),
    debugTelemetry(ctx),
    debugButtons(ctx, "Boutons DRCTouch avec action du jeu (actions.json)", ctx.ids.filter(native),
      "Action native du jeu, avec les touches de secours quand elles existent."),
    debugButtons(ctx, "Raccourcis clavier simulés (actions.json, touches seulement)", ctx.ids.filter((id) => !native(id)),
      "Le PC tape la touche dans Star Citizen, qui doit être au premier plan."),
    debugSdk(ctx),
    ...(shown.includes("events") ? [] : [debugEvents()]),
  ];
  ctx.filter.apply();
  return widgets;
}

// Filtre de la suite. add(f, zones) : f = { node, text, present? } est masqué s'il ne correspond pas, et ses
// zones (section, titre de groupe) quand il n'y reste rien.
function makeDebugFilter() {
  const items = [], count = el("span", "dbg-count");
  const filter = {
    count, query: "", onlyPresent: false,
    add(f, zones) { f.zones = zones; items.push(f); },
    apply() {
      const q = filter.query.trim().toLowerCase(), visible = new Map();
      let shown = 0;
      for (const f of items) {
        const hide = (q && !f.text.includes(q)) || (filter.onlyPresent && f.present && !f.present());
        f.node.hidden = hide;
        for (const z of f.zones) visible.set(z, (visible.get(z) || 0) + (hide ? 0 : 1));
        if (!hide) shown++;
      }
      for (const [z, n] of visible) z.hidden = n === 0;
      count.textContent = q || filter.onlyPresent ? `${shown} élément(s) affiché(s) sur ${items.length}` : `${items.length} éléments`;
    },
  };
  return filter;
}

// Titre, version et barre de recherche.
function debugBar({ filter }) {
  const bar = debugSection("Tout ce que DRCTouch peut afficher ou déclencher", "dbg-bar");
  const intro = el("p", "dbg-note", "Tout est ici en vrac. Repère ce que tu veux garder et dis où le ranger. " +
    "Les boutons agissent vraiment dans le jeu (les commandes dangereuses demandent un appui long).");
  const search = el("input", "dbg-search");
  search.type = "search"; search.placeholder = "Filtrer : nom, chemin, valeur, page…"; search.autocomplete = "off";
  const only = el("label", "dbg-check"), box = el("input");
  box.type = "checkbox"; only.append(box, document.createTextNode(" Seulement les valeurs reçues"));
  const tools = el("div", "dbg-tools");
  tools.append(search, only, filter.count);
  const version = el("p", "dbg-version", "DRCTouch " + ((app.hello && app.hello.version) || "—"));
  bar.node.prepend(version);
  bar.node.append(intro, tools);
  search.addEventListener("input", () => { filter.query = search.value; filter.apply(); });
  box.addEventListener("change", () => { filter.onlyPresent = box.checked; filter.apply(); });
  // « Seulement les valeurs reçues » : à refaire quand des valeurs arrivent ou disparaissent.
  return { node: bar.node, update(changes) { if (filter.onlyPresent && (!changes || changes.all || changes.keys.size)) filter.apply(); } };
}

// Liaison, appareil, compteurs.
function debugInfo({ dbg, ids, live }, shown) {
  const info = debugSection("Liaison et appareil", "dbg-info"), rows = el("div", "grp");
  info.node.append(rows);
  const lines = [
    ["Liaison", () => { const l = app.link || {}; return (LINK_TEXT[l.state] || [l.state || "—"])[0] + (l.message ? ` (${l.message})` : ""); }],
    ["Latence", () => $("#latency").textContent || "—"],
    ["Version du serveur", () => (app.hello && app.hello.version) || "—"],
    ["Appareil", () => (app.hello.device || {}).name || "—"],
    ["Suivi automatique du mode", () => (app.follow ? "oui" : "non")],
    ["Valeurs reçues en ce moment", () => String(Object.keys(app.values).length)],
    ["Dernière mise à jour", () => (app.lastUpdate ? `il y a ${Math.round((Date.now() - app.lastUpdate) / 100) / 10} s` : "jamais")],
    ["Valeurs possibles (schéma)", () => String((dbg.telemetry || []).length)],
    ["Actions natives connues", () => String((dbg.actions || []).length)],
    ["Actions proposées par le jeu", () => (live.length ? String(live.length) : "liste pas encore reçue")],
    ["Boutons d'actions.json", () => String(ids.length)],
    ["Événements reçus", () => String(app.events.length)],
  ].filter(([label]) => label !== "Liaison" || !shown.includes("link")).map(([label, f]) => {
    const row = el("div", "grp-row"), val = el("span", "grp-val");
    row.append(el("span", "grp-name", label), val); rows.append(row);
    return { f, val };
  });
  return { node: info.node, update() { for (const x of lines) setText(x.val, x.f()); } };
}

// Automatismes du PC.
const MODE_FR = { keepalive: "Keep Alive (lampe / accroupi toutes les 2 à 3 min)", autoping: "Ping radar automatique (toutes les 3 s)" };
function debugModes({ dbg, filter }) {
  const sec = debugSection("Automatismes du PC", "dbg-modes"), grid = el("div", "dbg-grid");
  sec.node.append(grid);
  const parts = (dbg.modes || []).map((name) => {
    const cell = el("div", "dbg-cell"), b = el("button", "btn", MODE_FR[name] || name), st = el("div", "dbg-meta");
    b.addEventListener("click", () => toggleMode(name));
    cell.append(b, st, el("div", "dbg-meta", `mode « ${name} »`));
    grid.append(cell);
    filter.add({ node: cell, text: `${name} ${MODE_FR[name] || ""} automatisme`.toLowerCase() }, [sec.node]);
    return { name, b, st };
  });
  return { node: sec.node, needs: [], update() { // message « mode » : toute la page se redessine
    for (const m of parts) {
      m.b.classList.toggle("on", modeOn(m.name));
      setText(m.st, modeText(app.modes[m.name]));
    }
  } };
}

// Réglages de cet appareil seulement.
function debugLocal({ filter }) {
  const local = debugSection("Cet appareil", "dbg-local");
  const grid = el("div", "dbg-grid"), cell = el("div", "dbg-cell"), b = el("button", "btn check", "Afficher les appuis"), sw = el("span", "sw");
  sw.setAttribute("aria-hidden", "true");
  b.append(sw);
  const update = () => { b.classList.toggle("on", fingers.on); setAttr(b, "aria-pressed", fingers.on); };
  b.addEventListener("click", () => { setFingers(!fingers.on); update(); });
  cell.append(b, el("div", "dbg-meta", "un rond sous chaque doigt, pour filmer l'écran"));
  grid.append(cell);
  local.node.append(grid);
  filter.add({ node: cell, text: "afficher les appuis doigt rond filmer vidéo cet appareil" }, [local.node]);
  return { node: local.node, needs: [], update };
}

// Télémétrie : toutes les valeurs du schéma, puis celles reçues en plus.
function debugTelemetry({ dbg, use, filter }) {
  const tel = dbg.telemetry || [];
  const sec = debugSection(`Télémétrie : ${tel.length} valeurs possibles`, "dbg-tel"), table = el("div", "dbg-table");
  sec.node.append(el("p", "dbg-note", "Chemin, valeur reçue, type et pages qui l'utilisent déjà. « absent » : le jeu n'envoie pas les valeurs nulles ou fausses ; « inconnu » : valeur facultative pas encore connue."), table);
  const rows = new Map(); // chemin → ligne
  const addRow = (info, head) => {
    const r = debugRow(info, use.pagesOf(info.path));
    table.append(r.row);
    filter.add(r.filterable, [sec.node, head]);
    rows.set(info.path, r);
  };
  let group = "", head = null;
  for (const info of tel) {
    const top = info.path.split(".")[0];
    if (top !== group) { group = top; head = el("div", "dbg-group", top); table.append(head); }
    addRow(info, head);
  }
  // Valeurs reçues que le schéma ne liste pas (schéma plus récent côté jeu…).
  const extraHead = el("div", "dbg-group", "reçues hors schéma");
  extraHead.hidden = true;
  table.append(extraHead);
  const ignored = new Set(); // groupes vides reçus : pas de ligne
  const addExtras = (paths) => {
    let added = false;
    for (const k of paths) {
      const v = app.values[k];
      if (v === undefined || rows.has(k) || ignored.has(k)) continue;
      if (v && typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length) { ignored.add(k); continue; } // groupe vide
      extraHead.hidden = false;
      addRow({ path: k, kind: Array.isArray(v) ? "list" : typeof v === "boolean" ? "bool" : typeof v === "number" ? "number" : "string" }, extraHead);
      added = true;
    }
    if (added) filter.apply();
  };
  return { node: sec.node, update(changes) {
    const all = !changes || changes.all;
    addExtras(all ? Object.keys(app.values) : changes.keys);
    if (all) for (const r of rows.values()) r.update();
    else for (const k of changes.keys) if (rows.has(k)) rows.get(k).update();
  } };
}

// Ligne d'une valeur de télémétrie ; where : les pages qui l'utilisent déjà.
function debugRow(info, where) {
  const row = el("div", "dbg-row"), val = el("span", "dbg-val");
  const bits = [info.kind + (info.optional ? ", facultatif" : "")];
  if (info.enum && info.enum.length) bits.push("valeurs : " + info.enum.join(", "));
  if (info.item && info.item.length) bits.push("champs : " + info.item.join(", "));
  bits.push(where.length ? "pages : " + where.join(", ") : "sur aucune page");
  row.append(el("code", "dbg-path", info.path), val, el("div", "dbg-meta", bits.join(" · ")));
  if (info.doc) row.append(el("div", "dbg-doc", info.doc));
  if (!where.length) row.classList.add("unused");
  let last = null, flip = false;
  return {
    row,
    filterable: { node: row, get text() { return (info.path + " " + bits.join(" ") + " " + (info.doc || "") + " " + val.textContent).toLowerCase(); }, present: () => get(info.path) !== undefined },
    update() {
      const [text, cls] = debugValue(info, get(info.path));
      if (text === last) return;
      const changed = last !== null;
      last = text;
      val.textContent = text;
      val.className = "dbg-val " + cls;
      // Éclair au changement : deux classes à la même animation, en alternance, la relancent sans
      // forcer le navigateur à recalculer la page (des centaines de lignes).
      if (changed) { flip = !flip; row.classList.toggle("chg", flip); row.classList.toggle("chg2", !flip); }
    },
  };
}

// Un bouton et sa légende ; null si le serveur ne le connaît pas.
function debugCell({ use, buttons, filter }, id, metaBits, zones) {
  const st = use.states[id] || {};
  const b = makeWidget({ type: "button", button: id, state_path: st.state_path, on: st.on });
  if (!b) return null;
  const cell = el("div", "dbg-cell"), meta = el("div", "dbg-meta", metaBits.filter(Boolean).join(" · "));
  cell.append(b.node, meta);
  filter.add({ node: cell, text: (id + " " + (buttons[id].label || "") + " " + meta.textContent).toLowerCase() }, zones);
  return { cell, b };
}

const PROTECT_FR = { hold: "appui long", confirm: "appui long + confirmation" };

// Boutons d'actions.json : une section pour ceux de ids.
function debugButtons(ctx, title, ids, note) {
  const sec = debugSection(`${title} : ${ids.length}`, "dbg-btns"), grid = el("div", "dbg-grid"), parts = [];
  sec.node.append(el("p", "dbg-note", note), grid);
  const legend = (id) => {
    const d = ctx.buttons[id], where = ctx.use.buttonPages(id);
    return [`« ${id} »`, d.native ? "natif " + d.native : "", d.keys ? (d.native ? "sinon touches " : "touches ") + d.keys : "",
      d.prefer === "keys" ? "touches d'abord" : "", d.mode === "hold" ? "maintenir" : "", PROTECT_FR[d.protect] || "",
      d.hold_ms && d.keys && !d.native ? `touche tenue ${d.hold_ms} ms` : "", where.length ? "pages : " + where.join(", ") : "sur aucune page"];
  };
  for (const id of ids) { const c = debugCell(ctx, id, legend(id), [sec.node]); if (c) { grid.append(c.cell); parts.push(c.b); } }
  return { node: sec.node, update(changes) { updateWidgets(parts, changes); } };
}

// Actions natives du jeu (SDK), par catégorie.
function debugSdk(ctx) {
  const { dbg, buttons, ids, live } = ctx, acts = dbg.actions || [], parts = [];
  const proposed = new Set(live.map((a) => a.name)), byNative = {};
  for (const id of ids) if (buttons[id].native) (byNative[buttons[id].native] ||= []).push(id);
  const sdk = debugSection(`Actions du jeu (SDK officiel) : ${acts.length}`, "dbg-sdk");
  const refresh = el("button", "btn dbg-refresh", "Relire la liste du jeu");
  refresh.addEventListener("click", () => { if (app.ws) app.ws.close(); }); // reconnexion : nouveau hello
  sdk.node.append(el("p", "dbg-note", live.length
    ? `Le jeu en propose ${live.length} en ce moment. Une action qu'il ne propose pas (vaisseau, siège, menu…) répond « Action indisponible ».`
    : "La liste du jeu n'était pas encore reçue à la connexion : « Relire la liste du jeu » une fois le jeu lancé."), refresh);
  const cats = new Map();
  for (const a of acts) { const c = a.category || "autre"; if (!cats.has(c)) cats.set(c, []); cats.get(c).push(a); }
  const catName = (c) => CATEGORY_FR[c] || c;
  for (const [cat, list] of [...cats].sort((a, b) => catName(a[0]).localeCompare(catName(b[0]), "fr"))) {
    const head = el("div", "dbg-group", `${catName(cat)} (${cat}) : ${list.length}`), grid = el("div", "dbg-grid");
    sdk.node.append(head, grid);
    for (const a of list) {
      const d = buttons[a.button] || {}, also = (byNative[a.name] || []).map((id) => buttons[id].label || id);
      const c = debugCell(ctx, a.button, [
        live.length ? (proposed.has(a.name) ? "proposée par le jeu" : "non proposée en ce moment") : "",
        a.holdable ? "maintenable (maintenir le doigt)" : "", PROTECT_FR[d.protect] || "",
        also.length ? "déjà en bouton : " + also.join(", ") : "pas encore de bouton DRCTouch",
      ], [sdk.node, head, grid]);
      if (!c) continue;
      if (live.length && !proposed.has(a.name)) c.cell.classList.add("absent");
      grid.append(c.cell); parts.push(c.b);
    }
  }
  debugUnknownActions(ctx, sdk.node);
  return { node: sdk.node, update(changes) { updateWidgets(parts, changes); } };
}

// Actions que le jeu propose mais que ce serveur ne connaissait pas au démarrage.
function debugUnknownActions({ dbg, live, filter }, node) {
  const known = new Set((dbg.actions || []).map((a) => a.name)), unknown = live.filter((a) => !known.has(a.name));
  if (!unknown.length) return;
  const head = el("div", "dbg-group", `Proposées par le jeu, sans bouton (redémarre DRCTouch pour les avoir) : ${unknown.length}`), ul = el("ul", "list");
  for (const a of unknown) {
    const li = el("li");
    li.append(el("code", "", a.name), el("span", "dbg-meta", (CATEGORY_FR[a.category] || a.category || "") + (a.holdable ? " · maintenable" : "")));
    ul.append(li);
    filter.add({ node: li, text: (a.name + " " + (a.category || "")).toLowerCase() }, [node, head, ul]);
  }
  node.append(head, ul);
}

function debugEvents() {
  const sec = debugSection("Journal des événements", "dbg-events"), events = el("ul", "list events");
  sec.node.append(events);
  return { node: sec.node, events, update() {} };
}
