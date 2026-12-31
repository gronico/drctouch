// DRCTouch : bandeaux du haut et du bas, sans DOM (testé sous Node : tests/bandeau). En haut, lieu du
// joueur d'un côté, mission suivie de l'autre ; en bas, CrimeStat, état du jeu et solde ; band.js dessine.
"use strict";

(function (root) {
  const LOC = "actor.state.location", MISSION = "actor.state.tracked_contract", D = MISSION + ".details.";
  const CRIME = "actor.state.crime_stat", UEC = "actor.state.uec_balance", GAME = "game.state", FPS = "game.debug.fps";
  // Ajoutés à l'abonnement de chaque page : les bandeaux sont affichés partout.
  const PATHS = [LOC, MISSION, CRIME, UEC, GAME, FPS];

  // Le lieu précis en grand ; en petit, la zone (armistice ou libre), la juridiction et le chemin qui mène au
  // lieu : « Orison », « Armistice · UEE · Stanton > Crusader ». Juridiction déjà dans le lieu : pas répétée.
  // Le jeu ne transmet pas une zone d'armistice fausse : lieu connu sans elle, la zone est libre.
  function place(get) {
    const names = (get(LOC + ".hierarchy") || []).map((x) => x.display_name || x.id).filter(Boolean);
    const law = get(LOC + ".jurisdiction.display_name") || get(LOC + ".jurisdiction.id") || "", zone = get(LOC + ".armistice_zone");
    return { name: names[names.length - 1] || "Lieu inconnu", path: names.slice(0, -1).join(" > "), known: names.length > 0,
      law: names.some((n) => n.toLowerCase() === law.toLowerCase()) ? "" : law,
      zone: zone === true ? "Armistice" : zone === false || names.length || law ? "Zone libre" : "", safe: zone === true };
  }

  // CrimeStat (orange dès 1, rouge dès 3) et solde. Le jeu n'envoie pas un CrimeStat nul : 0 dès que le solde est là.
  function pilot(get) {
    const crime = get(CRIME), uec = get(UEC), known = crime != null || uec != null, level = Number(crime || 0);
    return { crime: known ? String(level) : "—", level: level >= 3 ? "bad" : level >= 1 ? "warn" : "",
      uec: uec == null ? "—" : Math.round(Number(uec)).toLocaleString("fr-FR") + " aUEC" };
  }

  // Jeu : liaison et état en un mot, avec sa couleur, puis les FPS si le jeu les envoie, sinon la latence.
  // Aussi pour la touche JEU d'un deck.json personnalisé (deck-keys.js).
  function game(get, link, stale, latency) {
    const state = get(GAME), fps = get(FPS), more = typeof fps === "number" ? `${Math.round(fps)} FPS` : latency || "";
    if (stale) return { text: "FIGÉ", level: "warn", more };
    if (link === "connecting") return { text: "ATTENTE", level: "warn", more: "" };
    if (link !== "connected") return { text: "HORS LIGNE", level: "bad", more: "" };
    return { text: { IN_GAME: "EN JEU", LOADING: "CHARGEMENT", FRONT_END: "MENU" }[state] || "EN LIGNE", level: state === "IN_GAME" ? "ok" : "warn", more };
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

  const api = { PATHS, place, mission, pilot, game, left };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BandCore = api;
})(typeof window !== "undefined" ? window : globalThis);
