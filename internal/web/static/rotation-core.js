// DRCTouch : rotation de l'application par pas de 90°, sans DOM (testé sous
// Node : tests/rotation). Le bouton ⟳ de la barre fait tourner toute la page
// (0 → 90 → 180 → 270 → 0) ; l'angle est mémorisé par appareil. À 90° et 270°
// la largeur et la hauteur de la page sont échangées.
"use strict";

(function (root) {
  const ANGLES = [0, 90, 180, 270];

  // Angle connu (nombre ou texte du localStorage), sinon 0.
  function normalize(a) {
    const n = Number(a);
    return a !== null && a !== "" && ANGLES.includes(n) ? n : 0;
  }

  // Angle suivant, dans le sens des aiguilles d'une montre.
  function next(a) {
    return (normalize(a) + 90) % 360;
  }

  // Taille de la page une fois tournée, pour un écran de w × h.
  function size(a, w, h) {
    return normalize(a) % 180 ? { w: h, h: w } : { w, h };
  }

  // Classe CSS posée sur <html> (rot-90, rot-180, rot-270), vide à 0°.
  function className(a) {
    const n = normalize(a);
    return n ? "rot-" + n : "";
  }

  // Info-bulle du bouton.
  function title(a) {
    const n = normalize(a);
    return "Tourner l'application de 90° (actuellement " + n + "°)";
  }

  const api = { ANGLES, normalize, next, size, className, title };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RotationCore = api;
})(typeof window !== "undefined" ? window : globalThis);
