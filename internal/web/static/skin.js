// DRCTouch : pose le thème sur <html data-skin>, lu par style.css. En Auto, l'habillage du constructeur du
// vaisseau (skin-core.js) ; sinon le thème choisi dans le bandeau du bas (theme.js).
"use strict";

const THEME_KEY = "drctouch.theme", THEME_DEFAULT_KEY = "drctouch.theme.defaut"; // lus aussi par theme-debut.js
const theme = { ...SkinCore.settings(localStorage.getItem(THEME_KEY), localStorage.getItem(THEME_DEFAULT_KEY)), auto: "", shown: "" };

const drawSkin = onChange((id) => {
  if (id !== SkinCore.BASE) document.documentElement.dataset.skin = id; else delete document.documentElement.dataset.skin;
});
function applyTheme() {
  theme.shown = SkinCore.shownTheme(theme, theme.auto);
  drawSkin(theme.shown);
}
applyTheme();
const skin = new SkinCore.Skin();
// Sans « needs » : revu à chaque dessin et deux fois par seconde, pour le retour au thème par défaut.
app.always.push({ update() { theme.auto = skin.next(get, !!app.link && app.link.state === "connected", Date.now()); applyTheme(); } });
