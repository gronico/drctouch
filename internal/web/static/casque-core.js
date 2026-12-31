// DRCTouch : casque porté ou non, déduit de l'oxygène, sans DOM (testé sous Node : tests/alertes). Le jeu ne le dit pas : si l'air
// n'est pas respirable et que l'oxygène du sang tient, le casque est là ; s'il chute, il manque. L'alerte et la touche CASQUE
// lisent le même état (alerts.js).
"use strict";

(function (root) {
  // À ajuster après essai en jeu. Oxygène : de 0 à 1.
  const DROP = 0.03; // sous son plus haut récent : le casque manque
  const WINDOW_MS = 30000; // « récent »
  const RISE = 0.01; // au-dessus de son plus bas : l'air revient
  const ASKED_MS = 5000; // après un appui : l'oxygène met du temps à remonter, et la même action met et enlève
  const TINY = 1e-6; // arrondis

  // state : "" (air respirable ou inconnu, mort, liaison coupée), "porte", "absent", "demande" (on vient de le demander).
  class Casque {
    constructor() { this.reset(); }
    reset() { Object.assign(this, { state: "", oxygen: null, tops: [], low: 0, until: 0 }); }

    // get(chemin) : valeur du jeu ; has(groupe) : groupe présent (le jeu omet les valeurs nulles ou fausses).
    update(get, has, now, live) {
      const thin = has("actor.environment") && get("actor.environment.breathable_atmosphere") !== true;
      const dead = has("actor.vitals.health") && !(get("actor.vitals.health.current") > 0);
      if (!live || !thin || dead || !has("actor.vitals.oxygen")) { this.reset(); return this.state; }
      const max = get("actor.vitals.oxygen.max"), v = this.oxygen = (get("actor.vitals.oxygen.current") || 0) / (max > 0 ? max : 1);
      if (!this.state || (this.state === "demande" && now >= this.until)) { this.state = "porte"; this.tops = []; }
      if (this.state === "absent") {
        this.low = Math.min(this.low, v);
        if (v - this.low < RISE - TINY) return this.state;
        this.state = "porte"; this.tops = [];
      }
      if (this.state === "porte") {
        // tops : le plus haut d'abord, puis ceux qui le remplaceront quand il sera trop vieux.
        while (this.tops.length && this.tops.at(-1).v <= v) this.tops.pop();
        this.tops.push({ v, now });
        while (now - this.tops[0].now > WINDOW_MS) this.tops.shift();
        if (this.tops[0].v - v >= DROP - TINY) { this.state = "absent"; this.low = v; }
      }
      return this.state;
    }

    // On demande le casque : vrai s'il manque, l'action peut partir. Sinon rien, un second appui l'enlèverait.
    ask(now) {
      if (this.state !== "absent") return false;
      this.state = "demande"; this.until = now + ASKED_MS;
      return true;
    }
  }

  const api = { DROP, WINDOW_MS, RISE, ASKED_MS, Casque };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CasqueCore = api;
})(typeof window !== "undefined" ? window : globalThis);
