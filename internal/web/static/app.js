// DRCTouch : page affichée sur la tablette, le téléphone ou un autre PC.
// Elle reçoit l'état du jeu par WebSocket et envoie les appuis de boutons.
// Les textes venant du jeu passent toujours par textContent, jamais innerHTML.
"use strict";

const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const TOKEN_KEY = "drctouch.token";
const PAGE_KEY = "drctouch.page";
const FOLLOW_KEY = "drctouch.follow";
const ROTATION_KEY = "drctouch.rotation";
const STALE_MS = 1000;

const app = {
  ws: null, hello: null, values: {}, page: null, widgets: [], events: [],
  lastUpdate: 0, lastMessage: 0, reqId: 0, retry: 500, pingTimer: null, wakeLock: null,
  follow: localStorage.getItem(FOLLOW_KEY) === "1",
  modes: {}, // automatismes du PC : keepalive, autoping
};

// ---------- Appairage ----------

async function pair(code, name) {
  const r = await fetch("/api/pair", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, name }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || "Appairage refusé");
  localStorage.setItem(TOKEN_KEY, body.token);
}

function showPairing(message) {
  $("#bar").hidden = true;
  $("#page").hidden = true;
  $("#pair").hidden = false;
  $("#pair-error").textContent = message || "";
  $("#pair-name").value ||= guessName();
}

function guessName() {
  const ua = navigator.userAgent;
  if (/iPad|Macintosh.*Mobile/.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua))) return "iPad";
  if (/iPhone/.test(ua)) return "iPhone";
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? "Téléphone Android" : "Tablette Android";
  return "Navigateur";
}

$("#pair-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  try {
    await pair($("#pair-code").value.trim(), $("#pair-name").value.trim());
    start();
  } catch (e) {
    $("#pair-error").textContent = e.message;
  }
});

// ---------- Connexion ----------

function start() {
  $("#pair").hidden = true;
  $("#bar").hidden = false;
  $("#page").hidden = false;
  connect();
}

function connect() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return showPairing();
  const ws = new WebSocket(`wss://${location.host}/ws`);
  app.ws = ws;
  setLink("connecting");
  ws.onopen = () => {
    app.retry = 500;
    ws.send(JSON.stringify({ t: "auth", token }));
  };
  ws.onmessage = (m) => { app.lastMessage = Date.now(); onMessage(JSON.parse(m.data)); };
  ws.onclose = (ev) => {
    clearInterval(app.pingTimer);
    held.endAll(); // la liaison est perdue : l'appui en cours aussi
    if (ev.code === 4001) {
      localStorage.removeItem(TOKEN_KEY);
      return showPairing("Cet appareil n'est plus appairé.");
    }
    setLink("offline");
    setTimeout(connect, app.retry);
    app.retry = Math.min(app.retry * 2, 8000);
  };
}

// Renvoie faux si la liaison est coupée : le message est perdu.
function send(msg) {
  if (!app.ws || app.ws.readyState !== WebSocket.OPEN) return false;
  app.ws.send(JSON.stringify(msg));
  return true;
}

function onMessage(m) {
  switch (m.t) {
    case "hello":
      app.hello = m;
      app.pingTimer = setInterval(() => send({ t: "ping", ts: Date.now() }), 2000);
      held.reconnected();
      buildTabs();
      showPage(pickPage());
      break;
    case "state":
      app.values = m.values || {};
      app.lastUpdate = Date.now();
      render();
      break;
    case "delta":
      for (const [k, v] of Object.entries(m.values || {})) {
        if (v === null) delete app.values[k]; else app.values[k] = v;
      }
      app.lastUpdate = Date.now();
      maybeFollow();
      render();
      break;
    case "event":
      app.events.unshift(m.event);
      app.events.length = Math.min(app.events.length, 50);
      renderEvents();
      break;
    case "result":
      onResult(m);
      break;
    case "link":
      setLink(m.game, m.message);
      break;
    case "mode":
      app.modes[m.name] = m.state;
      render();
      break;
    case "audio": // onglet Son (son.js) : état du mélangeur du PC
      if (typeof sonOnState === "function") sonOnState(m.state);
      break;
    case "levels": // onglet Son : niveaux des vumètres
      if (typeof sonOnLevels === "function") sonOnLevels(m.levels);
      break;
    case "pong": {
      const ms = Date.now() - m.ts;
      $("#latency").textContent = `${ms} ms`;
      send({ t: "latency", ts: ms });
      break;
    }
  }
}

const LINK_TEXT = {
  connected: ["Jeu connecté", "ok"], connecting: ["Connexion…", "warn"], no_game: ["Jeu absent", "warn"],
  bad_secret: ["Phrase secrète refusée", "bad"], no_secret: ["Télémétrie à activer dans le jeu", "warn"],
  too_many: ["Trop d'essais", "warn"], stalled: ["Flux figé", "warn"], error: ["Erreur jeu", "bad"], offline: ["PC injoignable", "bad"],
};

function setLink(state, message) {
  const [text, cls] = LINK_TEXT[state] || [state, ""];
  const chip = $("#link");
  $("#link-text").textContent = text;
  chip.className = "chip " + cls;
  app.link = { state, message };
  updateAutoChip();
  document.querySelectorAll('[data-type="link"] .val').forEach((v) => { v.textContent = text; });
  render(); // le Deck passe à HORS LIGNE tout de suite : aucune valeur n'arrivera pour le redessiner
}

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
  if (target && target !== app.page && !held.any()) showPage(target); // un doigt tient un bouton : la page attend
}

