// DRCTouch : pose le thème sur <html data-skin>, lu par style.css. En Auto, l'habillage du constructeur du
// vaisseau (skin-core.js) ; sinon le thème choisi dans le bandeau du bas (theme.js).
"use strict";

// Réglage gardé sur le PC avec l'appareil (devices.json) ; copie ici pour le premier dessin (theme-debut.js).
const THEME_KEY = "drctouch.theme", THEME_DEFAULT_KEY = "drctouch.theme.defaut", THEME_DATE_KEY = "drctouch.theme.date";
const theme = { ...SkinCore.settings(localStorage.getItem(THEME_KEY), localStorage.getItem(THEME_DEFAULT_KEY)), at: Number(localStorage.getItem(THEME_DATE_KEY)) || 0, auto: "", shown: "" };

const drawSkin = onChange((id) => {
  if (id !== SkinCore.BASE) document.documentElement.dataset.skin = id; else delete document.documentElement.dataset.skin;
  if (typeof deckSkinChanged === "function") deckSkinChanged(); // textes du Deck (deck-svg.js)
});
function applyTheme() {
  theme.shown = SkinCore.shownTheme(theme, theme.auto);
  drawSkin(theme.shown);
}
function keepTheme() {
  try {
    localStorage.setItem(THEME_KEY, theme.choice);
    localStorage.setItem(THEME_DEFAULT_KEY, theme.fallback);
    localStorage.setItem(THEME_DATE_KEY, String(theme.at));
  } catch (e) { /* stockage refusé : le PC garde le réglage */ }
}
const sendTheme = () => send({ t: "theme", theme: { choice: theme.choice, fallback: theme.fallback, at: theme.at } });
// Choix fait dans le panneau (theme.js). Liaison coupée : il partira à la reconnexion (themeOnHello).
function setTheme(change) {
  Object.assign(theme, change, { at: Math.max(Date.now(), theme.at + 1) });
  keepTheme(); sendTheme(); applyTheme();
}
function themeOnHello(saved) {
  const own = localStorage.getItem(THEME_KEY) !== null || localStorage.getItem(THEME_DEFAULT_KEY) !== null;
  const { send: mine, ...kept } = SkinCore.agree(theme, own, saved);
  Object.assign(theme, kept, { at: kept.at || (mine ? Date.now() : 0) });
  if (mine) sendTheme();
  if (mine || saved) keepTheme();
  applyTheme();
}
applyTheme();
const skin = new SkinCore.Skin();
// Sans « needs » : revu à chaque dessin et deux fois par seconde, pour le retour au thème par défaut.
app.always.push({ update() { theme.auto = skin.next(get, !!app.link && app.link.state === "connected", Date.now()); applyTheme(); } });
