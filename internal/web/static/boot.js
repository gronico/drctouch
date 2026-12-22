// DRCTouch : démarrage de la page, dernier script chargé. La connexion part seulement quand tous
// les autres sont là : lancée plus tôt, la réponse du PC pouvait arriver avant deck.js, et la page
// s'ouvrait alors sur les anciens onglets, sans le Deck.
"use strict";

(async function boot() {
  const frag = new URLSearchParams(location.hash.slice(1));
  const secret = frag.get("pair");
  if (secret) {
    history.replaceState(null, "", location.pathname);
    try { await pair(secret, guessName()); } catch (e) { return showPairing(e.message); }
  }
  keepAwake();
  if (localStorage.getItem(TOKEN_KEY)) start(); else showPairing();
})();
