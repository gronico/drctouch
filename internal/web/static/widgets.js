// DRCTouch : cartes des pages de layout.json, une par type de widget. makeWidget renvoie
// { node, update, needs } : update relit l'état du jeu, et n'est appelé que si l'un des chemins de
// needs a changé (updateWidgets, app.js). Les calculs sont dans widgets-core.js.
"use strict";

const { ENUM_FR, EVENT_FR } = WidgetsCore; // aussi pour le Deck, la suite de Diagnostic et le journal

function card(w, type) {
  const node = el("div", "w" + (w.w > 1 ? " span" + w.w : ""));
  node.dataset.type = type;
  node.append(el("div", "lbl", w.label || ""));
  return node;
}

// Carte à une valeur, en grand, avec son unité.
function valueCard(w, type) {
  const node = card(w, type), val = el("div", "val"), set = valueText(val);
  node.append(val);
  return { node, val, set };
}

const readGauge = (w) => WidgetsCore.gauge(get(w.path), w.max_path ? get(w.max_path) : w.max || 1, w);

const WIDGETS = {
  heading: (w) => ({ node: el("div", "heading", w.label), update() {} }),

  value(w) {
    const c = valueCard(w, "value");
    return { node: c.node, update() {
      const m = WidgetsCore.measure(get(w.path), w);
      c.set(m.text, m.unit);
      // Un long texte (nom du shard…) s'écrit plus petit, pour rester sur une ou deux lignes.
      setClass(c.val, "val " + m.level + (m.text.length > 9 ? " text" : ""));
    } };
  },

  enum(w) {
    const c = valueCard(w, "enum");
    return { node: c.node, update() { c.set(WidgetsCore.enumText(get(w.path))); } };
  },

  gauge(w) {
    if (w.style === "ring") return makeRing(w);
    const c = valueCard(w, "gauge"), bar = el("div", "bar"), fill = el("i");
    const width = onChange((v) => { fill.style.width = v; });
    bar.append(fill); c.node.append(bar);
    return { node: c.node, update() {
      const g = readGauge(w);
      c.set(g.pct === null ? "—" : `${Math.round(g.pct)} %`);
      width((g.pct || 0) + "%");
      setClass(bar, "bar" + (g.level === "bad" ? " low" : g.level === "warn" ? " mid" : ""));
    } };
  },

  // Plusieurs mesures dans la même carte : une ligne « nom … valeur » chacune.
  // Style « inline » : les mesures côte à côte, en grand, comme des cases
  // (ex. Instruments de vol : cap, altitude radar, vitesse verticale, G).
  group(w) {
    const node = card(w, "group");
    if (w.style === "inline") node.classList.add("inline");
    return { node, update: groupRows(w.items, node) };
  },

  indicator(w) {
    const node = card(w, "indicator"), val = el("div", "val"), lamp = makeLamp(val);
    node.append(val);
    return { node, update() { lamp(WidgetsCore.lampOn(get(w.path), w)); } };
  },

  shields(w) {
    const c = valueCard(w, "shields"), faces = el("div", "faces");
    c.node.append(faces);
    const face = () => { const node = el("i"); return { node, set: onChange((v) => { node.style.opacity = v; }) }; };
    const draw = keepRows(faces, face, (f, x) => f.set(0.15 + 0.85 * Math.max(0, Math.min(1, x || 0))));
    return { node: c.node, update() {
      c.set(`${Math.round((get(w.level) || 0) * 100)} %`);
      draw(get(w.path) || []);
    } };
  },

  annunciators(w) {
    const node = card(w, "annunciators"), grid = el("div", "ann");
    const keys = w.only || ["pwr", "wpn", "thr", "shld", "cool", "qdrv", "radr", "prox", "hit", "misl"];
    const spans = keys.map((k) => { const s = el("span", "", k.toUpperCase()); grid.append(s); return [k, s]; });
    node.append(grid);
    return { node, update() { for (const [k, s] of spans) setClass(s, get(`${w.path}.${k}`) || "OFF"); } };
  },

  power(w) {
    const node = card(w, "power"), list = el("ul", "list");
    const names = { powerplants: "Centrale", engines: "Moteurs", weapons: "Armes", coolers: "Refroidisseurs",
      life_support: "Support vie", gravity_generators: "Gravité", sensors: "Capteurs", shield_generators: "Gén. boucliers", shield_emitters: "Émetteurs" };
    const rows = Object.entries(names).map(([k, n]) => {
      const li = el("li"), dot = el("span", "dot"); li.append(el("span", "", n), dot); list.append(li); return [k, dot];
    });
    node.append(list);
    return { node, update() { for (const [k, d] of rows) d.classList.toggle("on", !!get(`${w.path}.${k}`)); } };
  },

  weapons(w) {
    const node = card(w, "weapons"), list = el("ul", "list");
    node.append(list);
    const line = () => {
      const li = el("li"), name = el("span"), dot = el("span", "dot");
      li.append(name, dot);
      return { node: li, name, dot, opacity: onChange((v) => { li.style.opacity = v; }) };
    };
    const draw = keepRows(list, line, (r, x) => {
      setText(r.name, WidgetsCore.weaponName(x.name));
      r.dot.classList.toggle("on", !!x.ready_to_fire);
      r.opacity(x.contained_in_preset ? "" : "0.5");
    });
    return { node, update() { draw(get(w.path) || []); } };
  },

  countermeasures(w) {
    const node = card(w, "countermeasures"), list = el("ul", "list");
    node.append(list);
    const line = () => { const li = el("li"), name = el("span"), n = el("strong"); li.append(name, n); return { node: li, name, n }; };
    const draw = keepRows(list, line, (r, c) => { setText(r.name, c.type === "DECOY" ? "Leurres" : "Bruit"); setText(r.n, c.amount || 0); });
    return { node, update() { draw(get(w.path) || []); } };
  },

  quantum(w) {
    const c = valueCard(w, "quantum"), info = el("div", "lbl");
    c.node.append(info);
    return { node: c.node, update() {
      const q = WidgetsCore.quantum((k) => get(`${w.path}.${k}`));
      c.set(q.text);
      setText(info, q.info);
    } };
  },

  location(w) {
    const c = valueCard(w, "location"), info = el("div", "lbl");
    c.val.classList.add("text"); c.node.append(info);
    const rows = w.items ? groupRows(w.items, c.node) : () => {};
    return { node: c.node, update() {
      rows();
      c.set(WidgetsCore.place(get(`${w.path}.hierarchy`)));
      setText(info, get(`${w.path}.jurisdiction.display_name`));
    } };
  },

  contract(w) {
    const node = card(w, "contract"), title = el("div", "val text"), obj = el("div"), info = el("div", "lbl");
    // Lignes en plus (pilote, solde, CrimeStat) au-dessus du contrat.
    const rows = w.items ? groupRows(w.items, node) : () => {};
    if (w.items) node.append(el("div", "lbl sub-lbl", w.contract_label || "Contrat suivi"));
    node.append(title, obj, info);
    return { node, update() {
      rows();
      const c = WidgetsCore.contract((k) => get(`${w.path}.details.${k}`));
      setText(title, c.title); setText(obj, c.objective); setText(info, c.info);
    } };
  },

  events(w) {
    const node = card(w, "events"), list = el("ul", "list events");
    node.append(list);
    return { node, events: list, update() {} };
  },

  link(w) {
    const c = valueCard(w, "link");
    return { node: c.node, update() {
      c.set((LINK_TEXT[app.link && app.link.state] || ["—"])[0]);
      setAttr(c.val, "title", (app.link && app.link.message) || "");
    } };
  },

  // Zone encadrée qui regroupe des boutons (ou d'autres widgets) sous un titre.
  panel(w) {
    const node = card(w, "panel"), grid = el("div", "panel-grid");
    node.append(grid);
    return withKids(node, grid, w);
  },

  // Pile : plusieurs cartes l'une sous l'autre dans une seule case de la
  // grille ; elles se partagent sa hauteur (ex. Position et Communication).
  stack(w) {
    const node = el("div", "stack" + (w.w > 1 ? " span" + w.w : ""));
    node.dataset.type = "stack";
    return withKids(node, node, w);
  },

  ship: makeShip,
  ship_stats: makeShipStats,
  button: makeButton,
  keepalive: makeKeepAlive,
};

