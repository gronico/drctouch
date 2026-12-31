// DRCTouch : zone INSTRUMENTS du Deck (Tablette), et molettes avec leur bande tactile (deck.json personnalisé).
"use strict";

// Zone INSTRUMENTS (« instruments ») : toutes les mesures côte à côte, à regarder seulement. Aucun geste : style.css
// la rend transparente au doigt (pointer-events). Une mesure sans valeur garde sa place, avec un tiret.
const INSTRUMENTS = ["heading", "vsi", "alt", "radar_alt", "atmo_density", "g_current", "g_max"];
function makeInstruments() {
  const node = el("div", "dk-dial dk-instruments");
  node.dataset.dial = "instruments";
  const cells = INSTRUMENTS.map((id) => {
    const f = fieldOf(id), cell = el("div", "dk-instr"), name = el("span", "dk-instr-l", f.label), v = el("span", "dk-instr-v", "—");
    if (f.unit && !f.label.startsWith(f.unit)) name.append(el("small", "", " " + f.unit));
    cell.title = f.long;
    cell.append(name, v);
    node.append(cell);
    return { id, f, bare: { ...f, unit: "" }, v }; // l'unité est à côté du nom
  });
  return { node, needs: ["vehicle.flight.instruments"], update(rc) {
    for (const { id, f, bare, v } of cells) {
      const raw = DeckCore.read(f, rc);
      let text = DeckCore.format(bare, raw, "touch");
      if (text.length > 6) text = DeckCore.format(bare, raw, "key"); // moins de décimales
      const look = deckLook(), lead = look && look.zeros ? SkinCore.leadingZeros(id, text) : ""; // décor, ignoré par les lecteurs d'écran
      if (lead && v.textContent !== lead + text) { const z = el("span", "dk-zeros", lead); setAttr(z, "aria-hidden", "true"); v.replaceChildren(z, text); } else if (!lead) setText(v, text);
      v.classList.toggle("long", text.length > 6);
    }
  } };
}

// Sur la Tablette, une bande tactile d'un deck.json personnalisé n'a pas de ◀ ● ▶ et elle est
// plus haute ; l'appui de molette passe par le titre de la bande.

