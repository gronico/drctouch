// DRCTouch : touches du Deck, une fabrique par type (profils de StarDeck, deck.json).
// Chacune renvoie { svg, title, update(rc), press?, danger? } ; rc = contexte de lecture (readCtx, deck.js).
// Dessin dans un carré de 72 : le nom en haut, la valeur en grand au milieu, le niveau ou l'unité en bas.
"use strict";

function keyFrame(cls) {
  const svg = sv("svg", { viewBox: "0 0 72 72", class: "dk-svg " + (cls || ""), "aria-hidden": "true" });
  return svg;
}
// Grande touche en photo, à la marque du thème (.dk-key.cap, themes.css) : ce qui se presse sans interrupteur. L'image remplit la case ;
// CAP : la marge autour du dessin, pour que l'icône, le nom et le contour d'un appui long tiennent sur la touche. width : 78 dans un bloc.
// CAP_ROOM : la largeur d'un nom, celle du dessus de la touche ; les marques aux formes étroites ont la leur (SkinCore.LOOKS, name et long).
const CAP = 5, CAP_ROOM = 60;
function capFrame(cls, width = 72, height = 72) {
  const svg = keyFrame(cls);
  setAttr(svg, "viewBox", `${-CAP} ${-CAP} ${width + 2 * CAP} ${height + 2 * CAP}`);
  loadSwitches(switchMaker());
  return svg;
}
// Nom de la touche, en haut.
function keyLabel(svg, text, x = 36) {
  const t = svText(svg, x, 14, 11, "dk-label");
  fitText(t, text, 11, 2 * x - 6);
  return t;
}
// Touche à appui long (« long » dans deck.json) : contour qui se remplit pendant l'appui. Automatisme allumé
// sur le PC : touche cernée d'orange, pastille AUTO, et contour qui se vide jusqu'au prochain envoi. La durée est l'écart
// entre les deux heures du PC, comptée depuis l'arrivée du message : l'horloge de l'appareil n'y entre pas.
function longState(svg, label, mode) {
  sv("rect", { x: 2, y: 2, width: 68, height: 68, rx: 6.5, pathLength: 100, class: "dk-long-ring" }, svg);
  const pill = sv("g", { class: "dk-long-pill" }, svg);
  sv("rect", { x: 22, y: 56.5, width: 28, height: 10, rx: 5 }, pill);
  setText(svText(pill, 36, 64.3, 8, ""), "AUTO");
  let next = null, beat = 0;
  return { update() {
    const key = svg.parentNode; // le bouton (deckKeys, deck.js)
    if (!key) return;
    const st = app.modes[mode] || {}, on = modeOn(mode);
    key.classList.toggle("auto", on);
    setAttr(key, "aria-pressed", on);
    setAttr(key, "title", label + (on ? " : automatique, appui long pour arrêter" : " (appui long : automatique)"));
    if (!on) { next = null; setAttr(svg, "data-beat", ""); return; }
    if (st.next === next) return;
    next = st.next;
    const ms = Date.parse(st.next) - Date.parse(st.last), late = Math.max(0, Date.now() - (st.at || 0));
    if (!(ms > 0 && ms <= 60000)) { setAttr(svg, "data-beat", ""); return; } // pas encore d'envoi : contour plein
    svg.style.setProperty("--auto", ms + "ms");
    svg.style.setProperty("--auto-late", -Math.min(late, ms) + "ms");
    beat = 3 - (beat || 2); // 1, 2, 1… : une autre animation, donc relancée
    setAttr(svg, "data-beat", beat);
  } };
}
// Glisser vers le haut ou le bas (« slide » dans deck.json) : les deux actions, et la pastille du bas qui montre le sens et la force
// (1 à 3 signes) pendant le geste, après word.
function slideState(svg, slide, word, place) {
  for (const [way, sign] of [["up", "+"], ["down", "−"]]) {
    const g = sv("g", { class: "dk-slide dk-slide-" + way, ...place }, svg);
    sv("rect", { x: 11, y: 54, width: 50, height: 14, rx: 7 }, g);
    const t = svText(g, 36, 64.5, 10.5, "");
    setText(sv("tspan", {}, t), word + sign);
    for (const n of [2, 3]) setText(sv("tspan", { class: "dk-slide-" + n }, t), sign);
  }
  return { button: (sense) => ({ button: sdkButton(sense > 0 ? slide.up : slide.down) }), steady: !!slide.steady };
}
// Réglage du vaisseau basculé par un appui long sur une jauge ou un interrupteur (« hold » dans deck.json : un champ avec « toggle ») :
// contour qui se remplit pendant l'appui, et pastille en bas quand le réglage est allumé, d'après le jeu ; sur un
// interrupteur (icon), dont le bas est pris par le voyant, l'icône du réglage à droite ; bare : pas de pastille, le voyant de la touche dit déjà l'état. width, place : largeur du dessin
// et déplacement de la pastille, dans une zone plus large qu'une touche.
function holdState(svg, title, id, icon, bare, { width = 72, height = 72, place } = {}) {
  const f = fieldOf(id) || {};
  sv("rect", { x: 2, y: 2, width: width - 4, height: height - 4, rx: 6.5, pathLength: 100, class: "dk-long-ring" }, svg);
  const pill = sv("g", { class: "dk-hold-pill", ...place }, svg);
  if (bare) pill.remove();
  else if (icon) svIcon(pill, icon, 53, 24, 13, "");
  else {
    sv("rect", { x: 22, y: 56.5, width: 28, height: 10, rx: 5 }, pill);
    setText(svText(pill, 36, 64.3, 8, ""), String(f.label || id).split(" ")[0]);
  }
  return { long: () => ({ button: sdkButton(f.toggle) }), update(rc) {
    const s = DeckCore.toggleState(f, DeckCore.read(f, rc)), key = svg.parentNode;
    svg.dataset.hold = s;
    if (key) setAttr(key, "title", `${title}. ${f.long || id} : ${{ on: "allumé, appui long pour couper", off: "coupé, appui long pour allumer" }[s] || "état inconnu"}`);
  } };
}
// Action dangereuse pour le jeu (deck.json), ou protégée par un appui long ou une confirmation
// (actions.json) : hachures. sign : panneau ⚠ et lettrage d'alerte, sauf sur ÉJECTION, SORTIE, PORTS, PORTES, AUTODESTR et LARGUER (UNSIGNED), au lettrage du thème. held : il faut tenir ; sinon un simple appui suffit (SORTIE, PORTES).
const UNSIGNED = ["v_eject", "v_emergency_exit", "v_toggle_all_portlocks", "v_toggle_all_doors", "v_self_destruct", "v_jettison_volatile_cargo"];
function keyDanger(name, button = sdkButton(name)) {
  const act = (deck.data.actions || {})[name] || {}, def = ((app.hello && app.hello.buttons) || {})[button] || {};
  const danger = !!(act.danger || def.protect);
  return { danger, sign: danger && !UNSIGNED.includes(name), held: !!def.protect };
}

// Boost : la réserve, ou la sortie quand il est engagé ; critique, le dessin clignote. rend { r, text, engaged, color }.
function boostState(svg, rc) {
  const field = (id) => fieldOf(id) || {}, is = (id) => (DeckCore.read(field(id), rc) || {}).v === true;
  const engaged = is("boost_engaged"), crit = is("boost_critical"), f = field("boost_reserves"), raw = DeckCore.read(engaged ? field("boost_output") : f, rc);
  const r = DeckCore.ratio(f, raw) ?? 0;
  svg.classList.toggle("pulse", crit);
  return { r, text: raw ? Math.round(r * 100) + "%" : DeckCore.NO_DATA, engaged, color: crit ? LEVEL_COLOR.critical : engaged ? LEVEL_COLOR.warning : LEVEL_COLOR[""] };
}

// Noms courts des modes opérateur.
const MODE_SHORT = { INACTIVE: "OFF", FLIGHT: "VOL", COMBAT: "CANONS", TURRET: "CANONS", MISSILE: "MSL", SCANNING: "SCAN", MINING: "MINAGE", QUANTUM_NAVIGATION: "QT", REFUEL: "RAVIT", SALVAGE: "RÉCUP" };
// État d'une bascule, en un mot.
const stateWord = (f, s) => ({ on: "ON", off: "OFF", deploying: "DÉPLOIE", retracting: "RENTRE", unknown: "---", ...f.words }[s]);

