// DRCTouch : têtes de récupération actives, d'après les appuis (touches GAUCHE et DROITE du mode RÉCUP), sans DOM (testé sous Node : tests/recup).
"use strict";

(function (root) {
  // Le jeu ne dit pas quelles têtes sont actives, et n'a pas de commande pour en couper une : seulement « cette tête, seule » et « les
  // deux, en grattage ». On retient donc ce que laisse chaque action que le jeu a reçue. Ce que fait le joueur au clavier, à la manette ou
  // sur un autre appareil ne se voit pas ; GRATTAGE (les deux têtes) remet d'accord.
  const ALL = "v_salvage_focus_all_heads", FOCUS = { left: "v_salvage_focus_left", right: "v_salvage_focus_right" };
  const AFTER = {
    [ALL]: ["left", "right"], [FOCUS.left]: ["left"], [FOCUS.right]: ["right"],
    v_salvage_focus_fracture: [], v_salvage_focus_disintegrate: [],
  };
  // Les mêmes actions, par les boutons d'actions.json.
  const BUTTONS = { salv_all: ALL, salv_left: FOCUS.left, salv_right: FOCUS.right, salv_fracture: "v_salvage_focus_fracture", salv_disint: "v_salvage_focus_disintegrate" };
  const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

  class Heads {
    constructor() { this.on = AFTER[ALL]; this.ship = undefined; }

    lit(head) { return this.on.includes(head); }

    // L'action qu'envoie la touche d'une tête (left ou right) ; null : rien, cette tête est déjà la seule.
    tap(head) {
      const other = head === "left" ? "right" : "left";
      if (this.lit(head)) return this.lit(other) ? FOCUS[other] : null; // couper une tête, c'est garder l'autre seule
      return this.lit(other) ? ALL : FOCUS[head];
    }

    // Un appui que le jeu a reçu (« sdk:<action> » ou bouton d'actions.json). Rend vrai si les têtes ont changé.
    press(button) {
      const name = String(button), now = own(AFTER, own(BUTTONS, name) || name.replace(/^sdk:/, ""));
      if (!now || now === this.on) return false;
      this.on = now;
      return true;
    }

    // Vaisseau du moment. Absent : on ne sait pas encore, rien n'est oublié. Un autre : ses deux têtes.
    board(ship) {
      if (!ship || ship === this.ship) return;
      if (this.ship) this.on = AFTER[ALL];
      this.ship = ship;
    }
  }

  const api = { Heads };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.HeadsCore = api;
})(typeof window !== "undefined" ? window : globalThis);
