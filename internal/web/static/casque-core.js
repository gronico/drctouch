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
  // id : l'appui en cours ; sent : le jeu l'a reçu ; missing : il manquait quand la liaison s'est coupée.
  class Casque {
    constructor() { this.reset(); }
    reset() { Object.assign(this, { state: "", oxygen: null, tops: [], low: 0, until: 0, id: 0, sent: false, missing: false }); }

    // get(chemin) : valeur du jeu ; has(groupe) : groupe présent (le jeu omet les valeurs nulles ou fausses).
    update(get, has, now, live) {
      if (!live) { this.missing = this.missing || this.state === "absent" || this.state === "demande"; this.state = ""; return ""; }
      const thin = has("actor.environment") && get("actor.environment.breathable_atmosphere") !== true;
      const dead = has("actor.vitals.health") && !(get("actor.vitals.health.current") > 0);
      if (!thin || dead || !has("actor.vitals.oxygen")) { this.reset(); return this.state; }
      const max = get("actor.vitals.oxygen.max"), v = this.oxygen = (get("actor.vitals.oxygen.current") || 0) / (max > 0 ? max : 1);
      if (!this.state) { this.state = this.missing ? "absent" : "porte"; this.missing = false; this.tops = []; }
      // Fin de l'attente : porté si le jeu a reçu l'appui. Sans réponse, il manque toujours.
      if (this.state === "demande" && now >= this.until) { this.state = this.sent ? "porte" : "absent"; this.tops = []; }
      if (this.state !== "porte") this.low = Math.min(this.low, v);
      if (this.state === "absent" && v - this.low >= RISE - TINY) { this.state = "porte"; this.tops = []; }
      if (this.state === "porte") {
        // tops : le plus haut d'abord, puis ceux qui le remplaceront quand il sera trop vieux.
        while (this.tops.length && this.tops.at(-1).v <= v) this.tops.pop();
        this.tops.push({ v, now });
        while (now - this.tops[0].now > WINDOW_MS) this.tops.shift();
        if (this.tops[0].v - v >= DROP - TINY) { this.state = "absent"; this.low = v; }
      }
      return this.state;
    }

    // On demande le casque, par l'appui id : vrai s'il manque, l'action peut partir. Sinon rien, un second appui l'enlèverait.
    ask(now, id) {
      if (this.state !== "absent") return false;
      Object.assign(this, { state: "demande", until: now + ASKED_MS, id, sent: false });
      return true;
    }

    // Appui long (Alt+H) : il part toujours, même déjà demandé, et l'attente repart. Cru porté, ou dans un air respirable : rien à attendre.
    force(now, id) {
      if (this.state === "demande") Object.assign(this, { until: now + ASKED_MS, id });
      else this.ask(now, id);
    }

    // Réponse du PC à l'appui id. Refusé : il manque toujours, on peut redemander tout de suite, sauf si le jeu a reçu un appui juste avant.
    // Une réponse à un ancien appui ne compte pas.
    answer(id, ok) {
      if (this.state !== "demande" || id !== this.id) return;
      if (ok) this.sent = true; else if (!this.sent) this.state = "absent";
    }
  }

  const api = { DROP, WINDOW_MS, RISE, ASKED_MS, Casque };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CasqueCore = api;
})(typeof window !== "undefined" ? window : globalThis);