// Interrupteur à bascule (« toggle_style » : « bascule », et les rangées), à la marque du thème (BasculeCore) : une image, l'icône et le
// mot posés dessus. cx : son milieu, y : son haut, scale : taille de son cadre de 100 × 84 ; rend set(état, mot). redraw : refait dans un autre thème (deckSkinChanged).
function bascule(parent, glyph, cx, y, scale) {
  const g = sv("g", { class: "dk-bascule", transform: `translate(${cx - 50 * scale} ${y}) scale(${scale})` }, parent);
  let last = null, layers = [];
  const draw = onChange((key) => {
    const [maker, state] = key.split("|");
    layers = BasculeCore.layers(maker, state).map((layer) => switchLayer(layer, glyph));
    g.replaceChildren(...layers.map((l) => l.node));
  });
  // Le mot à part : un compte à rebours (KEEP ALIVE) ne recharge pas l'image à chaque seconde.
  g.redraw = () => { const maker = switchMaker(); loadSwitches(maker); if (last) { draw(maker + "|" + last.state); for (const l of layers) l.write(last.text); } };
  g.redraw();
  return (state, text) => { last = { state, text }; g.dataset.state = state; g.redraw(); };
}
// Marque du thème affiché ; DRC sans marque.
const switchMaker = () => (typeof theme !== "undefined" && (SkinCore.THEMES.find((x) => x.id === theme.shown) || {}).code) || "DRC";
// Images de cette marque, chargées d'avance et gardées : pas de trou au premier appui.
let switchImages = { maker: "", list: [] };
function loadSwitches(maker) {
  if (switchImages.maker === maker || typeof Image === "undefined") return;
  switchImages = { maker, list: [...BasculeCore.images(maker), ...BasculeCore.caps(maker)].map((src) => Object.assign(new Image(), { src })) };
}
function switchLayer({ image, lit, icon, word }, glyph) {
  const g = sv("g", { class: lit ? "dk-brand dk-lit" : "dk-brand" }), scale = (deckLook() || {}).scale || 1;
  sv("image", { href: image, width: 100, height: 84 }, g);
  const ink = glyph ? svIcon(g, glyph, icon.x - icon.size / 2, icon.y - icon.size / 2, icon.size, "").lastChild : sv("circle", { cx: icon.x, cy: icon.y, r: icon.size / 5 }, g);
  ink.style.fill = icon.ink;
  const t = svText(g, word.x, word.y, word.size, "dk-state dk-bascule-word");
  t.wide = true; t.min = 7;
  t.style.fill = word.ink; t.style.fontWeight = word.weight;
  if (icon.opacity < 1) { setAttr(ink, "opacity", icon.opacity); setAttr(t, "opacity", word.opacity); }
  const write = onChange((text) => {
    fitText(t, text, word.size / scale, word.width); // word.size : la taille voulue dans la police du thème
    setAttr(t, "y", (word.y + Number(t.getAttribute("font-size")) * 0.35).toFixed(1)); // y : milieu des capitales
  });
  return { node: g, write };
}
// Mot d'un interrupteur : en mouvement, celui de la position demandée.
const switchWord = (f, s) => (s === "unknown" ? "- - -" : stateWord(f, { deploying: "on", retracting: "off" }[s] || s));
// Interrupteur et son nom : dessous dans une rangée ou une touche, à gauche dans une touche de deux cases (wide).
const isBascule = (k) => !!k.settings && k.settings.toggle_style === "bascule";
const WIDE_SWITCH = 152.6; // largeur de deux cases et leur écart, pour une case de 72
function basculeKey(svg, label, glyph, wide) {
  setAttr(svg, "viewBox", `0 0 ${wide ? WIDE_SWITCH : 78} 72`);
  const set = wide ? bascule(svg, glyph, 104.3, 2.1, 0.807) : bascule(svg, glyph, 39, 1.5, 0.67);
  const name = wide ? svText(svg, 34, 41, 14, "dk-wide-name") : svText(svg, 39, 69, 11.5, "dk-wide-name");
  name.wide = true;
  fitText(name, label, wide ? 14 : 11.5, wide ? 54 : 72);
  return set;
}
// Appui sur une bascule du catalogue : une seule action, ou un cycle (transformation) : rentrer si sorti, sortir si rentré.
// État inconnu : l'action qui inverse, sinon un vaisseau déjà transformé recevrait toujours « sortir », sans effet.
const CYCLE_BLIND = { v_transform_deploy: "v_transform_cycle" };
const cycleAction = ({ forward, back }, state) => (state === "on" || state === "deploying" ? back : state === "unknown" ? CYCLE_BLIND[forward] || forward : forward);
const togglePress = (f, state) => (f.toggle ? { button: sdkButton(f.toggle) } : f.cycle ? { button: sdkButton(cycleAction(f.cycle, state)) } : null);

// Boîte haute d'un système (bloc Circuit) : icône, niveau estimé et nom à gauche, colonne de segments à droite. Renvoie la fonction qui la
// redessine : level (LevelsCore.Levels.read), et word à la place du niveau (OFF, ---) ; elle rend de quoi compléter le nom accessible.
function levelColumn(node, box, label, glyph, last) {
  const wire = keyFrame("dk-circuit-wire"), svg = keyFrame(""), bars = el("div", "dk-level-bars");
  setAttr(wire, "viewBox", "0 0 78 24"); setAttr(svg, "viewBox", "0 0 54 128");
  sv("path", { d: last ? "M-60 10.5H39" : "M-60 10.5H140", class: "dk-circuit-line" }, wire);
  sv("path", { d: "M39 10.5V24", class: "dk-circuit-line dk-circuit-drop" }, wire);
  sv("circle", { cx: 39, cy: 10.5, r: 5, class: "dk-circuit-dot" }, wire);
  if (glyph) svIcon(svg, glyph, 13, 17, 28, "");
  const value = svText(svg, 27, 77, 18, "dk-energy"), name = svText(svg, 27, 108, 11, "dk-wide-name");
  value.wide = name.wide = true;
  fitText(name, label, 11, 51);
  const segments = Array.from({ length: LevelsCore.SEGMENTS }, () => el("i"));
  bars.append(...segments);
  box.append(svg, bars);
  node.append(wire);
  return (level, word) => {
    const text = word || level.text.replace("≈ MAX − ", "MAX−");
    fitText(value, text, 18, 51);
    bars.dataset.unknown = !word && level.unknown ? "1" : "";
    segments.forEach((s, i) => s.classList.toggle("lit", !word && i < level.lit));
    return word ? "" : level.unknown ? ", niveau inconnu, glisser pour régler" : `, niveau estimé ${level.text.replace("≈ ", "")}, glisser pour régler`;
  };
}

// Niveaux d'énergie estimés, gardés tant que l'application est ouverte, et comptés pour chaque appui que le jeu a reçu (onResult, buttons.js).
const energy = new LevelsCore.Levels();
// Têtes de récupération, suivies de la même façon (heads-core.js).
const heads = new HeadsCore.Heads();
function countLevel(button) { const level = energy.press(button), head = heads.press(button); if (level || head) render(); }

// Seconde action d'une touche, sous son nom : toujours en entier, quitte à être plus petite.
function note(svg, y, text, x = 36) {
  const t = svText(svg, x, y, 9, "dk-sub dk-other");
  t.min = 6;
  fitText(t, text, 9, CAP_ROOM);
}
// Autre action d'une touche, par un appui long (« long_action ») : son nom en bas, et le contour qui se remplit. rend { long, title }.
function otherAction(svg, k, label, width = 72) {
  const other = actionLabel(k.long_action);
  note(svg, width === 72 ? 62 : 62.5, "LONG : " + (k.long_label || other), width / 2);
  sv("rect", { x: 2, y: 2, width: width - 4, height: 68, rx: 6.5, pathLength: 100, class: "dk-long-ring" }, svg);
  return { title: `${label} (appui long : ${other})`, long: () => ({ button: sdkButton(k.long_action) }) };
}
// Ce qui reste d'une contre-mesure (« left » : decoy ou noise), sous le nom de LEURRE et BRUIT : un tiret sans donnée ; à zéro, une
// plaque rouge derrière, pour se lire sur toutes les photos de touche.
function leftState(svg, x, y, id) {
  sv("rect", { x: x - 29, y: y - 9, width: 58, height: 11.6, rx: 3, class: "dk-left-plate" }, svg);
  const t = svText(svg, x, y, 9.5, "dk-sub dk-left");
  return (rc) => {
    const n = DeckCore.countermeasures(rc.values["weapons.countermeasures"])[id];
    fitText(t, "RESTE " + (n === null ? DeckCore.NO_DATA : n), 9.5, 54);
    setAttr(svg, "data-left", n === 0 ? "none" : "");
  };
}

// CASQUE (À PIED) : le jeu ne dit pas s'il est porté, on le déduit de l'oxygène (casque, alerts.js). Porté dans un air non respirable :
// rouge, à maintenir pour l'enlever. Absent : allumée, un appui le met. Demandé : rien ne part, un second appui l'enlèverait.
const HELMET_ACTION = "toggleEquipHelmet";
const HELMET_KEY = { porte: ["MAINTENIR", "porté, air non respirable : maintenir pour l'enlever"], absent: ["METTRE", "absent, air non respirable : appuyer pour le mettre"], demande: ["DEMANDÉ", "demandé, quelques secondes"] };
function helmetKey(label, glyph) {
  const svg = capFrame("dk-trigger"), icon = svIcon(svg, glyph, 18, 7, 36, ""), name = svText(svg, 36, 60, 13, "dk-name"), sub = svText(svg, 36, 61, 9, "dk-sub"), sign = svSign(null, 54, 4, 14);
  sv("rect", { x: 2, y: 2, width: 68, height: 68, rx: 6.5, pathLength: 100, class: "dk-long-ring" }, svg);
  fitText(name, label, 13, CAP_ROOM);
  const order = () => ({ button: sdkButton(HELMET_ACTION) });
  // Appui court ou long, d'après l'état au moment où il part.
  const press = (long) => () => {
    if (casque.state === "porte" && !long) { toast("Air non respirable : maintiens CASQUE pour l'enlever"); return null; }
    if (casque.state === "demande") { toast("Casque déjà demandé"); return null; }
    if (casque.state === "absent") askHelmet();
    return order();
  };
  const draw = onChange((state) => {
    const [word, long] = HELMET_KEY[state] || ["", ""], key = svg.parentNode, risk = state === "porte";
    svg.dataset.helmet = state;
    setAttr(icon, "transform", word ? "translate(6 -.83) scale(.8333)" : "");
    setAttr(name, "y", word ? 49 : 60);
    fitText(sub, word, 9, CAP_ROOM);
    if (risk) svg.append(sign); else sign.remove();
    if (!key) return;
    key.classList.toggle("danger", risk); key.classList.toggle("unsigned", risk); key.classList.toggle("open", state === "absent");
    const title = long ? `${label} : ${long}` : label;
    setAttr(key, "title", title); setAttr(key, "aria-label", title);
  });
  return { cap: true, svg, title: label, press: press(false), long: press(true), update() { draw(casque.state); } };
}

// Tracé d'électrocardiogramme : un battement par pouls sur secs secondes, posé sur y, haut de amp ; sans pouls, une ligne plate.
const EKG_BEAT = [[8, 0], [11, -0.14], [14, 0], [18, 0], [20, 0.16], [23.5, -1], [27, 0.42], [29, 0], [35, 0], [39, -0.24], [43, 0]];
function ekgPath(x, y, w, amp, bpm, secs) {
  const beats = bpm > 0 ? Math.max(1, (bpm / 60) * secs) : 0, step = w / beats, scale = Math.min(step, 46) / 46;
  let d = `M${x} ${y}`;
  for (let i = 0; i < beats; i++) for (const [dx, dy] of EKG_BEAT) {
    const at = x + i * step + dx * scale;
    if (at < x + w) d += `L${at.toFixed(1)} ${(y + dy * amp).toFixed(1)}`;
  }
  return d + `L${x + w} ${y}`;
}