// Garde l'onglet actif visible dans la barre (téléphone debout : les onglets défilent).
function revealTab() {
  const b = document.querySelector('#tabs button[aria-current="page"]');
  if (b && b.scrollIntoView) b.scrollIntoView({ block: "nearest", inline: "nearest" });
}
// Taille de la page, une fois tournée par le bouton ⟲ (largeur et hauteur échangées à 90° et 270°).
function viewSize() {
  return RotationCore.size(app.rotation, window.innerWidth, window.innerHeight);
}
// Portrait / paysage : la mise en page est en CSS ; après une rotation on remet l'onglet actif en vue.
const portrait = window.matchMedia ? window.matchMedia("(orientation: portrait)") : null;
function orientationChanged() {
  const v = viewSize();
  document.body.dataset.orientation = v.h > v.w ? "portrait" : "paysage";
  // Page étroite et debout : barre sur deux lignes (état en haut, onglets dessous), d'après la page
  // tournée et non l'écran réel (les règles @media ne voient pas la rotation par ⟲).
  document.documentElement.classList.toggle("bar-wrap", v.h > v.w && v.w <= 700);
  fitTabs();
  revealTab();
}

// Bouton ⟲ (à la place de l'ancien numéro de version) : toute la page tourne de -90° à chaque appui.
// L'angle est gardé par appareil ; la CSS (classes rot-90, rot-180, rot-270 sur <html>) tourne <body>
// et lui donne la taille de l'écran, mesurée ici en pixels (--rot-w, --rot-h).
app.rotation = RotationCore.normalize(localStorage.getItem(ROTATION_KEY));
function measureScreen() {
  const html = document.documentElement;
  html.style.setProperty("--rot-w", window.innerWidth + "px");
  html.style.setProperty("--rot-h", window.innerHeight + "px");
}
function applyRotation() {
  const html = document.documentElement;
  measureScreen();
  for (const a of RotationCore.ANGLES) if (a) html.classList.remove(RotationCore.className(a));
  const c = RotationCore.className(app.rotation);
  if (c) html.classList.add(c);
  $("#rotate").title = RotationCore.title(app.rotation);
  orientationChanged();
  window.dispatchEvent(new Event("drctouch-rotation"));
}
$("#rotate").addEventListener("click", () => {
  app.rotation = RotationCore.next(app.rotation);
  localStorage.setItem(ROTATION_KEY, String(app.rotation));
  applyRotation();
});
// Écran redimensionné ou tourné : d'abord la taille de la page tournée (--rot-w, --rot-h),
// ensuite seulement l'orientation et la taille des onglets, qui la mesurent.
window.addEventListener("resize", screenChanged);
function screenChanged() { measureScreen(); orientationChanged(); }
if (portrait) {
  // Comme au redimensionnement : la taille de la page tournée d’abord (measureScreen).
  if (portrait.addEventListener) portrait.addEventListener("change", screenChanged);
  else if (portrait.addListener) portrait.addListener(screenChanged); // vieux Safari
}

function showPage(id) {
  const p = tabs().find((x) => x.id === id);
  if (!p) return;
  held.endAll(); // un bouton retiré sous le doigt ne verrait jamais le relâchement (press-core.js)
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

// ---------- Modèle 3D du vaisseau (vue holographique) ----------

// Modèles déjà décodés, par adresse : changer de page ne recharge rien.
const shipMeshes = new Map();
let shipWorker;
function loadShipMesh(url) {
  if (shipMeshes.has(url)) return shipMeshes.get(url);
  const p = new Promise((resolve, reject) => {
    if (!shipWorker) shipWorker = new Worker("/ship-worker.js");
    const onMsg = (e) => {
      if (e.data.url !== url) return;
      shipWorker.removeEventListener("message", onMsg);
      if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data);
    };
    shipWorker.addEventListener("message", onMsg);
    shipWorker.postMessage({ url });
  });
  p.catch(() => shipMeshes.delete(url));
  shipMeshes.set(url, p);
  return p;
}

const HOLO_VS = `attribute vec3 p; attribute vec3 n; uniform mat3 R; uniform float s, asp, dist; varying float f; varying float h;
void main() { vec3 q = R * (p * s); vec3 m = normalize(R * n); f = 1.0 - abs(m.z); h = max(dot(m, normalize(vec3(-0.4, 0.8, -0.5))), 0.0);
  float z = q.z + dist; gl_Position = vec4(q.x * 2.3 / asp, q.y * 2.3, z * 0.1, z); }`;
const HOLO_FS = `precision mediump float; varying float f; varying float h; uniform float t;
void main() { float line = 0.9 + 0.1 * sin(gl_FragCoord.y * 0.8 - t * 4.0);
  float a = (0.05 + 0.35 * f * f + 0.3 * h) * line; gl_FragColor = vec4(vec3(0.25, 0.88, 1.0) * a, a); }`;

