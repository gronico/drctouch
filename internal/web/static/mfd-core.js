// DRCTouch : écrans de la page MFD, sans DOM (testé sous Node : tests/mfd). Quel écran va à quelle
// place, et niveaux d'énergie estimés d'après les appuis ; mfd.js dessine.
"use strict";

(function (root) {
  // ---------- Places ----------

  const PLACES = 4;

  // Écran de chaque place : le choix gardé par l'appareil s'il est encore valable, sinon celui de
  // layout.json (slots), complété dans l'ordre. ids : écrans existants. Jamais deux fois le même.
  function places(saved, slots, ids) {
    const n = Math.min(PLACES, ids.length);
    let kept = null;
    try { kept = JSON.parse(saved || "null"); } catch (_) { /* réglage abîmé : celui de layout.json */ }
    const valid = Array.isArray(kept) && kept.length === n && new Set(kept).size === n && kept.every((id) => ids.includes(id));
    if (valid) return kept;
    return [...new Set([...(slots || []).filter((id) => ids.includes(id)), ...ids])].slice(0, n);
  }

  // Écran suivant (dir 1) ou précédent (-1) à la place i. S'il est déjà à une autre place, les deux
  // s'échangent.
  function step(current, i, dir, ids) {
    const next = ids[(ids.indexOf(current[i]) + dir + ids.length) % ids.length];
    const out = current.slice(), other = out.indexOf(next);
    if (other >= 0) out[other] = out[i];
    out[i] = next;
    return out;
  }

  // ---------- Niveaux d'énergie ----------

  const SEGMENTS = 8;

  // Le jeu dit si un système est alimenté, jamais à quel niveau. On compte donc les appuis qu'il a
  // reçus, à partir d'un point sûr : MIN (zéro) ou MAX. Avant, et après « Répartition égale » ou un
  // changement de vaisseau, le niveau est inconnu. Ce que fait le joueur au clavier ou dans le
  // cockpit ne se voit pas : c'est une estimation, et la page le dit.
  class Levels {
    // columns et reset : ceux de la carte (identifiants des boutons d'actions.json).
    constructor(columns, reset) {
      this.effects = new Map();
      this.reset = reset;
      this.known = new Map(); // bouton ON / OFF de la colonne → { from: "min" ou "max", n }
      this.ship = undefined;
      for (const c of columns || []) {
        for (const kind of ["up", "down", "min", "max"]) if (c[kind]) this.effects.set(c[kind], { id: c.toggle, kind });
      }
    }

    // Un appui que le jeu a reçu. Rend vrai si un niveau a pu changer.
    press(button) {
      if (button === this.reset) { this.known.clear(); return true; }
      const e = this.effects.get(button);
      if (!e) return false;
      if (e.kind === "min" || e.kind === "max") { this.known.set(e.id, { from: e.kind, n: 0 }); return true; }
      const now = this.known.get(e.id);
      if (!now) return false;
      // n : segments depuis MIN en montant, ou depuis MAX en descendant.
      const away = (now.from === "min") === (e.kind === "up");
      this.known.set(e.id, { from: now.from, n: Math.max(0, now.n + (away ? 1 : -1)) });
      return true;
    }

    // Vaisseau du moment. Absent : on ne sait pas encore (page qui s'ouvre), rien n'est oublié.
    board(ship) {
      if (!ship || ship === this.ship) return;
      if (this.ship) this.known.clear();
      this.ship = ship;
    }

    // Ce que montre une colonne : { text, lit }, lit = segments allumés sur SEGMENTS.
    read(id, on) {
      if (!on) return { text: "Coupé", lit: 0 };
      const now = this.known.get(id);
      if (!now) return { text: "?", lit: 0 };
      if (now.from === "min") return { text: now.n ? `≈ ${now.n}` : "MIN", lit: Math.min(SEGMENTS, now.n) };
      return { text: now.n ? `≈ MAX − ${now.n}` : "MAX", lit: Math.max(0, SEGMENTS - now.n) };
    }
  }

  // ---------- Boucliers ----------

  // Faces dans l'ordre du jeu ; leur nombre dépend du vaisseau (1 : bulle, 2 ou 4).
  const FACES = [["front", "Avant"], ["back", "Arrière"], ["left", "Gauche"], ["right", "Droite"]];
  const faces = (list) => ((list || []).length === 1 ? [{ side: "bubble", label: "Bulle", value: list[0] || 0 }]
    : (list || []).slice(0, FACES.length).map((v, i) => ({ side: FACES[i][0], label: FACES[i][1], value: v || 0 })));

  // Anneau autour du vaisseau : l'arc de chaque face, dans un carré de 100 (avant en haut), et son
  // angle de départ dans le sens des aiguilles d'une montre.
  const ANGLES = { front: -90, right: 0, back: 90, left: 180, bubble: -90 };
  const GAP = 12, R = 44;
  function ring(list) {
    const all = faces(list), wide = 360 / Math.max(1, all.length) - (all.length > 1 ? GAP : 0.1);
    const at = (deg) => `${(50 + R * Math.cos((deg * Math.PI) / 180)).toFixed(2)} ${(50 + R * Math.sin((deg * Math.PI) / 180)).toFixed(2)}`;
    return all.map((f) => ({ ...f, d: `M${at(ANGLES[f.side] - wide / 2)}A${R} ${R} 0 ${wide > 180 ? 1 : 0} 1 ${at(ANGLES[f.side] + wide / 2)}` }));
  }

  const api = { PLACES, SEGMENTS, places, step, Levels, faces, ring };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MfdCore = api;
})(typeof window !== "undefined" ? window : globalThis);
