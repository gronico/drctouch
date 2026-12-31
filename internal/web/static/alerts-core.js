// DRCTouch : alertes du vaisseau et du casque, sans DOM (testé sous Node : tests/alertes). Décide quand montrer une
// alerte sur tout l'écran et quoi dire ; alerts.js dessine et parle.
"use strict";

(function (root) {
  // Chemins lus, ajoutés à l'abonnement de chaque page : une alerte s'affiche où qu'on soit.
  const PATHS = ["vehicle.class_name", "vehicle.annunciators.misl", "vehicle.annunciators.prox", "vehicle.health",
    "vehicle.shields", "vehicle.flight.state.gear", "weapons.countermeasures",
    "actor.environment", "actor.vitals.oxygen", "actor.vitals.health"]; // ces trois-là : casque-core.js

  const HULL_LOW = 0.25, HULL_OK = 0.35; // coque : seuil d'alerte, puis remontée qui la réarme
  const SHIELD_DOWN = 0.01, SHIELD_UP = 0.1;
  const BRIEF_MS = 4000; // alerte brève : le vaisseau reste abîmé, l'écran ne reste pas rouge
  const REPEAT_MS = 6000; // un missile toujours en approche, un casque qui manque toujours : redits

  // De la plus grave à la moins grave : une seule à l'écran. touch : elle a des boutons, et un toucher à côté la ferme.
  const ALERTS = [
    { id: "missile", text: "MISSILE", say: "Missile en approche", repeat: true, touch: true },
    { id: "collision", text: "COLLISION", say: "Collision" },
    { id: "air", text: "DÉPRESSURISATION", say: "Dépressurisation", repeat: true, touch: true },
    { id: "hull", text: "COQUE CRITIQUE", say: "Coque critique", brief: true },
    { id: "shields", text: "BOUCLIERS TOMBÉS", say: "Boucliers tombés", brief: true },
  ];
  const alertOf = (id) => ALERTS.find((a) => a.id === id);

  // get(chemin) : valeur du jeu ; has(groupe) : groupe présent (le jeu omet les valeurs nulles).
  class Tracker {
    constructor() { this.reset(); }

    reset() {
      this.since = new Map(); // alerte en cours → son début
      this.said = new Map();
      this.closed = new Set(); // fermées par un toucher, jusqu'à leur fin
      this.board(null);
    }

    end(id) { this.since.delete(id); this.said.delete(id); this.closed.delete(id); }

    // Vaisseau quitté ou changé : ses alertes repartent de zéro. Celle du casque continue, à pied comme à bord.
    board(ship) {
      for (const a of ALERTS) if (a.id !== "air") this.end(a.id);
      this.ship = ship;
      this.hullArmed = true;
      this.down = false;
      this.shieldsArmed = false; // il faut les avoir vus levés : un vaisseau éteint n'alerte pas
    }

    // Renvoie { show, say } : alerte à afficher, et celle à dire maintenant ; null sinon.
    // live faux (liaison coupée, jeu figé) : plus rien, une vieille alerte ne reste pas à l'écran.
    // air : le casque manque (casque-core.js).
    update(get, has, now, live, air = false) {
      if (!live) { this.reset(); return { show: null, say: null }; }
      const ship = get("vehicle.class_name") || null;
      if (ship !== this.ship) this.board(ship);

      const on = { ...(ship ? this.conditions(get, has) : {}), air };
      for (const a of ALERTS) {
        if (!on[a.id]) this.end(a.id);
        else if (!this.since.has(a.id)) this.since.set(a.id, now);
      }
      const show = ALERTS.find((a) => this.since.has(a.id) && !this.closed.has(a.id) && !(a.brief && now - this.since.get(a.id) >= BRIEF_MS)) || null;
      if (!show) return { show, say: null };
      const last = this.said.get(show.id);
      const due = last === undefined || (show.repeat && now - last >= REPEAT_MS);
      if (due) this.said.set(show.id, now);
      return { show, say: due ? show : null };
    }

    // Fermée, à l'écran et à la voix, jusqu'à ce qu'elle finisse : la prochaine reviendra.
    close(id) { if (this.since.has(id)) this.closed.add(id); }

    // Le casque n'est pas parti : l'alerte fermée revient, et se redit.
    reopen(id) { if (this.closed.delete(id)) this.said.delete(id); }

    conditions(get, has) {
      const hull = get("vehicle.health"), gear = get("vehicle.flight.state.gear");
      if (typeof hull !== "number" || hull > HULL_OK) this.hullArmed = true;
      if (typeof hull === "number" && hull <= HULL_LOW) this.hullArmed = false;
      const shield = has("vehicle.shields") ? get("vehicle.shields.level") || 0 : null;
      if (shield === null) this.shieldsArmed = this.down = false;
      else if (shield > SHIELD_UP) this.shieldsArmed = true;
      return {
        missile: /^(MINOR|MAJOR)_/.test(get("vehicle.annunciators.misl") || ""),
        // Train sorti : on se pose, la proximité est voulue.
        collision: /^MAJOR_/.test(get("vehicle.annunciators.prox") || "") && gear !== "DEPLOYED" && gear !== "DEPLOYING",
        hull: !this.hullArmed,
        shields: this.shieldsArmed && this.shieldsLow(shield),
      };
    }

    // Tombés jusqu'à ce qu'ils repassent SHIELD_UP : un niveau qui oscille près de zéro n'alerte qu'une fois.
    shieldsLow(level) {
      if (level <= SHIELD_DOWN) this.down = true;
      else if (level > SHIELD_UP) this.down = false;
      return this.down;
    }
  }

  const api = { PATHS, ALERTS, BRIEF_MS, REPEAT_MS, alertOf, Tracker };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AlertsCore = api;
})(typeof window !== "undefined" ? window : globalThis);