// Dessine le modèle en hologramme cyan qui tourne ; un doigt le fait pivoter. Renvoie la fonction
// qui l'arrête : animation, écouteurs et ressources WebGL (programme, tampons). Le canvas garde
// son contexte et resservira pour le vaisseau suivant ; il faut arrêter le précédent d'abord.
function holoView(canvas, mesh) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false });
  if (!gl) throw new Error("WebGL indisponible");
  const big = mesh.indices.length > 65535 * 3 || mesh.positions.length / 3 > 65535;
  if (big && !gl.getExtension("OES_element_index_uint")) throw new Error("modèle trop détaillé pour cet appareil");
  const undo = []; // ce que stop() défait
  let stopped = false, raf = 0;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    for (const f of undo.reverse()) f();
  };
  const prog = gl.createProgram();
  undo.push(() => { gl.useProgram(null); gl.deleteProgram(prog); });
  // Attaché puis marqué à effacer : le shader part avec son programme.
  const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); gl.attachShader(prog, o); gl.deleteShader(o); };
  sh(gl.VERTEX_SHADER, HOLO_VS); sh(gl.FRAGMENT_SHADER, HOLO_FS);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { stop(); throw new Error("shader refusé"); }
  gl.useProgram(prog);
  // Centre et taille du modèle.
  const P = mesh.positions; const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
  const c = mn.map((v, k) => (v + mx[k]) / 2);
  let r = 0; for (let i = 0; i < P.length; i += 3) r = Math.max(r, Math.hypot(P[i] - c[0], P[i + 1] - c[1], P[i + 2] - c[2]));
  const pos = new Float32Array(P.length); for (let i = 0; i < P.length; i++) pos[i] = P[i] - c[i % 3];
  const buf = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); undo.push(() => gl.deleteBuffer(b)); };
  const attr = (name, data) => {
    buf(gl.ARRAY_BUFFER, data);
    const l = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0);
    undo.push(() => gl.disableVertexAttribArray(l));
  };
  attr("p", pos); attr("n", mesh.normals);
  const idx = big ? mesh.indices : new Uint16Array(mesh.indices);
  buf(gl.ELEMENT_ARRAY_BUFFER, idx);
  const U = (n) => gl.getUniformLocation(prog, n);
  gl.uniform1f(U("s"), 1 / (r || 1)); gl.uniform1f(U("dist"), 2.6);
  gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.clearColor(0, 0, 0, 0);

  let yaw = 0.7, pitch = 0.55, last = performance.now(), idleUntil = 0, drag = null;
  const on = (type, f) => { canvas.addEventListener(type, f); undo.push(() => canvas.removeEventListener(type, f)); };
  on("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (_) {} });
  on("pointermove", (e) => {
    if (!drag) return;
    yaw += (e.clientX - drag.x) * 0.01; pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - drag.y) * 0.01));
    drag = { x: e.clientX, y: e.clientY }; idleUntil = performance.now() + 3000;
  });
  const end = () => { drag = null; };
  on("pointerup", end); on("pointercancel", end);

  const frame = (now) => {
    if (stopped) return;
    if (!canvas.isConnected) return stop(); // page quittée
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!drag && now > idleUntil) yaw += dt * 0.35;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, canvas.width, canvas.height);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    // Rotation : lacet autour de Y puis tangage autour de X (colonnes).
    gl.uniformMatrix3fv(U("R"), false, [cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy]);
    gl.uniform1f(U("asp"), canvas.width / (canvas.height || 1)); gl.uniform1f(U("t"), now / 1000);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, idx.length, big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return stop;
}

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

