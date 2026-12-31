// DRCTouch : l'écran de l'appareil. Sens et taille, plein écran, écran toujours allumé.
"use strict";

// ---------- Sens et taille ----------

// L'appareil sait dans quel sens il est tenu et tourne lui-même la page : DRCTouch suit la taille qu'il donne.
const viewSize = () => ({ w: window.innerWidth, h: window.innerHeight });
// Un ancien bouton gardait ici un angle choisi à la main : oublié, pour qu'aucun appareil ne reste de travers.
localStorage.removeItem("drctouch.rotation");

// Disposition (LayoutCore) : rail à gauche ou barre en bas, téléphone ou tablette… La CSS lit ces
// attributs et ces classes de <html> ; après un changement on remet l'onglet actif en vue.
const portrait = window.matchMedia ? window.matchMedia("(orientation: portrait)") : null;
function screenChanged() {
  const v = viewSize(), d = LayoutCore.describe(v.w, v.h), html = document.documentElement;
  document.body.dataset.orientation = d.orient;
  for (const k of ["nav", "size", "orient"]) html.dataset[k] = d[k];
  for (const k of ["stacked", "narrow", "short", "tiny", "brand"]) html.classList.toggle(k, d[k]);
  fitTabs();
  revealTab();
}
window.addEventListener("resize", screenChanged);
if (portrait) {
  if (portrait.addEventListener) portrait.addEventListener("change", screenChanged);
  else if (portrait.addListener) portrait.addListener(screenChanged); // vieux Safari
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
  // gauche de l'écran : on lui laisse la place, en haut du rail ou de la
  // page. Le Deck refait alors ses touches : cette place change parfois
  // après l'événement resize.
  const html = document.documentElement, cross = on && isIOS();
  if (html.classList.contains("fs-ios") !== cross) {
    html.classList.toggle("fs-ios", cross);
    window.dispatchEvent(new Event("drctouch-layout"));
  }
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
screenChanged();
