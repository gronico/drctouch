// DRCTouch : calculs des cartes de layout.json, sans DOM (testés sous Node : tests/cartes).
// Valeur d'un chemin → texte, unité et niveau d'alerte ; chemins lus par une carte. widgets.js dessine.
"use strict";

(function (root) {
  const ENUM_FR = {
    SEATED: "Assis", ON_FOOT: "À pied", EVA: "EVA", NAVIGATION: "NAV", SCM: "SCM", STEALTH: "Furtif",
    FLIGHT: "Vol", COMBAT: "Combat", TURRET: "Tourelle", MISSILE: "Missiles", SCANNING: "Scan", MINING: "Minage",
    QUANTUM_NAVIGATION: "Navigation quantique", REFUEL: "Ravitaillement", SALVAGE: "Salvage", INACTIVE: "Inactif",
    OFF: "Éteint", IDLE: "Prêt", ALIGNING: "Alignement", TRAVELING: "En route", COOLDOWN: "Refroidissement",
    OPENED: "Ouvertes", CLOSED: "Fermées", LOCKED: "Verrouillées", UNLOCKED: "Déverrouillées",
    DEPLOYED: "Sorti", RETRACTED: "Rentré", DEPLOYING: "Sortie…", RETRACTING: "Rentrée…",
    FRONT_END: "Menu", LOADING: "Chargement", IN_GAME: "En jeu",
  };
  const EVENT_FR = {
    ACTOR_SPAWN: "Apparition", ACTOR_DEAD: "Mort", ACTOR_ENTER_SEAT: "Assis", ACTOR_LEAVE_SEAT: "Debout",
    ACTOR_RESPAWN: "Réapparition", ACTOR_DOWNED: "À terre", TAKEOFF: "Décollage", LANDING: "Atterrissage",
    GEAR_DEPLOYED: "Train sorti", GEAR_RETRACTED: "Train rentré", QUANTUM_STARTED: "Saut quantique",
    QUANTUM_ARRIVED: "Arrivée quantique", SHIELDS_DOWN: "Boucliers tombés", MASTER_MODE: "Mode",
    OPERATOR_MODE: "Mode opérateur", VEHICLE_ENTERED: "Vaisseau", VEHICLE_LEFT: "Sortie du vaisseau",
    ARMISTICE_ENTERED: "Zone d'armistice", ARMISTICE_LEFT: "Fin d'armistice",
  };
  const enumText = (v) => ENUM_FR[v] || v || "—";

  // ---------- Valeurs ----------

  // Seuils au format du catalogue officiel de CIG : { warning, danger, critical }.
  // « low » se déclenche à la valeur ou en dessous, « high » à la valeur ou au-dessus.
  function level(v, w) {
    if (typeof v !== "number") return "";
    for (const [name, cls] of [["critical", "bad"], ["danger", "bad"], ["warning", "warn"]]) {
      if (w.low && w.low[name] !== undefined && v <= w.low[name]) return cls;
      if (w.high && w.high[name] !== undefined && v >= w.high[name]) return cls;
    }
    return "";
  }

  // « sentinel » = valeur qui veut dire « pas de mesure » (ex. altitude dans l'espace).
  const isSentinel = (v, w) => typeof v === "number" && w.sentinel !== undefined && (Math.abs(v) >= w.sentinel || !Number.isFinite(v));

  function number(v, w) {
    return w.thousands ? Math.round(v).toLocaleString("fr-FR") : v.toFixed(w.digits ?? 1);
  }

  // Mesure affichée : { text, unit, level }. Le jeu omet les valeurs nulles : un chemin absent vaut
  // zéro, sauf « optional ». « scale » multiplie la valeur avant l'affichage et les seuils.
  function measure(v, w) {
    if (isSentinel(v, w)) return { text: "—", unit: "", level: "" };
    if (v === undefined || v === null) return w.optional ? { text: "—", unit: "", level: "" } : { text: number(0, w), unit: w.unit || "", level: "" };
    if (typeof v === "boolean") return { text: v ? "oui" : "non", unit: w.unit || "", level: "" };
    if (typeof v !== "number") return { text: String(v), unit: w.unit || "", level: "" };
    const shown = w.scale ? v * w.scale : v;
    return { text: number(shown, w), unit: w.unit || "", level: level(shown, w) };
  }

  // Jauge de 0 à 100 % : { pct, level }, pct null sans mesure. Seuils de la page si elle en donne
  // (en %), sinon 20 % et 40 %.
  function gauge(v, max, w) {
    if (v === undefined && w.optional) return { pct: null, level: "" };
    const pct = max ? Math.max(0, Math.min(100, ((v || 0) / max) * 100)) : 0;
    return { pct, level: w.low || w.high ? level(pct, w) : pct < 20 ? "bad" : pct < 40 ? "warn" : "" };
  }

  // Voyant : allumé si la valeur est dans « on » (par défaut [true]) ; absente, elle vaut faux.
  const lampOn = (v, w) => (w.on || [true]).includes(v ?? false);

  // Bouton à état : comme un voyant, et « null » dans « on » veut dire « absente ».
  function buttonOn(v, w) {
    const on = w.on || [true];
    return v === undefined ? on.includes(null) || on.includes(false) : on.includes(v);
  }

  // ---------- Cartes composées ----------

  // Nom d'une arme sans son numéro ni ses soulignés : « KLWE_LaserRepeater_S3_12 ».
  const weaponName = (name) => (name || "").replace(/_\d+$/, "").replace(/_/g, " ");

  // Voyage quantique : get(« state »), get(« eta_seconds »)… → { text, info }.
  function quantum(get) {
    const state = get("state"), eta = get("eta_seconds"), left = get("remaining_distance_m"), info = [];
    if (get("destination.display_name")) info.push(get("destination.display_name"));
    if (eta !== undefined) info.push(`${Math.round(eta)} s`);
    if (left !== undefined) info.push(`${(left / 1e6).toFixed(1)} Mm`);
    if (state === "ALIGNING") info.push(`calibrage ${Math.round((get("calibration_ratio") || 0) * 100)} %`);
    return { text: enumText(state), info: info.join(" · ") };
  }

  // Boucliers vus de dessus. Le jeu donne les faces dans l'ordre avant, arrière, gauche, droite : 4 par
  // quadrant, 2 (avant, arrière) ou 1 (bulle) ; aucune sans générateur. from et to : arc de la face, en
  // degrés dans le sens des aiguilles d'une montre depuis l'avant ; at : place de son pourcentage.
  const SHIELD_ARCS = {
    1: [["Bulle", 0, 360, "front"]],
    2: [["Avant", -84, 84, "front"], ["Arrière", 96, 264, "back"]],
    4: [["Avant", -39, 39, "front"], ["Arrière", 141, 219, "back"], ["Gauche", 231, 309, "left"], ["Droite", 51, 129, "right"]],
  };
  function shieldFaces(faces) {
    const arcs = SHIELD_ARCS[(faces || []).length] || [];
    return arcs.map(([name, from, to, at], i) => ({ name, from, to, at, ...gauge(faces[i], 1, {}) }));
  }

  // Écran du voyage quantique : progression pendant la préparation, trajet pendant le voyage.
  // spool et calibration en %, null quand ils ne veulent rien dire (moteur éteint, voyage en cours).
  const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  function distance(m) {
    const [div, unit] = m >= 1e9 ? [1e9, "Gm"] : m >= 1e6 ? [1e6, "Mm"] : [1e3, "km"];
    return `${(m / div).toFixed(1)} ${unit}`;
  }
  function quantumDrive(get) {
    const state = get("state"), eta = get("eta_seconds"), left = get("remaining_distance_m");
    const ready = state === "IDLE" || state === "ALIGNING";
    const pct = (v) => (ready ? Math.round(gauge(v, 1, {}).pct) : null);
    return {
      text: enumText(state), level: state === "ALIGNING" || state === "COOLDOWN" ? "warn" : "",
      destination: get("destination.display_name") || "—",
      spool: pct(get("spool_ratio")), calibration: pct(get("calibration_ratio")),
      eta: eta === undefined ? "—" : clock(Math.max(0, Math.round(eta))),
      distance: left === undefined ? "—" : distance(left),
    };
  }

  // Contrat suivi : { title, objective, info }.
  function contract(get) {
    const info = [], end = get("ends_at_unix_ms");
    if (get("objectives_total")) info.push(`${get("objectives_completed") || 0}/${get("objectives_total")} objectifs`);
    if (end) info.push("fin " + new Date(end).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }));
    if (get("giver_name")) info.push(get("giver_name"));
    return { title: get("title") || "Aucun contrat suivi", objective: get("current_objective.text") || "", info: info.join(" · ") };
  }

  // Position : du système au lieu, « Stanton › Crusader › Orison ».
  const place = (hierarchy) => (hierarchy || []).map((x) => x.display_name || x.id).join(" › ") || "—";

  // ---------- Chemins ----------

  // Réglage { enabled, active } du jeu : chemin qui dit si le système est installé, et groupe dont
  // la présence dit qu'on est dans un vaisseau ; null pour un autre chemin.
  function setting(path) {
    if (!path || !path.endsWith(".active")) return null;
    const base = path.slice(0, -".active".length);
    return { enabled: base + ".enabled", group: base.split(".").slice(0, -1).join(".") };
  }

  // Chemins lus par une carte, pour l'abonnement et pour savoir quand la redessiner. Une zone
  // (« panel »), une pile (« stack ») ou la page MFD (« screens ») lit ceux de ses cartes.
  function paths(w) {
    const out = new Set();
    const add = (p) => { if (p) out.add(p); };
    const walk = (x) => {
      for (const k of ["path", "state_path", "max_path", "level", "name_path", "clock_path"]) add(x[k]);
      if (setting(x.state_path)) add(setting(x.state_path).enabled);
      for (const i of x.items || []) add(i.path);
      for (const s of x.strip || []) add(s.path);
      for (const c of x.columns || []) add(c.state_path);
      if (x.global) add(x.global.state_path);
      for (const k of x.widgets || []) walk(k);
      for (const s of x.screens || []) for (const k of s.widgets || []) walk(k);
      if (x.missile) walk(x.missile);
      if (x.ship) walk(x.ship);
    };
    walk(w);
    return [...out];
  }

  const api = { ENUM_FR, EVENT_FR, enumText, level, isSentinel, measure, gauge, lampOn, buttonOn, weaponName, shieldFaces, quantum, quantumDrive, contract, place, setting, paths };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WidgetsCore = api;
})(typeof window !== "undefined" ? window : globalThis);