// Caractéristiques officielles du vaisseau piloté (fiche RSI, cherchée par le PC).
const SIZE_FR = { Vehicle: "Véhicule", Snub: "Très petit", Small: "Petit", Medium: "Moyen", Large: "Grand", Capital: "Capital" };
const STATUS_FR = { "flight-ready": "En service", "in-concept": "Concept", "in-production": "En production" };
function makeShipStats(w) {
  const node = card(w, "ship_stats"), val = el("div", "val"), rows = el("div"), credit = el("div", "credit");
  val.style.fontSize = "20px";
  node.append(val, rows, credit);
  let shown = null;
  const nf = (v, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });
  const mounts = (list, what) => (list || []).map((m) => `${m.count} × S${m.size}`).join(", ") + (list && list.length ? what : "");
  const row = ([k, v]) => { const r = el("div", "grp-row"); r.append(el("span", "grp-name", k), el("span", "grp-val", v)); return r; };
  const fiche = el("div", "grp"), jeu = el("div", "grp");
  rows.append(fiche, jeu);
  let credits = { rsi: "", wiki: null };
  const showCredit = () => {
    credit.replaceChildren();
    if (credits.rsi) credit.append(`Fiche : RSI (${credits.rsi})`);
    if (credits.wiki) {
      if (credits.rsi) credit.append(" · ");
      credit.append("Données de jeu : ");
      const a = el("a", "", "Star Citizen Wiki");
      if (credits.wiki.startsWith("https://")) { a.href = credits.wiki; a.target = "_blank"; a.rel = "noopener noreferrer"; }
      credit.append(a);
    }
  };
  // Données de jeu (Star Citizen Wiki) : défense, armement, mobilité, voyage, discrétion.
  const pct = (v) => `${nf(v)} %`;
  function fillCombat(c) {
    const res = [["phys.", c.physical_resist], ["énergie", c.energy_resist], ["distorsion", c.distortion_resist], ["thermique", c.thermal_resist]]
      .filter((r) => r[1]).map((r) => `${pct(r[1])} ${r[0]}`).join(" · ");
    const sections = [
      ["Défense", [
        ["Coque", c.hull_hp ? `${nf(c.hull_hp)} PV` : ""],
        ["Boucliers", c.shield_hp ? `${nf(c.shield_hp)} PV` : ""],
        ["Résistance de la coque", res],
        ["Déflexion (phys. / énergie)", c.physical_deflection || c.energy_deflection ? `${nf(c.physical_deflection || 0)} / ${nf(c.energy_deflection || 0)}` : ""],
      ]],
      ["Armement", [
        ["DPS pilote", c.pilot_dps ? nf(c.pilot_dps) : ""],
        ["DPS tourelles", c.turret_dps ? nf(c.turret_dps) : ""],
        ["Dégâts des missiles", c.missile_damage ? nf(c.missile_damage) : ""],
      ]],
      ["Mobilité", [
        ["0 → vitesse max", c.zero_to_max ? `${nf(c.zero_to_max, 1)} s` : ""],
        ["Tangage / lacet / roulis", c.pitch ? `${nf(c.pitch)} / ${nf(c.yaw || 0)} / ${nf(c.roll || 0)} °/s` : ""],
      ]],
      ["Voyage", [
        ["Vitesse quantique", c.quantum_speed ? `${nf(c.quantum_speed)} Mm/s` : ""],
        ["Portée quantique", c.quantum_range ? `${nf(c.quantum_range, 1)} Gm` : ""],
        ["Préparation du saut", c.quantum_spool ? `${nf(c.quantum_spool, 1)} s` : ""],
        ["Carburant H / quantique", c.hydrogen_fuel || c.quantum_fuel ? `${nf(c.hydrogen_fuel || 0, 2)} / ${nf(c.quantum_fuel || 0, 2)} SCU` : ""],
      ]],
      ["Signatures", [
        ["EM / IR", c.em ? `${nf(c.em)} / ${nf(c.ir || 0)}` : ""],
        ["Section (CS)", c.cross_section ? nf(c.cross_section) : ""],
      ]],
    ];
    const out = [];
    for (const [title, lines] of sections) {
      const ok = lines.filter((l) => l[1]);
      if (ok.length) out.push(el("div", "grp-title", title), ...ok.map(row));
    }
    jeu.replaceChildren(...out);
    credits.wiki = c.page || ""; showCredit();
  }
  function fill(st) {
    const lines = [
      ["Constructeur", st.manufacturer],
      ["Rôle", st.focus],
      ["Taille", SIZE_FR[st.size] || st.size],
      ["Dimensions", st.length ? `${nf(st.length, 1)} × ${nf(st.beam, 1)} × ${nf(st.height, 1)} m` : ""],
      ["Masse", st.mass ? `${nf(st.mass / 1000, 1)} t` : ""],
      ["Équipage", st.max_crew ? (st.min_crew && st.min_crew !== st.max_crew ? `${st.min_crew} à ${st.max_crew}` : String(st.max_crew)) : ""],
      ["Soute", st.cargo ? `${nf(st.cargo)} SCU` : st.cargo === undefined ? "" : "aucune"],
      ["Vitesse SCM / max", st.scm_speed ? `${nf(st.scm_speed)} / ${nf(st.max_speed || 0)} m/s` : ""],
      ["Armes", mounts(st.weapons, "")],
      ["Tourelles", mounts(st.turrets, "")],
      ["Missiles", mounts(st.missiles, " (lanceurs)")],
      ["Statut", STATUS_FR[st.status] || st.status],
    ].filter((l) => l[1]);
    fiche.replaceChildren(...lines.map(row));
    credits.rsi = st.name || ""; showCredit();
  }
  return { node, update() {
    const c = get(w.path) || "", n = (w.name_path ? get(w.name_path) : "") || "";
    val.textContent = n || c || "—";
    const key = c + "|" + n;
    if (!c || key === shown) return;
    shown = key;
    fiche.replaceChildren(); jeu.replaceChildren(); credits = { rsi: "", wiki: null }; credit.textContent = "";
    const q = `c=${encodeURIComponent(c)}&n=${encodeURIComponent(n)}`;
    fetch(`/api/vaisseau/stats?${q}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((st) => { if (shown === key && st && !st.error) fill(st); })
      .catch(() => {});
    fetch(`/api/vaisseau/combat?${q}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((cb) => { if (shown === key && cb && !cb.error) fillCombat(cb); })
      .catch(() => {});
  } };
}

