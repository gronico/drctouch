// DRCTouch : page affichée sur la tablette, le téléphone ou un autre PC.
// Elle reçoit l'état du jeu par WebSocket et envoie les appuis de boutons.
// Les textes venant du jeu passent toujours par textContent, jamais innerHTML.
"use strict";

const TOKEN_KEY = "drctouch.token";
const PAGE_KEY = "drctouch.page";
const STALE_MS = 1000;

const app = {
  ws: null, hello: null, page: null, widgets: [], events: [],
  always: [], // dessinés sur toutes les pages : alertes (alerts.js), saut quantique (jump.js)
  state: new ValuesCore.State(), // valeurs du jeu, groupes présents et changements à dessiner
  get values() { return this.state.values; },
  lastUpdate: 0, lastMessage: 0, reqId: 0, retry: 500, pingTimer: null, wakeLock: null,
  perf: null, // courbes de performance : { kept, points }, reçues sur DIVERS seulement
  memory: 0, // mémoire vive du jeu en octets, 0 si inconnue ; reçue sur DIVERS seulement
  modes: {}, // automatismes du PC : keepalive, autoping
};

// Le jeu omet les valeurs nulles : un chemin absent vaut 0 / faux, sauf « optional ».
const get = (path) => app.values[path];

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
    held.lost(); // la liaison est perdue : l'appui en cours aussi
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
      if (typeof themeOnHello === "function") themeOnHello(m.device && m.device.theme); // thème gardé sur le PC (skin.js)
      buildTabs();
      showPage(pickPage());
      break;
    case "state":
      app.state.replace(m.values);
      app.lastUpdate = Date.now();
      renderChanges();
      break;
    case "delta":
      app.state.merge(m.values);
      app.lastUpdate = Date.now();
      renderChanges();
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
      app.modes[m.name] = { ...m.state, now: m.now, at: Date.now() }; // now : heure du PC à l'envoi ; at : heure d'arrivée, à l'horloge de l'appareil
      render();
      break;
    case "memory": // page DIVERS : mémoire vive du jeu (perf.js)
      app.memory = m.game || 0;
      render();
      break;
    case "perf": // page DIVERS : points des courbes (perf.js)
      app.perf = PerfCore.addPoints(app.perf, m);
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
  render(); // le Deck passe à HORS LIGNE tout de suite : aucune valeur n'arrivera pour le redessiner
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

// Dessin : une fois par image au plus, quel que soit le nombre de messages reçus entre deux.
//   renderChanges() : les cartes dont une valeur a changé, et celles qui dépendent de l'heure ;
//   render() : toute la page (liaison, automatismes, changement de page, réglage local).
let renderQueued = false, renderAll = false;
function render() { renderAll = true; renderChanges(); }
function renderChanges() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    const changes = app.state.take(), all = renderAll;
    renderQueued = renderAll = false; // avant les cartes : l'une d'elles peut changer de page
    let done = false;
    try { updateWidgets(app.widgets, all ? undefined : changes); updateWidgets(app.always, all ? undefined : changes); done = true; }
    finally { if (!done) renderAll = true; } // une carte en erreur : tout redessiner la fois d'après
  });
}
// changes absent : tout redessiner. Une carte sans « needs » (Deck, suite de Diagnostic) trie elle-même.
function updateWidgets(widgets, changes) {
  for (const w of widgets) if (!changes || !w.needs || ValuesCore.touches(changes, w.needs)) w.update(changes);
}

// Grise les valeurs quand le flux s'arrête plus d'une seconde. Redessine aussi la page : ce qui
// dépend de l'heure (FIGÉ sur le Deck) doit changer quand plus aucun message n'arrive du PC.
setInterval(() => {
  renderChanges();
  $("#page").classList.toggle("stale", Date.now() - app.lastUpdate > STALE_MS && !!app.link && app.link.state !== "connected");
}, 500);
