// DRCTouch : zone « Performances et serveur » de Diagnostic, sans DOM (testé sous Node : tests/perf).
// Ce que le jeu envoie quand l'option « Game Telemetry Debug Info » est allumée, l'heure du serveur, et
// la mémoire vive du jeu mesurée par le PC. Les courbes des dix dernières minutes, gardées par le PC. perf.js dessine.
"use strict";

(function (root) {
  // Seuils des couleurs : au-delà de warn, à surveiller ; au-delà de bad, grave. low : c'est en dessous.
  const LIMITS = {
    serverFps: { low: true, warn: 20, bad: 10 },
    ping: { warn: 150, bad: 250 }, // ms
    loss: { warn: 1, bad: 5 }, // %
  };
  const HINT = "Le jeu n'envoie pas ces mesures : active « Game Telemetry Debug Info » dans ses options.";

  function health(v, lim) {
    const past = (n) => (lim.low ? v < n : v > n);
    return past(lim.bad) ? "bad" : past(lim.warn) ? "warn" : "ok";
  }

  const NONE = { text: "—", unit: "", level: "" }, GIB = 1024 ** 3;
  const known = (v) => typeof v === "number" && Number.isFinite(v);
  const shown = (v, digits, unit, lim) => (known(v) ? { text: v.toFixed(digits), unit, level: lim ? health(v, lim) : "" } : NONE);
  // Une durée ou une cadence nulle n'est pas une mesure.
  const positive = (v, digits, unit, lim) => (v > 0 ? shown(v, digits, unit, lim) : NONE);
  // Débit donné par le jeu en bits par seconde.
  const rate = (v) => (v >= 999500 ? shown(v / 1e6, 1, "Mbit/s") : shown(known(v) ? v / 1000 : v, 0, "kbit/s"));
  const text = (t, unit = "") => (t ? { text: t, unit, level: "" } : NONE);

  // Les deux horloges sont lues en UTC, sans le fuseau de l'appareil.
  const HOUR = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const DAY = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
  const time = (f, ms) => (ms > 0 && ms <= 8.64e15 ? f.format(ms) : "");

  // Groupes et lignes, toujours les mêmes et dans le même ordre. read lit une mesure du jeu, has dit si
  // un de ses groupes est là : le jeu omet les zéros, donc absente d'un groupe présent, elle vaut zéro.
  function groups({ read, has, clock, memory }) {
    const zero = (group, name) => read(`${group}.${name}`) ?? (has(group) ? 0 : undefined);
    const used = read("vram.used_mb"), budget = read("vram.budget_mb"), universe = read("universe_time_unix_ms");
    const day = time(DAY, universe);
    return [
      { title: "Fluidité", rows: [
        ["FPS", positive(read("fps"), 0, "")],
        ["Temps par image", positive(read("frame_time_ms"), 1, "ms")],
        ["Processeur", positive(read("main_thread_ms"), 1, "ms")],
        ["Rendu", positive(read("render_thread_ms"), 1, "ms")],
        ["Carte graphique", positive(read("gpu_ms"), 1, "ms")],
      ] },
      { title: "Serveur", rows: [
        ["FPS du serveur", shown(zero("server", "fps"), 1, "", LIMITS.serverFps)],
        ["Image la plus courte", positive(read("server.min_frame_time_ms"), 1, "ms")],
        ["Image la plus longue", positive(read("server.max_frame_time_ms"), 1, "ms")],
        ["À-coups", shown(zero("server", "hitch_count"), 0, "")],
        ["Shard", text(read("shard_name") || read("shard_id"))],
      ] },
      { title: "Réseau", rows: [
        ["Ping", shown(zero("network", "ping_ms"), 0, "ms", LIMITS.ping)],
        ["Pertes", shown(zero("network", "packet_loss_percent"), 1, "%", LIMITS.loss)],
        ["Débit reçu", rate(zero("network", "bits_per_second_in"))],
        ["Débit envoyé", rate(zero("network", "bits_per_second_out"))],
      ] },
      { title: "Mémoire et heures", rows: [
        ["Mémoire vidéo", used > 0 ? text((used / 1024).toFixed(1) + (budget > 0 ? " / " + (budget / 1024).toFixed(1) : ""), "Go") : NONE],
        ["Mémoire vive du jeu", positive(memory / GIB, 1, "Go")],
        ["Heure du serveur", text(time(HOUR, clock), "UTC")],
        ["Date de l'univers", text(day)],
        ["Heure de l'univers", text(day && time(HOUR, universe))],
      ] },
    ];
  }

  // Phrase d'aide : jeu connecté et qui envoie des trames (live), mais sans aucune mesure.
  const hint = (has, live) => (live && !has("") ? HINT : "");

  // Courbes, dans l'ordre des mesures d'un point (Point, internal/perfhist). tops : hauts d'échelle possibles,
  // le premier qui contient toute la courbe ; digits : décimales de la valeur du moment.
  const CURVES = [
    { title: "FPS du serveur", unit: "", digits: 1, limits: LIMITS.serverFps, tops: [30, 60, 120] },
    { title: "FPS du jeu", unit: "", digits: 0, tops: [60, 120, 240, 480] },
    { title: "Ping", unit: "ms", digits: 0, limits: LIMITS.ping, tops: [300, 600, 1200, 3000] },
    { title: "Image la plus longue", unit: "ms", digits: 1, tops: [100, 200, 500, 1000, 2000, 5000] },
  ];

  // Points gardés par l'appareil : first remplace tout, sinon les nouveaux vont à la suite.
  function addPoints(had, m) {
    const points = [...(m.first || !had ? [] : had.points), ...m.points];
    return { kept: m.kept, points: points.slice(-m.kept) };
  }

  // Graduations : zéro, les seuils de couleur (level) ou la moitié, et le haut. Trop près d'une autre, le
  // trait reste mais perd son nombre (text vide). at : hauteur, de 0 à 1.
  function marks(limits, top) {
    const list = limits ? [["warn", limits.warn], ["bad", limits.bad]] : [["", top / 2]];
    let last = -1;
    return [["", 0], ...list.sort((a, b) => a[1] - b[1]), ["", top]].map(([level, v]) => {
      const at = v / top, far = at - last >= 0.15;
      if (far) last = at;
      return { at, level, text: far ? String(v) : "" };
    });
  }

  // Une courbe : ses graduations, sa valeur du moment, et un tracé par couleur (ok, warn, bad ; "" sans seuil),
  // dans un cadre de kept - 1 sur 100, le dernier point à droite. Une mesure inconnue coupe le tracé.
  function curve(i, data) {
    const c = CURVES[i], { kept, points } = data || { kept: 2, points: [] }, values = points.map((p) => p[i]);
    const highest = values.reduce((max, v) => (known(v) && v > max ? v : max), 0);
    const top = c.tops.find((t) => t >= highest) || c.tops[c.tops.length - 1];
    const paths = { ok: "", warn: "", bad: "", "": "" }, from = kept - values.length;
    const at = (k) => `${from + k} ${(100 - (Math.min(values[k], top) / top) * 100).toFixed(1)}`;
    let pen = null; // couleur du dernier trait, null après un trou
    values.forEach((v, k) => {
      if (!known(v)) { pen = null; return; }
      const level = c.limits ? health(v, c.limits) : "";
      if (pen === null) paths[level] += `M${at(k)}h0`; // un point seul se voit aussi
      else paths[level] += (pen === level ? "L" : `M${at(k - 1)}L`) + at(k);
      pen = level;
    });
    return { top, marks: marks(c.limits, top), paths, now: shown(values[values.length - 1], c.digits, c.unit, c.limits) };
  }

  const api = { LIMITS, HINT, CURVES, health, groups, hint, addPoints, curve };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PerfCore = api;
})(typeof window !== "undefined" ? window : globalThis);
