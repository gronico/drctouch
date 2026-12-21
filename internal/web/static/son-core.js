// DRCTouch : calculs de l'onglet Son, sans DOM (testés sous Node par
// tests/son/son-core.test.mjs). son.js s'en sert pour les curseurs.
"use strict";
(function (root) {
  // Volume (0 à 1, au centième) d'après la position du doigt sur un curseur.
  function valueFromX(x, left, width) {
    if (!(width > 0)) return 0;
    const v = (x - left) / width;
    return Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
  }

  // Pourcentage affiché : « 62 % ».
  function pct(v) {
    const n = Math.round(Math.min(1, Math.max(0, Number(v) || 0)) * 100);
    return n + " %";
  }

  // Couleur d'un vumètre selon le niveau (0 à 100) : orange au-dessus de 75,
  // rouge au-dessus de 92 (proche de la saturation).
  function meterLevel(n) {
    if (n > 92) return "bad";
    if (n > 75) return "warn";
    return "";
  }

  // Envoi limité pendant qu'on fait glisser un curseur : au plus une valeur
  // toutes les `ms` millisecondes, et toujours la dernière à la fin (end).
  // now et later sont remplaçables pour les tests.
  function Limiter(send, ms, now, later) {
    now = now || (() => Date.now());
    later = later || ((f, d) => setTimeout(f, d));
    let last = -Infinity, pending = null, timer = null;
    function fire() {
      timer = null;
      if (pending === null) return;
      const v = pending;
      pending = null;
      last = now();
      send(v);
    }
    return {
      push(v) {
        pending = v;
        const wait = last + ms - now();
        if (wait <= 0) fire();
        else if (!timer) timer = later(fire, wait);
      },
      end() { if (pending !== null) fire(); },
    };
  }

  // Pendant un glissé et un court instant après, le curseur garde la valeur
  // du doigt : les mises à jour du PC, en retard d'un aller-retour, ne le
  // font pas sauter en arrière.
  const HOLD_MS = 800;
  function shownValue(local, server, dragging, lastTouch, now) {
    if (dragging || (local !== undefined && now - lastTouch < HOLD_MS)) return local;
    return server;
  }

  const api = { valueFromX, pct, meterLevel, Limiter, shownValue, HOLD_MS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SonCore = api;
})(typeof window !== "undefined" ? window : globalThis);