// Onglets de chaque molette, comme dans StarDeck. Chaque onglet renvoie des
// lignes [libellé, texte] (bande tactile : texte complet, avec unités).
const DIALS = {
  "encoder-pilot": { title: "PILOTE", tabs: {
    PILOT: (rc) => [["Nom", rc.values["actor.state.player_name"] || "---"], ["CrimeStat", String(rc.values["actor.state.crime_stat"] || 0)],
      ["Solde", fmtField("uec", rc)]],
    LAW: (rc) => [["Juridiction", fmtField("jurisdiction", rc)], ["Zone", fmtField("armistice_zone", rc)]],
    SEAT: (rc) => [["Rôle", enumFr(rc.values["actor.state.crew_role"])], ["Déplacement", enumFr(rc.values["actor.state.locomotion"])],
      ["Siège", rc.values["actor.state.seat_name"] || "---"]],
  }, needs: ["actor.state"] },
  "encoder-navigation": { title: "NAVIGATION", tabs: {
    LOC: (rc) => {
      const h = rc.values["actor.state.location.hierarchy"];
      const names = Array.isArray(h) ? h.map((n) => (n && (n.display_name || n.id)) || "") : [];
      return names.length ? names.slice(-3).map((n, i, a) => [i === a.length - 1 ? "Lieu" : i === 0 && a.length === 3 ? "Système" : "Corps", n]) : [["Lieu", "---"]];
    },
    QT: (rc) => [["Quantique", fmtField("qt_state", rc)], ["Destination", fmtField("qt_dest", rc)], ["Arrivée", fmtField("qt_eta", rc)], ["Distance", fmtField("qt_dist", rc)]],
  }, needs: ["actor.state.location", "vehicle.quantum_travel"],
  push: () => ({ button: sdkButton("v_set_quantum_mode") }) },
  "encoder-mission": { title: "MISSION", tabs: {
    MSN: (rc) => {
      const p = "actor.state.tracked_contract.details.";
      if (!rc.values[p + "title"]) return [["Contrat", "aucun contrat suivi"]];
      const end = Number(rc.values[p + "ends_at_unix_ms"] || 0);
      return [["Contrat", rc.values[p + "title"]], ["Donneur", rc.values[p + "giver_name"] || "---"],
        ["Objectifs", `${rc.values[p + "objectives_completed"] || 0} / ${rc.values[p + "objectives_total"] || 0}`],
        ["Reste", end ? DeckCore.duration((end - Date.now()) / 1000) : "—"]];
    },
    OBJ: (rc) => [["Objectif", rc.values["actor.state.tracked_contract.details.current_objective.text"] || "---"]],
  }, needs: ["actor.state.tracked_contract"], clock: true }, // compte à rebours
  "encoder-instruments": { title: "INSTRUMENTS", tabs: {
    ALL: (rc) => ["heading", "speed", "alt", "g_current"].map((id) => [fieldOf(id).label, fmtField(id, rc)]),
    HDG: (rc) => [["Cap", fmtField("heading", rc)]],
    SPD: (rc) => [["Vitesse", fmtField("speed", rc)], ["Vit. verticale", fmtField("vsi", rc)]],
    ALT: (rc) => [["Altitude", fmtField("alt", rc)], ["Alt. radar", fmtField("radar_alt", rc)]],
    ATM: (rc) => [["Densité", fmtField("atmo_density", rc)]],
    G: (rc) => [["G", fmtField("g_current", rc)], ["G max", fmtField("g_max", rc)]],
  }, needs: ["vehicle.flight.instruments"],
  push: () => ({ button: sdkButton("v_ifcs_reset_gmeter_max") }) },
  "encoder-game": { title: "JEU", tabs: {
    STATE: (rc) => [["Liaison", (LINK_TEXT[(app.link || {}).state] || ["—"])[0]], ["État", enumFr(rc.values["game.state"])], ["Mode", rc.values["game.game_mode"] || "---"]],
    PERF: (rc) => [["FPS", fmtField("fps", rc)], ["Trame", fmtField("frame_ms", rc)]],
    LOAD: (rc) => [["Principal", fmtField("main_ms", rc)], ["Rendu", fmtField("render_ms", rc)], ["GPU", fmtField("gpu_ms", rc)]],
    NET: (rc) => [["Ping", fmtField("ping", rc)], ["Pertes", fmtField("packet_loss", rc)], ["FPS serveur", fmtField("server_fps", rc)]],
  }, needs: ["game"] },
  "encoder-ship": { title: "VAISSEAU", tabs: {
    ALL: (rc) => [["Boucliers", fmtField("shields", rc)], ["Coque", fmtField("hull", rc)], ["H2", fmtField("h2_fuel", rc)], ["QT", fmtField("qt_fuel", rc)]],
    DEF: (rc) => [["Avant", fmtField("shield_front", rc)], ["Arrière", fmtField("shield_back", rc)], ["Gauche", fmtField("shield_left", rc)], ["Droite", fmtField("shield_right", rc)]],
    FUEL: (rc) => [["Hydrogène", fmtField("h2_fuel", rc)], ["Quantique", fmtField("qt_fuel", rc)]],
    ARMS: (rc) => [["Armes prêtes", `${fmtField("wpn_ready_count", rc)} / ${fmtField("wpn_total_count", rc)}`], ["Leurres", fmtField("wpn_decoys", rc)], ["Bruit", fmtField("wpn_noise", rc)]],
  }, needs: ["vehicle.shields", "vehicle.health", "vehicle.flight.instruments", "weapons", "vehicle.name", "vehicle.manufacturer"],
  // Titre de la bande : logo du constructeur et nom du vaisseau (onglet ALL de StarDeck).
  head: (rc) => ({ logo: DeckCore.makerLogo(rc.values["vehicle.name"], rc.values["vehicle.manufacturer"]), text: rc.values["vehicle.name"] || "" }) },
};

// Noms affichés des onglets des molettes (les clés restent celles de StarDeck,
// utilisées par le réglage fd_start de deck.json).
const DIAL_TAB_FR = {
  PILOT: "PILOTE", LAW: "LOI", SEAT: "SIÈGE", LOC: "LIEU", QT: "QT", MSN: "CONTRAT", OBJ: "OBJECTIF",
  ALL: "TOUT", HDG: "CAP", SPD: "VIT", ALT: "ALT", ATM: "ATM", G: "G",
  STATE: "ÉTAT", PERF: "PERF", LOAD: "CHARGE", NET: "RÉSEAU", DEF: "BCL", FUEL: "CARB", ARMS: "ARMES",
};