const KEY_KINDS = {
  // Déclencher : une icône et le nom de l'action. long_action (ATC) : une autre action par un appui long, écrite sous le nom.
  // slide sans game_action (FOCUS) : deux actions en glissant, un simple appui ne fait rien. button (MISSILES) : un bouton
  // d'actions.json au lieu d'une action du jeu, avec son nom (label), son icône (glyph) et, facultatif, ce qui reste (left).
  trigger(k) {
    const frame = capFrame("dk-trigger"), svg = k.long ? sv("g", { class: "dk-long-body" }, frame) : frame;
    const name = k.game_action || (k.slide && k.slide.up);
    const label = k.label || actionLabel(name);
    if (k.game_action === HELMET_ACTION) return helmetKey(label, DeckCore.actionGlyph(deck.data.actions, name));
    const { danger, sign, held } = keyDanger(name, k.button), low = danger && !held ? 5 : 0, two = !!(k.long_action || k.slide || k.left); // sans « MAINTENIR », tout descend un peu
    // Icône de l'action (assets.toml de StarDeck), en rouge avec le panneau ⚠ ;
    // sans icône, un rond.
    const glyph = k.button ? DeckCore.iconHref(k.glyph) : DeckCore.actionGlyph(deck.data.actions, name);
    if (glyph) svIcon(svg, glyph, danger || two ? 21 : 18, danger || two ? 5 + low : 7, danger || two ? 30 : 36, sign ? "danger" : "");
    else {
      sv("circle", { cx: 36, cy: danger ? 20 + low : 25, r: 12, class: "dk-glyph" }, svg);
      sv("circle", { cx: 36, cy: danger ? 20 + low : 25, r: 4, class: "dk-glyph-dot" }, svg);
    }
    fitText(svText(svg, 36, danger || two ? 49 + low * 1.6 : 60, 13, "dk-name"), label, 13, CAP_ROOM);
    if (sign) svSign(svg, 54, 4, 14);
    if (held) fitText(svText(svg, 36, 61, 9, "dk-sub"), "MAINTENIR", 9, CAP_ROOM);
    if (k.slide) {
      note(svg, 62, "SLIDE");
      return { cap: true, svg: frame, title: `${label} (glisser vers le haut : +, vers le bas : −)`, danger, press: null, slide: slideState(frame, k.slide, ""), update() {} };
    }
    if (k.long_action) return { cap: true, svg: frame, danger, press: () => ({ button: k.button || sdkButton(name) }), update() {}, ...otherAction(svg, k, label) };
    return { cap: true, svg: frame, title: label, danger, sign, press: () => ({ button: k.button || sdkButton(name) }), update: k.left ? leftState(svg, 36, 62, k.left) : () => {}, ...(k.long ? longState(frame, label, k.long) : {}) };
  },

  // Basculer : le nom, l'icône, et en bas un voyant qui dit l'état. Avec tap (ÉNERGIE), l'appui court lance cette action ;
  // l'état affiché, qui donne l'icône, se bascule par un appui long. long_label (PORTES) : ce que fait l'appui long, sous l'état.
  "state-toggle"(k) {
    const f = fieldOf(k.field) || {};
    const rocker = isBascule(k), low = k.tall ? 80 : 0, cap = !rocker && !k.flat, svg = cap ? capFrame("dk-toggle") : keyFrame(rocker ? "" : "dk-toggle"), label = k.label || f.label || k.field;
    const { danger, sign } = keyDanger(f.toggle || (f.cycle && f.cycle.forward));
    // Icône de l'action liée (comme les images d'état de StarDeck), teinte selon
    // l'état ; sans icône, l'interrupteur à glissière.
    const glyph = DeckCore.toggleGlyph(f, deck.data.actions), noted = !!k.long_label && !low && !rocker, set = rocker ? basculeKey(svg, label, glyph, k.w === 2) : lamp();
    if (sign) svSign(svg, 4, 22, 13);
    // Sans interrupteur à bascule : l'icône, et le voyant du bas.
    function lamp() {
      if (low) setAttr(svg, "viewBox", "0 0 72 152"); // touche haute de deux rangées : grande icône, voyant en bas
      if (cap) fitText(svText(svg, 36, 14, 11, "dk-name"), label, 11, CAP_ROOM); else keyLabel(svg, label);
      if (!glyph) sv("rect", { x: 16, y: 22, width: 40, height: 20, rx: 10, class: "dk-track" }, svg);
      const knob = glyph ? null : sv("circle", { cx: 26, cy: 32, r: 7, class: "dk-knob" }, svg);
      if (glyph) svIcon(svg, glyph, low ? 13 : noted ? 26 : 23, low ? 46 : noted ? 19 : 18, low ? 46 : noted ? 20 : 27, "dk-toggle-icon");
      sv("rect", { x: 7, y: (noted ? 41 : 48) + low, width: 58, height: noted ? 14 : 17, rx: 3, class: "dk-lamp-box" }, svg);
      const st = svText(svg, 36, (noted ? 52 : 61) + low, noted ? 11 : 13, "dk-state");
      if (noted) note(svg, 64, "LONG : " + k.long_label); // PORTES : l'autre action, écrite comme sur ATC
      return (s, w) => {
        if (knob) setAttr(knob, "cx", s === "on" ? 46 : s === "deploying" || s === "retracting" ? 36 : 26);
        fitText(st, w, noted || /[À-Ý]/.test(w) ? 11 : 13, 56); // plus petit avec un accent, qui toucherait le cadre du voyant
      };
    }
    const hold = k.tap ? holdState(svg, actionLabel(k.tap), k.field, null, true, { width: !rocker ? 72 : k.w === 2 ? WIDE_SWITCH : 78, height: 72 + low }) : k.hold ? holdState(svg, f.long || f.label, k.hold, DeckCore.toggleGlyph(fieldOf(k.hold) || {}, deck.data.actions)) : null;
    let state = "unknown";
    return {
      cap, svg, title: f.long || f.label, danger, sign, long: hold && hold.long,
      press: () => (k.tap ? { button: sdkButton(k.tap) } : togglePress(f, state)),
      update(rc) {
        const s = DeckCore.toggleState(f, DeckCore.read(f, rc));
        state = s;
        if (hold) hold.update(rc);
        svg.dataset.state = s;
        set(s, (rocker ? switchWord : stateWord)(f, s));
      },
    };
  },

  // Lire : la valeur en grand, et son niveau quand elle a une échelle.
  gauge(k) {
    const f = fieldOf(k.field) || {};
    const st = k.settings || {};
    const visual = st.visual || "number";
    const svg = keyFrame("dk-gauge dk-vis-" + visual);
    const round = visual === "ring" || visual === "led_arc";
    const side = visual === "progress" && st.progress_layout === "side";
    const x = side ? 29 : 36;
    keyLabel(svg, st.label_text || f.label || k.field, x);
    // Couleur choisie dans deck.json (accent_color) : un filet en haut. Le niveau, lui, garde les
    // couleurs d'état : le rouge de la santé dans StarDeck passerait pour une alerte.
    if (st.accent_color) sv("rect", { x: x - 11, y: 0, width: 22, height: 2.5, fill: st.accent_color }, svg);
    let draw;
    if (side) draw = svLevel(svg, 10, { x: 56, y: 6, w: 10, h: 60, up: true });
    else if (visual === "progress") draw = svLevel(svg, st.progress_style === "segments" ? 10 : 1, { h: 10 });
    else if (visual === "ring") {
      sv("path", { d: arcPath(36, 44, 23, -135, 135), class: "dk-ring-bg" }, svg);
      const arc = sv("path", { d: "", class: "dk-ring" }, svg);
      // En style : la règle .dk-ring passerait devant l'attribut stroke.
      const paint = onChange((c) => { arc.style.stroke = c; });
      draw = (r, color) => { setAttr(arc, "d", r > 0 ? arcPath(36, 44, 23, -135, -135 + 270 * r) : ""); paint(color); };
    } else if (visual === "led_arc") {
      const leds = [];
      for (let i = 0; i < 12; i++) {
        const a = ((-135 + (i + 0.5) * (270 / 12)) * Math.PI) / 180;
        leds.push(sv("circle", { cx: 36 + 24 * Math.sin(a), cy: 44 - 24 * Math.cos(a), r: 3.2 }, svg));
      }
      draw = (r, color) => leds.forEach((l, i) => { setAttr(l, "fill", r !== null && (i + 0.5) / 12 <= r ? color : "var(--track, var(--raised-hi))"); });
    } else if (visual === "graph") {
      const line = sv("polyline", { points: "", class: "dk-graph" }, svg);
      draw = (r, color) => {
        const h = deck.history.get(k.field) || [];
        const pts = h.map((v, i) => `${(6 + (i * 60) / Math.max(1, h.length - 1)).toFixed(1)},${(68 - v * 18).toFixed(1)}`);
        setAttr(line, "points", pts.join(" "));
        setAttr(line, "stroke", color);
      };
    } else draw = svLevel(svg, 1);
    const size = round ? 19 : side ? 24 : 30, width = round ? 34 : side ? 50 : 66;
    const val = svText(svg, x, round ? 50 : 47, size, "dk-value");
    val.field = k.field; // zéros de tête d'un habillage (RSI)
    const hold = k.hold ? holdState(svg, f.long || f.label, k.hold) : null;
    const slide = k.slide && slideState(svg, k.slide, "LIM ");
    return {
      svg, title: f.long || f.label, long: hold && hold.long,
      slide,
      press: st.press_kind === "game" && st.press_action ? () => ({ button: sdkButton(st.press_action) }) : null, // sans action, la touche se lit seulement
      update(rc) {
        const raw = DeckCore.read(f, rc);
        const lv = DeckCore.level(f, raw, st);
        fitText(val, DeckCore.format(f, raw, "key"), size, width);
        svg.dataset.level = lv;
        draw(DeckCore.ratio(f, raw, st), LEVEL_COLOR[lv]);
        if (hold) hold.update(rc);
      },
    };
  },

  // Deux jauges dans une touche, l'une sous l'autre : le nom, puis la barre et la valeur. Chacune a ses seuils et sa couleur. Sans barre
  // (radiations, valeur absente), la valeur est au milieu.
  "gauge-pair"(k) {
    const svg = keyFrame("dk-gauge dk-pair"), long = [];
    sv("path", { d: "M5 36H67", class: "dk-pair-line" }, svg);
    const halves = (k.gauges || []).slice(0, 2).map((g, i) => {
      const f = fieldOf(g.field) || {}, st = g.settings || {}, y = 36 * i, half = sv("g", { class: "dk-half" }, svg);
      const name = svText(half, 36, y + 13, 10.5, "dk-label"), val = svText(half, 49, y + 30, 18, "dk-value");
      fitText(name, g.label || f.label || g.field, 10.5, 64);
      const draw = svLevel(half, st.progress_style === "segments" ? 5 : 1, { x: 5, y: y + 19, w: 23, h: 9 });
      long.push(f.long || f.label || g.field);
      return (rc) => {
        const raw = DeckCore.read(f, rc), lv = DeckCore.level(f, raw, st);
        const r = DeckCore.ratio(f, raw, st);
        setAttr(val, "x", r === null ? 36 : 49);
        fitText(val, DeckCore.format(f, raw, "key"), 18, r === null ? 62 : 38);
        half.dataset.level = lv;
        draw(r, LEVEL_COLOR[lv]);
      };
    });
    return { svg, title: long.join(" et "), press: null, update(rc) { for (const h of halves) h(rc); } };
  },

  // Plusieurs mesures en lignes, dans une touche large (« w » cases) : le nom à gauche, la valeur ou le mot à droite.
  "gauge-list"(k) {
    const W = 72 * (k.w || 1) + 8.64 * ((k.w || 1) - 1), svg = keyFrame("dk-gauge dk-list"), long = [], n = (k.gauges || []).length;
    setAttr(svg, "viewBox", `0 0 ${W} 72`);
    const rows = (k.gauges || []).map((g, i) => {
      const f = fieldOf(g.field) || {}, st = g.settings || {}, y = (72 / n) * (i + 0.5) + 5.5, half = sv("g", { class: "dk-half" }, svg);
      if (i) sv("path", { d: `M6 ${(72 / n) * i}H${W - 6}`, class: "dk-pair-line" }, svg);
      const name = svText(half, 8, y - 1, 12, "dk-label"), val = svText(half, W - 8, y, 17, "dk-value");
      setAttr(name, "text-anchor", "start"); setAttr(val, "text-anchor", "end");
      fitText(name, g.label || f.label || g.field, 12, W * 0.44);
      long.push(f.long || f.label || g.field);
      return (rc) => {
        const raw = DeckCore.read(f, rc), v = DeckCore.format(f, raw, "key");
        fitText(val, f.unit && /\d$/.test(v) ? v + " " + f.unit : v, 17, W * 0.45); // la place est là pour l'unité
        half.dataset.level = DeckCore.level(f, raw, st);
      };
    });
    return { svg, title: long.join(", "), press: null, update(rc) { for (const r of rows) r(rc); } };
  },

  // Bandeau d'état (À PIED, Tablette), à lire seulement : douze jauges (« gauges », dans l'ordre) en cinq cases, SANTÉ, POULS et OXYGÈNE en
  // grand au milieu. Un seuil franchi teinte la case de la mesure, un seuil grave la remplit.
  "vitals-strip"(k) {
    const box = el("div", "dk-vitals"), long = [], all = (k.gauges || []).map((g) => ({ ...g, f: fieldOf(g.field) || {}, st: g.settings || {} }));
    // Une mesure dans sa case : le nom, la valeur, et ce que draw dessine de plus (barre, tracé).
    const cell = (svg, g, [x, y, width, height], name, value, draw, unit) => {
      const half = sv("g", { class: "dk-half dk-vital" }, svg);
      sv("rect", { x, y, width, height, class: "dk-vital-tint" }, half);
      const text = ({ x, y, size, room, anchor }, cls) => { const t = svText(half, x, y, size, cls); setAttr(t, "text-anchor", anchor); return (s) => fitText(t, s, size, room); };
      text(name, "dk-label")(g.label || g.f.label || g.field);
      const show = text(value, "dk-value"), more = draw && draw(half);
      long.push(g.f.long || g.f.label || g.field);
      return (rc) => {
        const raw = DeckCore.read(g.f, rc), lv = DeckCore.level(g.f, raw, g.st), v = DeckCore.trimZeros(DeckCore.format(g.f, raw, "key"));
        show(unit && g.f.unit && /\d$/.test(v) ? v + " " + g.f.unit : v);
        half.dataset.level = lv;
        if (more) more(raw, lv, g);
      };
    };
    const part = (width, cls = "") => { const svg = keyFrame("dk-gauge"), node = el("div", "dk-vitals-part" + cls); setAttr(svg, "viewBox", `0 0 ${width} 72`); node.append(svg); box.append(node); return svg; };
    const bar = (parts, place) => (half) => { const draw = svLevel(half, parts, place); return (raw, lv, g) => draw(DeckCore.ratio(g.f, raw, g.st), /^(danger|critical)$/.test(lv) ? "var(--vital-ink)" : LEVEL_COLOR[lv]); };
    // Des lignes : le nom à gauche, la valeur à droite ; bars : une petite barre entre les deux.
    const lines = (width, list, bars) => {
      const svg = part(width), h = 72 / list.length, size = list.length > 2 ? 16 : 19;
      return list.map((g, i) => {
        const y = h * (i + 0.5) + 5, row = cell(svg, g, [0, h * i, width, h], { x: 7, y: y - 1, size: 11.5, room: bars ? 25 : width * 0.42, anchor: "start" },
          { x: width - 7, y: y + 1, size, room: bars ? 25 : width * 0.46, anchor: "end" }, bars && bar(4, { x: 34, y: y - 8.5, w: 25, h: 9 }), list.length > 2);
        if (i) sv("path", { d: `M6 ${h * i}H${width - 6}`, class: "dk-pair-line" }, svg);
        return row;
      });
    };
    // Le tracé d'électrocardiogramme suit le pouls ; sans pouls, une ligne plate.
    const trace = (half) => {
      const line = sv("path", { class: "dk-vital-trace" }, half), draw = onChange((bpm) => setAttr(line, "d", ekgPath(86, 61, 62, 8, bpm, 1.8)));
      return (raw) => draw(raw ? Math.round(Math.min(240, Math.max(0, raw.v))) : 0);
    };
    const main = (list) => {
      const svg = part(234, " main");
      return list.map((g, i) => { const x = 39 + 78 * i; return cell(svg, g, [78 * i, 0, 78, 72], { x, y: 14, size: 11.5, room: 70, anchor: "middle" }, { x, y: 45, size: 32, room: 72, anchor: "middle" }, i === 1 ? trace : bar(8, { x: x - 32, y: 55, w: 64, h: 9 })); });
    };
    const cells = [...lines(92, all.slice(0, 2), true), ...main(all.slice(2, 5)), ...lines(104, all.slice(5, 7)), ...lines(126, all.slice(7, 10)), ...lines(80, all.slice(10, 12))];
    return { svg: box, title: long.join(", "), press: null, update(rc) { for (const c of cells) c(rc); } };
  },

  annunciator(k) {
    const f = fieldOf(k.field) || {};
    const svg = keyFrame("dk-ann");
    // Voyant : discret quand tout va bien, toute la touche s'allume sinon.
    sv("rect", { x: 0, y: 0, width: 72, height: 72, class: "dk-lamp" }, svg);
    const t = svText(svg, 36, 41, 19, "dk-lamp-text");
    fitText(t, k.label || f.label || k.field, 19, 64);
    sv("circle", { cx: 36, cy: 56, r: 4.5, class: "dk-lamp-led" }, svg);
    return {
      svg, title: f.long,
      update(rc) {
        const a = DeckCore.annunciator(DeckCore.read(f, rc));
        svg.dataset.lamp = a.lamp;
        svg.classList.toggle("flash", a.flash);
      },
    };
  },

  // Bloc de voyants (PILOTE) : deux rangées de cinq, avec les noms du cockpit. À regarder seulement.
  annunciators(k) {
    const box = el("div", "dk-lamps");
    const lamps = (k.fields || []).map((id) => {
      const f = fieldOf(id) || {}, node = el("span", "dk-lampbox", DeckCore.lampName(f));
      node.setAttribute("role", "img");
      box.append(node);
      const show = onChange((lamp) => { node.dataset.lamp = lamp; node.title = `${f.long || id} : ${DeckCore.LAMP_FR[lamp]}`; node.setAttribute("aria-label", node.title); });
      return { f, show, node };
    });
    return {
      svg: box, title: "Voyants du vaisseau",
      update(rc) {
        for (const { f, show, node } of lamps) {
          const a = DeckCore.annunciator(DeckCore.read(f, rc));
          show(a.lamp);
          node.classList.toggle("flash", a.flash);
        }
      },
    };
  },

  page(k, ctx) {
    const svg = keyFrame("dk-pagekey");
    const target = ctx.model.pages.find((p) => p.name === k.target);
    const arrow = !!(k.settings && k.settings.nav_arrow);
    const t = svText(svg, arrow ? 31 : 36, 41, 16, "dk-page-label");
    fitText(t, k.label || (target ? target.label : k.target), 16, arrow ? 52 : 64);
    if (arrow) sv("path", { d: "M61 30l5 6-5 6", class: "dk-arrow" }, svg);
    const pages = [k.target, ...(k.also || [])];
    return {
      svg, title: "Page " + (target ? target.label : k.target),
      press: () => ({ local: () => deckOpenPage(k.target, true) }),
      update() { svg.classList.toggle("current", pages.includes(deck.page)); },
    };
  },

  folder(k, ctx) {
    const svg = capFrame("dk-folder");
    const target = ctx.model.pages.find((p) => p.name === k.target);
    // Comme la touche dossier de StarDeck (xtask folder_art.rs) : l'icône du
    // dossier au-dessus du nom, l'étiquette DOSSIER en haut à droite.
    const icon = DeckCore.iconHref(target && target.icon);
    if (icon) {
      sv("path", { d: "M8 5h4l1.5 1.5h5V12H8z", class: "dk-folder-tag" }, svg);
      setText(svText(svg, 44, 12, 8, "dk-sub"), "DOSSIER");
      svIcon(svg, icon, 21, 17, 30, "");
    } else sv("path", { d: "M20 22h12l4 5h16v20H20z", class: "dk-glyph" }, svg);
    const t = svText(svg, 36, 62, 13, "dk-name");
    fitText(t, target ? target.label : k.target, 13, CAP_ROOM);
    return { cap: true, svg, title: "Dossier " + k.target, press: () => ({ local: () => deckOpenPage(k.target, true) }), update() {} };
  },

  // Groupe d'émotes (À PIED) : ses touches s'ouvrent sous la page (deckToggleGroup) ; ouvert, la touche reste allumée, flèche vers le haut.
  group(k, ctx) {
    const svg = capFrame("dk-folder"), g = (ctx.page.groups || []).find((x) => x.name === k.target) || {}, label = g.label || k.target;
    const arrow = sv("path", { class: "dk-arrow" }, svg), icon = DeckCore.iconHref(g.icon);
    if (icon) svIcon(svg, icon, 21, 14, 30, "");
    fitText(svText(svg, 36, 62, 13, "dk-name"), label, 13, CAP_ROOM);
    return { cap: true, svg, title: "Émotes : " + label, press: () => ({ local: () => deckToggleGroup(k.target) }), update() {
      const open = deck.group === k.target, key = svg.parentNode;
      setAttr(arrow, "d", open ? "M50 11l4-4 4 4" : "M50 7l4 4 4-4");
      if (key) { key.classList.toggle("open", open); setAttr(key, "aria-expanded", open); }
    } };
  },

  // Onglets des groupes d'émotes (À PIED) : l'icône et le nom côte à côte, un par groupe de la page ; leurs touches s'ouvrent dessous.
  // always_open (Tablette) : un groupe reste toujours ouvert ; sinon, toucher l'onglet ouvert le referme.
  "group-tabs"(k, ctx) {
    const box = el("div", "dk-groups"), groups = ctx.page.groups || [];
    box.style.setProperty("--n", groups.length);
    const zones = groups.map((g) => {
      const node = el("button", "dk-mode-tab dk-group-tab"), icon = sv("svg", { viewBox: "0 0 24 24", class: "dk-mode-tab-icon", "aria-hidden": "true" }), href = DeckCore.iconHref(g.icon), label = g.label || g.name;
      if (href) svIcon(icon, href, 0, 0, 24, "");
      node.append(icon, el("span", "", label));
      node.title = "Émotes : " + label;
      return { name: g.name, node, press: () => ({ local: () => deckToggleGroup(g.name, !!k.always_open) }) };
    });
    box.append(...zones.map((z) => z.node));
    return { svg: box, title: "Émotes", zones, update() { for (const z of zones) setAttr(z.node, "aria-pressed", deck.group === z.name); } };
  },

  // Keep Alive (DIVERS) : l'automatisme du PC, sur un interrupteur à la marque du thème. Allumé, le voyant montre le temps qui reste avant le
  // prochain geste, et ON pendant le geste ; un refus cerne la touche d'orange.
  keepalive() {
    const svg = keyFrame(""), title = "Keep Alive : lampe ou accroupi, au hasard, toutes les 2 à 3 minutes";
    const set = basculeKey(svg, "KEEP ALIVE", DeckCore.iconHref("4-seat/v_light_amplification__icon_eye.svg"));
    return { svg, title, press: () => ({ local: () => toggleMode("keepalive") }), update() {
      const st = app.modes.keepalive || {}, key = svg.parentNode, { text: last, bad } = modeResult(st), left = st.on ? modeLeft(st) : 0;
      set(st.on ? "on" : "off", left ? DeckCore.duration(left) : st.on ? "ON" : "OFF"); // relu deux fois par seconde (keyRunsOnClock)
      svg.dataset.level = st.on && bad ? "warning" : "";
      if (key) { setAttr(key, "aria-pressed", !!st.on); setAttr(key, "title", title + (st.on && last ? ". Dernier geste : " + [GESTURE_FR[st.gesture], last].filter(Boolean).join(", ") : "")); }
    } };
  },
  // DEBUG (DIVERS) : montre ou cache l'onglet Diagnostic de cet appareil (nav.js).
  debug() {
    const svg = keyFrame(""), set = basculeKey(svg, "DEBUG", DeckCore.iconHref("8-other/derived_pulse.svg"));
    return { svg, title: "Montre ou cache l'onglet Diagnostic, sur cet appareil", press: () => ({ local: () => showDiag(!diagShown()) }), update() {
      const on = diagShown(), key = svg.parentNode;
      set(on ? "on" : "off", on ? "ON" : "OFF");
      if (key) setAttr(key, "aria-pressed", on);
    } };
  },
  // Réglages des alertes de l'appareil (DIVERS) : ALERTE, VOIX et ESSAYER (alerts.js).
  "alert-row": () => makeAlertRow(),

  back(k, ctx) {
    const svg = capFrame("dk-folder dk-back");
    sv("path", { d: "M42 16l-14 14 14 14", class: "dk-arrow big" }, svg);
    fitText(svText(svg, 36, 62, 12, "dk-name"), "RETOUR", 12, CAP_ROOM);
    return { cap: true, svg, title: "Retour", press: () => ({ local: () => deckOpenPage(ctx.page.parent, true) }), update() {} };
  },

  // Touche JEU : dans un deck.json personnalisé ; les pages livrées ont le bandeau du bas (band.js).
  status() {
    const svg = keyFrame("dk-status");
    // Emblème de StarDeck en filigrane (touche Game de StarDeck), de la couleur de l'état.
    svIcon(svg, DeckCore.iconHref(DeckCore.EMBLEM), 14, 18, 44, "dk-emblem");
    keyLabel(svg, "JEU");
    const val = svText(svg, 36, 43, 20, "dk-value");
    const sub = svText(svg, 36, 62, 10, "dk-sub");
    return {
      svg, title: "Liaison et état du jeu",
      update(rc) {
        const g = BandCore.game((p) => rc.values[p], app.link && app.link.state, deckStale(), $("#latency").textContent);
        fitText(val, g.text, 20, 66);
        svg.dataset.level = g.level;
        setText(sub, g.more);
      },
    };
  },

  boost(k) {
    const svg = keyFrame("dk-boost");
    keyLabel(svg, "BOOST", 29);
    const draw = svLevel(svg, 10, { x: 56, y: 6, w: 10, h: 60, up: true });
    const val = svText(svg, 29, 46, 24, "dk-value");
    val.field = "boost_reserves";
    const sub = svText(svg, 29, 63, 9, "dk-sub");
    return {
      svg, title: "Boost", press: k.button ? () => ({ button: k.button }) : undefined, // tenu avec le doigt
      update(rc) {
        const b = boostState(svg, rc);
        fitText(val, b.text, 24, 50);
        setText(sub, b.engaged ? "SORTIE" : "RÉSERVE");
        draw(b.r, b.color);
      },
    };
  },

  // Bloc de vol (PILOTE, Tablette), quatre cases dans un seul cadre : deux jauges de chaque côté, à regarder ; au centre, une seule
  // zone à toucher, la vitesse et le limiteur (appui long et glissé), avec le boost dessous, à regarder seulement.
  "flight-core"(k) {
    const box = el("div", "dk-core"), long = [];
    const text = (parent, x, y, size, cls, anchor) => { const t = svText(parent, x, y, size, cls); setAttr(t, "text-anchor", anchor); t.min = 6.4; return t; };
    const side = (gauges) => {
      const svg = keyFrame("dk-gauge dk-core-side");
      setAttr(svg, "viewBox", "0 0 78 72");
      return { svg, rows: gauges.map((g, i) => {
        const f = fieldOf(g.field) || {}, st = g.settings || {}, y = 1 + 34 * i, half = sv("g", { class: "dk-half" }, svg);
        fitText(text(half, 7.5, y + 17, 9, "dk-label", "start"), g.label || f.label || g.field, 9, 35);
        const val = text(half, 74, y + 18, 14, "dk-value", "end"), draw = svLevel(half, st.progress_style === "segments" ? 10 : 1, { x: 6, y: y + 23, w: 66, h: 6 });
        long.push(f.long || f.label || g.field);
        return (rc) => {
          const raw = DeckCore.read(f, rc), lv = DeckCore.level(f, raw, st);
          fitText(val, DeckCore.format(f, raw, "key"), 14, 26);
          half.dataset.level = lv;
          draw(DeckCore.ratio(f, raw, st), LEVEL_COLOR[lv]);
        };
      }) };
    };
    const left = side((k.gauges || []).slice(0, 2)), right = side((k.gauges || []).slice(2, 4));
    const f = fieldOf(k.field) || {}, title = f.long || f.label, node = el("button", "dk-key dk-core-touch"), svg = keyFrame("dk-gauge");
    setAttr(svg, "viewBox", "0 0 156 72"); setAttr(node, "aria-label", title);
    node.title = title;
    node.append(svg);
    const speed = sv("g", { class: "dk-half" }, svg), boost = sv("g", { class: "dk-half dk-core-boost" }, svg);
    fitText(text(speed, 10, 22, 9.5, "dk-label", "start"), f.label || k.field, 9.5, 34);
    fitText(text(speed, 10, 34, 8, "dk-sub", "start"), f.unit || "", 8, 33);
    const val = svText(speed, 80, 37, 36, "dk-value");
    val.field = k.field;
    sv("path", { d: "M10 47.5H146", class: "dk-pair-line" }, svg);
    fitText(text(boost, 10, 63, 10, "dk-label", "start"), "BOOST", 10, 34);
    const draw = svLevel(boost, 10, { x: 50, y: 55, w: 60, h: 9 }), pct = text(boost, 148, 64.5, 14, "dk-value", "end");
    pct.field = "boost_reserves";
    box.append(left.svg, node, right.svg);
    // Pastilles du limiteur, à droite de la vitesse.
    const hold = holdState(svg, title, k.hold, null, false, { width: 156, place: { transform: "translate(98 -37.5)" } });
    const slide = slideState(svg, k.slide, "LIM ", { transform: "translate(106.2 -21.9) scale(.77)" });
    return {
      svg: box, title: [title, "boost", ...long].join(", "), zones: [{ node, long: hold.long, slide }],
      update(rc) {
        for (const row of [...left.rows, ...right.rows]) row(rc);
        const raw = DeckCore.read(f, rc), b = boostState(boost, rc);
        fitText(val, DeckCore.format(f, raw, "key"), 36, 66);
        fitText(pct, b.text, 14, 34);
        draw(b.r, b.color);
        hold.update(rc);
      },
    };
  },

  "flight-instrument"(k) {
    const metric = (k.settings && k.settings.fi_metric) || "speed";
    const id = { speed: "speed", heading: "heading", alt: "alt", altitude: "alt", radar_alt: "radar_alt", vsi: "vsi", density: "atmo_density", atmo: "atmo_density", g: "g_current" }[metric] || metric;
    const f = fieldOf(id) || {};
    const svg = keyFrame("dk-fi");
    keyLabel(svg, f.label || metric.toUpperCase());
    const graphic = k.settings && k.settings.fi_display === "graphic";
    const tape = metric === "heading" || graphic ? svLevel(svg, 1) : null;
    const val = svText(svg, 36, 47, 30, "dk-value");
    val.field = id;
    const unit = svText(svg, 36, 64, 11, "dk-sub");
    if (!tape) setText(unit, f.unit || "");
    return {
      svg, title: f.long,
      update(rc) {
        const raw = DeckCore.read(f, rc);
        fitText(val, DeckCore.format(f, raw, "key"), 30, 66);
        if (tape) {
          const v = raw && raw.t === "num" ? raw.v : 0;
          const r = metric === "heading" ? (((v % 360) + 360) % 360) / 360 : metric === "density" || metric === "atmo" ? Math.min(1, v / 1.3) : DeckCore.ratio(f, raw) ?? 0;
          tape(r, LEVEL_COLOR[""]);
        }
      },
    };
  },

  "master-mode"(k) {
    const f = fieldOf("master_mode") || {};
    const press = (k.settings && k.settings.mm_press) || "cycle";
    const svg = keyFrame("dk-mm");
    keyLabel(svg, "MODE");
    const val = svText(svg, 36, 47, 30, "dk-value");
    const nav = sv("rect", { x: 7, y: 57, width: 27, height: 8, rx: 2, class: "dk-seg" }, svg);
    const scm = sv("rect", { x: 38, y: 57, width: 27, height: 8, rx: 2, class: "dk-seg" }, svg);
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
        fitText(val, raw ? DeckCore.format(f, raw, "key") : "---", 30, 66);
        nav.classList.toggle("lit", mode === "NAVIGATION");
        scm.classList.toggle("lit", mode === "SCM");
        svg.classList.toggle("spooling", rc.values["vehicle.master_mode.spooled"] === false && !!raw);
      },
    };
  },

  "operator-mode"(k) {
    const SET = { flight: "v_set_flight_mode", guns: "v_set_guns_mode", scan: "v_set_scan_mode", mining: "v_set_mining_mode", quantum: "v_set_quantum_mode", salvage: "v_set_salvage_mode", refuel: "v_set_refuel_mode" };
    const p = (k.settings && k.settings.om_press) || "forward";
    const svg = keyFrame("dk-om");
    keyLabel(svg, "MODE OP");
    const val = svText(svg, 36, 46, 28, "dk-value");
    const sub = svText(svg, 36, 63, 10, "dk-sub");
    return {
      svg, title: "Mode opérateur",
      press: () => ({ button: sdkButton(SET[p] || (p === "back" ? "v_operator_mode_cycle_back" : "v_operator_mode_cycle_forward")) }),
      update(rc) {
        const v = rc.values["actor.state.operator_mode"];
        const short = v ? MODE_SHORT[v] || v : "---", full = v ? (ENUM_FR[v] || v).toUpperCase() : "";
        fitText(val, short, 28, 66);
        fitText(sub, full !== short ? full : "", 10, 66); // le nom entier, seulement s'il en dit plus
      },
    };
  },

  // Bloc MODE OP « Choix direct » (BORD, Tablette) : un onglet par mode, celui que le jeu annonce allumé, et dessous les touches
  // de ce mode (« keys » : la visée, « modes » : comme ceux d'une page, une place par huitième). Seules ces touches changent avec le mode.
  "mode-tabs"(k, ctx) {
    const box = el("div", "dk-modes"), bar = el("div", "dk-modes-bar"), row = el("div", "dk-modes-keys");
    const own = { name: ctx.page.name, keys: k.keys, modes: k.modes };
    const tabs = DeckCore.MODE_TABS.map(({ mode, action, label, glyph }) => {
      const node = el("button", "dk-mode-tab"), icon = sv("svg", { viewBox: "0 0 24 24", class: "dk-mode-tab-icon", "aria-hidden": "true" }), name = label || actionLabel(action);
      svIcon(icon, glyph ? DeckCore.iconHref(glyph) : DeckCore.actionGlyph(deck.data.actions, action), 0, 0, 24, "");
      node.append(icon, el("span", "", name));
      node.title = "Mode " + name;
      return { mode, node, press: () => { const a = jump.tap(mode); return a && { button: sdkButton(a) }; } };
    });
    const jump = new DeckCore.ModeJump((a) => { const end = deckPress(tabs.find((t) => t.mode === "MISSILE").node, sdkButton(a)); if (end) end(); }, { set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id) });
    bar.append(...tabs.map((t) => t.node));
    box.append(bar, row);
    let drawn = null, live = [];
    return {
      svg: box, title: "Mode opérateur", zones: tabs, keys: () => live,
      setMode(operator, seat, noPower, make) {
        const mode = DeckCore.zoneMode(own, operator), shown = DeckCore.modeKeys(own, mode).filter((x) => DeckCore.keyShown(x, operator, seat, own, noPower));
        const name = !shown.length && operator && !DeckCore.modeTab(operator) ? MODE_SHORT[operator] || "" : ""; // mode sans onglet : son nom
        const next = [mode, name, ...shown.map((x) => x.x)].join(" ");
        if (next === drawn) return false;
        drawn = next;
        const cells = shown.map((x) => make(x, "mode-key"));
        for (const c of cells) c.b.style.setProperty("grid-column", c.k.x + 1);
        row.replaceChildren(...cells.map((c) => c.b), ...(name ? [el("span", "dk-modes-name", name)] : []));
        row.dataset.zone = mode || "defaut";
        live = cells.map((c) => c.live);
        return true;
      },
      update(rc) {
        const now = rc.values["actor.state.operator_mode"], lit = DeckCore.modeTab(now);
        for (const t of tabs) setAttr(t.node, "aria-pressed", !!lit && t.mode === lit.mode);
        jump.see(now);
      },
    };
  },

  // Touche du bloc MODE OP, à la taille des autres touches : l'icône, le nom dessous, puis l'état d'une bascule ou le geste attendu.
  "mode-key"(k) {
    if (k.kind === "salvage-head") return KEY_KINDS[k.kind](k); // deux petites touches, pas une grande
    const f = k.field && (fieldOf(k.field) || {}), name = f ? f.toggle : k.button ? "" : k.game_action || k.slide.up, label = k.label || (f ? f.label : actionLabel(name));
    const svg = capFrame(f ? "dk-toggle" : "dk-trigger", 78), { danger, sign, held } = keyDanger(name, k.button), sub = k.slide ? "SLIDE" : held ? "MAINTENIR" : "";
    const glyph = f ? DeckCore.toggleGlyph(f, deck.data.actions) : k.button ? DeckCore.iconHref(k.glyph) : DeckCore.actionGlyph(deck.data.actions, name);
    const two = sub || k.left || k.long_action, top = f ? 4 : two ? 7 : 11, side = f ? 26 : 30; // la place de l'icône, d'après ce qui est écrit sous le nom
    if (glyph) svIcon(svg, glyph, 39 - side / 2, top, side, f ? "dk-toggle-icon" : "");
    else { sv("circle", { cx: 39, cy: top + side / 2, r: 12, class: "dk-glyph" }, svg); sv("circle", { cx: 39, cy: top + side / 2, r: 4, class: "dk-glyph-dot" }, svg); }
    const text = (y, size, cls, t, room) => { const n = svText(svg, 39, y, size, cls); fitText(n, t, size, room); return n; };
    text(f ? 42.5 : two ? 50.5 : 57, 13, "dk-name", label, CAP_ROOM);
    if (sub) text(62.5, 9.5, "dk-sub", sub, CAP_ROOM);
    if (!f) {
      const title = label + (k.slide ? " (glisser vers le haut : +, vers le bas : −)" : "");
      return { cap: true, svg, title, danger, sign, press: k.slide ? null : () => ({ button: k.button || sdkButton(name) }), slide: k.slide && slideState(svg, k.slide, "", { transform: "translate(3 0)" }), update: k.left ? leftState(svg, 39, 62.5, k.left) : () => {}, ...(k.long_action ? otherAction(svg, k, label, 78) : {}) };
    }
    sv("rect", { x: 14, y: 48.5, width: 50, height: 16.5, rx: 3, class: "dk-lamp-box" }, svg);
    const st = svText(svg, 39, 61.2, 13, "dk-state");
    return {
      cap: true, svg, title: f.long || f.label, danger, sign, press: () => ({ button: sdkButton(f.toggle) }),
      update(rc) { const s = DeckCore.toggleState(f, DeckCore.read(f, rc)); svg.dataset.state = s; fitText(st, stateWord(f, s), 13, 46); },
    };
  },

  // Bloc « Circuit » (BORD, Tablette) : ÉNERGIE à gauche, puis un trait qui passe au-dessus de chaque système (« fields »). Allumé, le
  // point du système est plein ; coupé, il est creux. Avec « levels »,
  // glisser y règle le niveau ; haut de deux rangées (« h »), il montre alors une colonne de segments par système. Chaque zone se touche sur toute la hauteur et agit seule.
  "power-circuit"(k, ctx) {
    const box = el("div", "dk-circuit"), main = el("button", "dk-key"), high = k.h > 1 && !!k.levels;
    const all = KEY_KINDS["state-toggle"]({ kind: "state-toggle", field: k.field, tap: k.tap, tall: high, flat: true }, ctx), power = fieldOf(k.field) || {};
    const levels = k.levels && energy.add(k.levels, k.reset);
    main.append(all.svg);
    main.title = all.title; setAttr(main, "aria-label", all.title);
    const systems = (k.fields || []).map((id, i, ids) => {
      const f = fieldOf(id) || {}, node = el("button", "dk-circuit-sys"), svg = keyFrame("dk-circuit-svg"), box = el("div", "dk-circuit-box");
      setAttr(svg, "viewBox", "0 0 78 72");
      sv("path", { d: i < ids.length - 1 ? "M-60 9H140" : "M-60 9H39", class: "dk-circuit-line" }, svg); // déborde : les zones se touchent, le trait est continu
      sv("path", { d: "M39 9V20", class: "dk-circuit-line dk-circuit-drop" }, svg);
      sv("circle", { cx: 39, cy: 9, r: 4.5, class: "dk-circuit-dot" }, svg);
      const glyph = DeckCore.toggleGlyph(f, deck.data.actions), body = sv("g", {}, svg);
      if (glyph) svIcon(body, glyph, 28, 25, 22, "");
      const name = svText(body, 39, 60, 12, "dk-wide-name"), note = svText(svg, 39, 63, 9, "dk-sub");
      name.wide = note.wide = true;
      fitText(name, f.label || id, 12, 64);
      node.append(box);
      const own = levels && k.levels[i], column = high && own && levelColumn(node, box, f.label || id, glyph, i === ids.length - 1);
      if (!column) node.append(svg);
      const slide = own && { levels: own, can: () => node.dataset.lit === "1", segments: LevelsCore.SEGMENTS, box };
      return { node, slide, press: () => ({ button: sdkButton(f.toggle) }), update(rc, on) {
        const s = DeckCore.toggleState(f, DeckCore.read(f, rc)), known = s === "on" || s === "off";
        node.dataset.state = s; node.dataset.lit = s === "on" && on ? "1" : "";
        fitText(note, known ? "" : stateWord(f, s), 9, 60);
        setAttr(body, "transform", known ? "" : "translate(0 -7)");
        const title = `${f.long || f.label} : ${{ on: "ON", off: "OFF" }[s] || "état inconnu"}` + (column ? column(levels.read(own.up, true), known ? (s === "on" && on ? "" : "OFF") : stateWord(f, s)) : "");
        setAttr(node, "aria-label", title); setAttr(node, "title", title); setAttr(node, "aria-pressed", s === "on");
      } };
    });
    box.append(main, ...systems.map((s) => s.node));
    return {
      svg: box, title: [power.long || power.label, ...(k.fields || []).map((id) => (fieldOf(id) || {}).long || id)].join(", "),
      zones: [{ node: main, press: all.press, long: all.long }, ...systems],
      update(rc) {
        all.update(rc);
        if (levels) levels.board(rc.values["vehicle.class_name"]);
        const on = DeckCore.toggleState(power, DeckCore.read(power, rc)) === "on";
        box.dataset.power = on ? "on" : "off";
        for (const s of systems) s.update(rc, on);
      },
    };
  },

  // Armes du groupe actif (BORD, Tablette), à lire seulement : une ligne par modèle, leur nombre, et une munition par arme, pleine si elle
  // est prête (WidgetsCore.weaponRack). Une ligne n'est refaite que si elle change ; rien reçu sur les armes : le cadre disparaît.
  "weapon-rack"() {
    const box = el("div", "dk-rack"), head = el("div", "dk-rack-head"), group = el("span", "dk-rack-group"), count = el("b", "dk-rack-count"), list = el("div", "dk-rack-list"), none = el("div", "dk-rack-none", "AUCUNE ARME ACTIVE");
    head.append(el("b", "dk-rack-title", "ARMES"), group, count);
    box.append(head, list, none);
    const lines = Array.from({ length: 8 }, () => {
      const node = el("div", "dk-rack-line");
      list.append(node);
      return { node, show: onChange((key) => {
        const r = key ? JSON.parse(key) : null;
        node.hidden = !r;
        node.classList.toggle("dim", !!r && !r.more && !r.ready);
        if (!r) return node.replaceChildren();
        if (r.more) return node.replaceChildren(el("span", "dk-rack-more", `+${r.more} modèles`));
        const pips = el("span", "dk-rack-pips", r.pips ? "" : `${r.ready} / ${r.total}`);
        if (r.pips) for (let i = 0; i < r.total; i++) pips.append(el("i", i < r.ready ? "lit" : ""));
        node.replaceChildren(el("b", "dk-rack-n", "×" + r.total), el("span", "dk-rack-name", r.name), el("span", "dk-rack-sort", r.sort), pips);
      }) };
    });
    const state = onChange((s) => { box.dataset.state = s; if (box.parentNode) box.parentNode.classList.toggle("absent", s === "absent"); });
    const wide = onChange((n) => { list.dataset.columns = n; }), name = onChange((t) => { group.textContent = t; }), total = onChange((t) => { count.textContent = t; });
    return {
      svg: box, title: "Armes du groupe actif",
      update(rc) {
        const power = DeckCore.read({ path: "vehicle.power.weapons", kind: "Bool" }, rc), rack = WidgetsCore.weaponRack(rc.values["weapons.weapons"], !!power && power.v === false);
        state(!rc.present.has("weapons") ? "absent" : rack.total ? "on" : "none");
        name(rc.values["weapons.preset_name"] || "");
        total(rack.total ? `${rack.ready} / ${rack.total} PRÊTES` : "");
        wide(rack.columns);
        lines.forEach((l, i) => l.show(rack.rows[i] ? JSON.stringify(rack.rows[i]) : ""));
      },
    };
  },

  // Contre-mesures (PILOTE, Tablette) : deux petites touches l'une sur l'autre, LEURRES et BRUIT, le nom à gauche, ce qui reste à droite.
  countermeasures() {
    const CM_LEFT = 16, CM_GAP = 3; // place du nombre, jusqu'à trois chiffres, et l'espace devant lui
    const box = el("div", "dk-cm");
    loadSwitches(switchMaker());
    const zones = [["decoy", "LEURRES", "Leurres"], ["noise", "BRUIT", "Bruit"]].map(([id, label, long]) => {
      const node = el("button", "dk-cm-key"), svg = keyFrame(""), press = () => ({ button: id }); // boutons d'actions.json
      setAttr(svg, "viewBox", "0 0 72 34.2");
      const plate = sv("rect", { y: 10, width: 14, height: 14.2, rx: 3, class: "dk-left-plate" }, svg); // à zéro
      const name = svText(svg, 0, 0, 10, "dk-cm-name"), val = svText(svg, 0, 0, 14, "dk-left");
      setAttr(name, "text-anchor", "start"); setAttr(val, "text-anchor", "end");
      name.wide = val.wide = true; name.min = val.min = 5;
      // Le nom prend ce que le nombre lui laisse, entre les marges du thème ; les deux noms ont la taille du plus long. Centrés en hauteur.
      const pad = (look) => (look && look.pad) || 9.5, middle = (node, size) => setAttr(node, "y", (17.1 + size * 0.35).toFixed(1));
      name.like = "LEURRES"; name.room = (look) => 72 - 2 * pad(look) - CM_LEFT - CM_GAP;
      name.place = (look, size) => { setAttr(name, "x", pad(look)); middle(name, size); };
      val.place = (look, size) => { setAttr(val, "x", 72 - pad(look)); setAttr(plate, "x", 60.5 - pad(look)); middle(val, size); };
      fitText(name, label, 10);
      node.append(svg);
      return { node, press, update(rc) {
        const n = DeckCore.countermeasures(rc.values["weapons.countermeasures"])[id], title = `${long} : ${n === null ? "reste inconnu" : "reste " + n}`;
        fitText(val, n === null ? DeckCore.NO_DATA : String(n), 14, CM_LEFT);
        setAttr(svg, "data-left", n === 0 ? "none" : "");
        setAttr(node, "aria-label", title); setAttr(node, "title", title);
      } };
    });
    box.append(...zones.map((z) => z.node));
    return { svg: box, title: "Leurres et bruit", zones, update(rc) { for (const z of zones) z.update(rc); } };
  },

  // Une tête de récupération (mode RÉCUP) : deux petites touches l'une sur l'autre, comme les contre-mesures. En haut, la tête (« head » :
  // left ou right) et son voyant, plein quand elle est active, d'après les appuis (heads-core.js) ; en bas, son modificateur suivant (« game_action »).
  "salvage-head"(k) {
    const box = el("div", "dk-cm"), left = k.head === "left", LAMP = 3, GAP = 2.5; // le voyant, sous le nom
    loadSwitches(switchMaker());
    const half = (label, press, lamp) => {
      const node = el("button", "dk-cm-key"), svg = keyFrame(lamp ? "dk-toggle" : "");
      setAttr(svg, "viewBox", "0 0 72 34.2");
      const bar = lamp && sv("rect", { x: 27, width: 18, height: LAMP, rx: 1.5, class: "dk-lamp-box" }, svg), name = svText(svg, 36, 0, 10, "dk-cm-name");
      // Tous les noms à la même taille, celle du plus long ; le nom, et le voyant avec lui, centrés en hauteur.
      name.wide = true; name.min = 5; name.like = "MODULE"; name.room = (look) => 72 - 2 * ((look && look.pad) || 9.5);
      name.place = (look, size) => {
        const y = 17.1 + size * 0.35 - (lamp ? (LAMP + GAP) / 2 : 0);
        setAttr(name, "y", y.toFixed(1)); if (bar) setAttr(bar, "y", (y + GAP).toFixed(1));
      };
      fitText(name, label, 10);
      node.append(svg);
      return { node, svg, press };
    };
    const side = left ? "gauche" : "droite";
    const head = half(left ? "GAUCHE" : "DROITE", () => { const a = heads.tap(k.head); return a && { button: sdkButton(a) }; }, true);
    const module = half("MODULE", () => ({ button: sdkButton(k.game_action) })), title = `Tête ${side} : modificateur suivant`;
    setAttr(module.node, "aria-label", title); setAttr(module.node, "title", title);
    box.append(head.node, module.node);
    return { svg: box, title: `Tête de récupération ${side}`, zones: [head, module], update(rc) {
      heads.board(rc.values["vehicle.class_name"]);
      const on = heads.lit(k.head), text = `Tête ${side} : ${on ? "active" : "coupée"}`;
      setAttr(head.svg, "data-state", on ? "on" : "off");
      setAttr(head.node, "aria-pressed", on); setAttr(head.node, "aria-label", text); setAttr(head.node, "title", text);
    } };
  },

  // Écran des boucliers (PILOTE, Tablette), comme celui du jeu : le vaisseau vu de dessus, un arc par face qui se vide de ses bouts vers son
  // milieu, « + » pour renforcer une face (« raise » : avant, arrière, gauche, droite) et ↻ pour tout remettre à égalité (« reset »). Sans
  // modèle 3D, un chasseur vu de dessus ; hors d'un vaisseau, le même en hologramme, seul (chasseur.js).
  "shield-screen"(k) {
    const box = el("div", "dk-shields"), stage = el("div", "dk-shields-stage"), svg = keyFrame("dk-shields-svg"), W = 466, H = 359;
    const holo = makeHologram(switchMaker), ship = makeShipTop((ready) => { model = ready; showShip(); });
    let model = false, aboard = false;
    function showShip() { holo.show(!aboard ? "hors" : model ? "" : "plan"); }
    setAttr(svg, "viewBox", `0 0 ${W} ${H}`);
    const text = (parent, x, y, size, cls) => { const t = svText(parent, x, y, size, cls); t.wide = true; return t; };
    const key = (x, y, size, title, name) => {
      const node = el("button", "dk-shields-key"), icon = sv("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }, node);
      for (const [p, v, of] of [["left", x, W], ["top", y, H], ["width", size, W], ["height", size, H]]) node.style.setProperty(p, ((100 * v) / of).toFixed(3) + "%");
      node.title = title; setAttr(node, "aria-label", title);
      return { node, icon, press: () => ({ button: name }) };
    };
    // Nom, arc, milieu du nom et de la valeur, coin du « + ».
    const FACE = [["AVANT", "M96,34 Q233,-2 370,34", 200, 66, 251, 38, "avant"], ["ARRIÈRE", "M96,325 Q233,361 370,325", 200, 293, 251, 265, "arrière"],
      ["GAUCHE", "M32,75.5 Q-6,179.5 32,283.5", 64, 201, 36, 113, "gauche"], ["DROITE", "M434,75.5 Q472,179.5 434,283.5", 402, 201, 374, 113, "droit"]];
    const faces = FACE.map(([label, d, x, y, kx, ky, word], i) => {
      const g = sv("g", { class: "dk-shields-face" }, svg);
      for (const cls of ["edge", "bed"]) sv("path", { d, class: "dk-shields-" + cls }, g);
      const arc = sv("path", { d, pathLength: 100, class: "dk-shields-fill" }, g), note = sv("g", { class: "dk-shields-note" }, g);
      fitText(text(note, x, y - 8, 14, "dk-shields-name"), label, 14, 88);
      const val = text(note, x, y + 18.5, 25, "dk-shields-value"), plus = key(kx, ky, 56, `Bouclier ${word} : renforcer`, (k.raise || [])[i]);
      sv("path", { d: "M12 4V20M4 12H20" }, plus.icon);
      return { g, arc, val, plus, word };
    });
    const total = sv("g", { class: "dk-shields-total" }, svg), value = text(total, 8, 45, 27, "dk-shields-value"), name = text(total, 8, 19, 13, "dk-shields-name");
    for (const t of [name, value]) setAttr(t, "text-anchor", "start");
    fitText(name, "TOTAL", 13, 60);
    const reset = key(410, 8, 48, "Boucliers : tout remettre à égalité", k.reset);
    reset.node.style.setProperty("left", "auto"); reset.node.style.setProperty("right", "1.5%"); // garde son coin quand elle fait 44 px sur un petit écran
    sv("path", { d: "M18.6 8.2A8 8 0 1 0 20 12M19.4 3.4V8.6H14.2" }, reset.icon);
    const off = text(svg, 26, 24, 15, "dk-shields-off");
    setAttr(off, "text-anchor", "start");
    fitText(off, "HORS VAISSEAU", 15, 200);
    const zones = [...faces.map((f) => f.plus), reset];
    stage.append(ship.node, holo.node, svg, ...zones.map((z) => z.node));
    box.append(stage);
    return { svg: box, title: "Boucliers", zones, update(rc) {
      const now = DeckCore.shieldFaces(rc.values["vehicle.shields.faces"]), all = rc.values["vehicle.shields.level"];
      setAttr(box, "data-faces", now.count);
      aboard = !!(rc.values["vehicle.class_name"] || rc.values["vehicle.name"] || now.count);
      setAttr(box, "data-aboard", aboard ? "1" : "0"); // à pied : l'hologramme et son titre, seuls (style.css)
      DeckCore.FACES.forEach((id, i) => {
        const f = faces[i], a = DeckCore.shieldArc(now[id]);
        setAttr(f.arc, "stroke-dasharray", a.dash); setAttr(f.arc, "stroke-dashoffset", a.offset);
        setAttr(f.g, "data-level", a.level);
        fitText(f.val, DeckCore.shieldText(now[id], now.count), 25, 88);
        setAttr(f.plus.node, "aria-label", `Bouclier ${f.word} : ${DeckCore.shieldText(now[id], now.count)}, renforcer`);
      });
      const level = typeof all === "number" ? Math.max(0, Math.min(1, all)) : now.count === 1 ? now.front : null;
      fitText(value, DeckCore.shieldText(level, 1), 27, 78); // le total reste en pourcentage
      setAttr(total, "data-level", DeckCore.shieldArc(level).level);
      ship.update(rc.values["vehicle.class_name"], rc.values["vehicle.name"]);
      showShip();
    } };
  },

  // Des actions dans un même cadre (TOURELLE 1 à 3), une touche chacune, dessinée comme celles du bloc MODE OP.
  "action-row"(k, ctx) {
    const box = el("div", "dk-actions");
    box.style.setProperty("--n", k.actions.length);
    const zones = k.actions.map((a) => { // une action du jeu, ou une touche « trigger » (EXIT : son bouton et son appui long)
      const r = KEY_KINDS["mode-key"]({ kind: "trigger", ...(typeof a === "string" ? { game_action: a } : a) }, ctx), node = el("button", "dk-key cap");
      node.append(r.svg);
      node.title = r.title; setAttr(node, "aria-label", r.title);
      return { node, press: r.press, long: r.long };
    });
    box.append(...zones.map((z) => z.node));
    return { svg: box, title: zones.map((z) => z.node.title).join(", "), zones, update() {} };
  },

  // Rangée : des interrupteurs à bascule dans un même cadre, une zone chacun ; l'interrupteur en haut, le nom dessous.
  // Une zone est une bascule du catalogue, ou une action dont l'état se lit ailleurs (DeckCore.ACTION_STATE : RAVITAIL, HUD AVANCÉ).
  "switch-row"(k) {
    const box = el("div", "dk-switches"), names = [];
    box.style.setProperty("--n", k.fields.length);
    const zones = k.fields.map((id) => {
      const own = DeckCore.ACTION_STATE[id], f = own ? { label: actionLabel(id), toggle: id } : fieldOf(id) || {}, node = el("button", "dk-switch"), svg = keyFrame(""), label = f.label || id;
      const glyph = own ? DeckCore.actionGlyph(deck.data.actions, id) : DeckCore.toggleGlyph(f, deck.data.actions);
      const set = basculeKey(svg, label, glyph);
      let state = "unknown";
      node.append(svg);
      names.push(f.long || label);
      return { node, press: () => togglePress(f, state), update(rc) {
        const s = state = own ? own.state(rc) : DeckCore.toggleState(f, DeckCore.read(f, rc)), title = `${f.long || label} : ${{ on: "ON", off: "OFF", deploying: "passe sur ON", retracting: "passe sur OFF" }[s] || "état inconnu"}`;
        set(s, switchWord(f, s));
        setAttr(node, "aria-label", title); setAttr(node, "title", title); setAttr(node, "aria-pressed", s === "on");
      } };
    });
    box.append(...zones.map((z) => z.node));
    return { svg: box, title: names.join(", "), zones, update(rc) { for (const z of zones) z.update(rc); } };
  },

  "quantum-drive"() {
    const svg = keyFrame("dk-qd");
    keyLabel(svg, "QUANTIQUE");
    const val = svText(svg, 36, 44, 25, "dk-value");
    val.quote = true; // entre chevrons (Drake)
    const level = svLevel(svg, 1, { y: 50, h: 7 });
    const sub = svText(svg, 36, 67, 10, "dk-sub");
    const eta = fieldOf("qt_eta") || {};
    return {
      svg, title: "Moteur quantique",
      press: () => ({ button: sdkButton("v_toggle_qdrive_engagement") }),
      update(rc) {
        const s = rc.values["vehicle.quantum_travel.state"];
        const q = DeckCore.quantum(s, rc.present.has("vehicle"));
        fitText(val, q.text, 25, 66);
        svg.dataset.state = q.state; // la couleur suit l'état, pas le texte affiché
        // Préparation du saut : la barre se remplit, puis reste pleine en route.
        const spool = Math.min(1, Number(rc.values["vehicle.quantum_travel.spool_ratio"] || 0));
        level(s === "ALIGNING" ? spool : s === "TRAVELING" ? 1 : null, s === "ALIGNING" ? LEVEL_COLOR.warning : "var(--ok)");
        const dest = rc.values["vehicle.quantum_travel.destination.display_name"];
        const left = DeckCore.read(eta, rc);
        fitText(sub, s === "TRAVELING" && left && left.v ? DeckCore.format(eta, left, "key") : dest || "", 10, 66);
      },
    };
  },

  pilot() {
    const svg = keyFrame("dk-pilot");
    keyLabel(svg, "CRIMESTAT");
    // Sceau CrimeStat du jeu (StarDeck keys/pilot.rs), le niveau dans son disque.
    svIcon(svg, DeckCore.iconHref(DeckCore.CRIME_SEAL), 18, 17, 36, "dk-seal");
    const lvl = svText(svg, 36, 41, 16, "dk-seal-level");
    const name = svText(svg, 36, 65, 11, "dk-sub");
    return {
      svg, title: "Pilote",
      update(rc) {
        const cs = Number(rc.values["actor.state.crime_stat"] || 0);
        setText(lvl, cs > 0 ? String(cs) : "");
        svg.dataset.level = cs >= 3 ? "danger" : cs >= 1 ? "warning" : "";
        fitText(name, rc.values["actor.state.player_name"] || "---", 11, 66);
      },
    };
  },

  mission() {
    const svg = keyFrame("dk-mission");
    keyLabel(svg, "MISSION");
    const val = svText(svg, 36, 46, 28, "dk-value");
    const sub = svText(svg, 36, 63, 10, "dk-sub");
    return {
      svg, title: "Contrat suivi",
      update(rc) {
        const p = "actor.state.tracked_contract.details.";
        const title = rc.values[p + "title"];
        if (!title) { fitText(val, "---", 28, 66); fitText(sub, "AUCUN", 10, 66); return; }
        const done = Number(rc.values[p + "objectives_completed"] || 0), total = Number(rc.values[p + "objectives_total"] || 0);
        fitText(val, total ? `${done}/${total}` : String(done), 28, 66);
        const end = Number(rc.values[p + "ends_at_unix_ms"] || 0);
        fitText(sub, end ? DeckCore.duration((end - Date.now()) / 1000) : title, 10, 66);
      },
    };
  },

  navigation() {
    const svg = keyFrame("dk-nav");
    keyLabel(svg, "LIEU");
    const val = svText(svg, 36, 42, 20, "dk-value");
    const sub = svText(svg, 36, 60, 11, "dk-sub");
    return {
      svg, title: "Position",
      update(rc) {
        const loc = DeckCore.extract("LocationLocal", rc), sys = DeckCore.extract("LocationSystem", rc);
        fitText(val, loc ? loc.v : "---", 20, 66);
        fitText(sub, sys && loc && sys.v !== loc.v ? sys.v : "", 11, 66);
      },
    };
  },
};
KEY_KINDS.game = KEY_KINDS.status;

