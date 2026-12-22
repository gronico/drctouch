// DRCTouch : « Afficher les appuis », un rond sous chaque doigt, pour filmer l'écran de la tablette.
// Éteint par défaut, réglage gardé par l'appareil ; l'interrupteur est dans la page Diagnostic (debug.js).
// Les ronds ne font que montrer : ils ne reçoivent aucun toucher et n'envoient rien au PC.
"use strict";

const FINGERS_KEY = "drctouch.fingers";
const FINGER_FADE_MS = 350; // le temps de s'effacer, comme la transition de .finger dans style.css
const fingers = {
  on: localStorage.getItem(FINGERS_KEY) === "1",
  fresh: new Map(), // identifiant du pointeur → rond d'un doigt que les événements touch n'ont pas encore donné
  dots: new Map(), // identifiant du toucher → rond
};

function newFinger(x, y) {
  const dot = el("div", "finger");
  dot.setAttribute("aria-hidden", "true");
  moveFinger(dot, x, y);
  // Hors de <body>, que ⟲ fait tourner : les touchers sont donnés dans le sens de l'écran.
  document.documentElement.append(dot);
  return dot;
}
function moveFinger(dot, x, y) {
  dot.at = { x, y };
  dot.style.setProperty("transform", `translate(${x}px, ${y}px)`);
}
function liftFinger(map, id) {
  const dot = map.get(id);
  if (!dot) return;
  map.delete(id);
  dot.classList.add("up");
  setTimeout(() => dot.remove(), FINGER_FADE_MS);
}
function liftAllFingers() {
  for (const map of [fingers.fresh, fingers.dots]) for (const id of [...map.keys()]) liftFinger(map, id);
}

// Un rond par doigt encore posé (ev.touches). Un doigt absent de la liste est levé, même si son
// relâchement s'est perdu : aucun rond ne reste collé à l'écran.
function followFingers(touches) {
  const down = new Set();
  for (const t of touches) {
    down.add(t.identifier);
    const dot = fingers.dots.get(t.identifier) || adoptFinger(t) || newFinger(t.clientX, t.clientY);
    fingers.dots.set(t.identifier, dot);
    moveFinger(dot, t.clientX, t.clientY);
  }
  for (const id of [...fingers.dots.keys()]) if (!down.has(id)) liftFinger(fingers.dots, id);
}
// Le rond déjà posé par pointerdown au même endroit, pour ne pas en montrer deux.
function adoptFinger(t) {
  for (const [id, dot] of fingers.fresh) {
    if (Math.hypot(dot.at.x - t.clientX, dot.at.y - t.clientY) > 10) continue;
    fingers.fresh.delete(id);
    return dot;
  }
  return null;
}

function setFingers(on) {
  fingers.on = on;
  localStorage.setItem(FINGERS_KEY, on ? "1" : "0");
  if (!on) liftAllFingers();
}

// Deux sortes d'événements, car aucune ne suffit :
//   - pointer : le premier à arriver. Une touche de page du Deck refait la page dès pointerdown : elle
//     n'est déjà plus là pour touchstart, que le document ne voit donc pas ;
//   - touch : le seul qui continue quand la page défile. Il s'écoute sur l'élément touché, encore
//     prévenu s'il est retiré de la page sous le doigt. Dès qu'il arrive, il reprend le rond.
const onFinger = (ev) => { if (fingers.on) followFingers(ev.touches); };
document.addEventListener("pointerdown", (ev) => {
  if (!fingers.on || ev.pointerType !== "touch") return;
  if (ev.isPrimary) for (const id of [...fingers.fresh.keys()]) liftFinger(fingers.fresh, id); // premier doigt : les autres sont levés
  fingers.fresh.set(ev.pointerId, newFinger(ev.clientX, ev.clientY));
  // Même fonction à chaque fois : un élément déjà écouté ne l'est pas deux fois.
  for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"]) ev.target.addEventListener(type, onFinger, { passive: true });
}, { capture: true, passive: true });
document.addEventListener("pointermove", (ev) => {
  const dot = fingers.fresh.get(ev.pointerId);
  if (dot) moveFinger(dot, ev.clientX, ev.clientY);
}, { capture: true, passive: true });
for (const type of ["pointerup", "pointercancel"]) {
  document.addEventListener(type, (ev) => liftFinger(fingers.fresh, ev.pointerId), { capture: true, passive: true });
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") liftAllFingers(); });
