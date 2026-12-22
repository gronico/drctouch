// DRCTouch : appuis en cours, sans DOM (testé sous Node : tests/appuis).
// Le PC attend le relâchement (« release ») d'un bouton protégé ou maintenu. S'il n'arrive jamais, un
// appui long interrompu (éjection) va à son terme, et un bouton maintenu refuse l'appui suivant. Or un
// bouton retiré de la page pendant qu'un doigt le tient ne reçoit plus aucun événement : tous les
// appuis passent donc par ici, et la page termine elle-même ceux qui sont en cours (endAll).
"use strict";

(function (root) {
  // Boutons dont le PC attend le relâchement (docs/protocole.md).
  const needsRelease = (def) => !!def && (!!def.protect || def.mode === "hold");

  class Held {
    // send(message) renvoie faux si la liaison est coupée : le message n'est pas parti.
    constructor(send) {
      this.send = send;
      this.ends = new Set();
      this.late = new Set(); // relâchements qui n'ont pas pu partir
    }

    // Un geste commence ; onEnd le termine. Renvoie la fonction à appeler au relâchement, qui n'agit
    // qu'une fois : pointerup, pointercancel et lostpointercapture arrivent souvent ensemble.
    begin(onEnd) {
      const end = () => { if (this.ends.delete(end)) onEnd(); };
      this.ends.add(end);
      return end;
    }

    // Appui sur un bouton du PC : envoie « press », puis « release » à la fin si le PC l'attend.
    press(button, id, def, onEnd) {
      const sent = this.send({ t: "press", button, id });
      if (sent) this.late.delete(button); // le relâchement de cet appui-ci suffira
      return this.begin(() => {
        onEnd();
        if (!sent || !needsRelease(def)) return;
        // Liaison coupée pendant l'appui : le PC annule de lui-même dès qu'il s'en aperçoit, mais cela
        // peut prendre plus longtemps que l'appui long. Le relâchement partira donc au retour de la
        // liaison. Seulement pour un bouton protégé, où il ne peut qu'annuler : pour un bouton
        // maintenu, il déclencherait l'action en retard.
        if (!this.send({ t: "release", button }) && def.protect) this.late.add(button);
      });
    }

    // Un doigt tient encore un bouton.
    any() { return this.ends.size > 0; }

    // Termine tous les appuis en cours : page changée ou masquée, liaison perdue.
    endAll() { for (const end of [...this.ends]) end(); }

    // La liaison est revenue : envoie les relâchements en retard.
    reconnected() { for (const button of [...this.late]) if (this.send({ t: "release", button })) this.late.delete(button); }
  }

  const api = { needsRelease, Held };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PressCore = api;
})(typeof window !== "undefined" ? window : globalThis);