function fmtField(id, rc) {
  const f = fieldOf(id);
  return f ? DeckCore.format(f, DeckCore.read(f, rc), "touch") : "—";
}
const enumFr = (v) => (v ? ENUM_FR[v] || String(v).replace(/_/g, " ") : "---");

function makeDial(d, key, knobs = true) {
  if (d.dial === "instruments") return makeInstruments();
  const def = DIALS[d.dial];
  const node = el("div", "dk-dial");
  node.dataset.dial = d.dial;
  if (!def) { node.append(el("div", "dk-strip", d.dial)); return { node, needs: [], update() {} }; }
  const tabNames = Object.keys(def.tabs);
  const start = (d.settings && d.settings.fd_start && tabNames.find((t) => t.toLowerCase() === d.settings.fd_start)) || tabNames[0];
  if (!deck.dialTabs[key]) deck.dialTabs[key] = start;
  const strip = el("div", "dk-strip");
  const head = el("div", "dk-strip-tabs");
  const tabBtns = tabNames.map((t) => {
    const b = el("button", "dk-tab", DIAL_TAB_FR[t] || t);
    b.addEventListener("click", () => { deck.dialTabs[key] = t; render(); });
    head.append(b);
    return b;
  });
  const body = el("div", "dk-strip-body");
  const title = el("div", "dk-strip-title", def.title);
  // Titre qui répète un onglet (PILOTE) : inutile dans une bande basse.
  title.classList.toggle("dk-strip-same", tabNames.some((t) => DIAL_TAB_FR[t] === def.title));
  strip.append(title, head, body);
  let shownHead = null;
  // Titre vivant (VAISSEAU) : logo teinté dans un petit SVG, puis le texte.
  const setHead = (h) => {
    const sig = h.logo + "|" + h.text;
    if (sig === shownHead) return;
    shownHead = sig;
    const parts = [];
    if (h.logo) {
      const s = sv("svg", { viewBox: "0 0 48 16", class: "dk-strip-logo", "aria-hidden": "true" });
      svIcon(s, h.logo, 0, 0, 48, "", 16, "xMinYMid");
      parts.push(s);
    }
    parts.push(document.createTextNode(h.text || def.title));
    title.replaceChildren(...parts);
  };
  const turn = (dir) => {
    const i = tabNames.indexOf(deck.dialTabs[key]);
    deck.dialTabs[key] = tabNames[(i + dir + tabNames.length) % tabNames.length];
    render();
  };
  // Glisser sur la bande tactile = tourner la molette.
  let sx = null;
  strip.addEventListener("pointerdown", (e) => { sx = e.clientX; });
  strip.addEventListener("pointerup", (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 30) turn(e.clientX < sx ? 1 : -1); sx = null; });
  node.append(strip);
  if (knobs) {
    const knob = el("div", "dk-knob-row");
    const left = el("button", "dk-turn", "◀"), right = el("button", "dk-turn", "▶"), push = el("button", "dk-push", "");
    left.setAttribute("aria-label", "Tourner à gauche"); right.setAttribute("aria-label", "Tourner à droite");
    push.setAttribute("aria-label", def.push ? "Appuyer sur la molette" : "Molette");
    left.addEventListener("click", () => turn(-1));
    right.addEventListener("click", () => turn(1));
    if (def.push) bindPress(push, def.push); else push.disabled = true;
    knob.append(left, push, right);
    node.append(knob);
  } else if (def.push) {
    // Sans bouton de molette (Tablette) : l'appui passe par le titre de la bande.
    title.classList.add("dk-strip-push");
    title.setAttribute("role", "button");
    title.setAttribute("aria-label", def.title + " : appuyer sur la molette");
    bindPress(title, def.push);
  }
  const line = () => { const node = el("div", "dk-line"), l = el("span", "dk-line-l"), v = el("span", "dk-line-v"); node.append(l, v); return { node, l, v }; };
  const drawLines = keepRows(body, line, (r, [l, v]) => { setText(r.l, l); setText(r.v, v); });
  return {
    node, needs: def.needs, clock: def.clock,
    update(rc) {
      const tab = deck.dialTabs[key];
      if (def.head) setHead(def.head(rc));
      tabBtns.forEach((b, i) => setAttr(b, "aria-current", tabNames[i] === tab));
      drawLines(def.tabs[tab](rc));
    },
  };
}
