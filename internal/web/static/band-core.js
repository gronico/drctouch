// DRCTouch : bandeau du haut, sans DOM (testé sous Node : tests/bandeau). Lieu du joueur d'un côté,
// mission suivie de l'autre ; band.js dessine.
"use strict";

(function (root) {
  const LOC = "actor.state.location", MISSION = "actor.state.tracked_contract", D = MISSION + ".details.";
  // Ajoutés à l'abonnement de chaque page : le bandeau est affiché partout.
  const PATHS = [LOC, MISSION];

  // Le lieu précis en grand, le chemin qui y mène en petit : « Orison », « Stanton > Crusader ».
  function place(get) {
    const names = (get(LOC + ".hierarchy") || []).map((x) => x.display_name || x.id).filter(Boolean);
    return { name: names[names.length - 1] || "Lieu inconnu", path: names.slice(0, -1).join(" > "), known: names.length > 0,
      armistice: get(LOC + ".armistice_zone") === true };
  }

  // Temps restant : « 12:05 », « 1 h 02 » ; vide sans échéance ou une fois passée.
  function left(end, now) {
    const s = end ? Math.floor((end - now) / 1000) : 0, two = (n) => String(n).padStart(2, "0");
    if (s <= 0) return "";
    return s >= 3600 ? `${Math.floor(s / 3600)} h ${two(Math.floor(s / 60) % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
  }

  // Mission suivie : titre en grand, objectif en cours dessous, avancement et temps restant à part.
  function mission(get, now) {
    const title = get(D + "title");
    if (!title) return { title: "Aucune mission suivie", objective: "", steps: "", left: "", known: false };
    const total = get(D + "objectives_total") || 0;
    return { title, objective: get(D + "current_objective.text") || get(D + "giver_name") || "", known: true,
      steps: total ? `${get(D + "objectives_completed") || 0}/${total}` : "", left: left(get(D + "ends_at_unix_ms"), now) };
  }

  const api = { PATHS, place, mission, left };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BandCore = api;
})(typeof window !== "undefined" ? window : globalThis);