function makeWidget(w) {
  switch (w.type) {
    case "heading": return { node: el("div", "heading", w.label), update() {} };
    case "ship": {
      // Modèle 3D officiel (site de RSI) qui tourne ; sinon l'image du vaisseau
      // (la tienne ou celle du Star Citizen Wiki).
      const node = card(w, "ship"), canvas = el("canvas", "holo"), img = el("img"), none = el("div", "val", "—"), credit = el("div", "credit");
      img.alt = ""; img.hidden = true; img.decoding = "async"; canvas.hidden = true;
      node.append(canvas, img, none, credit);
      let cls, gen = 0;
      const link = (prefix, text, href) => {
        credit.replaceChildren(prefix);
        const a = el("a", "", text);
        if (href && href.startsWith("https://")) { a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; }
        credit.append(a);
      };
      const showImage = (c, name) => {
        none.textContent = "Recherche de l'image…";
        img.src = `/api/vaisseau/image?c=${encodeURIComponent(c)}&n=${encodeURIComponent(name || "")}`;
      };
      img.addEventListener("load", () => {
        if (!canvas.hidden) return; // la 3D est arrivée entre-temps
        img.hidden = false; none.hidden = true;
        fetch(`/api/vaisseau/info?c=${encodeURIComponent(cls)}`).then((r) => (r.ok ? r.json() : null)).then((i) => {
          if (!i) return credit.replaceChildren();
          if (i.source === "joueur") credit.textContent = "Image : la tienne";
          else link("Image : ", "Star Citizen Wiki" + (i.title ? ` (${i.title})` : ""), i.page);
        }).catch(() => {});
      });
      img.addEventListener("error", () => { img.hidden = true; none.hidden = false; none.textContent = "Pas d'image"; credit.replaceChildren(); });
      // Le modèle 3D passe toujours avant l'image : si RSI ou le réseau ne
      // répond pas, l'image s'affiche en attendant et la 3D est redemandée
      // (35 s, 2 min, 10 min) tant que le vaisseau ne change pas.
      const RETRY = [35e3, 120e3, 600e3];
      let retryTimer = 0, stopHolo = () => {}; // vue 3D en cours
      const tryModel = (c, name, my, attempt) => {
        fetch(`/api/vaisseau/modele?c=${encodeURIComponent(c)}&n=${encodeURIComponent(name || "")}`)
          .then((r) => (r.ok ? r.json() : {}))
          .then((m) => (m.ctm ? loadShipMesh(m.ctm).then((mesh) => [m, mesh]) : Promise.reject(new Error(m.error || "pas de modèle"))))
          .then(([m, mesh]) => {
            if (my !== gen) return;
            img.hidden = true; img.removeAttribute("src");
            canvas.hidden = false; none.hidden = true;
            stopHolo();
            stopHolo = holoView(canvas, mesh);
            link("Modèle 3D : ", "RSI" + (m.name ? ` (${m.name})` : ""), m.page);
          })
          .catch((err) => {
            if (my !== gen) return;
            console.warn("modèle 3D indisponible :", err && err.message);
            if (attempt === 0) { canvas.hidden = true; none.hidden = false; showImage(c, name); }
            if (attempt < RETRY.length) retryTimer = setTimeout(() => { if (my === gen) tryModel(c, name, my, attempt + 1); }, RETRY[attempt]);
          });
      };
      return { node, update() {
        const c = get(w.path), name = w.name_path ? get(w.name_path) : "";
        none.title = name || c || "";
        if (c === cls) return;
        cls = c; const my = ++gen;
        clearTimeout(retryTimer);
        stopHolo(); // l'ancien vaisseau ne tourne plus sous le nouveau
        credit.replaceChildren(); canvas.hidden = true; img.hidden = true; none.hidden = false;
        if (!c) { img.removeAttribute("src"); none.textContent = "—"; return; }
        none.textContent = "Chargement du modèle 3D…";
        tryModel(c, name, my, 0);
      } };
    }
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

function renderEvents() {
  for (const w of app.widgets) {
    if (!w.events) continue;
    w.events.replaceChildren(...app.events.slice(0, 30).map((e) => {
      const li = el("li");
      const when = new Date(e.time_ms || Date.now()).toLocaleTimeString("fr-FR");
      li.append(el("span", "", (EVENT_FR[e.type] || e.type) + (e.detail ? ` : ${ENUM_FR[e.detail] || e.detail}` : "")), el("span", "lbl", when));
      return li;
    }));
  }
}

let renderQueued = false;
function render() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    for (const w of app.widgets) w.update();
  });
}

// Grise les valeurs quand le flux s'arrête plus d'une seconde. Redessine aussi la page : ce qui
// dépend de l'heure (FIGÉ sur le Deck) doit changer quand plus aucun message n'arrive du PC.
setInterval(() => {
  render();
  const stale = Date.now() - app.lastUpdate > STALE_MS && app.link && app.link.state !== "connected";
  document.querySelectorAll(".w").forEach((n) => n.classList.toggle("stale", stale));
}, 500);

// ---------- Boutons ----------

const pending = new Map(); // id de requête → nœud du bouton
const held = new PressCore.Held(send); // boutons tenus par un doigt (press-core.js)
// Page masquée (autre application, écran verrouillé) : le relâchement du doigt n'arrivera peut-être pas.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") held.endAll(); });

// Envoie l'appui d'un bouton du PC et le dessine enfoncé. Renvoie la fonction qui le relâche ; onEnd
// est appelée à la fin de l'appui, que ce soit par le doigt ou par la page (held.endAll).
function startPress(node, button, def, onEnd) {
  node.classList.add("pressed");
  if (def.protect) node.classList.add("holding");
  if (navigator.vibrate) navigator.vibrate(15);
  const id = ++app.reqId;
  pending.set(id, node);
  pending.set(button, node);
  return held.press(button, id, def, () => { node.classList.remove("pressed", "holding"); if (onEnd) onEnd(); });
}
// Le doigt se lève, le système reprend le toucher ou la capture se perd : même fin.
function onPointerEnd(node, f) {
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) node.addEventListener(type, f);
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

// ---------- Panneau d'énergie ----------

