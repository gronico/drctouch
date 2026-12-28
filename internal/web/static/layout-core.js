// DRCTouch : disposition de la page, sans DOM (testé sous Node :
// tests/disposition). Tout part de la taille de la page, que l'appareil tourne
// lui-même. screen.js pose le résultat sur <html> (data-nav, data-size,
// data-orient…) et la CSS s'y réfère.
"use strict";

(function (root) {
  // Plus petit côté d'une tablette, en px (iPad mini : 744).
  const TABLET_MIN = 600;
  // Largeur du rail de gauche : deux boutons de 44 px côte à côte et leurs marges.
  const RAIL_W = 100;
  // Hauteur à partir de laquelle le rail a la place de montrer le blason.
  const BRAND_MIN_H = 860;

  // Disposition pour une page de w × h :
  //   nav     « rail » (à gauche, tablette ou PC en paysage) ou « bar » (en bas) ;
  //   stacked état du jeu sur sa propre ligne, au-dessus des onglets ;
  //   size    « phone » ou « tablet » ; orient « portrait » ou « paysage » ;
  //   narrow  page étroite (deux colonnes de cartes au plus) ;
  //   short   page basse (téléphone couché) ; brand : blason en haut du rail ;
  //   tiny    petit téléphone debout : bandeaux plus serrés, pour des touches de 44 px.
  function describe(w, h) {
    const portrait = h > w;
    const phone = Math.min(w, h) < TABLET_MIN;
    const nav = phone || portrait ? "bar" : "rail";
    return {
      nav,
      stacked: nav === "bar" && portrait,
      size: phone ? "phone" : "tablet",
      orient: portrait ? "portrait" : "paysage",
      narrow: w <= 520,
      short: h <= 520,
      tiny: portrait && w <= 520 && h <= 680,
      brand: nav === "rail" && h >= BRAND_MIN_H,
    };
  }

  // Téléphone ou non, pour choisir le modèle du Deck. Appareil tactile : d'après l'écran et non la
  // fenêtre, que le clavier, le zoom, les barres du navigateur ou la sortie du plein écran changent.
  // Sinon (PC) : d'après la page, view = { w, h }. Le petit côté est le même couché et debout.
  function isPhone(touch, screen, view) {
    const real = touch && screen ? Math.min(screen.width, screen.height) : 0;
    return (real > 0 ? real : Math.min(view.w, view.h)) < TABLET_MIN;
  }

  // Hauteur du bandeau du haut, filet compris (--band dans style.css).
  const band = (d) => (d.short || d.tiny ? 27 : d.narrow ? 39 : 57);

  // Hauteur du bandeau du bas, filet compris (--foot) ; petit téléphone debout : dans la ligne de l'état du jeu.
  const foot = (d) => (d.tiny ? 0 : d.short ? 20 : d.narrow ? 22 : 28);

  // Place laissée au contenu par les bandeaux et le rail ou la barre : les tests la comparent à style.css et
  // y font tenir le Deck.
  function room(w, h) {
    const d = describe(w, h);
    if (d.nav === "rail") return { w: w - RAIL_W, h: h - band(d) - foot(d) };
    return { w, h: h - band(d) - foot(d) - (d.stacked ? (d.size === "phone" ? 156 : 116) : 56) };
  }

  // Cartes d'une page, dans l'ordre de layout.json (types) : au moins CMDS_MIN boutons à la suite, avec
  // le titre qui les annonce, forment une zone de commandes (cmds) ; le reste est posé carte par carte.
  // Rend [{ from, to, cmds }], to exclu : toutes les cartes y sont, une fois chacune.
  const CMDS_MIN = 3;
  function zones(types) {
    const out = [];
    for (let i = 0; i < types.length;) {
      const first = types[i] === "heading" ? i + 1 : i;
      let end = first;
      while (types[end] === "button") end++;
      const cmds = end - first >= CMDS_MIN;
      out.push({ from: i, to: cmds ? end : i + 1, cmds });
      i = out[out.length - 1].to;
    }
    return out;
  }

  const api = { TABLET_MIN, RAIL_W, BRAND_MIN_H, CMDS_MIN, describe, isPhone, room, zones };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LayoutCore = api;
})(typeof window !== "undefined" ? window : globalThis);
