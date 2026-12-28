// DRCTouch : premier thème, posé avant le premier dessin de la page pour ne pas voir passer un autre thème.
// skin.js reprend la main dès que la page est chargée, et corrige une valeur inconnue.
"use strict";

(function () {
  try {
    const choice = localStorage.getItem("drctouch.theme"), id = !choice || choice === "auto" ? localStorage.getItem("drctouch.theme.defaut") : choice;
    if (id && id !== "drctouch") document.documentElement.dataset.skin = id;
  } catch (e) { /* stockage refusé */ }
})();
