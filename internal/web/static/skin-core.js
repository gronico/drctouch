// DRCTouch : habillage de la page d'après le constructeur du vaisseau, sans DOM (testé sous Node :
// tests/habillage). skin.js le pose sur <html>, style.css (« 13. Habillages ») en fait des couleurs.
"use strict";

(function (root) {
  const { makerCode } = typeof module !== "undefined" && module.exports ? require("./deck-core.js") : root.DeckCore;
  const NAME = "vehicle.name", MAKER = "vehicle.manufacturer", CLASS = "vehicle.class_name";
  // Ajoutés à l'abonnement de chaque page : l'habillage vaut partout.
  const PATHS = [NAME, MAKER, CLASS];
  // Code du constructeur → data-skin. Un constructeur absent : le thème par défaut.
  const SKINS = { ANVL: "anvil", AEGS: "aegis", ARGO: "argo", CNOU: "consolidated", DRAK: "drake", KRIG: "kruger", MRAI: "mirai", ORIG: "origin", RSI: "rsi", BANU: "banu", GAMA: "gatac", CRUS: "crusader", MISC: "misc", ESPR: "esperia", GRIN: "greycat", XNAA: "aopoa", VNCL: "vanduul", TMBL: "tumbril" };
  // Thèmes du sélecteur (theme.js) : DRC, celui de l'application (son identifiant reste « drctouch », gardé par les appareils), puis un par marque de la table, avec son code pour son logo.
  const BASE = "drctouch", AUTO = "auto";
  const NAMES = { ANVL: "Anvil", AEGS: "Aegis", ARGO: "Argo", CNOU: "Consolidated", DRAK: "Drake", KRIG: "Kruger", MRAI: "Mirai", ORIG: "Origin", RSI: "RSI", BANU: "Banu", GAMA: "Gatac", CRUS: "Crusader", MISC: "MISC", ESPR: "Esperia", GRIN: "Greycat", XNAA: "Aopoa", VNCL: "Vanduul", TMBL: "Tumbril" };
  // Textes du Deck dans chaque habillage (deck-svg.js) : police de polices.css, échelle des tailles, largeur moyenne d'un
  // caractère tant que la police n'est pas chargée, interlettrage ; tag et half : dessin d'un nom, seul ou par deux dans une
  // touche ; label : place d'un nom ; long : place de l'appui long (ATC) ; pad : marge des petites touches doubles (LEURRES et BRUIT, têtes de RÉCUP), si les bords de la touche sont en biais ou ronds ; plate : valeur toujours sur une plaque ; zeros : zéros de tête atténués ; quote : chevrons.
  const LOOKS = {
    drctouch: { font: "Barlow Semi Condensed", scale: 1, char: 0.54, ls: 0.02 },
    anvil: { font: "Quantico", scale: 0.94, char: 0.65, ls: 0.01, plate: true },
    aegis: { font: "Saira Semi Condensed", scale: 1.02, char: 0.58, ls: 0.01, tag: "tab", half: "bar", label: 58 },
    argo: { font: "Barlow Condensed", scale: 1.16, char: 0.46, ls: 0.02, tag: "line" },
    consolidated: { font: "Chakra Petch", scale: 0.98, char: 0.63, ls: 0.01, tag: "band" },
    drake: { font: "Share Tech Mono", scale: 1.06, char: 0.54, ls: 0.04, quote: true },
    kruger: { font: "Aldrich", scale: 0.92, char: 0.71, ls: 0.01, label: 60 },
    mirai: { font: "Bai Jamjuree", scale: 0.98, char: 0.65, ls: 0.01, label: 60, name: 57, long: 57, pad: 11.5 },
    origin: { font: "Barlow Condensed", scale: 1.17, char: 0.46, ls: 0.035 },
    rsi: { font: "Goldman", scale: 0.9, char: 0.75, ls: 0.01, tag: "box", half: "box", label: 54, zeros: true },
    banu: { font: "Tektur", scale: 1, char: 0.64, ls: 0.01, tag: "line", label: 58, name: 59, long: 59, pad: 12 },
    gatac: { font: "Montserrat", scale: 0.88, char: 0.73, ls: 0.01, label: 60, name: 52, long: 52, pad: 13 },
    crusader: { font: "Barlow Condensed", scale: 1.17, char: 0.46, ls: 0.03 },
    misc: { font: "Barlow Condensed", scale: 1.15, char: 0.46, ls: 0.02, half: "dot" },
    esperia: { font: "Rajdhani", scale: 1.12, char: 0.54, ls: 0.02 },
    greycat: { font: "Orbitron", scale: 0.8, char: 0.82, ls: 0.01, tag: "box", label: 58 },
    aopoa: { font: "Jura", scale: 1, char: 0.67, ls: 0.01, label: 52, name: 56, long: 54, pad: 13 },
    vanduul: { font: "Iceberg", scale: 1.12, char: 0.58, ls: 0.03, label: 46, name: 57, long: 56, pad: 11.5 },
    tumbril: { font: "Electrolize", scale: 0.97, char: 0.68, ls: 0.01 },
  };
  // Nom écrit sous le logo de PILOTE, sur une ou deux lignes ; Esperia l'a déjà dans son logo.
  const LOGO_NAMES = {
    drctouch: ["DRC", "DARK RED CREW"], anvil: ["ANVIL", "AEROSPACE"], aegis: ["AEGIS", "DYNAMICS"], argo: ["ARGO", "ASTRONAUTICS"], consolidated: ["CONSOLIDATED", "OUTLAND"], drake: ["DRAKE", "INTERPLANETARY"],
    kruger: ["KRUGER", "INTERGALACTIC"], mirai: ["MIRAI"], origin: ["ORIGIN", "JUMPWORKS"], rsi: ["ROBERTS SPACE", "INDUSTRIES"], banu: ["BANU"], gatac: ["GATAC", "MANUFACTURE"], crusader: ["CRUSADER", "INDUSTRIES"],
    misc: ["MISC", "MUSASHI INDUSTRIAL"], esperia: [], greycat: ["GREYCAT", "INDUSTRIAL"], tumbril: ["TUMBRIL", "LAND SYSTEMS"], aopoa: ["AOPOA"], vanduul: ["VANDUUL"],
  };
  // Chiffres affichés par les mesures à zéros de tête (champs de deck.json).
  const ZEROS = { boost_reserves: 3, speed: 4, heading: 3, alt: 5, radar_alt: 4 };
  const leadingZeros = (field, text) => (ZEROS[field] && /^\d+%?$/.test(text) ? "0".repeat(Math.max(0, ZEROS[field] - text.replace("%", "").length)) : "");
  const THEMES = [{ id: BASE, name: "DRC", code: "" }, ...Object.entries(SKINS).map(([code, id]) => ({ id, name: NAMES[code] || code, code }))];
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

    // Habillage à montrer, "" pour le thème par défaut. Un autre constructeur : tout de suite.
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

  const api = { PATHS, SKINS, LOOKS, LOGO_NAMES, leadingZeros, BASE, AUTO, THEMES, settings, agree, shownTheme, HOLD_MS, maker, Skin };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SkinCore = api;
})(typeof window !== "undefined" ? window : globalThis);
