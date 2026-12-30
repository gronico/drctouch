// DRCTouch : boutons d'action, réponses du PC, confirmation et message bref.
"use strict";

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

// Automatismes du PC (Keep Alive, ping radar) : allumé ou non, et bascule. toggleMode renvoie le nouvel état demandé.
const modeOn = (name) => !!(app.modes[name] && app.modes[name].on);
function toggleMode(name) {
  const on = !modeOn(name);
  send({ t: "mode", name, on, id: ++app.reqId });
  return on;
}

// Frappes d'un glissé sur les niveaux d'énergie : un appui simple d'actions.json, sans dessin d'appui (le doigt tient déjà la boîte).
const pageClock = { set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id), now: () => performance.now() };
const keyQueue = new PressCore.KeyQueue((node, button) => {
  const def = (app.hello.buttons || {})[button];
  if (!def || def.protect || def.mode === "hold") { toast("Action indisponible : " + button); return 0; }
  const id = ++app.reqId;
  pending.set(id, node); pending.set(button, node);
  held.press(button, id, def, () => {})();
  return id;
}, pageClock);

const LONG_MS = 700; // appui long des boutons à automatisme

// Appui court : short(), au relâchement. Appui long, sans appui court : long est un automatisme du PC à allumer
// ou éteindre (ex. « autoping », ping radar toutes les 3 s), ou une fonction à appeler une fois. Doigt qui sort
// du bouton, ou geste interrompu : rien. slide, facultatif, { press(sens), steady } : glisser vers le haut (1) ou le bas
// (-1) appuie tant que le doigt reste (PressCore.Slide), même hors du bouton, et remplace les deux autres appuis ; long peut alors manquer.
// Ou bien { levels, can, segments, box } : un appui par segment parcouru dans la boîte box (PressCore.LevelSlide).
function bindLong(node, long, short, slide) {
  let end = null, from = null, slid = false; // end : appui en cours, la fonction qui le termine
  const area = (slide && slide.box) || node; // ce qui mesure le glissé
  const sliding = slide && (slide.levels ? new PressCore.LevelSlide(node, slide.levels, slide.can, slide.segments, keyQueue) : new PressCore.Slide(slide.press, pageClock, slide.steady));
  if (slide) node.classList.add("has-slide");
  if (long) node.classList.add("has-long");
  node.style.setProperty("--hold", LONG_MS + "ms");
  node.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    try { node.setPointerCapture(ev.pointerId); } catch (_) { /* pointeur synthétique */ }
    if (end) return;
    node.classList.add("pressed"); if (long) node.classList.add("holding");
    const box = slide && area.getBoundingClientRect();
    from = { y: ev.clientY, id: ev.pointerId, size: slide ? box.height : 1, lifted: false }; slid = false;
    if (slide && slide.levels) sliding.start(box, ev.clientY);
    const timer = long && setTimeout(() => {
      end();
      if (navigator.vibrate) navigator.vibrate([20, 60, 20]);
      if (typeof long === "function") long(); else toast(toggleMode(long) ? "Automatique : activé" : "Automatique : arrêté");
    }, LONG_MS);
    from.cancel = () => { clearTimeout(timer); node.classList.remove("holding"); };
    end = held.begin(() => {
      from.cancel(); end = null; node.classList.remove("pressed");
      if (slid) { sliding.stop(from.lifted); delete node.dataset.slide; delete node.dataset.level; }
    });
  });
  node.addEventListener("pointermove", (ev) => {
    if (!end) return;
    if (slide && ev.pointerId === from.id) {
      sliding.move((from.y - ev.clientY) / from.size, ev.clientY);
      if (!slid && sliding.level) { slid = true; from.cancel(); }
      if (slid) { node.dataset.slide = { 1: "up", "-1": "down" }[sliding.sense] || ""; node.dataset.level = sliding.level; }
    }
    if (slid) return;
    const r = node.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) end();
  });
  onPointerEnd(node, (ev) => {
    if (!end) return; // appui long déjà traité, doigt sorti, ou rien en cours
    from.lifted = ev.type === "pointerup";
    end();
    if (!from.lifted || slid) return;
    ev.preventDefault();
    short();
  });
}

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
  if (def.protect || def.danger) node.classList.add("protected"); // danger : même aspect, sans appui long
  if (def.protect) { node.style.setProperty("--hold", (def.hold_ms || 1500) + "ms"); }
  let end = null; // appui en cours : la fonction qui le termine
  if (w.long) {
    bindLong(node, w.long, () => startPress(node, w.button, def)());
  } else {
    node.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      try { node.setPointerCapture(ev.pointerId); } catch (_) { /* pointeur synthétique */ }
      if (!end) end = startPress(node, w.button, def, () => { end = null; });
    });
    onPointerEnd(node, () => { if (end) end(); });
  }
  node.addEventListener("contextmenu", (ev) => ev.preventDefault());

  const setting = WidgetsCore.setting(w.state_path);
  return { node, update() {
    if (w.long) {
      const on = modeOn(w.long);
      node.classList.toggle("auto", on);
      setAttr(node, "title", on ? "Automatique : appui long pour arrêter" : "Appui long : automatique");
    }
    if (!w.state_path) return;
    const on = WidgetsCore.buttonOn(get(w.state_path), w);
    node.classList.toggle("on", on);
    if (node.classList.contains("check")) setAttr(node, "aria-pressed", on);
    // Réglage { enabled, active } : enabled faux = système absent ou non pilotable.
    if (setting) {
      // Le jeu omet un réglage entièrement faux : on juge sur la présence
      // du groupe parent (ex. vehicle.flight.settings), donc d'un vaisseau.
      const na = app.state.hasUnder(setting.group) && get(setting.enabled) !== true;
      node.classList.toggle("na", na);
      setAttr(node, "title", na ? "Non disponible sur ce vaisseau" : "");
    }
  } };
}

