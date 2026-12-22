// DRCTouch : appuis en cours, sans DOM (testé sous Node : tests/appuis).
// Le PC attend le relâchement d'un bouton protégé (appui long) ou maintenu. Sans lui, un appui long
// interrompu irait à son terme, et un bouton maintenu refuserait l'appui suivant. Or un bouton retiré
// de la page pendant qu'un doigt le tient ne reçoit plus aucun événement : c'est la page qui termine
// alors l'appui (endAll).
"use strict";

(function (root) {
  // Boutons dont le PC attend le relâchement (docs/protocole.md, « release »).
  const needsRelease = (def) => !!def && (!!def.protect || def.mode === "hold");

  class Held {
    constructor() { this.ends = new Set(); }

    // Un appui commence ; onEnd le termine. Renvoie la fonction à appeler au relâchement, qui n'agit
    // qu'une fois : pointerup, pointercancel et lostpointercapture arrivent souvent ensemble.
    begin(onEnd) {
      const end = () => { if (this.ends.delete(end)) onEnd(); };
      this.ends.add(end);
      return end;
    }

    // Un doigt tient encore un bouton.
    any() { return this.ends.size > 0; }

    // Termine tous les appuis en cours : la page va changer.
    endAll() { for (const end of [...this.ends]) end(); }
  }

  const api = { needsRelease, Held };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PressCore = api;
})(typeof window !== "undefined" ? window : globalThis);
