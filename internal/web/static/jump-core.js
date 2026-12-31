// DRCTouch : carte de saut quantique, sans DOM (testé sous Node : tests/saut). Dit quand la montrer et
// quoi y écrire ; jump.js dessine.
"use strict";

(function (root) {
  const Q = "vehicle.quantum_travel.", FUEL = "vehicle.flight.instruments.quantum_fuel";
  // Ajoutés à l'abonnement de chaque page : la carte suit le saut où qu'on soit.
  const PATHS = ["vehicle.quantum_travel", FUEL];

  const clamp = (v) => Math.max(0, Math.min(1, v || 0));
  const pct = (v) => Math.round(clamp(v) * 100);

  // « 0:42 », « 12:05 », « 1:02:09 ».
  function countdown(seconds) {
    if (typeof seconds !== "number" || !Number.isFinite(seconds)) return "—";
    const s = Math.max(0, Math.round(seconds)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    const two = (n) => String(n).padStart(2, "0");
    return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
  }
  // En milliers de km (Mm) comme les cartes, en Gm au-delà.
  function distance(m) {
    if (typeof m !== "number" || !Number.isFinite(m)) return "—";
    if (m >= 1e9) return `${(m / 1e9).toFixed(1)} Gm`;
    if (m >= 1e6) return `${(m / 1e6).toFixed(1)} Mm`;
    return `${Math.round(m / 1e3)} km`;
  }

  class Jump {
    constructor() { this.dismissed = false; this.total = 0; }

    // get(chemin) → null (pas de saut, ou carte fermée au doigt), ou ce que montre la carte.
    update(get) {
      const state = get(Q + "state");
      if (state !== "ALIGNING" && state !== "TRAVELING") { this.dismissed = false; this.total = 0; return null; }
      const traveling = state === "TRAVELING", left = get(Q + "remaining_distance_m"), fuel = get(FUEL);
      // Avancement : distance restante, rapportée à la plus grande vue depuis le départ.
      if (!traveling) this.total = 0;
      else if (typeof left === "number") this.total = Math.max(this.total, left);
      if (this.dismissed) return null;
      const calibration = get(Q + "calibration_ratio"), spool = get(Q + "spool_ratio");
      return {
        traveling,
        title: traveling ? "En route" : "Alignement",
        destination: get(Q + "destination.display_name") || get(Q + "destination.id") || "Destination inconnue",
        // En route : temps et distance. À l'alignement : calibrage et charge du moteur.
        cells: traveling ? [["Arrivée", countdown(get(Q + "eta_seconds"))], ["Distance", distance(left)]]
          : [["Calibrage", `${pct(calibration)} %`], ["Charge", `${pct(spool)} %`]],
        // Absent : ce vaisseau n'a pas de réservoir quantique (champ facultatif du schéma).
        fuel: typeof fuel === "number" ? { text: `${pct(fuel)} %`, level: fuel <= 0.2 ? "bad" : fuel <= 0.5 ? "warn" : "" } : { text: "—", level: "" },
        progress: traveling ? (this.total && typeof left === "number" ? clamp(1 - left / this.total) : 0) : Math.min(clamp(calibration), clamp(spool)),
      };
    }

    // Fermée au doigt : jusqu'au prochain saut.
    dismiss() { this.dismissed = true; }
  }

  const api = { PATHS, countdown, distance, Jump };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.JumpCore = api;
})(typeof window !== "undefined" ? window : globalThis);