// Icônes dessinées ici (SVG fixe, aucun texte venant du jeu).
const PP_ICONS = {
  vol: '<svg viewBox="0 0 24 24"><path d="M12 2l3 8 7 3-7 2-3 7-3-7-7-2 7-3z"/></svg>',
  combat: '<svg viewBox="0 0 24 24"><path d="M11 2h2v5h-2zM11 17h2v5h-2zM2 11h5v2H2zM17 11h5v2h-5zM12 8a4 4 0 110 8 4 4 0 010-8zm0 2a2 2 0 100 4 2 2 0 000-4z"/></svg>',
  minage: '<svg viewBox="0 0 24 24"><path d="M12 2l7 6-7 14L5 8zm0 3.2L8 8.6l4 8.2 4-8.2z"/></svg>',
  salvage: '<svg viewBox="0 0 24 24"><path d="M4 4h6v2H6v4H4zM20 4h-6v2h4v4h2zM4 20h6v-2H6v-4H4zM20 20h-6v-2h4v-4h2zM9 9h6v6H9z"/></svg>',
  perso: '<svg viewBox="0 0 24 24"><path d="M12 3a4 4 0 110 8 4 4 0 010-8zM4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z"/></svg>',
  energie: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>',
  vaisseau: '<svg viewBox="0 0 24 24"><path d="M12 2l3 7 7 4v3l-7-2-1 5 2 2v1h-8v-1l2-2-1-5-7 2v-3l7-4z"/></svg>',
  debug: '<svg viewBox="0 0 24 24"><path d="M9 3h2l.6 2h.8l.6-2h2l-1 3a5 5 0 012 2.2l2.6-1 .7 1.9-2.8 1V12h3v2h-3v.9l2.8 1-.7 1.9-2.6-1A5 5 0 0112 20a5 5 0 01-4.4-2.2l-2.6 1-.7-1.9 2.8-1V14H4v-2h3v-.9l-2.8-1 .7-1.9 2.6 1A5 5 0 0110 6z"/></svg>',
  son: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 010 7l-1.4-1.4a3 3 0 000-4.2zM18.8 5.7a9 9 0 010 12.6l-1.4-1.4a7 7 0 000-9.8z"/></svg>',
  diag: '<svg viewBox="0 0 24 24"><path d="M2 12h4l3-7 4 14 3-7h6v2h-4.7L13 23 9 9l-1.7 5H2z"/></svg>',
  weapons: '<svg viewBox="0 0 24 24"><path d="M6 20V9l1.5-4L9 9v11zM10.5 20V9L12 5l1.5 4v11zM15 20V9l1.5-4L18 9v11z"/></svg>',
  engines: '<svg viewBox="0 0 24 24"><path d="M3 6l5 6-5 6h3l5-6-5-6zM9 6l5 6-5 6h3l5-6-5-6zM15 6l5 6-5 6h3l5-6-5-6z" opacity=".95"/></svg>',
  shields: '<svg viewBox="0 0 24 24"><path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5zm0 3L7 7v4c0 3.5 2.2 6.3 5 7.8 2.8-1.5 5-4.3 5-7.8V7z"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>',
};
const svgIcon = (name) => { const s = el("span", "pp-ico"); s.innerHTML = PP_ICONS[name] || ""; return s; };

// Le jeu dit seulement si chaque système est alimenté, pas son niveau : pas de
// jauge, seul le bouton ON / OFF s'allume quand le système est alimenté.
function makePowerPanel(w) {
  const node = el("div", "w span4 pp");
  node.dataset.type = "power_panel";
  const parts = [];
  const btn = (spec) => { const b = spec && makeButton(spec); if (b) parts.push(b); return b ? b.node : el("span"); };

  // Bandeau des systèmes : voyants du jeu puis systèmes allumés ou non.
  const strip = el("div", "pp-strip");
  const pills = (w.strip || []).map((p) => {
    const pill = el("span", "pp-pill", p.label);
    strip.append(pill);
    return [p, pill];
  });

  const cols = el("div", "pp-cols");
  const colParts = (w.columns || []).map((c) => {
    const col = el("div", "pp-col");
    const head = el("div", "pp-head");
    const state = el("span", "pp-state");
    head.append(svgIcon(c.icon), el("span", "pp-name", c.label), state);
    col.append(
      head,
      btn({ button: c.max, text: "MAX", cls: "pp-small" }),
      btn({ button: c.up, text: "+", cls: "pp-step" }),
      btn({ button: c.down, text: "−", cls: "pp-step" }),
      btn({ button: c.min, text: "MIN", cls: "pp-small" }),
      btn({ button: c.toggle, state_path: c.state_path, on: [true], text: "ON / OFF", cls: "pp-toggle" }),
    );
    cols.append(col);
    return [c, col, state];
  });

  const center = el("div", "pp-col pp-center");
  const g = w.global || {};
  const bolt = btn({ button: g.power, state_path: g.state_path, on: [true], text: "", cls: "pp-bolt" });
  bolt.prepend(svgIcon("bolt"));
  const thr = el("div", "pp-row");
  thr.append(btn({ button: g.throttle_down, text: "−", cls: "pp-step" }), el("span", "pp-name", "Puissance"), btn({ button: g.throttle_up, text: "+", cls: "pp-step" }));
  center.append(el("div", "pp-head", "Vaisseau"), bolt, btn({ button: g.reset, text: "Répartition égale", cls: "pp-small" }), thr);
  cols.append(center);

  node.append(strip, cols);
  return { node, update() {
    for (const p of parts) p.update();
    for (const [p, pill] of pills) {
      const v = get(p.path);
      let cls;
      if (p.kind === "ann") cls = v || "OFF";
      else if (p.kind === "quantum") cls = v && v !== "OFF" ? "ON" : "OFF";
      else cls = v ? "ON" : "OFF";
      pill.className = "pp-pill " + cls;
    }
    for (const [c, col, state] of colParts) {
      const on = get(c.state_path) === true;
      col.classList.toggle("off", !on);
      state.textContent = on ? "Alimenté" : "Coupé";
    }
  } };
}