// Champs lus par une touche, pour l'abonnement.
function keyNeeds(k) {
  const f = (id) => DeckCore.needs(fieldOf(id));
  switch (k.kind) {
    case "gauge": case "state-toggle": return k.hold ? [...f(k.field), ...f(k.hold)] : f(k.field);
    case "gauge-pair": case "gauge-list": case "vitals-strip": return (k.gauges || []).flatMap((g) => f(g.field));
    case "annunciator": return f(k.field);
    case "annunciators": return (k.fields || []).flatMap(f);
    case "flight-core": return [...f(k.field), ...f(k.hold), ...(k.gauges || []).flatMap((g) => f(g.field)), "vehicle.flight.instruments.boost"];
    case "boost": return ["vehicle.flight.instruments.boost"];
    case "flight-instrument": return ["vehicle.flight.instruments"];
    case "master-mode": return ["vehicle.master_mode"];
    case "operator-mode": case "mode-tabs": return ["actor.state.operator_mode"]; // les touches du bloc annoncent les leurs
    case "power-circuit": return [...[k.field, ...(k.fields || [])].flatMap(f), ...(k.levels ? ["vehicle.class_name"] : [])];
    case "switch-row": return k.fields.flatMap((id) => (DeckCore.ACTION_STATE[id] || {}).needs || f(id));
    case "weapon-rack": return ["weapons", "vehicle.power"];
    case "countermeasures": return ["weapons.countermeasures"];
    case "salvage-head": return ["vehicle.class_name"];
    case "trigger": return k.left ? ["weapons.countermeasures"] : [];
    case "shield-screen": return ["vehicle.shields", "vehicle.class_name", "vehicle.name"];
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
  return ["status", "game", "mission", "keepalive"].includes(k.kind) || (k.kind === "gauge" && !!k.settings && k.settings.visual === "graph");
}
