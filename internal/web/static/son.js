// DRCTouch : onglet Son, le mélangeur de volume du PC. Volume et muet de la
// sortie (haut-parleurs, casque), du micro et de chaque application, choix
// de la sortie par défaut et vumètres. Star Citizen, Discord et les
// navigateurs d'abord (ordre choisi par le PC, réglable dans config.json).
// Chargé après dom.js et app.js, dont il reprend les outils (el, send, app…) ; les
// calculs sont dans son-core.js. Les noms d'applications passent par
// textContent, jamais en HTML brut.
"use strict";

const SON_PAGE = { id: "son", title: "Son", icon: "son" };

const SON_ICONS = {
  speaker: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 010 7l-1.4-1.4a3 3 0 000-4.2zM18.8 5.7a9 9 0 010 12.6l-1.4-1.4a7 7 0 000-9.8z"/></svg>',
  muted: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM15.5 9.9l1.4-1.4 2.1 2.1 2.1-2.1 1.4 1.4-2.1 2.1 2.1 2.1-1.4 1.4-2.1-2.1-2.1 2.1-1.4-1.4 2.1-2.1z"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><path d="M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3zM6 11h2a4 4 0 008 0h2a6 6 0 01-5 5.9V20h3v2H8v-2h3v-3.1A6 6 0 016 11z"/></svg>',
  micOff: '<svg viewBox="0 0 24 24"><path d="M3.3 2.3l18.4 18.4-1.4 1.4-4.6-4.6a6 6 0 01-2.7 1V20h3v2H8v-2h3v-1.5A6 6 0 016 13h2a4 4 0 005.8 3.5l-1.5-1.5A3 3 0 019 12v-1.6L1.9 3.7zM12 3a3 3 0 013 3v5.2L9.2 5.4A3 3 0 0112 3zM16 13h2a6 6 0 01-.6 2.6l-1.5-1.5c.1-.4.1-.7.1-1.1z"/></svg>',
};

const son = { state: null, levels: null, shape: "", items: new Map(), root: null };

function sonIcon(name) { const s = el("span", "son-ico"); s.innerHTML = SON_ICONS[name]; return s; }
const sonCanAct = () => app.hello && app.hello.device && app.hello.device.role === "control";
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
  if (sonCanAct()) {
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
  } else {
    mute.disabled = true;
    node.classList.add("readonly");
  }
  return c;
}

// Pastille d'une application : son icône (tirée de l'exe), sinon son initiale.
function sonPicture(c, a) {
  c.pic.replaceChildren();
  if (a.icon) {
    const img = el("img");
    img.alt = "";
    img.src = "/api/son/icone/" + encodeURIComponent(a.id);
    img.addEventListener("error", () => { c.pic.replaceChildren(el("span", "son-letter", (a.name || "?").slice(0, 1).toUpperCase())); });
    c.pic.append(img);
  } else if (a.id === "systeme") {
    c.pic.append(sonIcon("speaker"));
  } else {
    c.pic.append(el("span", "son-letter", (a.name || "?").slice(0, 1).toUpperCase()));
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
  // Périphériques : sortie (avec le choix de la sortie par défaut) et micro.
  const devs = el("section", "son-devs");
  if (st.output) {
    const c = sonControl("output", "output");
    c.pic.append(sonIcon("speaker"));
    c.name.textContent = "Sortie";
    son.items.set("output", c);
    devs.append(c.node);
    if ((st.outputs || []).length > 1) {
      const pick = el("div", "son-outputs");
      for (const o of st.outputs) {
        const b = el("button", "chip son-out", o.name || o.id);
        b.type = "button";
        b.dataset.id = o.id;
        const cur = o.id === st.output.id;
        b.classList.toggle("on", cur);
        b.setAttribute("aria-pressed", String(cur));
        if (!sonCanAct()) b.disabled = true;
        else b.addEventListener("click", () => { if (!cur) sonSend({ op: "device", device: o.id }); });
        pick.append(b);
      }
      c.node.append(pick);
    }
  } else {
    devs.append(el("div", "son-note", "Aucune sortie audio active."));
  }
  if (st.input) {
    const c = sonControl("input", "input");
    c.pic.append(sonIcon("mic"));
    c.name.textContent = "Micro";
    son.items.set("input", c);
    devs.append(c.node);
  }
  root.append(devs);
  // Applications.
  const list = el("section", "son-apps");
  for (const a of st.apps || []) {
    const c = sonControl("app", "app", a.id);
    c.node.dataset.app = a.id;
    c.node.classList.toggle("pinned", !!a.pinned);
    c.name.textContent = a.name;
    sonPicture(c, a);
    son.items.set("app:" + a.id, c);
    list.append(c.node);
  }
  if (!(st.apps || []).length) list.append(el("div", "son-note", "Aucune application ne joue de son pour le moment."));
  root.append(list);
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
  // Pas de télémétrie du jeu sur cette page : le PC envoie l'état du son
  // (message « audio ») et les niveaux (« levels ») aux pages Son.
  return { widgets: [{ node, update() {} }], paths: ["audio"] };
}
