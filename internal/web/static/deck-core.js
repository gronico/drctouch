// DRCTouch : cœur du mode Deck, sans DOM (testé sous Node : tests/deck).
// Lecture des valeurs du catalogue de StarDeck (deck.json, « fields »),
// mise en forme, seuils, états des interrupteurs, et choix automatique de la
// page selon la place du joueur (pilote, équipage, à pied, minage…).
// Règles reprises de StarDeck (Cloud Imperium Games) : sc-field-catalog
// format.rs et extract.rs, sc-streamdeck switching.rs et context.rs.
"use strict";

(function (root) {
  const NO_DATA = "—";
  const UNKNOWN = "INCONNU";

  const parentOf = (p) => p.slice(0, Math.max(0, p.lastIndexOf(".")));

  // ---------- Lecture ----------

  // Valeur brute d'un champ : { t: "num"|"bool"|"enum"|"str"|"gauge"|"avail", v, max, enabled }
  // ou null quand il n'y a pas de donnée. ctx = { values, present, optional }.
  function read(field, ctx) {
    if (!field) return null;
    if (field.extract) return extract(field.extract, ctx);
    const p = field.path, vals = ctx.values;
    if (field.kind === "Gauge") {
      const cur = vals[p + ".current"], max = vals[p + ".max"];
      if (cur === undefined && max === undefined && !ctx.present.has(p) && !ctx.present.has(parentOf(p))) return null;
      return { t: "gauge", v: num(cur), max: num(max) };
    }
    // Réglage { enabled, active } (IFCS) : enabled faux ou absent : coupé, ou pas installé, le jeu ne le distingue pas.
    if (vals[p + ".enabled"] !== undefined || vals[p + ".active"] !== undefined || (ctx.present.has(p) && field.kind === "Enum" && !(p in vals))) {
      return { t: "avail", enabled: vals[p + ".enabled"] === true, v: vals[p + ".active"] === true };
    }
    let v = vals[p];
    if (v === undefined) {
      if (ctx.optional && ctx.optional.has(p)) return null;
      if (!ctx.present.has(parentOf(p))) return null;
      if (field.kind === "Bool") return { t: "bool", v: false };
      if (field.kind === "Enum") return isAvailPath(p) ? { t: "avail", enabled: false, v: false } : { t: "enum", v: "UNSPECIFIED" };
      return { t: "num", v: 0 };
    }
    if (typeof v === "boolean") return { t: "bool", v };
    if (typeof v === "number") return { t: "num", v };
    if (typeof v === "string") {
      if (field.kind === "Enum" && /^[A-Z0-9_]+$/.test(v)) return { t: "enum", v };
      if (field.kind !== "Enum" && field.kind !== "Bool" && v !== "" && !Number.isNaN(Number(v))) return { t: "num", v: Number(v) }; // int64 en texte
      return { t: "str", v };
    }
    return null;
  }
  const num = (v) => (typeof v === "number" ? v : typeof v === "string" && v !== "" ? Number(v) : 0);
  const isAvailPath = (p) => p.startsWith("vehicle.flight.settings.ifcs_");

  // Valeurs calculées (extract.rs de StarDeck).
  function extract(name, ctx) {
    const vals = ctx.values;
    let m = /^ShieldFace\((\w+)\)$/.exec(name);
    if (m) {
      const faces = vals["vehicle.shields.faces"];
      const i = ["FRONT", "BACK", "LEFT", "RIGHT"].indexOf(m[1]);
      return Array.isArray(faces) && i >= 0 && i < faces.length ? { t: "num", v: num(faces[i]) } : null;
    }
    m = /^CountermeasureAmount\((\w+)\)$/.exec(name);
    if (m) {
      const list = vals["weapons.countermeasures"];
      if (!ctx.present.has("weapons")) return null;
      const c = Array.isArray(list) ? list.find((x) => x && x.type === m[1]) : null;
      return c ? { t: "num", v: num(c.amount) } : null;
    }
    m = /^FirstPresent\(([\w.]+),\s*([\w.]+)\)$/.exec(name);
    if (m) {
      if (ctx.present.has(m[1].split(".")[0])) return { t: "bool", v: vals[m[1]] === true };
      if (ctx.present.has(parentOf(m[2]))) return { t: "bool", v: vals[m[2]] === true };
      return null;
    }
    switch (name) {
      case "ReadyWeaponCount":
      case "TotalWeaponCount": {
        if (!ctx.present.has("weapons")) return null;
        const list = Array.isArray(vals["weapons.weapons"]) ? vals["weapons.weapons"] : [];
        return { t: "num", v: name === "TotalWeaponCount" ? list.length : list.filter((w) => w && w.ready_to_fire).length };
      }
      case "ActivePresetName": {
        const s = String(vals["weapons.preset_name"] || "").trim();
        return s ? { t: "str", v: s } : null;
      }
      case "LocationLocal":
      case "LocationSystem": {
        const h = vals["actor.state.location.hierarchy"];
        if (!Array.isArray(h) || !h.length) return null;
        const n = name === "LocationLocal" ? h[h.length - 1] : h[0];
        return { t: "str", v: (n && (n.display_name || n.id)) || "" };
      }
      case "LocationJurisdiction": {
        const n = vals["actor.state.location.jurisdiction.display_name"] || vals["actor.state.location.jurisdiction.id"];
        return n ? { t: "str", v: n } : null;
      }
    }
    return null;
  }

  // Préfixes d'abonnement nécessaires à un champ.
  function needs(field) {
    if (!field) return [];
    // Le jeu omet un booléen faux : sans son groupe, « faux » se confondrait avec « pas de donnée ».
    if (field.path && field.kind === "Bool" && parentOf(field.path).includes(".")) return [parentOf(field.path)];
    if (field.path) return [field.path];
    const x = field.extract || "";
    if (x.startsWith("ShieldFace")) return ["vehicle.shields.faces"];
    if (x.startsWith("Countermeasure")) return ["weapons.countermeasures"];
    if (x.includes("WeaponCount")) return ["weapons.weapons"];
    if (x === "ActivePresetName") return ["weapons.preset_name"];
    if (x.startsWith("Location")) return ["actor.state.location"];
    const m = /^FirstPresent\(([\w.]+),\s*([\w.]+)\)$/.exec(x);
    if (m) return [m[1], m[2]];
    return [];
  }

  // ---------- Mise en forme (format.rs) ----------

  // surface : "key" (touche : court, sans unité sauf %) ou "touch" (bande tactile : complet, avec unité).
  function format(field, raw, surface) {
    if (!raw) return NO_DATA;
    const text = full(field, raw, surface || "key");
    if ((surface || "key") === "key" && field.short && field.short[text]) return field.short[text];
    return text;
  }

  function full(field, raw, surface) {
    switch (raw.t) {
      case "num": case "gauge": return numeric(field, raw.v, surface);
      case "bool": { const w = raw.v ? "ON" : "OFF"; return (field.words && field.words[raw.v ? "on" : "off"]) || w; }
      case "avail": return raw.enabled && raw.v ? "ON" : "OFF";
      case "str": { const s = String(raw.v).trim(); return s || field.zero_sentinel || NO_DATA; }
      case "enum": {
        if (field.words && field.words[raw.v]) return field.words[raw.v];
        if (raw.v === "UNSPECIFIED") return field.zero_sentinel || UNKNOWN;
        return String(raw.v).replace(/_/g, " ");
      }
    }
    return NO_DATA;
  }

  function numeric(field, raw, surface) {
    const compact = surface === "key" ? field.compact : null;
    if (raw === 0 && field.zero_sentinel) return field.zero_sentinel;
    const s = field.sentinel;
    if (s) {
      if (s.also_non_finite && !Number.isFinite(raw)) return s.render;
      if (s.abs_ge !== undefined && Math.abs(raw) >= s.abs_ge) return s.render;
    }
    if (!Number.isFinite(raw)) return NO_DATA;
    if (field.levels && field.levels.length) return field.levels[Math.min(field.levels.length - 1, Math.max(0, Math.floor(raw)))];
    let v = raw;
    if (field.transform && field.transform.multiply !== undefined) v *= field.transform.multiply;
    if (field.deadband !== undefined && Math.abs(v) < field.deadband) v = 0;
    if (compact && compact.style === "SiSuffix") return siSuffix(v);
    let precision = (compact && compact.precision !== undefined ? compact.precision : field.precision) || 0;
    let suffix = "";
    const sum = field.summarize;
    if (sum === "duration") return duration(v);
    if (sum === "distance") return distance(v, surface === "key");
    if (sum && typeof sum === "object" && Math.abs(v) >= sum.threshold) {
      v /= sum.divisor; suffix = sum.suffix;
      precision = compact && compact.summarize_precision !== undefined ? compact.summarize_precision : sum.precision;
    }
    let out = fixed(v, precision, field.kind === "Count" && !suffix) + suffix;
    if (!suffix && field.unit && (surface !== "key" || field.unit === "%")) {
      out += (/^[°%]/.test(field.unit) ? "" : " ") + field.unit;
    }
    return out;
  }

  function fixed(v, precision, group) {
    if (!Number.isFinite(v)) return NO_DATA;
    let s = (Math.round(v * 10 ** precision) / 10 ** precision).toFixed(precision);
    if (/^-0(\.0*)?$/.test(s)) s = s.slice(1);
    if (group) {
      const [i, d] = s.split(".");
      s = i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (d !== undefined ? "." + d : "");
    }
    return s;
  }

  // Sans décimales nulles, pour un petit cadre : « 72.0 » devient « 72 », « 37.2 » reste.
  const trimZeros = (text) => text.replace(/\.0+(?=\D*$)/, "");

  function siSuffix(v) {
    const SUF = ["", "k", "M", "B", "T"];
    const sign = v < 0 ? "-" : "";
    let m = Math.abs(v), step = 0;
    while (m >= 1000 && step + 1 < SUF.length) { m /= 1000; step++; }
    if (step === 0) return fixed(v, 0, false);
    let p = m >= 100 ? 0 : m >= 10 ? 1 : 2;
    let r = Number(m.toFixed(p));
    if (r >= 1000 && step + 1 < SUF.length) { m /= 1000; step++; p = 2; r = Number(m.toFixed(p)); }
    return sign + r.toFixed(r >= 100 ? 0 : r >= 10 ? Math.min(p, 1) : p) + SUF[step];
  }

  function duration(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    const two = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
  }

  function distance(metres, compact) {
    const m = metres > 0 ? metres : 0;
    const gap = compact ? "" : " ";
    if (m >= 1e9) return (m / 1e9).toFixed(2) + gap + "Gm";
    if (m >= 1e6) return (m / 1e6).toFixed(2) + gap + "Mm";
    if (m >= 1e3) return (m / 1e3).toFixed(1) + gap + "km";
    return m.toFixed(0) + gap + "m";
  }

  // ---------- Grandeurs pour les jauges ----------

  // Valeur affichée en nombre (après transform), pour les seuils.
  function shownNumber(field, raw) {
    if (!raw) return null;
    if (raw.t === "gauge") return raw.max > 0 ? (raw.v / raw.max) * 100 : raw.v;
    if (raw.t !== "num" || !Number.isFinite(raw.v)) return null;
    let v = raw.v;
    if (field.transform && field.transform.multiply !== undefined) v *= field.transform.multiply;
    return v;
  }

  // Remplissage de 0 à 1 pour une barre ou un anneau ; null si la valeur n'a pas d'échelle.
  function ratio(field, raw, settings) {
    if (!raw) return null;
    const st = settings || {};
    if (raw.t === "gauge") {
      if (st.range_max !== undefined) return clamp01((raw.v - Number(st.range_min || 0)) / (Number(st.range_max) - Number(st.range_min || 0)));
      return raw.max > 0 ? clamp01(raw.v / raw.max) : null;
    }
    if (raw.t === "bool") return raw.v ? 1 : 0;
    if (raw.t !== "num") return null;
    if (st.range_max !== undefined) {
      const v = shownNumber(field, raw);
      return clamp01((v - Number(st.range_min || 0)) / (Number(st.range_max) - Number(st.range_min || 0)));
    }
    if (field.kind === "Ratio01") return clamp01(raw.v);
    if (field.transform && field.transform.multiply === 100) return clamp01(raw.v);
    return null;
  }
  const clamp01 = (x) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : null);

  // Seuil franchi : "", "warning", "danger" ou "critical" (low : à la valeur ou
  // en dessous ; high : à la valeur ou au-dessus). Les seuils de la touche
  // remplacent ceux du catalogue. Un oui ou non (RESPIR) a le sien par état : « alarm » { on, off }.
  function level(field, raw, settings) {
    if (raw && raw.t === "bool" && field.alarm) return field.alarm[raw.v ? "on" : "off"] || "";
    const v = shownNumber(field, raw);
    if (v === null) return "";
    const low = (settings && settings.low) || field.low, high = (settings && settings.high) || field.high;
    for (const name of ["critical", "danger", "warning"]) {
      if (low && low[name] !== undefined && v <= low[name]) return name;
      if (high && high[name] !== undefined && v >= high[name]) return name;
    }
    return "";
  }

  // ---------- Interrupteurs ----------

  // État d'un interrupteur : on, off, deploying, retracting, na (pas installé), unknown.
  function toggleState(field, raw) {
    if (!raw) return "unknown";
    let s;
    switch (raw.t) {
      case "avail":
        if (!raw.enabled) return "off"; // le jeu omet un réglage coupé : rien ne le distingue d'un réglage pas installé. Jamais inversé (DÉCOUPLÉ)
        s = raw.v ? "on" : "off"; break;
      case "bool": s = raw.v ? "on" : "off"; break;
      case "num": s = raw.v ? "on" : "off"; break;
      case "enum":
        s = { DEPLOYED: "on", RETRACTED: "off", DEPLOYING: "deploying", RETRACTING: "retracting",
          OPENED: "on", CLOSED: "off", LOCKED: "on", UNLOCKED: "off" }[raw.v] || "unknown";
        break;
      default: s = "unknown";
    }
    if (field.invert) s = { on: "off", off: "on", deploying: "retracting", retracting: "deploying" }[s] || s;
    return s;
  }

  // État d'une action sans champ à elle, pour son interrupteur à bascule : RAVITAIL allumé dans ce mode ; HUD AVANCÉ, réglé
  // à part par le jeu en SCM et en NAV : celui du mode maître en cours.
  const ACTION_STATE = {
    v_set_refuel_mode: { needs: ["actor.state.operator_mode"], state: ({ values }) => { const m = values["actor.state.operator_mode"]; return m ? (m === "REFUEL" ? "on" : "off") : "unknown"; } },
    v_flight_advanced_hud_toggle: { needs: ["vehicle.master_mode", "vehicle.flight.settings"], state: (ctx) => {
      const path = "vehicle.flight.settings.advanced_hud_enabled_" + (ctx.values["vehicle.master_mode.current"] === "NAVIGATION" ? "nav" : "scm");
      return toggleState({}, read({ path, kind: "Bool" }, ctx));
    } },
  };

  // Voyant (annonciateur) : off, nominal, minor, major ; flash pour les états clignotants.
  function annunciator(raw) {
    const v = raw && raw.t === "enum" ? raw.v : "UNSPECIFIED";
    return {
      NOMINAL: { lamp: "nominal", flash: false }, OFF: { lamp: "off", flash: false },
      MINOR_FLASHING: { lamp: "minor", flash: true }, MINOR_ON: { lamp: "minor", flash: false },
      MAJOR_FLASHING: { lamp: "major", flash: true }, MAJOR_ON: { lamp: "major", flash: false },
    }[v] || { lamp: "unknown", flash: false };
  }

  // Nom d'un voyant dans le bloc de PILOTE : celui du cockpit (PWR, WPN, QTM…), tiré de son chemin.
  function lampName(field) {
    const id = String((field && field.path) || "").split(".").pop();
    return id === "qdrv" ? "QTM" : id.toUpperCase();
  }
  // État d'un voyant en toutes lettres, pour le nom accessible.
  const LAMP_FR = { off: "éteint", nominal: "normal", minor: "à surveiller", major: "grave", unknown: "pas de donnée" };

  // Places de la grille : les touches larges (« w » cases, bloc de voyants), par place, et les places
  // qu'elles couvrent. Coupées au bord de la grille ; une touche de la zone Mode OP a toujours une case.
  function wideKeys(keys, columns, zone) {
    const span = new Map(), tall = new Map(), covered = new Set();
    for (const k of keys) {
      const n = Math.min(Math.floor(Number(k.w)) || 1, columns - k.x), h = Math.max(1, Math.floor(Number(k.h)) || 1);
      if ((n < 2 && h < 2) || zone.has(placeOf(k))) continue;
      if (n > 1) span.set(placeOf(k), n);
      if (h > 1) tall.set(placeOf(k), h);
      for (let j = 0; j < h; j++) for (let i = 0; i < n; i++) if (i || j) covered.add(placeOf({ x: k.x + i, y: k.y + j }));
    }
    return { span, tall, covered };
  }

  // Boucliers par face (vehicle.shields.faces : avant, arrière, gauche, droite), chacune de 0 à 1 ou null. Deux faces : avant et
  // arrière ; une seule : le même niveau tout autour.
  const FACES = ["front", "back", "left", "right"];
  function shieldFaces(list) {
    const v = (Array.isArray(list) ? list : []).slice(0, 4).map((x) => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : null));
    return { count: v.length, ...Object.fromEntries(FACES.map((f, i) => [f, v.length === 1 ? v[0] : v[i] ?? null])) };
  }
  // Niveau d'un bouclier, écrit : le jeu s'arrête à 1, même renforcé au-delà ; « MAX » donc, sauf avec un seul bouclier, où rien ne se répartit.
  function shieldText(v, count) {
    if (v === null) return NO_DATA;
    const p = Math.round(v * 100);
    return p >= 100 && count > 1 ? "MAX" : p + "%";
  }
  // Un arc se vide de ses deux bouts vers son milieu : « stroke-dasharray » et « stroke-dashoffset » d'un tracé long de 100. Presque vide, il
  // reste une petite barre au centre ; clair, puis orange sous 70 %, rouge sous 25 %.
  function shieldArc(v) {
    if (!v) return { dash: "0 200", offset: -50, level: v === 0 ? "danger" : "" };
    const p = Math.max(3, Math.round(v * 1000) / 10);
    return { dash: `${p} 200`, offset: +((p - 100) / 2).toFixed(2), level: Math.round(v * 100) < 25 ? "danger" : Math.round(v * 100) < 70 ? "warning" : "" };
  }
  // Contre-mesures restantes (weapons.countermeasures) : leurres et bruit, null si le jeu ne les donne pas.
  function countermeasures(list) {
    const left = (type) => { const c = (Array.isArray(list) ? list : []).filter((x) => x && String(x.type).endsWith(type) && Number.isFinite(x.amount)); return c.length ? c.reduce((n, x) => n + x.amount, 0) : null; };
    return { decoy: left("DECOY"), noise: left("NOISE") };
  }

  // ---------- Place du joueur (context.rs) ----------

  // Régime : on_foot, eva, vehicle_atmo, vehicle_space, unknown ; siège : pilot, gunner, crew, null.
  // hasUnder(groupe) dit si le groupe contient au moins une valeur ; la page le sait déjà
  // (values-core.js), sinon on parcourt toutes les valeurs.
  function place(values, lastVehicle, hasUnder) {
    hasUnder = hasUnder || ((group) => Object.keys(values).some((k) => k.startsWith(group + ".")));
    if (!hasUnder("actor")) return { regime: "unknown", seat: null, operator: null };
    const loco = values["actor.state.locomotion"];
    if (loco === "ON_FOOT") return { regime: "on_foot", seat: null, operator: null };
    if (loco === "EVA") return { regime: "eva", seat: null, operator: null };
    if (loco !== "SEATED") return { regime: "unknown", seat: null, operator: null };
    const role = { PILOT: "pilot", GUNNER: "gunner", CREW: "crew" }[values["actor.state.crew_role"]] || null;
    const op = values["actor.state.operator_mode"] || null;
    return { regime: vehicleRegime(values, lastVehicle, hasUnder), seat: role, operator: role ? op : null };
  }

  function vehicleRegime(values, lastVehicle, hasUnder) {
    const type = values["vehicle.type"];
    if (type === "GROUND" || type === "GRAVLEV" || type === "BOAT") return "vehicle_atmo";
    if (!hasUnder("vehicle.flight.instruments")) return lastVehicle && lastVehicle.startsWith("vehicle_") ? lastVehicle : "vehicle_atmo";
    const alt = values["vehicle.flight.instruments.altitude"];
    return typeof alt === "number" && Math.abs(alt) < 1e6 ? "vehicle_atmo" : "vehicle_space";
  }

  // Suit la place du joueur avec les délais de StarDeck : une nouvelle place
  // n'est retenue qu'après switch_ms (1 s), ou altitude_ms (3 s) pour un
  // passage atmosphère ↔ espace sans changement de siège.
  // published suit tout, mode opérateur compris (zone Mode OP). seated ne change qu'avec une vraie nouvelle
  // place : c'est elle qui choisit la page.
  class Tracker {
    constructor(rules) {
      this.rules = rules || {};
      this.published = { regime: "unknown", seat: null, operator: null };
      this.pending = null;
      this.lastVehicle = null;
      this.first = true;
      this.seated = this.published;
    }
    // Nouvelle place : à pied, EVA, ou un autre siège. Pas le mode opérateur, ni un siège ou une place vide,
    // ni l'atmosphère (sauf si deck.json donne une page à l'espace).
    moved(p) {
      const old = this.seated, veh = (x) => x.regime.startsWith("vehicle_");
      if (p.regime === "unknown") return false;
      if (!veh(p) || !veh(old)) return p.regime !== old.regime;
      return (p.seat !== null && p.seat !== old.seat) || (p.regime !== old.regime && named(this.rules.space) !== null);
    }
    retain(p) {
      this.published = p;
      this.pending = null;
      const moved = this.moved(p);
      if (moved) this.seated = p;
      return moved;
    }
    // Renvoie true quand la place change.
    observe(values, now, hasUnder) {
      const p = place(values, this.lastVehicle, hasUnder);
      if (p.regime.startsWith("vehicle_")) this.lastVehicle = p.regime;
      else if (p.regime === "on_foot" || p.regime === "eva") this.lastVehicle = null;
      const same = (a, b) => a.regime === b.regime && a.seat === b.seat && a.operator === b.operator;
      // Première trame : la place est retenue tout de suite (pas d'attente à l'ouverture).
      if (this.first && p.regime !== "unknown") { this.first = false; return this.retain(p); }
      if (same(p, this.published)) { this.pending = null; return false; }
      if (!this.pending || !same(this.pending.place, p)) this.pending = { place: p, since: now };
      const crosses = this.published.regime.startsWith("vehicle_") && p.regime.startsWith("vehicle_") && p.regime !== this.published.regime;
      const sameSeat = p.seat === this.published.seat && p.operator === this.published.operator;
      const wait = crosses && sameSeat ? (this.rules.altitude_ms ?? 3000) : crosses ? Math.max(this.rules.altitude_ms ?? 3000, this.rules.switch_ms ?? 1000) : (this.rules.switch_ms ?? 1000);
      if (now - this.pending.since < wait) return false;
      return this.retain(p);
    }
  }

  // Moteur quantique : état pour la couleur (data-state) et texte de la touche. Le jeu omet l'état
  // éteint : dans un vaisseau, « absent » veut dire « off » ; hors d'un vaisseau, on ne sait pas.
  const QUANTUM = { OFF: "OFF", IDLE: "PRÊT", ALIGNING: "ALIGN", TRAVELING: "EN ROUTE", COOLDOWN: "REFROID" };
  function quantum(state, inVehicle) {
    if (Object.prototype.hasOwnProperty.call(QUANTUM, state)) return { state: state.toLowerCase(), text: QUANTUM[state] };
    return inVehicle ? { state: "off", text: "OFF" } : { state: "unknown", text: "---" };
  }

  // ---------- État de la façade ----------

  // « offline » sans liaison avec le jeu (ou avec le PC) ; « stale » (FIGÉ) quand le PC annonce un
  // flux figé (« stalled »), ou quand la liaison est là mais que le PC n'a rien envoyé depuis staleS
  // secondes ; « live » sinon. lastMessage est l'heure du dernier message du PC, quel qu'il soit : il
  // n'envoie aucune valeur quand rien ne change (menu du jeu), mais répond à la page toutes les
  // 2 secondes (« pong »). D'où 3 secondes au moins, quel que soit le réglage de deck.json.
  function faceState(link, lastMessage, now, staleS) {
    if (link === "stalled") return "stale";
    if (link !== "connected") return "offline";
    return lastMessage > 0 && now - lastMessage > Math.max(3, staleS || 5) * 1000 ? "stale" : "live";
  }

  // ---------- Règles de page (switching.rs) ----------

  const named = (x) => (x && x !== "same" && x !== "none" ? x : null);
  const orFallback = (x, fb) => (x === "same" ? fb : named(x));

  // Pages voulues pour une place : { sub, seat, seatFallback } ou null (pas d'avis).
  function resolve(rules, p) {
    const r = rules || {};
    const crewPage = orFallback(r.crew, named(r.pilot));
    let seat = null, fb = null;
    const veh = p.regime === "vehicle_atmo" || p.regime === "vehicle_space";
    if (veh && p.seat === "pilot") seat = p.regime === "vehicle_space" ? orFallback(r.space, named(r.pilot)) : named(r.pilot);
    else if (veh && p.seat === "crew") seat = crewPage;
    else if (veh && p.seat === "gunner") {
      if (r.gunner === "same") seat = crewPage;
      else if (r.gunner === "none") seat = null;
      else { seat = named(r.gunner); fb = crewPage; }
    } else if (p.regime === "on_foot") seat = named(r.on_foot);
    else if (p.regime === "eva") seat = orFallback(r.eva, named(r.on_foot));
    else return null;
    let sub = null;
    if (p.seat && (p.seat === "pilot" || r.submodes_from_crew !== false)) {
      sub = { MINING: named(r.mining), SALVAGE: named(r.salvage), SCANNING: named(r.scanning) }[p.operator] || null;
    }
    return { sub, seat, seatFallback: fb };
  }

  // Page à montrer sur un modèle : la première des pages voulues qu'il possède ;
  // null = rester sur la page actuelle.
  function pickPage(deck, res) {
    if (!res || !deck) return null;
    const has = (n) => n && deck.pages.some((p) => p.name === n && !p.folder);
    for (const n of [res.sub, res.seat, res.seatFallback]) if (has(n)) return n;
    return null;
  }

  // Texte d'une touche : la police baisse jusqu'à 8 pour tenir dans la largeur ; plus long encore,
  // le texte est coupé avec « … » au lieu de déborder. Un caractère gras fait 0,62 fois la police.
  // min : une autre limite que 8, pour un nom à lire en entier dans peu de place. look : la police d'un habillage (deck-svg.js) ; scale règle la taille, em(texte) donne la vraie largeur, police 1.
  function fitText(t, base, width, look, min) {
    const text = String(t === null || t === undefined ? "" : t), chars = [...text], CHAR = 0.62, MIN = min || 8;
    if (look) {
      const big = base * look.scale, size = Math.round(Math.min(big, Math.max(Math.min(MIN - 1, big), width / Math.max(look.em(text), 0.01))) * 10) / 10;
      let cut = chars.length, shown = text;
      while (cut > 1 && look.em(shown) * size > width + 0.5) shown = chars.slice(0, --cut).join("").trimEnd() + "…";
      return { text: shown, size };
    }
    if (chars.length * base * CHAR <= width) return { text, size: base };
    const size = Math.max(MIN, Math.floor(width / (chars.length * CHAR))), room = Math.floor(width / (size * CHAR));
    return { text: chars.length > room ? chars.slice(0, Math.max(1, room - 1)).join("").trimEnd() + "…" : text, size };
  }

  // Ancien identifiant d'un modèle : encore dans un deck.json personnalisé ou le choix gardé par un appareil.
  const modelId = (id) => (id === "plus-xl" ? "tablette" : id);
  // DRCTouch livre deux modèles et choisit d'après l'appareil (modelFor). Seul un deck.json
  // personnalisé en a d'autres : le choix du modèle s'affiche alors.
  const ownModels = (decks) => decks.some((d) => d.id !== "tablette" && d.id !== "mobile");
  // Modèle choisi sur cet appareil, réenregistré sous son nouvel identifiant ; "" : automatique.
  // Sans modèle personnalisé, un ancien choix ne compte plus : il est effacé.
  function savedModel(decks, storage, key) {
    const old = storage.getItem(key) || "", id = modelId(old);
    if (!ownModels(decks)) { if (old) storage.removeItem(key); return ""; }
    if (id !== old) storage.setItem(key, id);
    return id;
  }

  // Logo d'un habillage : dans les deux premières cases vides voisines du haut de PILOTE, sur une grille large ; null : aucune place.
  function logoPlace(page, columns, isEmpty) {
    if (page.name !== "Flight" || columns < 8) return null;
    for (let x = 0; x + 1 < columns; x++) if (isEmpty(x, 0) && isEmpty(x + 1, 0)) return { x, high: isEmpty(x, 1) && isEmpty(x + 1, 1) };
    return null;
  }

  // Zone Mode OP : les places d'une page dont les touches changent avec le mode opérateur du jeu.
  // « modes » donne les touches de ces places pour chaque mode (MISSILE, MINING, SALVAGE, SCANNING). Une place
  // que le mode ne cite pas, un mode absent de « modes » ou inconnu : la touche de la page (« keys »).
  const placeOf = (k) => k.x + "," + k.y;
  const zoneMode = (page, operator) => (operator && Object.prototype.hasOwnProperty.call(page.modes || {}, operator) ? operator : "");
  function modeKeys(page, operator) {
    const mode = zoneMode(page, operator);
    if (!mode) return page.keys;
    const at = new Set(page.modes[mode].map(placeOf));
    return [...page.keys.filter((k) => !at.has(placeOf(k))), ...page.modes[mode]];
  }
  // Toutes les touches d'une page, affichées ou non : celles des modes, et celles d'un bloc MODE OP (ses « keys » et « modes »).
  const pageKeys = (page) => [...(page.keys || []), ...Object.values(page.modes || {}).flat()].flatMap((k) => (k.modes ? [k, ...pageKeys(k)] : [k]));
  const zonePlaces = (page) => new Set(Object.values(page.modes || {}).flat().map(placeOf));

  // Dernière rangée qui a une touche, plus une.
  const keyRows = (page) => Math.max(1, ...page.keys.map((k) => k.y + (k.h || 1)));
  // Rangées dessinées : celles de la grille ; sous les touches d'une page à cartes (« cards » : DIVERS), les cartes prennent la suite.
  const gridRows = (m, page) => (page.cards ? keyRows(page) : pageGrid(m, page).rows);
  // Touches d'un groupe (« groups » d'une page : les émotes d'À PIED), posées à la suite sous celles de la page.
  function groupKeys(page, columns, group) {
    const top = keyRows(page);
    return group.keys.map((k, i) => ({ ...k, x: i % columns, y: top + Math.floor(i / columns) }));
  }

  // Onglets du bloc MODE OP (BORD, Tablette) : le mode du jeu et sa commande directe. MISSILES n'en a pas.
  // NAV réunit le vol et la navigation quantique (« also ») : allumé dans les deux, il demande le vol.
  // TOURELLE est un témoin (« lamp ») : le jeu n'a pas de commande pour ce mode, on y passe en prenant une tourelle.
  const MODE_TABS = [
    { mode: "FLIGHT", also: "QUANTUM_NAVIGATION", label: "NAV", action: "v_set_flight_mode" }, { mode: "COMBAT", action: "v_set_guns_mode" },
    { mode: "MISSILE", label: "MISSILES", glyph: "5-modes/missiles_mode__missile_bomb.svg" }, { mode: "SCANNING", action: "v_set_scan_mode" },
    { mode: "MINING", action: "v_set_mining_mode" }, { mode: "SALVAGE", action: "v_set_salvage_mode" },
    { mode: "REFUEL", action: "v_set_refuel_mode" },
    { mode: "TURRET", label: "TOURELLE", glyph: "4-seat/v_enter_remote_turret__icon_common_turret.svg", lamp: true },
  ];
  const modeTab = (mode) => MODE_TABS.find((t) => !!mode && (t.mode === mode || t.also === mode)); // l'onglet d'un mode du jeu
  // Choix d'un onglet. MISSILES : CANONS, puis « mode suivant » une seule fois, quand le jeu annonce CANONS (ms au plus).
  // press(action) envoie ce second appui ; clock : set, clear. step : "guns" (CANONS demandé) ou "next" (mode suivant demandé).
  class ModeJump {
    constructor(press, clock, ms = 1000) { Object.assign(this, { press, clock, ms, mode: null, step: "", timer: 0 }); }
    wait(step) { this.stop(); this.step = step; this.timer = this.clock.set(() => { this.step = ""; }, this.ms); }
    stop() { if (this.step) this.clock.clear(this.timer); this.step = ""; }
    // Onglet touché : l'action à envoyer, null pour rien. Un autre onglet annule la suite de MISSILES, sauf un témoin.
    tap(mode) {
      const busy = !!this.step, tab = modeTab(mode), here = modeTab(this.mode) === tab;
      if (tab.lamp) return null; // témoin : sans effet, même sur la suite de MISSILES
      if (mode === "MISSILE" ? busy || here : !busy && here) return null;
      this.stop();
      if (mode !== "MISSILE") return tab.action;
      if (this.mode === "COMBAT") { this.wait("next"); return "v_operator_mode_cycle_forward"; }
      this.wait("guns");
      return "v_set_guns_mode";
    }
    // Mode annoncé par le jeu.
    see(mode) {
      if (mode === this.mode) return;
      this.mode = mode;
      if (this.step === "guns" && mode === "COMBAT") { this.wait("next"); this.press("v_operator_mode_cycle_forward"); }
      else if (this.step === "next") this.stop();
    }
  }

  // Touches qui ne servent que dans certains modes opérateur : le jeu les refuse dans les autres, leur place y
  // reste vide. Seule liste, touche par touche (son champ, et les modes où elle est montrée).
  const GUNS = ["COMBAT"]; // MODE OP : CANONS, aux commandes comme en tourelle
  const ONLY_IN = { wpn_gimbal: GUNS, wpn_stagger: GUNS, wpn_prec_lines: GUNS, wpn_single_pip: GUNS, wpn_lag_pip: GUNS, wpn_pip_fade: GUNS, wpn_magnified: GUNS };
  // Dans une tourelle habitée (siège « gunner »), le jeu refuse les commandes du vaisseau : ces pages n'y gardent
  // que la visée, les touches du mode opérateur, ces actions, et ce qui sert à lire ou à changer de page.
  const TURRET = { pages: ["Ship", "Settings"], actions: ["v_self_destruct", "v_emergency_exit", "v_enter_remote_turret_1", "v_enter_remote_turret_2", "v_enter_remote_turret_3"], buttons: ["turret_exit"], kinds: ["gauge", "gauge-pair", "annunciators", "operator-mode", "mode-tabs", "action-row", "weapon-rack", "folder", "back"] };
  const turretKeeps = (k) => Object.prototype.hasOwnProperty.call(ONLY_IN, k.field) || TURRET.actions.includes(k.game_action) || TURRET.buttons.includes(k.button) || TURRET.kinds.includes(k.kind);
  // Énergie du vaisseau coupée : ces touches ne font rien, leur place reste vide. Sur BORD : la rangée Mode OP, la liste des armes, AMARRAGE et HÉLER.
  const NO_POWER = {
    Flight: { fields: ["gear", "vtol", "transformation", "lights", "light_amp"], actions: ["v_target_hail", "v_invoke_ping", "v_toggle_docking_request"], kinds: ["master-mode", "quantum-drive", "operator-mode", "switch-row"] },
    Ship: { fields: Object.keys(ONLY_IN), actions: ["v_target_hail", "v_toggle_docking_request"], kinds: ["operator-mode", "mode-tabs", "weapon-rack"] },
  };
  const needsPower = (k, n) => !!n && (n.fields.includes(k.field) || n.actions.includes(k.game_action) || n.kinds.includes(k.kind));
  // Vrai seulement si le jeu dit les centrales éteintes ; faux s'il ne dit rien (à pied, pas connecté).
  const powerOff = (ctx) => { const r = read({ path: "vehicle.power.powerplants", kind: "Bool" }, ctx); return !!r && r.v === false; };
  // Mode et siège inconnus (à pied, jeu pas connecté) : tout est montré.
  function keyShown(k, operator, seat, page, noPower) {
    if (noPower && page && needsPower(k, NO_POWER[page.name])) return false;
    if (seat === "gunner" && page && TURRET.pages.includes(page.name) && !turretKeeps(k) && !Object.values(page.modes || {}).some((keys) => keys.includes(k))) return false;
    return !operator || operator === "UNSPECIFIED" || !Object.prototype.hasOwnProperty.call(ONLY_IN, k.field) || ONLY_IN[k.field].includes(operator);
  }

  // Molettes d'un modèle : null sans molettes ; knobs = boutons de molette (◀ ● ▶)
  // dessinés sous les bandes tactiles ; strip = hauteur des bandes, en touches.
  // La Tablette n'a que ses bandes tactiles : elles prennent la place des boutons.
  // Une seule bande sur la page : elle est basse (low), onglets et valeurs sur une ligne.
  // La zone INSTRUMENTS, à regarder seulement, a sa propre hauteur : une ligne très fine, nom et valeur côte à côte.
  // Une page sans molette (dials) laisse toute la place aux touches.
  function dialLayout(m, page) {
    if (!m || !m.encoders || (page && !(page.dials || []).length)) return null;
    const knobs = m.id !== "tablette";
    const alone = !knobs && !!page && page.dials.length === 1;
    if (alone && page.dials[0].dial === "instruments") return { knobs, low: false, strip: 0.37 };
    const low = alone;
    return { knobs, low, strip: knobs ? 1.35 : low ? 0.6 : 1.66 };
  }

  // Grille d'une page : celle du modèle, sauf si la page a la sienne (columns, rows).
  const pageGrid = (m, page) => ({ columns: (page && page.columns) || m.columns, rows: (page && page.rows) || m.rows });

  // Taille de la façade en unités de touche : touches, espaces de 0,12, bord de
  // 0,12 de chaque côté ; molettes : espace, bande, puis boutons (0,12 + 0,75).
  // Sans page : celle du modèle.
  function faceUnits(m, page) {
    const dl = dialLayout(m, page), { columns, rows } = pageGrid(m, page), tabs = hasTabs(page) ? TABS : 0;
    return {
      across: columns + (columns - 1) * 0.12 + 0.24,
      down: rows + (rows - 1) * 0.12 + 0.24 + (dl ? 0.18 + dl.strip + (dl.knobs ? 0.12 + 0.75 : 0) : 0) + tabs,
    };
  }

  // Bloc MODE OP : sa rangée a ses onglets en plus, 0,6 touche et jamais moins de 44 px (style.css, --tabs), avec 10 px pour les traits.
  const TABS = 0.6, TABS_MIN = 44, TABS_LINES = 10;
  const hasTabs = (page) => !!page && (page.keys || []).some((k) => k.kind === "mode-tabs" && k.y === 0);

  // Taille d'une touche, en px, pour que la façade tienne dans w × h.
  function keySize(m, page, w, h) {
    const { across, down } = faceUnits(m, page), high = hasTabs(page) ? Math.min((h - TABS_LINES) / down, (h - TABS_LINES - TABS_MIN) / (down - TABS)) : h / down;
    return Math.max(40, Math.min(150, Math.floor(Math.min(w / across, high))));
  }

  // Les trois boutons d'une molette (◀ ● ▶) tiennent-ils sous sa bande, à 44 px au moins chacun ?
  // width : largeur disponible pour la façade, k : taille d'une touche.
  const KNOBS_MIN_W = 3 * 44 + 2 * 6;
  function knobsFit(m, width, k) {
    if (!m.encoders) return true;
    return (width - k * (0.24 + (m.encoders - 1) * 0.12)) / m.encoders >= KNOBS_MIN_W;
  }

  // Modèle d'un appareil : Mobile sur un téléphone, Tablette sinon. S'il manque (deck.json
  // personnalisé) : le plus grand des modèles qui n'ont pas plus de touches que lui, sans molettes
  // de préférence ; à défaut, le plus petit.
  const MODEL_KEYS = { mobile: 27, tablette: 32 };
  function modelFor(decks, phone) {
    const id = phone ? "mobile" : "tablette", exact = decks.find((d) => d.id === id);
    if (exact) return exact;
    const size = (d) => d.columns * d.rows, dials = (d) => (d.encoders ? 1 : 0);
    const sorted = [...decks].sort((x, y) => size(y) - size(x) || dials(x) - dials(y));
    return sorted.find((d) => size(d) <= MODEL_KEYS[id]) || sorted[sorted.length - 1];
  }

  // Page debout : un modèle qui a « fold » (nombre de colonnes) replie sa grille par blocs de cette
  // largeur, posés l'un sous l'autre dans l'ordre (gauche, centre, droite). Sans fold, ou page
  // couchée : le modèle tel quel. La rangée Mode OP du haut d'une page (BORD) se replie à part : ses touches
  // restent ensemble, au-dessus des autres. Une page peut avoir son propre « fold ».
  function fold(m, portrait) {
    if (!portrait || !m || !(m.fold > 0)) return m;
    const turned = (g, n) => ({ columns: Math.min(n, g.columns), rows: Math.ceil(g.columns / n) * g.rows });
    return {
      ...m, ...turned(m, m.fold),
      pages: m.pages.map((p) => {
        const n = p.fold > 0 ? p.fold : m.fold, g = pageGrid(m, p), top = zonePlaces(p).size && [...zonePlaces(p)].every((at) => at.endsWith(",0")) ? 1 : 0, base = p.cards ? keyRows(p) : g.rows - top, blocks = Math.ceil(g.columns / n);
        const row = (k, part) => (k.y < top ? part : blocks * top + part * base + k.y - top);
        const move = (keys) => keys.map((k) => ({ ...k, x: k.x % n, y: row(k, Math.floor(k.x / n)) }));
        const modes = p.modes && { modes: Object.fromEntries(Object.entries(p.modes).map(([mode, keys]) => [mode, move(keys)])) };
        return { ...p, ...turned(g, n), keys: move(p.keys), ...modes };
      }),
    };
  }

  // Page à montrer sur un modèle : celle qui porte ce nom, sinon la page d'où s'ouvre ce dossier
  // sur un autre modèle (RÉGLAGES n'existe que sur Mobile : BORD sur Tablette), sinon la page qui a repris une page
  // retirée (gardée par l'appareil), sinon la première.
  const MERGED = { Social: "On Foot", Signal: "On Foot", Happy: "On Foot", Hostile: "On Foot", Mood: "On Foot", Emotes: "On Foot", VR: "Misc", Mining: "Ship", Salvage: "Ship", Scanning: "Ship" };
  function pageOf(decks, m, name) {
    const has = (n) => m.pages.find((p) => p.name === n);
    const parents = decks.flatMap((d) => d.pages).filter((p) => p.name === name && p.parent).map((p) => p.parent);
    return has(name) || parents.map(has).find(Boolean) || has(MERGED[name]) || m.pages[0];
  }

  // Onglet d'une page : elle-même, ou pour un dossier, même dans un autre dossier, la page d'où il s'ouvre.
  function tabOf(m, page) {
    let p = page;
    for (let i = 0; i < 5 && p.folder && p.parent; i++) p = m.pages.find((x) => x.name === p.parent) || { name: p.parent };
    return p.name;
  }

  // ---------- Icônes de CIG (tools/sc-icons de StarDeck, copiées dans sc-icons/) ----------

  // Adresse servie d'une icône nommée par deck.json (« 3-ship/v_lights__….svg »).
  // "" pour un chemin qui sortirait du dossier ou ne serait pas un SVG.
  const ICON_PATH = /^[A-Za-z0-9_+.-]+(\/[A-Za-z0-9_+.-]+)*\.svg$/;
  function iconHref(path) {
    if (typeof path !== "string" || !ICON_PATH.test(path) || path.split("/").some((s) => s === "." || s === "..")) return "";
    return "/sc-icons/" + path.split("/").map(encodeURIComponent).join("/");
  }
  // Icône d'une action (« glyph » d'assets.toml) ; "" si StarDeck n'en a pas.
  const actionGlyph = (actions, name) => iconHref(((actions || {})[name] || {}).glyph);
  // Icône d'un interrupteur : celle de l'action qu'il déclenche, comme les
  // images d'état de StarDeck (imgs/derived), tirées de la touche de l'action.
  function toggleGlyph(field, actions) {
    const f = field || {};
    return actionGlyph(actions, f.toggle || (f.cycle && f.cycle.forward));
  }
  // Emblème de StarDeck (touche JEU) et sceau CrimeStat du jeu (touche PILOTE).
  const EMBLEM = "brand/stardeck_emblem.svg";
  const CRIME_SEAL = "9-law/crimestat__icon_common_status_widget_crime_advocacy.svg";

  // Constructeurs : codes du jeu (préfixe des classes, DRAK_Cutlass_Black),
  // par premier mot du nom (StarDeck keys/ship.rs MAKER_CODES), et leurs logos
  // (keys/ship/maker.rs). Vanduul n'a pas de logo.
  const MAKER_CODES = {
    AEGIS: "AEGS", ANVIL: "ANVL", AOPOA: "XNAA", ARGO: "ARGO", BANU: "BANU", CONSOLIDATED: "CNOU",
    CRUSADER: "CRUS", DRAKE: "DRAK", ESPERIA: "ESPR", GATAC: "GAMA", GREYCAT: "GRIN", KRUGER: "KRIG",
    MIRAI: "MRAI", MISC: "MISC", MUSASHI: "MISC", ORIGIN: "ORIG", ROBERTS: "RSI", RSI: "RSI",
    TUMBRIL: "TMBL", VANDUUL: "VNCL", XIAN: "XNAA",
  };
  const MAKER_LOGOS = {
    AEGS: "aegs__icon_brand_aegis.svg", ANVL: "anvl__icon_brand_anvil.svg", XNAA: "xnaa__icon_brand_aopoa.svg",
    ARGO: "argo__icon_brand_argo.svg", BANU: "banu__icon_brand_banu.svg", CNOU: "cnou__icon_brand_consolidated_outland.svg",
    CRUS: "crus__icon_brand_crusader.svg", DRAK: "drak__icon_brand_drake.svg", ESPR: "espr__logo_esperia_a.svg",
    GAMA: "gama__icon_brand_gatac.svg", GRIN: "grin__icon_brand_grey_cat.svg", KRIG: "krig__icon_brand_kruger.svg",
    MRAI: "mrai__icon_brand_mirai.svg", MISC: "misc__icon_brand_misc.svg", ORIG: "orig__icon_brand_origin.svg",
    RSI: "rsi__icon_brand_rsi.svg", TMBL: "tmbl__icon_brand_tumbril.svg",
  };
  // Code du constructeur d'après le nom du vaisseau et le constructeur (ship.rs
  // name_parts) : le premier mot du nom s'il est celui du constructeur, ses
  // initiales ou son code, sinon le premier mot du constructeur. "" si inconnu.
  function makerCode(name, manufacturer) {
    const words = String(name || "").trim().toUpperCase().split(/\s+/).filter(Boolean);
    const mf = String(manufacturer || "").trim().toUpperCase().split(/\s+/).filter(Boolean);
    const first = words[0] || "", makerFirst = mf[0] || "";
    const initials = mf.map((w) => w[0]).join("");
    const named = first && (first === makerFirst || (initials.length >= 2 && first === initials) || MAKER_CODES[makerFirst] === first);
    const maker = named ? first : makerFirst;
    // Des initiales (« CO Nomad ») : le code du constructeur. Le code du jeu lui-même (« ANVL Arrow ») : gardé tel quel.
    return MAKER_CODES[maker] || (named && MAKER_CODES[makerFirst]) || (MAKER_LOGOS[maker] || maker === "VNCL" ? maker : "");
  }
  // Logo du constructeur (adresse servie), "" sans logo.
  function makerLogo(name, manufacturer) {
    const file = MAKER_LOGOS[makerCode(name, manufacturer)];
    return file ? iconHref("11-makers/" + file) : "";
  }

  const api = { NO_DATA, read, extract, needs, format, fixed, trimZeros, siSuffix, duration, distance, shownNumber, ratio, level,
    toggleState, ACTION_STATE, annunciator, lampName, LAMP_FR, wideKeys, FACES, shieldFaces, shieldText, shieldArc, countermeasures, quantum, place, Tracker, faceState, resolve, pickPage, keyRows, gridRows, groupKeys, zoneMode, modeKeys, zonePlaces, pageKeys, MODE_TABS, modeTab, ModeJump, ONLY_IN, NO_POWER, powerOff, keyShown, fitText, logoPlace, modelId, ownModels, savedModel, dialLayout, pageGrid, faceUnits, hasTabs, keySize, knobsFit, modelFor, fold, pageOf, tabOf,
    iconHref, actionGlyph, toggleGlyph, EMBLEM, CRIME_SEAL, makerCode, makerLogo, MAKER_LOGOS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DeckCore = api;
})(typeof window !== "undefined" ? window : globalThis);
