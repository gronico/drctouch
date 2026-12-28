// DRCTouch : habillage de la page d'après le constructeur du vaisseau, sans DOM (testé sous Node :
// tests/habillage). skin.js le pose sur <html>, style.css (« 13. Habillages ») en fait des couleurs.
"use strict";

(function (root) {
  const { makerCode } = typeof module !== "undefined" && module.exports ? require("./deck-core.js") : root.DeckCore;
  const NAME = "vehicle.name", MAKER = "vehicle.manufacturer", CLASS = "vehicle.class_name";
  // Ajoutés à l'abonnement de chaque page : l'habillage vaut partout.
  const PATHS = [NAME, MAKER, CLASS];
  // Code du constructeur → data-skin. Un constructeur absent garde les couleurs de DRCTouch.
  const SKINS = { ANVL: "anvil", AEGS: "aegis", ARGO: "argo", CNOU: "consolidated", DRAK: "drake" };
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

  const api = { PATHS, SKINS, HOLD_MS, maker, Skin };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SkinCore = api;
})(typeof window !== "undefined" ? window : globalThis);
