// DRCTouch : boutons d'action, réponses du PC, confirmation et message bref.
"use strict";

const pending = new Map(); // id de requête → nœud du bouton
const held = new PressCore.Held(); // boutons tenus par un doigt (press-core.js)

// Envoie l'appui d'un bouton du PC et le dessine enfoncé. Renvoie la fonction qui le relâche.
function startPress(node, button, def) {
  node.classList.add("pressed");
  if (def.protect) { node.classList.add("holding"); node.style.setProperty("--hold", (def.hold_ms || 1500) + "ms"); }
  if (navigator.vibrate) navigator.vibrate(15);
  const id = ++app.reqId;
  pending.set(id, node);
  pending.set(button, node);
  send({ t: "press", button, id });
  return held.begin(() => {
    node.classList.remove("pressed", "holding");
    if (PressCore.needsRelease(def)) send({ t: "release", button });
  });
}
// Le doigt se lève, le système reprend le toucher ou la capture se perd : même fin.
function onPointerEnd(node, f) {
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) node.addEventListener(type, f);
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
  if (def.protect) node.classList.add("protected");
  if (app.hello.device.role !== "control") node.disabled = true;
  if (w.long) {
    // Appui court : le bouton normal. Appui long : allume ou éteint un
    // automatisme du PC (ex. ping radar toutes les 3 s).
    node.classList.add("has-long");
    node.style.setProperty("--hold", LONG_MS + "ms");
    let timer = null, fired = false;
    node.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      try { node.setPointerCapture(ev.pointerId); } catch (_) { /* pointeur synthétique */ }
      if (timer) return;
      fired = false;
      node.classList.add("pressed", "holding");
      timer = setTimeout(() => {
        timer = null; fired = true;
        if (!node.isConnected) return; // page changée sous le doigt
        node.classList.remove("pressed", "holding");
        if (navigator.vibrate) navigator.vibrate([20, 60, 20]);
        const on = !(app.modes[w.long] && app.modes[w.long].on);
        send({ t: "mode", name: w.long, on, id: ++app.reqId });
        toast(on ? "Automatique : activé" : "Automatique : arrêté");
      }, LONG_MS);
    });
    const up = (ev) => {
      node.classList.remove("pressed", "holding");
      if (!timer) return; // appui long déjà traité, ou rien en cours
      clearTimeout(timer); timer = null;
      if (fired || ev.type !== "pointerup") return;
      ev.preventDefault();
      startPress(node, w.button, def)();
    };
    onPointerEnd(node, up);
  } else {
    let end = null;
    node.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      try { node.setPointerCapture(ev.pointerId); } catch (_) { /* pointeur synthétique */ }
      if (!end) end = startPress(node, w.button, def);
    });
    onPointerEnd(node, () => { if (end) { end(); end = null; } });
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
