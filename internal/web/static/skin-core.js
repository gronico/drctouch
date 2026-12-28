// DRCTouch : habillage de la page d'après le constructeur du vaisseau, sans DOM (testé sous Node :
// tests/habillage). skin.js le pose sur <html>, style.css (« 13. Habillages ») en fait des couleurs.
"use strict";

(function (root) {
  const { makerCode } = typeof module !== "undefined" && module.exports ? require("./deck-core.js") : root.DeckCore;
  const NAME = "vehicle.name", MAKER = "vehicle.manufacturer", CLASS = "vehicle.class_name";
  // Ajoutés à l'abonnement de chaque page : l'habillage vaut partout.
  const PATHS = [NAME, MAKER, CLASS];
  // Code du constructeur → data-skin. Un constructeur absent garde les couleurs de DRCTouch.
  const SKINS = { ANVL: "anvil", AEGS: "aegis", ARGO: "argo", CNOU: "consolidated", DRAK: "drake", KRIG: "kruger", MRAI: "mirai", ORIG: "origin", RSI: "rsi", BANU: "banu", GAMA: "gatac", CRUS: "crusader", MISC: "misc", ESPR: "esperia", GRIN: "greycat", XNAA: "aopoa", VNCL: "vanduul", TMBL: "tumbril" };
  // Thèmes du sélecteur (theme.js) : celui de DRCTouch, puis un par marque de la table, avec son code pour son logo.
  const BASE = "drctouch", AUTO = "auto";
  const NAMES = { ANVL: "Anvil", AEGS: "Aegis", ARGO: "Argo", CNOU: "Consolidated", DRAK: "Drake", KRIG: "Kruger", MRAI: "Mirai", ORIG: "Origin", RSI: "RSI", BANU: "Banu", GAMA: "Gatac", CRUS: "Crusader", MISC: "MISC", ESPR: "Esperia", GRIN: "Greycat", XNAA: "Aopoa", VNCL: "Vanduul", TMBL: "Tumbril" };
  const THEMES = [{ id: BASE, name: "DRCTouch", code: "" }, ...Object.entries(SKINS).map(([code, id]) => ({ id, name: NAMES[code] || code, code }))];
  const known = (id) => THEMES.some((t) => t.id === id);
  // Réglages gardés sur l'appareil : choix (« auto » ou un thème) et thème par défaut. Valeur inconnue : ceux d'origine.
  const settings = (choice, fallback) => ({ choice: known(choice) ? choice : AUTO, fallback: known(fallback) ? fallback : BASE });
  // À la connexion, réglage de l'appareil et réglage gardé sur le PC (null : aucun) : le plus récent vaut, le PC à égalité.
  // « send » : c'est celui de l'appareil, à enregistrer sur le PC (choix fait hors connexion, ou d'avant cette fonction).
  // at : date du choix ; own : l'appareil a un réglage, même sans date.
  function agree(mine, own, saved) {
    if (own && (!saved || mine.at > saved.at)) return { ...mine, send: true };
    return saved ? { ...settings(saved.choice, saved.fallback), at: saved.at, send: false } : { ...mine, send: false };
  }
  // Thème à montrer. auto : habillage du vaisseau (Skin.next), "" sans marque reconnue ; alors le thème par défaut.
  const shownTheme = ({ choice, fallback }, auto) => (choice !== AUTO ? choice : auto || fallback);
  // Constructeur inconnu un instant (changement de page, coupure brève) : l'habillage reste, sans clignoter.
  const HOLD_MS = 2000;

  // Code du constructeur ; à défaut, le début de la classe du jeu (« ANVL_Hornet_F7C »), puis le premier mot
  // du nom (« Anvil Carrack »). "" si inconnu.
  function maker(get) {
    return makerCode(get(NAME), get(MAKER)) || makerCode("", String(get(CLASS) || "").split("_")[0]) || makerCode("", get(NAME));
  }

  class Skin {
    constructor() { this.shown = ""; this.lost = null; }

    // Habillage à montrer, "" pour les couleurs de DRCTouch. Un autre constructeur : tout de suite.
    // Plus de vaisseau, à pied ou jeu coupé (live faux) : après HOLD_MS.
    next(get, live, now) {
      const code = live ? maker(get) : "";
      if (code) { this.lost = null; this.shown = SKINS[code] || ""; }
      else if (this.shown) {
        if (this.lost === null) this.lost = now;
        if (now - this.lost >= HOLD_MS) { this.lost = null; this.shown = ""; }
      }
      return this.shown;
    }
  }

  const api = { PATHS, SKINS, BASE, AUTO, THEMES, settings, agree, shownTheme, HOLD_MS, maker, Skin };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SkinCore = api;
})(typeof window !== "undefined" ? window : globalThis);