const RESULT_TEXT = {
  OK: null, KEYS_SENT: null, HOLDING: null, RELEASED: null,
  RATE_LIMITED: ["Trop rapide", "warn"], MAP_INACTIVE: ["Pas disponible ici", "warn"], FILTERED: ["Refusé par le jeu", "bad"],
  UNKNOWN_ACTION: ["Action inconnue du jeu", "bad"], FAILED: ["Échec dans le jeu", "bad"], HOLD_NOT_ALLOWED: ["Appui long refusé", "bad"],
  DEBOUNCED: null, CANCELLED: ["Annulé : maintiens plus longtemps", "warn"],
  CONFIRM_EXPIRED: ["Confirmation expirée", "warn"], NOT_FOREGROUND: ["Star Citizen n'est pas au premier plan", "warn"],
  UNAVAILABLE: ["Action indisponible", "bad"], ERROR: ["Erreur", "bad"], UNKNOWN_BUTTON: ["Bouton inconnu", "bad"],
};

// Dernier geste d'un automatisme du PC : { text, bad }. Une touche envoyée ne dit pas si le jeu a réagi.
function modeResult(st) {
  if (!st.result) return { text: "", bad: false };
  if (st.result === "OK") return { text: "accepté par le jeu", bad: false };
  if (st.result === "KEYS_SENT") return { text: "touche envoyée", bad: false };
  return { text: (RESULT_TEXT[st.result] || [st.result])[0], bad: true };
}

function onResult(m) {
  const node = pending.get(m.id) || pending.get(m.button);
  if (m.id) pending.delete(m.id);
  const quiet = keyQueue.done(m.id, m.status); // un segment du glissé : le niveau bouge, pas de cadre vert à chaque frappe
  if (m.status === "CONFIRM_REQUIRED") return askConfirm(m);
  if (m.status === "HOLDING" || m.status === "DEBOUNCED") return;
  // Doigt levé en plein glissé : le dernier coup arrive pendant que le jeu joue encore le précédent. Rien à signaler.
  if (m.status === "RATE_LIMITED" && node && node.classList.contains("has-slide")) return;
  const ok = ["OK", "KEYS_SENT", "RELEASED"].includes(m.status);
  const info = ok ? null : RESULT_TEXT[m.status] || [m.status, "bad"];
  if (ok && typeof mfdPressed === "function") mfdPressed(m.button); // niveaux d'énergie estimés (mfd.js)
  const cls = ok ? "flash-ok" : "flash-" + info[1];
  if (node) {
    const via = node.querySelector(".via");
    if (via) via.textContent = m.via === "keys" ? "⌨" : "";
    if (!ok || !quiet) { node.classList.add(cls); setTimeout(() => node.classList.remove(cls), 400); }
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
