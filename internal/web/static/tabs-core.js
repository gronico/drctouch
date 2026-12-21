// DRCTouch : taille des onglets de la barre, sans DOM (testé sous Node :
// tests/onglets). Comme les touches du Deck, les onglets (pages du Deck,
// Vaisseau, Diagnostic, Debug, Son) se partagent la largeur disponible : ils
// rétrécissent avec leur icône et leur nom pour tenir sur la ligne, sans
// dépasser une taille confortable sur grand écran. Trop étroits pour leur nom
// (compact), ils ne gardent que leur icône, un peu plus grande. Sous la taille
// minimale, la barre défile du doigt.
"use strict";

(function (root) {
  const MIN_W = 28, MAX_W = 76, COMPACT_W = 46;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // avail : largeur de la barre des onglets (px), n : nombre d'onglets, gap : espace entre deux.
  // Rend la largeur d'un onglet, la taille de son icône et de son nom, et s'il faut
  // cacher les noms (compact) ou faire défiler la barre (scroll).
  function fit(avail, n, gap) {
    const count = Math.max(1, n | 0);
    const room = Math.max(0, (Number(avail) || 0) - (gap || 0) * (count - 1));
    const w = clamp(Math.floor(room / count), MIN_W, MAX_W);
    const compact = w < COMPACT_W;
    return {
      w,
      compact,
      icon: Math.round(compact ? clamp(w * 0.62, 14, 22) : clamp(w * 0.3, 14, 22)),
      font: Math.round(clamp(w * 0.13, 7, 10) * 2) / 2,
      scroll: room / count < MIN_W,
    };
  }

  const api = { MIN_W, MAX_W, COMPACT_W, fit };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TabsCore = api;
})(typeof window !== "undefined" ? window : globalThis);