// Carte d'un widget de layout.json, null pour un type ou un bouton inconnu.
function makeWidget(w) {
  const make = Object.prototype.hasOwnProperty.call(WIDGETS, w.type) ? WIDGETS[w.type] : null;
  const x = make && make(w);
  if (x) x.needs = WidgetsCore.paths(w);
  return x;
}

function withKids(node, box, w) {
  const kids = (w.widgets || []).map((x) => makeWidget(x)).filter(Boolean);
  for (const k of kids) box.append(k.node);
  return { node, update(changes) { updateWidgets(kids, changes); } };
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
  const val = el("div", "ring-val"), set = valueText(val);
  wrap.append(svg, val); node.append(wrap);
  return { node, update() {
    const g = readGauge(w);
    if (g.pct === null) set("—"); else set(Math.round(g.pct), "%");
    setAttr(arc, "stroke-dashoffset", (C * (1 - (g.pct || 0) / 100)).toFixed(2));
    setClass(wrap, "ring " + g.level);
  } };
}

// Voyant « ● oui » ou « ○ non ».
function makeLamp(parent) {
  const dot = el("span", "dot"), txt = el("span");
  parent.append(dot, txt);
  return (on) => { dot.classList.toggle("on", on); setText(txt, on ? "oui" : "non"); };
}

