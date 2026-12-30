// DRCTouch : écrans de la page MFD, sans DOM (testé sous Node : tests/mfd). Quel écran va à quelle
// place, et niveaux d'énergie estimés d'après les appuis ; mfd.js dessine.
"use strict";

(function (root) {
  // ---------- Places ----------

  const PLACES = 4;

  // Écran de chaque place : le choix gardé par l'appareil s'il est valable, sinon celui de layout.json
  // (slots), complété dans l'ordre. ids : écrans existants. Un écran gardé qui n'existe plus laisse sa place
  // au premier écran libre, sans toucher aux autres. Jamais deux fois le même.
  function places(saved, slots, ids) {
    const n = Math.min(PLACES, ids.length);
    let kept = null;
    try { kept = JSON.parse(saved || "null"); } catch (_) { /* réglage abîmé : celui de layout.json */ }
    const order = [...new Set([...(slots || []).filter((id) => ids.includes(id)), ...ids])];
    if (!Array.isArray(kept) || kept.length !== n || new Set(kept).size !== n) return order.slice(0, n);
    const free = order.filter((id) => !kept.includes(id));
    return kept.map((id) => (ids.includes(id) ? id : free.shift()));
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

    // La page MFD et le Deck donnent chacun leurs colonnes : les mêmes boutons ont le même compte.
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

  // ---------- Vol ----------

  // Repères de la vitesse verticale (m/s). L'échelle est en racine carrée : large autour de zéro, là
  // où l'on se pose, et bornée à 100.
  const CLIMB_MAX = 100, CLIMB_TICKS = [100, 50, 20, 5, 0, -5, -20, -50, -100];
  // Hauteur dans l'échelle, en % depuis le haut : 0 = monte à 100 m/s, 50 = stable, 100 = descend.
  const climb = (v) => 50 - 50 * Math.sign(v || 0) * Math.sqrt(Math.min(CLIMB_MAX, Math.abs(v || 0)) / CLIMB_MAX);

  // Ruban du cap : un repère tous les 15°, ceux à moins de COMPASS_HALF de part et d'autre, x en %.
  const COMPASS_HALF = 60, CARDINALS = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SO", 270: "O", 315: "NO" };
  function compass(heading) {
    const out = [];
    for (let a = Math.ceil((heading - COMPASS_HALF) / 15) * 15; a <= heading + COMPASS_HALF; a += 15) {
      const deg = ((a % 360) + 360) % 360;
      out.push({ x: 50 + ((a - heading) / COMPASS_HALF) * 50, label: CARDINALS[deg] || "", deg });
    }
    return out;
  }

  // ---------- Missile ----------

  const missile = (state) => /^(MINOR|MAJOR)_/.test(state || ""); // comme l'alerte (alerts-core.js)

  const api = { PLACES, SEGMENTS, CLIMB_TICKS, places, step, Levels, faces, ring, climb, compass, missile };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MfdCore = api;
})(typeof window !== "undefined" ? window : globalThis);
