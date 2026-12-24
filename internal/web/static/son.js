// DRCTouch : onglet Son, le mélangeur de volume du PC. Volume et muet de la
// sortie (haut-parleurs, casque), du micro et de chaque application, choix
// de la sortie par défaut et vumètres. Star Citizen, Discord et les
// navigateurs d'abord (ordre choisi par le PC, réglable dans config.json).
// Une application que Windows sait piloter (Spotify, Deezer, navigateurs…) a
// aussi son morceau en cours et ses boutons.
// Chargé après dom.js et app.js, dont il reprend les outils (el, send, app…) ; les
// calculs sont dans son-core.js. Les noms et les titres passent par
// textContent, jamais en HTML brut.
"use strict";

const SON_PAGE = { id: "son", title: "Son", icon: "son" };

const SON_ICONS = {
  speaker: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 010 7l-1.4-1.4a3 3 0 000-4.2zM18.8 5.7a9 9 0 010 12.6l-1.4-1.4a7 7 0 000-9.8z"/></svg>',
  muted: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM15.5 9.9l1.4-1.4 2.1 2.1 2.1-2.1 1.4 1.4-2.1 2.1 2.1 2.1-1.4 1.4-2.1-2.1-2.1 2.1-1.4-1.4 2.1-2.1z"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><path d="M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3zM6 11h2a4 4 0 008 0h2a6 6 0 01-5 5.9V20h3v2H8v-2h3v-3.1A6 6 0 016 11z"/></svg>',
  micOff: '<svg viewBox="0 0 24 24"><path d="M3.3 2.3l18.4 18.4-1.4 1.4-4.6-4.6a6 6 0 01-2.7 1V20h3v2H8v-2h3v-1.5A6 6 0 016 13h2a4 4 0 005.8 3.5l-1.5-1.5A3 3 0 019 12v-1.6L1.9 3.7zM12 3a3 3 0 013 3v5.2L9.2 5.4A3 3 0 0112 3zM16 13h2a6 6 0 01-.6 2.6l-1.5-1.5c.1-.4.1-.7.1-1.1z"/></svg>',
  previous: '<svg viewBox="0 0 24 24"><path d="M5 5h2.5v14H5zM19 5v14L8.5 12z"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15L19.5 12z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M16.5 5H19v14h-2.5zM5 5v14l10.5-7z"/></svg>',
};

const son = { state: null, levels: null, shape: "", items: new Map(), root: null };

function sonIcon(name) { const s = el("span", "son-ico"); s.innerHTML = SON_ICONS[name]; return s; }
function sonSend(cmd) { send({ t: "audio", id: ++app.reqId, audio: cmd }); }

// Une ligne réglable : sortie, micro ou application.
// target : "output", "input" ou "app" (avec appId).
function sonControl(kind, target, appId) {
  const node = el("div", "son-row son-" + kind);
  const head = el("div", "son-head");
  const pic = el("span", "son-pic");
  const names = el("div", "son-names");
  const name = el("div", "son-name");
  const sub = el("div", "son-sub");
  names.append(name, sub);
  const mute = el("button", "btn son-mute");
  mute.type = "button";
  head.append(pic, names, mute);
  const line = el("div", "son-line");
  const track = el("div", "son-track");
  const fill = el("i", "son-fill");
  const knob = el("b", "son-knob");
  const meter = el("i", "son-meter");
  track.append(fill, knob, meter);
  track.setAttribute("role", "slider");
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  const pctEl = el("span", "son-pct");
  line.append(track, pctEl);
  node.append(head, line);

  const cmd = (extra) => Object.assign({ target }, target === "app" ? { app: appId } : {}, extra);
  const limiter = SonCore.Limiter((v) => sonSend(cmd({ op: "volume", value: v })), 60);
  const c = { node, name, sub, pic, server: 0, local: undefined, dragging: false, lastTouch: 0, muted: false };
  // Les réglages arrivent plusieurs fois par seconde : n'écrire que ce qui change (dom.js).
  const setPct = onChange((n) => { fill.style.width = knob.style.left = n + "%"; track.setAttribute("aria-valuenow", String(n)); });
  const setMuted = onChange((m) => {
    node.classList.toggle("muted", m);
    mute.replaceChildren(sonIcon(kind === "input" ? (m ? "micOff" : "mic") : (m ? "muted" : "speaker")));
    mute.setAttribute("aria-pressed", String(m));
    mute.title = m ? "Rétablir le son" : "Couper le son";
  });
  const setMeter = onChange((n) => { meter.style.width = n + "%"; });
  const draw = () => {
    const v = SonCore.shownValue(c.local, c.server, c.dragging, c.lastTouch, Date.now());
    setPct(Math.round(v * 100));
    setText(pctEl, SonCore.pct(v));
    setMuted(!!c.muted);
  };
  c.set = (v, muted) => { c.server = v; c.muted = muted; draw(); };
  c.level = (n) => {
    setMeter(c.muted ? 0 : n);
    setClass(meter, "son-meter " + SonCore.meterLevel(n));
  };
  const at = (ev) => {
    const r = track.getBoundingClientRect();
    return SonCore.valueFromX(ev.clientX, r.left, r.width);
  };
  const move = (ev) => {
    if (!c.dragging) return;
    c.local = at(ev);
    c.lastTouch = Date.now();
    limiter.push(c.local);
    draw();
  };
  track.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    if (track.setPointerCapture) try { track.setPointerCapture(ev.pointerId); } catch (_) { /* pointeur déjà relâché */ }
    c.dragging = true;
    move(ev);
  });
  track.addEventListener("pointermove", move);
  const stop = () => {
    if (!c.dragging) return;
    c.dragging = false;
    c.lastTouch = Date.now();
    limiter.end();
    setTimeout(draw, SonCore.HOLD_MS + 50); // revient à la valeur du PC
  };
  track.addEventListener("pointerup", stop);
  track.addEventListener("pointercancel", stop);
  mute.addEventListener("click", () => {
    if (navigator.vibrate) navigator.vibrate(10);
    c.muted = !c.muted;
    draw();
    sonSend(cmd({ op: "mute", on: c.muted }));
  });
  return c;
}