const LONG_MS = 700; // appui long des boutons à automatisme

function makeButton(w) {
  const def = (app.hello.buttons || {})[w.button];
  if (!def) return null;
  const node = el("button", "btn" + (w.cls ? " " + w.cls : ""), w.text ?? (def.label || w.button));
  if (w.text !== undefined) { node.setAttribute("aria-label", def.label || w.button); node.title = def.label || w.button; }
  const via = el("span", "via");
  const fill = el("span", "fill");
  node.append(via, fill);
  // Bouton à état (« check bouton ») : le nom à gauche et un interrupteur à
  // droite qui bascule avec l'état du jeu, comme l'écran Configuration du
  // cockpit. Les boutons du panneau d'énergie (cls) gardent leur forme.
  if (w.state_path && !w.cls) {
    node.classList.add("check");
    const sw = el("span", "sw");
    sw.setAttribute("aria-hidden", "true");
    node.append(sw);
  }
  if (def.protect) { node.classList.add("protected"); node.style.setProperty("--hold", (def.hold_ms || 1500) + "ms"); }
  if (app.hello.device.role !== "control") node.disabled = true;
  let end = null; // appui en cours : la fonction qui le termine
  if (w.long) {
    // Appui court : le bouton normal. Appui long : allume ou éteint un
    // automatisme du PC (ex. ping radar toutes les 3 s).
    node.classList.add("has-long");
    node.style.setProperty("--hold", LONG_MS + "ms");
    node.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      try { node.setPointerCapture(ev.pointerId); } catch (_) { /* pointeur synthétique */ }
      if (end) return;
      node.classList.add("pressed", "holding");
      const timer = setTimeout(() => {
        end();
        if (navigator.vibrate) navigator.vibrate([20, 60, 20]);
        const on = !(app.modes[w.long] && app.modes[w.long].on);
        send({ t: "mode", name: w.long, on, id: ++app.reqId });
        toast(on ? "Automatique : activé" : "Automatique : arrêté");
      }, LONG_MS);
      end = held.begin(() => { clearTimeout(timer); end = null; node.classList.remove("pressed", "holding"); });
    });
    onPointerEnd(node, (ev) => {
      if (!end) return; // appui long déjà traité, ou rien en cours
      end();
      if (ev.type !== "pointerup") return;
      ev.preventDefault();
      startPress(node, w.button, def)();
    });
  } else {
    node.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      try { node.setPointerCapture(ev.pointerId); } catch (_) { /* pointeur synthétique */ }
      if (!end) end = startPress(node, w.button, def, () => { end = null; });
    });
    onPointerEnd(node, () => { if (end) end(); });
  }
  node.addEventListener("contextmenu", (ev) => ev.preventDefault());

  return { node, update() {
    if (w.long) {
      const on = !!(app.modes[w.long] && app.modes[w.long].on);
      node.classList.toggle("auto", on);
      node.title = on ? "Automatique : appui long pour arrêter" : "Appui long : automatique";
    }
    if (!w.state_path) return;
    const v = get(w.state_path);
    const on = (w.on || [true]).includes(v === undefined ? null : v) || (v === undefined && (w.on || []).includes(false));
    node.classList.toggle("on", on);
    if (node.classList.contains("check")) node.setAttribute("aria-pressed", String(on));
    // Réglage { enabled, active } : enabled faux = système absent ou non pilotable.
    if (w.state_path.endsWith(".active")) {
      // Le jeu omet un réglage entièrement faux : on juge sur la présence
      // du groupe parent (ex. vehicle.flight.settings), donc d'un vaisseau.
      const parent = w.state_path.split(".").slice(0, -2).join(".");
      const known = Object.keys(app.values).some((k) => k.startsWith(parent + "."));
      const na = known && get(availPath(w.state_path)) !== true;
      node.classList.toggle("na", na);
      node.title = na ? "Non disponible sur ce vaisseau" : "";
    }
  } };
}

const RESULT_TEXT = {
  OK: null, KEYS_SENT: null, HOLDING: null, RELEASED: null,
  RATE_LIMITED: ["Trop rapide", "warn"], MAP_INACTIVE: ["Pas disponible ici", "warn"], FILTERED: ["Refusé par le jeu", "bad"],
  UNKNOWN_ACTION: ["Action inconnue du jeu", "bad"], FAILED: ["Échec dans le jeu", "bad"], HOLD_NOT_ALLOWED: ["Appui long refusé", "bad"],
  NOT_ALLOWED: ["Appareil en lecture seule", "bad"], DEBOUNCED: null, CANCELLED: ["Annulé : maintiens plus longtemps", "warn"],
  CONFIRM_EXPIRED: ["Confirmation expirée", "warn"], NOT_FOREGROUND: ["Star Citizen n'est pas au premier plan", "warn"],
  UNAVAILABLE: ["Action indisponible", "bad"], ERROR: ["Erreur", "bad"], UNKNOWN_BUTTON: ["Bouton inconnu", "bad"],
};

