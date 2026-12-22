// DRCTouch : « Afficher les appuis », un rond sous chaque doigt, pour filmer l'écran de la tablette.
// Éteint par défaut, réglage gardé par l'appareil ; l'interrupteur est dans la page Diagnostic (debug.js).
// Les ronds ne font que montrer : ils ne reçoivent aucun toucher et n'envoient rien au PC.
"use strict";

const FINGERS_KEY = "drctouch.fingers";
const FINGER_FADE_MS = 350; // le temps de s'effacer, comme la transition de .finger dans style.css
const fingers = { on: localStorage.getItem(FINGERS_KEY) === "1", dots: new Map() }; // identifiant du toucher → rond

// Un rond par doigt encore posé (ev.touches). Un doigt absent de la liste est levé, même si son
// relâchement s'est perdu : aucun rond ne reste collé à l'écran.
function followFingers(touches) {
  const down = new Set();
  for (const t of touches) {
    down.add(t.identifier);
    let dot = fingers.dots.get(t.identifier);
    if (!dot) {
      dot = el("div", "finger");
      dot.setAttribute("aria-hidden", "true");
      fingers.dots.set(t.identifier, dot);
      // Hors de <body>, que ⟲ fait tourner : les touchers sont donnés dans le sens de l'écran.
      document.documentElement.append(dot);
    }
    dot.style.setProperty("transform", `translate(${t.clientX}px, ${t.clientY}px)`);
  }
  for (const [id, dot] of fingers.dots) {
    if (down.has(id)) continue;
    fingers.dots.delete(id);
    dot.classList.add("up");
    setTimeout(() => dot.remove(), FINGER_FADE_MS);
  }
}

function setFingers(on) {
  fingers.on = on;
  localStorage.setItem(FINGERS_KEY, on ? "1" : "0");
  if (!on) followFingers([]);
}

// Un toucher prévient toujours l'élément touché au départ, même retiré de la page entre-temps (page
// changée sous le doigt) ; le document, lui, ne le verrait plus. La suite s'écoute donc sur l'élément.
// Événements touch et non pointer : le navigateur arrête les seconds dès que la page défile.
const onFinger = (ev) => { if (fingers.on) followFingers(ev.touches); };
document.addEventListener("touchstart", (ev) => {
  if (!fingers.on) return;
  followFingers(ev.touches);
  // Même fonction à chaque fois : un élément déjà écouté ne l'est pas deux fois.
  for (const type of ["touchmove", "touchend", "touchcancel"]) ev.target.addEventListener(type, onFinger, { passive: true });
}, { capture: true, passive: true });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") followFingers([]); });
