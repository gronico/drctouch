// DRCTouch : l'écran de l'appareil. Rotation par ⟲, plein écran, écran toujours allumé.
"use strict";

// ---------- Rotation ----------

// Taille de la page, une fois tournée par le bouton ⟲ (largeur et hauteur échangées à 90° et 270°).
function viewSize() {
  return RotationCore.size(app.rotation, window.innerWidth, window.innerHeight);
}
// Disposition (LayoutCore) : rail à gauche ou barre en bas, téléphone ou tablette… d'après la page
// tournée et non l'écran réel, que les règles @media sont seules à voir. La CSS lit ces attributs et
// ces classes de <html> ; après une rotation on remet l'onglet actif en vue.
const portrait = window.matchMedia ? window.matchMedia("(orientation: portrait)") : null;
function orientationChanged() {
  const v = viewSize(), d = LayoutCore.describe(v.w, v.h), html = document.documentElement;
  document.body.dataset.orientation = d.orient;
  for (const k of ["nav", "size", "orient"]) html.dataset[k] = d[k];
  for (const k of ["stacked", "narrow", "short", "tiny", "brand"]) html.classList.toggle(k, d[k]);
  html.dataset.cross = LayoutCore.cross(d.nav, app.rotation);
  fitTabs();
  revealTab();
}

// Bouton ⟲ (à la place de l'ancien numéro de version) : toute la page tourne de -90° à chaque appui.
// L'angle est gardé par appareil ; la CSS (classes rot-90, rot-180, rot-270 sur <html>) tourne <body>
// et lui donne la taille de l'écran, mesurée ici en pixels (--rot-w, --rot-h).
app.rotation = RotationCore.normalize(localStorage.getItem(ROTATION_KEY));
function measureScreen() {
  const html = document.documentElement;
  html.style.setProperty("--rot-w", window.innerWidth + "px");
  html.style.setProperty("--rot-h", window.innerHeight + "px");
}
function applyRotation() {
  const html = document.documentElement;
  measureScreen();
  for (const a of RotationCore.ANGLES) if (a) html.classList.remove(RotationCore.className(a));
  const c = RotationCore.className(app.rotation);
  if (c) html.classList.add(c);
  $("#rotate").title = RotationCore.title(app.rotation);
  orientationChanged();
  window.dispatchEvent(new Event("drctouch-rotation"));
}
$("#rotate").addEventListener("click", () => {
  app.rotation = RotationCore.next(app.rotation);
  localStorage.setItem(ROTATION_KEY, String(app.rotation));
  applyRotation();
});
// Écran redimensionné ou tourné : d'abord la taille de la page tournée (--rot-w, --rot-h),
// ensuite seulement l'orientation et la taille des onglets, qui la mesurent.
window.addEventListener("resize", screenChanged);
function screenChanged() { measureScreen(); orientationChanged(); }
if (portrait) {
  // Comme au redimensionnement : la taille de la page tournée d’abord (measureScreen).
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
  // gauche de l'écran : on lui laisse la place, sur le bord que donne
  // LayoutCore.cross (data-cross). Le Deck refait alors ses touches : cette
  // place change parfois après l'événement resize.
  const html = document.documentElement, cross = on && isIOS();
  if (html.classList.contains("fs-ios") !== cross) {
    html.classList.toggle("fs-ios", cross);
    window.dispatchEvent(new Event("drctouch-rotation"));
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
applyRotation();
