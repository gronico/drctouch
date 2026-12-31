// DRCTouch : interrupteurs à bascule, un par marque de vaisseau, sans DOM (testé sous Node).
// Chaque état est une image de interrupteurs/ (cadre de 100 × 84), sur laquelle deck-keys.js pose l'icône et le mot.
"use strict";

(function (root) {
  // État : image, icône (centre x et y, taille, couleur), mot (centre x et y des capitales, taille, largeur la plus grande, couleur).
  // En mouvement, l'interrupteur est déjà dans la position demandée : toOn et toOff, voyant éteint (Dark) puis allumé (Lit).
  const MAKERS = {
    DRC: { weight: 600, states: {
      off: ["drc-off", 77, 29.5, 24, "#c8bdb4", 77, 53.5, 17, 29, "#c8bdb4"],
      on: ["drc-on", 77, 29.5, 24, "#2a0b02", 77, 53.5, 17, 29, "#2a0b02"],
      toOnDark: ["drc-vers-on-eteint", 77, 29.5, 24, "#c8bdb4", 77, 53.5, 17, 29, "#c8bdb4"],
      toOnLit: ["drc-on", 77, 29.5, 24, "#2a0b02", 77, 53.5, 17, 29, "#2a0b02"],
      toOffDark: ["drc-off", 77, 29.5, 24, "#c8bdb4", 77, 53.5, 17, 29, "#c8bdb4"],
      toOffLit: ["drc-vers-off-allume", 77, 29.5, 24, "#2a0b02", 77, 53.5, 17, 29, "#2a0b02"],
      none: ["drc-sans-donnee", 77, 29.5, 24, "#c8bdb4", 77, 53.5, 17, 29, "#c8bdb4"],
    } },
    ANVL: { weight: 600, states: {
      off: ["anvl-off", 77.5, 29, 24, "#a5ceca", 77.5, 55.5, 15.98, 29, "#a5ceca"],
      on: ["anvl-on", 77.5, 29, 24, "#071413", 77.5, 55.5, 15.98, 29, "#071413"],
      toOnDark: ["anvl-vers-on-eteint", 77.5, 29, 24, "#a5ceca", 77.5, 55.5, 15.98, 29, "#a5ceca"],
      toOnLit: ["anvl-on", 77.5, 29, 24, "#071413", 77.5, 55.5, 15.98, 29, "#071413"],
      toOffDark: ["anvl-off", 77.5, 29, 24, "#a5ceca", 77.5, 55.5, 15.98, 29, "#a5ceca"],
      toOffLit: ["anvl-vers-off-allume", 77.5, 29, 24, "#071413", 77.5, 55.5, 15.98, 29, "#071413"],
      none: ["anvl-sans-donnee", 77.5, 29, 24, "#a5ceca", 77.5, 55.5, 15.45, 29, "#a5ceca"],
    } },
    AEGS: { weight: 600, states: {
      off: ["aegs-off", 69.6, 40.8, 26, "#bc8e98", 31.5, 39.8, 15.3, 28, "#afafab"],
      on: ["aegs-on", 69.6, 40.8, 26, "#120508", 31.5, 39.8, 15.3, 28, "#ffabbf"],
      toOnDark: ["aegs-vers-on-eteint", 69.6, 40.8, 26, "#bc8e98", 31.5, 39.8, 15.3, 28, "#afafab"],
      toOnLit: ["aegs-on", 69.6, 40.8, 26, "#120508", 31.5, 39.8, 15.3, 28, "#ffabbf"],
      toOffDark: ["aegs-off", 69.6, 40.8, 26, "#bc8e98", 31.5, 39.8, 15.3, 28, "#afafab"],
      toOffLit: ["aegs-vers-off-allume", 69.6, 40.8, 26, "#120508", 31.5, 39.8, 15.3, 28, "#ffabbf"],
      none: ["aegs-sans-donnee", 69.6, 40.8, 26, "#bc8e98", 31.5, 39.8, 15.3, 28, "#afafab"],
    } },
    ARGO: { weight: 600, states: {
      off: ["argo-off", 69.6, 40.8, 26, "#bca18b", 31.5, 39.8, 16.8, 28, "#b3b3ae"],
      on: ["argo-on", 69.6, 40.8, 26, "#120a04", 31.5, 39.8, 16.8, 28, "#ffcea6"],
      toOnDark: ["argo-vers-on-eteint", 69.6, 40.8, 26, "#bca18b", 31.5, 39.8, 16.8, 28, "#b3b3ae"],
      toOnLit: ["argo-on", 69.6, 40.8, 26, "#120a04", 31.5, 39.8, 16.8, 28, "#ffcea6"],
      toOffDark: ["argo-off", 69.6, 40.8, 26, "#bca18b", 31.5, 39.8, 16.8, 28, "#b3b3ae"],
      toOffLit: ["argo-vers-off-allume", 69.6, 40.8, 26, "#120a04", 31.5, 39.8, 16.8, 28, "#ffcea6"],
      none: ["argo-sans-donnee", 69.6, 40.8, 26, "#bca18b", 31.5, 39.8, 16.8, 28, "#b3b3ae"],
    } },
    CNOU: { weight: 600, states: {
      off: ["cnou-off", 77.5, 29, 24, "#a3cece", 77.5, 55.5, 16.1, 29, "#a3cece"],
      on: ["cnou-on", 77.5, 29, 24, "#071414", 77.5, 55.5, 16.66, 29, "#071414"],
      toOnDark: ["cnou-vers-on-eteint", 77.5, 29, 24, "#a3cece", 77.5, 55.5, 16.66, 29, "#a3cece"],
      toOnLit: ["cnou-on", 77.5, 29, 24, "#071414", 77.5, 55.5, 16.66, 29, "#071414"],
      toOffDark: ["cnou-off", 77.5, 29, 24, "#a3cece", 77.5, 55.5, 16.1, 29, "#a3cece"],
      toOffLit: ["cnou-vers-off-allume", 77.5, 29, 24, "#071414", 77.5, 55.5, 16.1, 29, "#071414"],
      none: ["cnou-sans-donnee", 77.5, 29, 24, "#a3cece", 77.5, 55.5, 16.1, 29, "#a3cece"],
    } },
    DRAK: { weight: 400, states: {
      off: ["drak-off", 77.5, 29, 24, "#ceb89e", 77.5, 55.5, 18.02, 29, "#ceb89e"],
      on: ["drak-on", 77.5, 29, 24, "#140e05", 77.5, 55.5, 18.02, 29, "#140d05"],
      toOnDark: ["drak-vers-on-eteint", 77.5, 29, 24, "#ceb89e", 77.5, 55.5, 18.02, 29, "#ceb89e"],
      toOnLit: ["drak-on", 77.5, 29, 24, "#140e05", 77.5, 55.5, 18.02, 29, "#140d05"],
      toOffDark: ["drak-off", 77.5, 29, 24, "#ceb89e", 77.5, 55.5, 18.02, 29, "#ceb89e"],
      toOffLit: ["drak-vers-off-allume", 77.5, 29, 24, "#140e05", 77.5, 55.5, 18.02, 29, "#140d05"],
      none: ["drak-sans-donnee", 77.5, 29, 24, "#ceb89e", 77.5, 55.5, 10.66, 29, "#ceb89e"],
    } },
    KRIG: { weight: 400, states: {
      off: ["krig-off", 50, 29, 23, "#cdcdcb", 50, 48.5, 13.8, 38, "#cdcdcb"],
      on: ["krig-on", 50, 29, 23, "#fdfdf8", 50, 48.5, 13.8, 38, "#fdfdf8"],
      toOnDark: ["krig-off", 50, 29, 23, "#cdcdcb", 50, 48.5, 13.8, 38, "#cdcdcb"],
      toOnLit: ["krig-on", 50, 29, 23, "#fdfdf8", 50, 48.5, 13.8, 38, "#fdfdf8"],
      toOffDark: ["krig-off", 50, 29, 23, "#cdcdcb", 50, 48.5, 13.8, 38, "#cdcdcb"],
      toOffLit: ["krig-on", 50, 29, 23, "#fdfdf8", 50, 48.5, 13.8, 38, "#fdfdf8"],
      none: ["krig-sans-donnee", 50, 29, 23, "#cdcdcb", 50, 48.5, 13.8, 38, "#cdcdcb"],
    } },
    MRAI: { weight: 600, states: {
      off: ["mrai-off", 32.5, 40.5, 22, "#aacdce", 65.5, 41.2, 15.43, 29, "#aacdce"],
      on: ["mrai-on", 32.5, 40.5, 22, "#091414", 65.5, 41.2, 18.62, 29, "#091414"],
      toOnDark: ["mrai-off", 32.5, 40.5, 22, "#aacdce", 65.5, 41.2, 18.62, 29, "#aacdce"],
      toOnLit: ["mrai-on", 32.5, 40.5, 22, "#091414", 65.5, 41.2, 18.62, 29, "#091414"],
      toOffDark: ["mrai-off", 32.5, 40.5, 22, "#aacdce", 65.5, 41.2, 15.43, 29, "#aacdce"],
      toOffLit: ["mrai-on", 32.5, 40.5, 22, "#091414", 65.5, 41.2, 15.43, 29, "#091414"],
      none: ["mrai-sans-donnee", 32.5, 40.5, 22, "#aacdce", 65.5, 41.2, 16.36, 29, "#aacdce"],
    } },
    ORIG: { weight: 600, states: {
      off: ["orig-off", 35, 39.5, 19, "#121314", 70.5, 41.3, 13.79, 18, "#b2c8ce"],
      on: ["orig-on", 35, 39.5, 19, "#121314", 70.5, 41.3, 14.56, 18, "#0b1314"],
      toOnDark: ["orig-off", 35, 39.5, 19, "#121314", 70.5, 41.3, 14.56, 18, "#b2c8ce"],
      toOnLit: ["orig-on", 35, 39.5, 19, "#121314", 70.5, 41.3, 14.56, 18, "#0b1314"],
      toOffDark: ["orig-off", 35, 39.5, 19, "#121314", 70.5, 41.3, 13.79, 18, "#b2c8ce"],
      toOffLit: ["orig-on", 35, 39.5, 19, "#121314", 70.5, 41.3, 13.79, 18, "#0b1314"],
      none: ["orig-sans-donnee", 35, 39.5, 19, "#121314", 70.5, 41.3, 13.1, 18, "#b2c8ce"],
    } },
    RSI: { weight: 400, states: {
      off: ["rsi-off", 31.5, 40.5, 22, "#cebca2", 66, 41.2, 12.15, 27, "#cebca2"],
      on: ["rsi-on", 31.5, 40.5, 22, "#140f06", 66, 41.2, 16.2, 27, "#140f06"],
      toOnDark: ["rsi-off", 31.5, 40.5, 22, "#cebca2", 66, 41.2, 16.2, 27, "#cebca2"],
      toOnLit: ["rsi-on", 31.5, 40.5, 22, "#140f06", 66, 41.2, 16.2, 27, "#140f06"],
      toOffDark: ["rsi-off", 31.5, 40.5, 22, "#cebca2", 66, 41.2, 12.15, 27, "#cebca2"],
      toOffLit: ["rsi-on", 31.5, 40.5, 22, "#140f06", 66, 41.2, 12.15, 27, "#140f06"],
      none: ["rsi-sans-donnee", 31.5, 40.5, 22, "#cebca2", 66, 41.2, 14.58, 27, "#cebca2"],
    } },
    BANU: { weight: 600, states: {
      off: ["banu-off", 35, 40.3, 24, "#ceb2a0", 68.3, 42.3, 10.46, 18.5, "#ceb2a0"],
      on: ["banu-on", 35, 40.3, 24, "#140b06", 68.3, 42.3, 13, 18.5, "#ffc09a"],
      toOnDark: ["banu-off", 35, 40.3, 24, "#ceb2a0", 68.3, 42.3, 13, 18.5, "#ceb2a0"],
      toOnLit: ["banu-on", 35, 40.3, 24, "#140b06", 68.3, 42.3, 13, 18.5, "#ffc09a"],
      toOffDark: ["banu-off", 35, 40.3, 24, "#ceb2a0", 68.3, 42.3, 10.46, 18.5, "#ceb2a0"],
      toOffLit: ["banu-on", 35, 40.3, 24, "#140b06", 68.3, 42.3, 10.46, 18.5, "#ffc09a"],
      none: ["banu-sans-donnee", 35, 40.3, 24, "#ceb2a0", 68.3, 42.3, 12.03, 18.5, "#ceb2a0"],
    } },
    GAMA: { weight: 600, states: {
      off: ["gama-off", 50, 32.5, 21, "#c5b4ce", 50, 51.5, 12.76, 27, "#c5b4ce"],
      on: ["gama-on", 50, 32.5, 21, "#120c14", 50, 51.5, 12.76, 27, "#110c14"],
      toOnDark: ["gama-off", 50, 32.5, 21, "#c5b4ce", 50, 51.5, 12.76, 27, "#c5b4ce"],
      toOnLit: ["gama-on", 50, 32.5, 21, "#120c14", 50, 51.5, 12.76, 27, "#110c14"],
      toOffDark: ["gama-off", 50, 32.5, 21, "#c5b4ce", 50, 51.5, 12.76, 27, "#c5b4ce"],
      toOffLit: ["gama-on", 50, 32.5, 21, "#120c14", 50, 51.5, 12.76, 27, "#110c14"],
      none: ["gama-sans-donnee", 50, 32.5, 21, "#c5b4ce", 50, 51.5, 12.76, 27, "#c5b4ce"],
    } },
    CRUS: { weight: 600, states: {
      off: ["crus-off", 77.5, 29, 24, "#accace", 77.5, 55.5, 19.04, 29, "#accace"],
      on: ["crus-on", 77.5, 29, 24, "#0a1314", 77.5, 55.5, 19.04, 29, "#0a1314"],
      toOnDark: ["crus-vers-on-eteint", 77.5, 29, 24, "#accace", 77.5, 55.5, 19.04, 29, "#accace"],
      toOnLit: ["crus-on", 77.5, 29, 24, "#0a1314", 77.5, 55.5, 19.04, 29, "#0a1314"],
      toOffDark: ["crus-off", 77.5, 29, 24, "#accace", 77.5, 55.5, 19.04, 29, "#accace"],
      toOffLit: ["crus-vers-off-allume", 77.5, 29, 24, "#0a1314", 77.5, 55.5, 19.04, 29, "#0a1314"],
      none: ["crus-sans-donnee", 77.5, 29, 24, "#accace", 77.5, 55.5, 19.04, 29, "#accace"],
    } },
    MISC: { weight: 600, states: {
      off: ["misc-off", 30.5, 40.5, 23, "#cecca4", 65.5, 41.2, 22.4, 29, "#cecca4"],
      on: ["misc-on", 30.5, 40.5, 23, "#141407", 65.5, 41.2, 22.4, 29, "#141407"],
      toOnDark: ["misc-off", 30.5, 40.5, 23, "#cecca4", 65.5, 41.2, 22.4, 29, "#cecca4"],
      toOnLit: ["misc-on", 30.5, 40.5, 23, "#141407", 65.5, 41.2, 22.4, 29, "#141407"],
      toOffDark: ["misc-off", 30.5, 40.5, 23, "#cecca4", 65.5, 41.2, 22.4, 29, "#cecca4"],
      toOffLit: ["misc-on", 30.5, 40.5, 23, "#141407", 65.5, 41.2, 22.4, 29, "#141407"],
      none: ["misc-sans-donnee", 30.5, 40.5, 23, "#cecca4", 65.5, 41.2, 20.95, 29, "#cecca4"],
    } },
    ESPR: { weight: 700, states: {
      off: ["espr-off", 50, 33, 23, "#cea5a2", 50, 53, 16.8, 36, "#cea5a2"],
      on: ["espr-on", 50, 33, 23, "#140806", 50, 53, 16.8, 36, "#140706"],
      toOnDark: ["espr-off", 50, 33, 23, "#cea5a2", 50, 53, 16.8, 36, "#cea5a2"],
      toOnLit: ["espr-on", 50, 33, 23, "#140806", 50, 53, 16.8, 36, "#140706"],
      toOffDark: ["espr-off", 50, 33, 23, "#cea5a2", 50, 53, 16.8, 36, "#cea5a2"],
      toOffLit: ["espr-on", 50, 33, 23, "#140806", 50, 53, 16.8, 36, "#140706"],
      none: ["espr-sans-donnee", 50, 33, 23, "#cea5a2", 50, 53, 16.8, 36, "#cea5a2"],
    } },
    GRIN: { weight: 700, states: {
      off: ["grin-off", 29.5, 39.8, 21, "#140f05", 70.4, 41.6, 12.8, 33, "#bcb08f"],
      on: ["grin-on", 70.5, 39.8, 21, "#140f05", 30, 41.6, 12.8, 33, "#120e05"],
      toOnDark: ["grin-vers-on-eteint", 70.5, 39.8, 21, "#140f05", 30, 41.6, 12.8, 33, "#bcb08f"],
      toOnLit: ["grin-on", 70.5, 39.8, 21, "#140f05", 30, 41.6, 12.8, 33, "#120e05"],
      toOffDark: ["grin-off", 29.5, 39.8, 21, "#140f05", 70.4, 41.6, 12.8, 33, "#bcb08f"],
      toOffLit: ["grin-vers-off-allume", 29.5, 39.8, 21, "#140f05", 70.4, 41.6, 12.8, 33, "#120e05"],
      none: ["grin-sans-donnee", 50, 39.8, 21, "#d9d6bd", 80, 41.6, 6.86, 15, "#bcb08f"],
    } },
    TMBL: { weight: 400, states: {
      off: ["tmbl-off", 77.5, 29, 24, "#cec8ad", 77.5, 55.5, 15.43, 29, "#cec8ad"],
      on: ["tmbl-on", 77.5, 29, 24, "#14130a", 77.5, 55.5, 16.49, 29, "#14120a"],
      toOnDark: ["tmbl-vers-on-eteint", 77.5, 29, 24, "#cec8ad", 77.5, 55.5, 16.49, 29, "#cec8ad"],
      toOnLit: ["tmbl-on", 77.5, 29, 24, "#14130a", 77.5, 55.5, 16.49, 29, "#14120a"],
      toOffDark: ["tmbl-off", 77.5, 29, 24, "#cec8ad", 77.5, 55.5, 15.43, 29, "#cec8ad"],
      toOffLit: ["tmbl-vers-off-allume", 77.5, 29, 24, "#14130a", 77.5, 55.5, 15.43, 29, "#14120a"],
      none: ["tmbl-sans-donnee", 77.5, 29, 24, "#cec8ad", 77.5, 55.5, 14.49, 29, "#cec8ad"],
    } },
    XNAA: { weight: 700, states: {
      off: ["xnaa-off", 76.5, 33, 19, "#a5c7c4", 76.5, 53, 13.46, 25, "#a5c7c4"],
      on: ["xnaa-on", 76.5, 33, 19, "#a4efe8", 76.5, 53, 14, 25, "#a4efe8"],
      toOnDark: ["xnaa-off", 76.5, 33, 19, "#a5c7c4", 76.5, 53, 14, 25, "#a5c7c4"],
      toOnLit: ["xnaa-on", 76.5, 33, 19, "#a4efe8", 76.5, 53, 14, 25, "#a4efe8"],
      toOffDark: ["xnaa-off", 76.5, 33, 19, "#a5c7c4", 76.5, 53, 13.46, 25, "#a5c7c4"],
      toOffLit: ["xnaa-on", 76.5, 33, 19, "#a4efe8", 76.5, 53, 13.46, 25, "#a4efe8"],
      none: ["xnaa-sans-donnee", 76.5, 33, 19, "#a5c7c4", 76.5, 53, 11.67, 25, "#a5c7c4"],
    } },
    VNCL: { weight: 400, states: {
      off: ["vncl-off", 34.5, 72.3, 15, "#ceaa9f", 60.5, 72.9, 16.24, 30, "#ceaa9f"],
      on: ["vncl-on", 34.5, 72.3, 15, "#ffaf96", 60.5, 72.9, 16.24, 30, "#ffaf96"],
      toOnDark: ["vncl-off", 34.5, 72.3, 15, "#ceaa9f", 60.5, 72.9, 16.24, 30, "#ceaa9f"],
      toOnLit: ["vncl-on", 34.5, 72.3, 15, "#ffaf96", 60.5, 72.9, 16.24, 30, "#ffaf96"],
      toOffDark: ["vncl-off", 34.5, 72.3, 15, "#ceaa9f", 60.5, 72.9, 16.24, 30, "#ceaa9f"],
      toOffLit: ["vncl-on", 34.5, 72.3, 15, "#ffaf96", 60.5, 72.9, 16.24, 30, "#ffaf96"],
      none: ["vncl-sans-donnee", 34.5, 72.3, 15, "#ceaa9f", 60.5, 72.9, 16.24, 30, "#ceaa9f"],
    } },
  };

  // Images à superposer pour un état du jeu : une seule, ou deux en mouvement, la seconde clignote.
  const LAYERS = { on: ["on"], off: ["off"], deploying: ["toOnDark", "toOnLit"], retracting: ["toOffDark", "toOffLit"] };
  const file = (name) => "/interrupteurs/" + name + ".webp";
  function layers(maker, state) {
    const { weight, states } = MAKERS[maker] || MAKERS.DRC, names = LAYERS[state] || ["none"];
    return names.map((name) => {
      const [image, ix, iy, size, ink, x, y, height, width, color] = states[name], none = name === "none";
      return { image: file(image), lit: names.length > 1 && name.endsWith("Lit"),
        icon: { x: ix, y: iy, size, ink, opacity: none ? 0.42 : 1 }, word: { x, y, size: height, width, weight, ink: color, opacity: none ? 0.75 : 1 } };
    });
  }
  // Images d'une marque, à charger avant le premier appui.
  const images = (maker) => [...new Set(Object.values((MAKERS[maker] || MAKERS.DRC).states).map(([image]) => file(image)))];

  // Grandes touches de la même marque (themes.css) : au repos et enfoncée, puis les deux d'une action dangereuse.
  const caps = (maker) => ["repos", "appui", "danger-repos", "danger-appui"].map((name) => `/touches/${(MAKERS[maker] ? maker : "DRC").toLowerCase()}-${name}.webp`);

  const api = { MAKERS: Object.keys(MAKERS), layers, images, caps };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BasculeCore = api;
})(typeof self !== "undefined" ? self : this);
