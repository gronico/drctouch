// DRCTouch : taille des onglets, sans DOM (testé sous Node : tests/onglets).
// Dans la barre du bas, les onglets (pages du Deck, Diagnostic et
// Son) se partagent la largeur : ils rétrécissent avec leur icône et leur nom,
// puis passent sur une deuxième ligne si l'écran le permet, pour rester faciles
// à toucher. Dans le rail de gauche, ils se partagent la hauteur ; quand elle
// manque, les pages de l'application se rangent deux par deux. En dernier
// recours, la liste défile du doigt.
"use strict";

(function (root) {
  const MIN_W = 28, MAX_W = 140, COMPACT_W = 46;
  // Plus petite cible confortable pour un doigt, en px.
  const TOUCH = 44;
  const MAX_H = 140; // six onglets remplissent le rail, d'un iPad (820 px de haut) à un écran de 1080 px

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // Part de chacun quand count éléments se partagent avail px, gap entre deux.
  const share = (avail, count, gap) => Math.max(0, (Number(avail) || 0) - (gap || 0) * (count - 1)) / count;

  // Barre. avail : largeur disponible (px), n : nombre d'onglets, gap : espace entre deux,
  // maxLines : lignes permises (1 par défaut). Rend la largeur d'un onglet, la taille de son icône et
  // de son nom, le nombre de lignes, et s'il faut cacher les noms (compact) ou faire défiler (scroll).
  function fit(avail, n, gap, maxLines) {
    const count = Math.max(1, n | 0);
    let lines = 1, per = count;
    while (lines < (maxLines || 1) && share(avail, per, gap) < TOUCH) per = Math.ceil(count / ++lines);
    const room = share(avail, per, gap);
    const w = clamp(Math.floor(room), MIN_W, MAX_W);
    const compact = w < COMPACT_W;
    return {
      w, lines, compact,
      icon: Math.round(compact ? clamp(w * 0.62, 14, 22) : clamp(w * 0.34, 16, 24)),
      font: Math.round(clamp(w * 0.16, 8, 11) * 2) / 2,
      scroll: room < MIN_W,
    };
  }

  // Rail. avail : hauteur disponible (px), pairs : nombre d'onglets, en fin de liste, qui peuvent se
  // ranger deux par deux (icône seule) quand la hauteur manque.
  function column(avail, n, gap, pairs) {
    const count = Math.max(1, n | 0);
    const paired = pairs > 1 && share(avail, count, gap) < TOUCH;
    const rows = paired ? count - pairs + Math.ceil(pairs / 2) : count;
    const room = share(avail, rows, gap);
    const h = clamp(Math.floor(room), TOUCH, MAX_H);
    return {
      h, paired,
      icon: Math.round(clamp(h * 0.42, 18, 30)),
      font: Math.round(clamp(h * 0.23, 10, 12) * 2) / 2,
      scroll: room < TOUCH,
    };
  }

  const api = { MIN_W, MAX_W, COMPACT_W, TOUCH, MAX_H, fit, column };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TabsCore = api;
})(typeof window !== "undefined" ? window : globalThis);