// Lecteur d'une application : pochette, morceau en cours, précédent, lecture/pause, suivant.
function sonPlayer(appId) {
  const node = el("div", "son-media");
  const img = el("img", "son-cover");
  img.alt = "";
  img.hidden = true;
  img.addEventListener("error", () => { img.hidden = true; });
  const names = el("div", "son-names");
  const title = el("div", "son-title"), artist = el("div", "son-artist");
  names.append(title, artist);
  const press = (action) => {
    if (navigator.vibrate) navigator.vibrate(10);
    sonSend({ op: "media", app: appId, action });
  };
  const button = (icon, label, f) => {
    const b = el("button", "btn son-act");
    b.type = "button";
    b.title = label;
    b.setAttribute("aria-label", label);
    b.append(sonIcon(icon));
    b.addEventListener("click", f);
    return b;
  };
  let m = {}, local, lastTouch = 0;
  // Après un appui, le bouton montre tout de suite le nouvel état, puis celui du PC.
  const playing = () => !!SonCore.shownValue(local, m.playing, false, lastTouch, Date.now());
  const prev = button("previous", "Morceau précédent", () => press("previous"));
  const toggle = button("play", "Lecture", () => {
    local = !playing();
    lastTouch = Date.now();
    press(local ? "play" : "pause");
    draw();
    setTimeout(draw, SonCore.HOLD_MS + 50);
  });
  const next = button("next", "Morceau suivant", () => press("next"));
  node.append(img, names, prev, toggle, next);
  const setPlaying = onChange((on) => {
    toggle.replaceChildren(sonIcon(on ? "pause" : "play"));
    toggle.title = on ? "Pause" : "Lecture";
    toggle.setAttribute("aria-label", toggle.title);
  });
  const setCover = onChange((hash) => {
    img.hidden = !hash;
    if (hash) img.src = "/api/son/pochette/" + encodeURIComponent(appId) + "?v=" + hash;
  });
  const [canPrev, canToggle, canNext] = [prev, toggle, next].map((b) => onChange((on) => { b.disabled = !on; }));
  function draw() {
    const on = playing();
    setPlaying(on);
    canPrev(!!m.previous);
    canToggle(!!(on ? m.pause : m.play));
    canNext(!!m.next);
  }
  const set = (media) => {
    m = media;
    setText(title, m.title || "Titre inconnu");
    setText(artist, m.artist);
    setCover(m.cover || "");
    draw();
  };
  return { node, set };
}

// Pose, remplit ou retire le lecteur d'une ligne, sans refaire la page : un
// curseur tenu à ce moment-là n'est pas perdu.
function sonFillPlayer(c, a) {
  if (!a.media) {
    if (c.player) { c.player.node.remove(); c.player = null; }
    return;
  }
  if (!c.player) { c.player = sonPlayer(a.id); c.node.append(c.player.node); }
  c.player.set(a.media);
}

// Pastille d'une application : son icône (tirée de l'exe), sinon son initiale.
function sonPicture(c, a) {
  const letter = () => c.pic.replaceChildren(el("span", "son-letter", (a.name || "?").slice(0, 1).toUpperCase()));
  if (a.icon) {
    const img = el("img");
    img.alt = "";
    img.src = "/api/son/icone/" + encodeURIComponent(a.id);
    img.addEventListener("error", letter);
    c.pic.replaceChildren(img);
  } else if (a.id === "systeme") {
    c.pic.replaceChildren(sonIcon("speaker"));
  } else {
    letter();
  }
}