function onResult(m) {
  const node = pending.get(m.id) || pending.get(m.button);
  if (m.id) pending.delete(m.id);
  if (m.status === "CONFIRM_REQUIRED") return askConfirm(m);
  if (m.status === "HOLDING" || m.status === "DEBOUNCED") return;
  const ok = ["OK", "KEYS_SENT", "RELEASED"].includes(m.status);
  const info = ok ? null : RESULT_TEXT[m.status] || [m.status, "bad"];
  const cls = ok ? "flash-ok" : "flash-" + info[1];
  if (node) {
    const via = node.querySelector(".via");
    if (via) via.textContent = m.via === "keys" ? "⌨" : "";
    node.classList.add(cls);
    setTimeout(() => node.classList.remove(cls), 400);
  }
  if (info) toast(info[0] + (m.message ? ` (${m.message})` : ""));
}

function askConfirm(m) {
  const def = (app.hello.buttons || {})[m.button] || {};
  $("#confirm-text").textContent = `Confirmer : ${def.label || m.button} ?`;
  $("#confirm").hidden = false;
  const timer = setTimeout(close, 5000);
  function close() { clearTimeout(timer); $("#confirm").hidden = true; }
  $("#confirm-yes").onclick = () => { send({ t: "confirm", token: m.token, id: ++app.reqId }); close(); };
  $("#confirm-no").onclick = close;
}

let toastTimer;
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2500);
}

// ---------- Écran toujours allumé ----------

// Verrou d'écran, redemandé au retour sur la page et à chaque toucher, avec
// une vidéo muette en repli (wake-core.js).
function veilleVideo() {
  const v = document.createElement("video");
  v.className = "veille-video";
  v.muted = true; v.loop = true; v.playsInline = true;
  v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); v.setAttribute("aria-hidden", "true");
  v.src = "/veille.mp4";
  document.body.appendChild(v);
  return v;
}
app.wakeLock = WakeCore.KeepAwake({
  wakeLock: "wakeLock" in navigator ? navigator.wakeLock : null,
  visible: () => document.visibilityState === "visible",
  video: veilleVideo,
  videoAlways: () => isIOS() && fs.standalone(), // fs et isIOS sont définis plus bas
});
function keepAwake() { app.wakeLock.acquire(); }
document.addEventListener("visibilitychange", keepAwake);
// touchend et click : seuls événements qui autorisent Safari à lancer la vidéo.
document.addEventListener("touchend", keepAwake, { capture: true, passive: true });
document.addEventListener("click", keepAwake, { capture: true, passive: true });

// ---------- Démarrage ----------

(async function boot() {
  const frag = new URLSearchParams(location.hash.slice(1));
  const secret = frag.get("pair");
  if (secret) {
    history.replaceState(null, "", location.pathname);
    try { await pair(secret, guessName()); } catch (e) { return showPairing(e.message); }
  }
  keepAwake();
  if (localStorage.getItem(TOKEN_KEY)) start(); else showPairing();
})();

// ---------- Plein écran ----------
// API Fullscreen (préfixée webkit sur iPad). Sur iPhone, elle n'existe pas
// pour une page : on explique l'ajout à l'écran d'accueil, qui ouvre
// DRCTouch sans barre du navigateur (manifest display: fullscreen).
const fs = {
  element: () => document.fullscreenElement || document.webkitFullscreenElement || null,
  supported: () => !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen),
  standalone: () => window.matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches || navigator.standalone === true,
  enter() {
    const el = document.documentElement;
    const r = el.requestFullscreen ? el.requestFullscreen({ navigationUI: "hide" }) : el.webkitRequestFullscreen();
    return Promise.resolve(r);
  },
  exit() {
    const r = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
    return Promise.resolve(r);
  },
};
// Sur iPad et iPhone, seul Safari sait passer une page en plein écran ou
// l'installer sur l'écran d'accueil : Chrome, Firefox ou Edge pour iOS non.
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isIOSSafari = () => isIOS() && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(navigator.userAgent);
function fullscreenTip() {
  if (isIOS() && !isIOSSafari()) return "Plein écran impossible dans ce navigateur sur iPad ou iPhone : ouvre DRCTouch dans Safari.";
  if (isIOS()) return "Plein écran impossible ici : dans Safari, touche Partager puis « Sur l'écran d'accueil », et ouvre DRCTouch depuis son icône.";
  return "Plein écran indisponible dans ce navigateur : ajoute DRCTouch à l'écran d'accueil (menu du navigateur).";
}
function updateFullscreenButton() {
  const b = $("#fullscreen");
  // Déjà sans barre (ouvert depuis l'écran d'accueil) : bouton inutile.
  b.hidden = fs.standalone() && !fs.element();
  const on = !!fs.element();
  // Safari sur iPad pose sa croix « quitter le plein écran » en haut à
  // gauche, par-dessus les onglets : on leur laisse la place.
  document.documentElement.classList.toggle("fs-ios", on && isIOS());
  b.setAttribute("aria-pressed", String(on));
  b.title = on ? "Quitter le plein écran" : "Plein écran";
}
$("#fullscreen").addEventListener("click", () => {
  if (fs.element()) { fs.exit().catch(() => {}); return; }
  if (!fs.supported()) { toast(fullscreenTip()); return; }
  fs.enter().catch(() => toast(fullscreenTip()));
});
document.addEventListener("fullscreenchange", updateFullscreenButton);
document.addEventListener("webkitfullscreenchange", updateFullscreenButton);
updateFullscreenButton();
applyRotation();
