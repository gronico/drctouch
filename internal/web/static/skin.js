// DRCTouch : pose l'habillage du constructeur (skin-core.js) sur <html data-skin>, lu par style.css.
"use strict";

const drawSkin = onChange((name) => {
  if (name) document.documentElement.dataset.skin = name; else delete document.documentElement.dataset.skin;
});
const skin = new SkinCore.Skin();
// Sans « needs » : revu à chaque dessin et deux fois par seconde, pour le retour aux couleurs normales.
app.always.push({ update() { drawSkin(skin.next(get, !!app.link && app.link.state === "connected", Date.now())); } });
