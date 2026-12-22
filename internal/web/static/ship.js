// DRCTouch : cartes de la page Vaisseau (modèle 3D ou image, fiche et données de jeu).
"use strict";

// Modèle 3D officiel (site de RSI) qui tourne ; sinon l'image du vaisseau
// (la tienne ou celle du Star Citizen Wiki).
function makeShip(w) {
  const node = card(w, "ship"), canvas = el("canvas", "holo"), img = el("img"), none = el("div", "val", "—"), credit = el("div", "credit");
  img.alt = ""; img.hidden = true; img.decoding = "async"; canvas.hidden = true;
  node.append(canvas, img, none, credit);
  let cls, gen = 0;
  const link = (prefix, text, href) => {
    credit.replaceChildren(prefix);
    const a = el("a", "", text);
    if (href && href.startsWith("https://")) { a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; }
    credit.append(a);
  };
  const showImage = (c, name) => {
    none.textContent = "Recherche de l'image…";
    img.src = `/api/vaisseau/image?c=${encodeURIComponent(c)}&n=${encodeURIComponent(name || "")}`;
  };
  img.addEventListener("load", () => {
    if (!canvas.hidden) return; // la 3D est arrivée entre-temps
    img.hidden = false; none.hidden = true;
    fetch(`/api/vaisseau/info?c=${encodeURIComponent(cls)}`).then((r) => (r.ok ? r.json() : null)).then((i) => {
      if (!i) return credit.replaceChildren();
      if (i.source === "joueur") credit.textContent = "Image : la tienne";
      else link("Image : ", "Star Citizen Wiki" + (i.title ? ` (${i.title})` : ""), i.page);
    }).catch(() => {});
  });
  img.addEventListener("error", () => { img.hidden = true; none.hidden = false; none.textContent = "Pas d'image"; credit.replaceChildren(); });
  // Le modèle 3D passe toujours avant l'image : si RSI ou le réseau ne
  // répond pas, l'image s'affiche en attendant et la 3D est redemandée
  // (35 s, 2 min, 10 min) tant que le vaisseau ne change pas.
  const RETRY = [35e3, 120e3, 600e3];
  let retryTimer = 0, stopHolo = () => {}; // vue 3D en cours
  const tryModel = (c, name, my, attempt) => {
    fetch(`/api/vaisseau/modele?c=${encodeURIComponent(c)}&n=${encodeURIComponent(name || "")}`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((m) => (m.ctm ? loadShipMesh(m.ctm).then((mesh) => [m, mesh]) : Promise.reject(new Error(m.error || "pas de modèle"))))
      .then(([m, mesh]) => {
        if (my !== gen) return;
        img.hidden = true; img.removeAttribute("src");
        canvas.hidden = false; none.hidden = true;
        stopHolo();
        stopHolo = holoView(canvas, mesh);
        link("Modèle 3D : ", "RSI" + (m.name ? ` (${m.name})` : ""), m.page);
      })
      .catch((err) => {
        if (my !== gen) return;
        console.warn("modèle 3D indisponible :", err && err.message);
        if (attempt === 0) { canvas.hidden = true; none.hidden = false; showImage(c, name); }
        if (attempt < RETRY.length) retryTimer = setTimeout(() => { if (my === gen && node.isConnected) tryModel(c, name, my, attempt + 1); }, RETRY[attempt]);
      });
  };
  return { node, update() {
    const c = get(w.path), name = w.name_path ? get(w.name_path) : "";
    setAttr(none, "title", name || c || "");
    if (c === cls) return;
    cls = c; const my = ++gen;
    clearTimeout(retryTimer);
    stopHolo(); // l'ancien vaisseau ne tourne plus sous le nouveau
    credit.replaceChildren(); canvas.hidden = true; img.hidden = true; none.hidden = false;
    if (!c) { img.removeAttribute("src"); none.textContent = "—"; return; }
    none.textContent = "Chargement du modèle 3D…";
    tryModel(c, name, my, 0);
  } };
}

// Caractéristiques officielles du vaisseau piloté (fiche RSI, cherchée par le PC).
const SIZE_FR = { Vehicle: "Véhicule", Snub: "Très petit", Small: "Petit", Medium: "Moyen", Large: "Grand", Capital: "Capital" };
const STATUS_FR = { "flight-ready": "En service", "in-concept": "Concept", "in-production": "En production" };
function makeShipStats(w) {
  const node = card(w, "ship_stats"), val = el("div", "val text"), rows = el("div", "fiche"), credit = el("div", "credit");
  node.append(val, rows, credit);
  let shown = null;
  const nf = (v, d = 0) => v.toLocaleString("fr-FR", { maximumFractionDigits: d });
  const mounts = (list, what) => (list || []).map((m) => `${m.count} × S${m.size}`).join(", ") + (list && list.length ? what : "");
  const row = ([k, v]) => { const r = el("div", "grp-row"); r.append(el("span", "grp-name", k), el("span", "grp-val", v)); return r; };
  const section = (...nodes) => { const s = el("div", "grp"); s.append(...nodes); return s; }; // ne se coupe pas entre deux colonnes
  const fiche = section(), jeu = el("div");
  rows.append(fiche, jeu);
  let credits = { rsi: "", wiki: null };
  const showCredit = () => {
    credit.replaceChildren();
    if (credits.rsi) credit.append(`Fiche : RSI (${credits.rsi})`);
    if (credits.wiki) {
      if (credits.rsi) credit.append(" · ");
      credit.append("Données de jeu : ");
      const a = el("a", "", "Star Citizen Wiki");
      if (credits.wiki.startsWith("https://")) { a.href = credits.wiki; a.target = "_blank"; a.rel = "noopener noreferrer"; }
      credit.append(a);
    }
  };
  // Données de jeu (Star Citizen Wiki) : défense, armement, mobilité, voyage, discrétion.
  const pct = (v) => `${nf(v)} %`;
  function fillCombat(c) {
    const res = [["phys.", c.physical_resist], ["énergie", c.energy_resist], ["distorsion", c.distortion_resist], ["thermique", c.thermal_resist]]
      .filter((r) => r[1]).map((r) => `${pct(r[1])} ${r[0]}`).join(" · ");
    const sections = [
      ["Défense", [
        ["Coque", c.hull_hp ? `${nf(c.hull_hp)} PV` : ""],
        ["Boucliers", c.shield_hp ? `${nf(c.shield_hp)} PV` : ""],
        ["Résistance de la coque", res],
        ["Déflexion (phys. / énergie)", c.physical_deflection || c.energy_deflection ? `${nf(c.physical_deflection || 0)} / ${nf(c.energy_deflection || 0)}` : ""],
      ]],
      ["Armement", [
        ["DPS pilote", c.pilot_dps ? nf(c.pilot_dps) : ""],
        ["DPS tourelles", c.turret_dps ? nf(c.turret_dps) : ""],
        ["Dégâts des missiles", c.missile_damage ? nf(c.missile_damage) : ""],
      ]],
      ["Mobilité", [
        ["0 → vitesse max", c.zero_to_max ? `${nf(c.zero_to_max, 1)} s` : ""],
        ["Tangage / lacet / roulis", c.pitch ? `${nf(c.pitch)} / ${nf(c.yaw || 0)} / ${nf(c.roll || 0)} °/s` : ""],
      ]],
      ["Voyage", [
        ["Vitesse quantique", c.quantum_speed ? `${nf(c.quantum_speed)} Mm/s` : ""],
        ["Portée quantique", c.quantum_range ? `${nf(c.quantum_range, 1)} Gm` : ""],
        ["Préparation du saut", c.quantum_spool ? `${nf(c.quantum_spool, 1)} s` : ""],
        ["Carburant H / quantique", c.hydrogen_fuel || c.quantum_fuel ? `${nf(c.hydrogen_fuel || 0, 2)} / ${nf(c.quantum_fuel || 0, 2)} SCU` : ""],
      ]],
      ["Signatures", [
        ["EM / IR", c.em ? `${nf(c.em)} / ${nf(c.ir || 0)}` : ""],
        ["Section (CS)", c.cross_section ? nf(c.cross_section) : ""],
      ]],
    ];
    const out = [];
    for (const [title, lines] of sections) {
      const ok = lines.filter((l) => l[1]);
      if (ok.length) out.push(section(el("div", "grp-title", title), ...ok.map(row)));
    }
    jeu.replaceChildren(...out);
    credits.wiki = c.page || ""; showCredit();
  }
  function fill(st) {
    const lines = [
      ["Constructeur", st.manufacturer],
      ["Rôle", st.focus],
      ["Taille", SIZE_FR[st.size] || st.size],
      ["Dimensions", st.length ? `${nf(st.length, 1)} × ${nf(st.beam, 1)} × ${nf(st.height, 1)} m` : ""],
      ["Masse", st.mass ? `${nf(st.mass / 1000, 1)} t` : ""],
      ["Équipage", st.max_crew ? (st.min_crew && st.min_crew !== st.max_crew ? `${st.min_crew} à ${st.max_crew}` : String(st.max_crew)) : ""],
      ["Soute", st.cargo ? `${nf(st.cargo)} SCU` : st.cargo === undefined ? "" : "aucune"],
      ["Vitesse SCM / max", st.scm_speed ? `${nf(st.scm_speed)} / ${nf(st.max_speed || 0)} m/s` : ""],
      ["Armes", mounts(st.weapons, "")],
      ["Tourelles", mounts(st.turrets, "")],
      ["Missiles", mounts(st.missiles, " (lanceurs)")],
      ["Statut", STATUS_FR[st.status] || st.status],
    ].filter((l) => l[1]);
    fiche.replaceChildren(...lines.map(row));
    credits.rsi = st.name || ""; showCredit();
  }
  return { node, update() {
    const c = get(w.path) || "", n = (w.name_path ? get(w.name_path) : "") || "";
    setText(val, n || c || "—");
    const key = c + "|" + n;
    if (!c || key === shown) return;
    shown = key;
    fiche.replaceChildren(); jeu.replaceChildren(); credits = { rsi: "", wiki: null }; credit.textContent = "";
    const q = `c=${encodeURIComponent(c)}&n=${encodeURIComponent(n)}`;
    fetch(`/api/vaisseau/stats?${q}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((st) => { if (shown === key && st && !st.error) fill(st); })
      .catch(() => {});
    fetch(`/api/vaisseau/combat?${q}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((cb) => { if (shown === key && cb && !cb.error) fillCombat(cb); })
      .catch(() => {});
  } };
}