// Forme de la page : ce qui oblige à la redessiner (pas les volumes).
function sonShape(st) {
  return JSON.stringify([st.available, st.error || "", (st.outputs || []).map((o) => [o.id, o.name]), st.output && st.output.id,
    !!st.input, (st.apps || []).map((a) => [a.id, a.name, a.icon, a.sessions, !!a.pinned])]);
}

function sonBuild() {
  const root = son.root;
  if (!root) return;
  const st = son.state;
  root.replaceChildren();
  son.items = new Map();
  if (!st) {
    root.append(el("div", "son-note", "Lecture du son du PC…"));
    return;
  }
  if (!st.available) {
    const box = el("div", "son-empty");
    box.append(sonIcon("muted"), el("p", "", st.error || "Réglage du son indisponible."));
    root.append(box);
    return;
  }
  root.append(sonDevices(st), sonApps(st));
}

// Ligne réglable retenue sous un nom (son.items), pour ses volumes et ses niveaux.
function sonItem(key, c, title) {
  c.name.textContent = title;
  son.items.set(key, c);
  return c;
}

// Périphériques : sortie (avec le choix de la sortie par défaut) et micro.
function sonDevices(st) {
  const devs = el("section", "son-devs");
  if (st.output) {
    const c = sonItem("output", sonControl("output", "output"), "Sortie");
    c.pic.append(sonIcon("speaker"));
    if ((st.outputs || []).length > 1) c.node.append(sonOutputs(st));
    devs.append(c.node);
  } else {
    devs.append(el("div", "son-note", "Aucune sortie audio active."));
  }
  if (st.input) {
    const c = sonItem("input", sonControl("input", "input"), "Micro");
    c.pic.append(sonIcon("mic"));
    devs.append(c.node);
  }
  return devs;
}

// Choix de la sortie par défaut de Windows.
function sonOutputs(st) {
  const pick = el("div", "son-outputs");
  for (const o of st.outputs) {
    const b = el("button", "chip son-out", o.name || o.id);
    b.type = "button";
    b.dataset.id = o.id;
    const cur = o.id === st.output.id;
    b.classList.toggle("on", cur);
    b.setAttribute("aria-pressed", String(cur));
    b.addEventListener("click", () => { if (!cur) sonSend({ op: "device", device: o.id }); });
    pick.append(b);
  }
  return pick;
}

function sonApps(st) {
  const list = el("section", "son-apps");
  for (const a of st.apps || []) {
    const c = sonItem("app:" + a.id, sonControl("app", "app", a.id), a.name);
    c.node.dataset.app = a.id;
    c.node.classList.toggle("pinned", !!a.pinned);
    sonPicture(c, a);
    list.append(c.node);
  }
  if (!(st.apps || []).length) list.append(el("div", "son-note", "Aucune application ne joue de son pour le moment."));
  return list;
}

// Valeurs : volumes, muet, états ; sans redessiner la page.
function sonFill() {
  const st = son.state;
  if (!st || !st.available) return;
  const out = son.items.get("output");
  if (out && st.output) { out.set(st.output.volume, st.output.muted); setText(out.sub, st.output.name); }
  const inp = son.items.get("input");
  if (inp && st.input) { inp.set(st.input.volume, st.input.muted); setText(inp.sub, st.input.name); }
  for (const a of st.apps || []) {
    const c = son.items.get("app:" + a.id);
    if (!c) continue;
    c.set(a.volume, a.muted);
    c.node.classList.toggle("active", !!a.active);
    setText(c.sub, (a.active ? "En lecture" : "En pause") + (a.sessions > 1 ? ` · ${a.sessions} flux` : ""));
    sonFillPlayer(c, a);
  }
  sonLevels();
}

function sonLevels() {
  const lv = son.levels || {};
  const apps = lv.apps || {};
  for (const [k, c] of son.items) {
    const n = k === "output" ? lv.output : k === "input" ? lv.input : apps[k.slice(4)];
    c.level(n || 0);
  }
}

function sonOnState(st) {
  son.state = st;
  if (app.page !== SON_PAGE.id) return;
  const shape = sonShape(st);
  if (shape !== son.shape) { son.shape = shape; sonBuild(); }
  sonFill();
}

function sonOnLevels(lv) {
  son.levels = lv;
  if (app.page === SON_PAGE.id) sonLevels();
}

function makeSonPage() {
  const node = el("div", "w span4 son");
  node.dataset.type = "son";
  son.root = node;
  son.shape = "";
  son.levels = null;
  if (son.state) sonOnState(son.state);
  else sonBuild();
  // Cette page ne demande pas de télémétrie : le PC envoie l'état du son
  // (message « audio ») et les niveaux (« levels ») aux pages Son.
  // Les alertes du vaisseau se règlent ici aussi (alerts.js).
  const more = typeof makeAlertSettings === "function" ? [makeAlertSettings()] : [];
  return { widgets: [{ node, update() {} }, ...more], paths: ["audio"] };
}
