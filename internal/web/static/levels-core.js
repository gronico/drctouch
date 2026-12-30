// DRCTouch : niveaux d'énergie estimés d'après les appuis (bloc Circuit de BORD), sans DOM (testé sous Node : tests/niveaux).
"use strict";

(function (root) {
  const SEGMENTS = 8;

  // Le jeu dit si un système est alimenté, jamais à quel niveau. On compte donc les appuis qu'il a
  // reçus, à partir d'un point sûr : MIN (un segment : un système allumé n'est jamais à zéro) ou MAX. Avant, et après « Répartition égale » ou un
  // changement de vaisseau, le niveau est inconnu : on ne montre que l'écart depuis (« ? +2 »). Ce que fait le joueur au clavier ou dans le
  // cockpit ne se voit pas : c'est une estimation, et la page le dit.
  class Levels {
    // columns et reset : ceux de la carte (identifiants des boutons d'actions.json).
    constructor(columns, reset) {
      this.effects = new Map();
      this.names = new Map(); // toggle ou « up » d'une colonne → son compte
      this.resets = new Set();
      this.known = new Map(); // bouton ON / OFF de la colonne → { from: "min", "max" ou null (inconnu), n }
      this.ship = undefined;
      this.add(columns, reset);
    }

    // Chaque bloc donne ses colonnes : les mêmes boutons ont le même compte.
    add(columns, reset) {
      if (reset) this.resets.add(reset);
      for (const c of columns || []) {
        const same = this.effects.get(c.up), id = same ? same.id : c.toggle || c.up;
        for (const name of [c.toggle, c.up]) if (name) this.names.set(name, id);
        for (const kind of ["up", "down", "min", "max"]) if (c[kind]) this.effects.set(c[kind], { id, kind });
      }
      return this;
    }

    // Un appui que le jeu a reçu. Rend vrai si un niveau a pu changer.
    press(button) {
      if (this.resets.has(button)) { this.known.clear(); return true; }
      const e = this.effects.get(button);
      if (!e) return false;
      if (e.kind === "min" || e.kind === "max") { this.known.set(e.id, { from: e.kind, n: 0 }); return true; }
      const now = this.known.get(e.id) || { from: null, n: 0 }, up = e.kind === "up";
      // Point de départ inconnu : n est un écart, positif ou négatif.
      if (!now.from) { this.known.set(e.id, { from: null, n: now.n + (up ? 1 : -1) }); return true; }
      // n : segments depuis MIN en montant, ou depuis MAX en descendant ; toujours entre 1 et SEGMENTS allumés.
      const away = (now.from === "min") === up;
      this.known.set(e.id, { from: now.from, n: Math.min(SEGMENTS - 1, Math.max(0, now.n + (away ? 1 : -1))) });
      return true;
    }

    // Vaisseau du moment. Absent : on ne sait pas encore (page qui s'ouvre), rien n'est oublié.
    board(ship) {
      if (!ship || ship === this.ship) return;
      if (this.ship) this.known.clear();
      this.ship = ship;
    }

    // Ce que montre une colonne : { text, lit, unknown }, lit = segments allumés sur SEGMENTS.
    read(id, on) {
      if (!on) return { text: "Coupé", lit: 0 };
      const now = this.known.get(this.names.get(id) || id);
      if (!now || !now.from) return { text: !now || !now.n ? "?" : `? ${now.n > 0 ? "+" : "−"}${Math.abs(now.n)}`, lit: 0, unknown: true };
      if (now.from === "min") return { text: `≈ ${now.n + 1}`, lit: now.n + 1 };
      return { text: now.n ? `≈ MAX − ${now.n}` : "MAX", lit: SEGMENTS - now.n };
    }
  }

  const api = { SEGMENTS, Levels };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LevelsCore = api;
})(typeof window !== "undefined" ? window : globalThis);