// Lignes « nom … valeur » (cartes groupées, et lignes en plus sous la position).
// Chaque ligne est comme un widget value, ou un voyant avec « kind »: "indicator".
function groupRows(items, node) {
  const rows = el("div", "grp");
  node.append(rows);
  const lines = (items || []).map((x) => {
    const row = el("div", "grp-row"), val = el("span", "grp-val");
    row.append(el("span", "grp-name", x.label || ""), val); rows.append(row);
    if (x.kind === "indicator") {
      const lamp = makeLamp(val);
      return () => lamp(WidgetsCore.lampOn(get(x.path), x));
    }
    const set = valueText(val);
    return () => {
      const m = WidgetsCore.measure(get(x.path), x);
      set(m.text, m.unit);
      setClass(row, "grp-row " + m.level);
    };
  });
  return () => { for (const update of lines) update(); };
}

// ---------- Keep Alive ----------

// Toutes les 2 à 3 minutes (au hasard), lampe ou accroupi, joué
// par le PC même si la tablette se met en veille : le jeu ne passe ni en
// pause ni en veille.
const KA_TEXT = "Arrêté. Toutes les 2 à 3 minutes, au hasard : allume puis éteint la lampe, ou accroupit puis relève le personnage.";
// Boutons des gestes de Keep Alive (internal/keepalive).
const GESTURE_FR = { flashlight: "torche", crouch: "accroupi" };
// Secondes avant le prochain geste ; 0 pendant un geste. now et at (app.js) : l'heure du PC fait foi, l'horloge
// de l'appareil ne sert qu'à mesurer le temps passé depuis le message.
function modeLeft(st) {
  const now = st.now ? Date.parse(st.now) + Date.now() - st.at : Date.now();
  const ms = Date.parse(st.next) - now;
  return ms > 0 ? Math.ceil(ms / 1000) : 0;
}
function makeKeepAlive(w) {
  const node = card(w, "keepalive");
  const btn = el("button", "btn ka-btn", "KEEP ALIVE");
  const info = el("div", "ka-info", KA_TEXT); // texte affiché tout de suite, avant la première mise à jour
  node.append(btn, info);
  btn.addEventListener("click", () => {
    if (navigator.vibrate) navigator.vibrate(15);
    toggleMode("keepalive");
  });
  const show = () => {
    const st = app.modes.keepalive || {};
    btn.classList.toggle("on", !!st.on);
    if (!st.on) { setText(info, KA_TEXT); setClass(info, "ka-info"); return; }
    const left = modeLeft(st);
    const { text, bad } = modeResult(st);
    let txt = "Actif · " + (left ? `${st.retry ? "nouvel essai" : "prochain geste"} dans ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "geste en cours");
    if (text) txt += " · dernier geste : " + [GESTURE_FR[st.gesture], text].filter(Boolean).join(", ");
    setText(info, txt);
    setClass(info, "ka-info" + (bad ? " warn" : ""));
  };
  // Compte à rebours chaque seconde, tant que la carte est affichée.
  const timer = setInterval(() => (node.isConnected ? show() : clearInterval(timer)), 1000);
  show(); // l'explication s'affiche tout de suite, sans attendre la première seconde
  return { node, update: show };
}
