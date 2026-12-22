// DRCTouch : état du jeu reçu par la page, sans DOM (testé sous Node : tests/etat). Le PC envoie
// l'état complet (« state »), puis seulement ce qui change (« delta », null pour un chemin disparu).
// Cette copie tient à jour, au fil des messages, ce que les pages demandent sans cesse :
//   - les groupes présents (« vehicle », « vehicle.flight »…) : le jeu omet les valeurs nulles, un
//     chemin absent vaut zéro si son groupe est là, et rien du tout sinon ;
//   - ce qui a changé depuis le dernier dessin, pour ne redessiner que cela.
"use strict";

(function (root) {
  const DOT = 46; // code du point
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // Groupe présent mais vide : le PC l'envoie sous la forme {}.
  const isGroup = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

  // Un chemin est couvert par un préfixe s'il lui est égal ou s'il le prolonge d'un point
  // (« vehicle » couvre « vehicle.name », pas « vehicles »). Le préfixe vide couvre tout, comme pour
  // l'abonnement (state.PrefixFilter).
  function under(path, prefix) {
    if (prefix === "" || path === prefix) return true;
    return path.length > prefix.length && path.charCodeAt(prefix.length) === DOT && path.startsWith(prefix);
  }

  // Changements depuis le dernier dessin. all : état remplacé en entier ; groups : un groupe est
  // apparu ou a disparu, donc des chemins absents passent de « zéro » à « pas de donnée » ou l'inverse.
  const noChange = () => ({ all: false, groups: false, keys: new Set() });

  class State {
    constructor() { this.replace({}); }

    // État complet : à la connexion et à chaque changement de page.
    replace(values) {
      this.values = values || {};
      this.groups = new Map(); // groupe → nombre de chemins qu'il contient
      this.changes = noChange();
      for (const k of Object.keys(this.values)) this.count(k, 1);
      this.changes.all = true;
    }

    // Changements seulement ; null efface le chemin.
    merge(delta) {
      for (const [k, v] of Object.entries(delta || {})) {
        const known = own(this.values, k), old = this.values[k];
        if (v === null) {
          if (!known) continue;
          delete this.values[k];
          this.count(k, -1);
          if (isGroup(old)) this.changes.groups = true;
        } else {
          this.values[k] = v;
          if (!known) { this.count(k, 1); if (isGroup(v)) this.changes.groups = true; }
        }
        this.changes.keys.add(k);
      }
    }

    count(path, by) {
      for (let i = path.indexOf("."); i > 0; i = path.indexOf(".", i + 1)) {
        const g = path.slice(0, i), before = this.groups.get(g) || 0, n = before + by;
        if (n > 0) this.groups.set(g, n); else this.groups.delete(g);
        if (!before || n <= 0) this.changes.groups = true;
      }
    }

    // Chemin ou groupe présent, même vide.
    has(prefix) { return this.groups.has(prefix) || own(this.values, prefix); }
    // Groupe qui contient au moins un chemin.
    hasUnder(prefix) { return this.groups.has(prefix); }

    // Changements accumulés, puis remise à zéro : appelé une fois par dessin.
    take() {
      const c = this.changes;
      this.changes = noChange();
      return c;
    }
  }

  // Vrai si l'un des chemins lus (needs : préfixes, comme pour l'abonnement) a pu changer.
  function touches(changes, needs) {
    if (changes.all || changes.groups) return true;
    for (const k of changes.keys) for (const n of needs) if (under(k, n)) return true;
    return false;
  }

  const api = { under, State, touches };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ValuesCore = api;
})(typeof window !== "undefined" ? window : globalThis);
