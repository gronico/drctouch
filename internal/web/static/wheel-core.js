// DRCTouch : roue d'actions et d'émotes, sans DOM (testé sous Node : tests/roue). Catégories au centre,
// actions autour ; wheel.js dessine.
"use strict";

(function (root) {
  // Actions natives du jeu (deck.json, « actions »). Émotes rangées comme les dossiers de la page SOCIAL.
  const MENUS = {
    emotes: [
      { label: "SIGNES", actions: ["emote_wave", "emote_greet", "emote_salute", "emote_bow", "emote_attention", "emote_atease", "emote_point", "emote_come", "emote_agree", "emote_disagree"] },
      { label: "JOIE", actions: ["emote_cheer", "emote_clap", "emote_laugh", "emote_dance", "emote_flex", "emote_gloat", "emote_flirt", "emote_whistle", "emote_launch"] },
      { label: "HOSTILE", actions: ["emote_angry", "emote_rude", "emote_taunt", "emote_threaten", "emote_chicken", "emote_blah"] },
      { label: "HUMEUR", actions: ["emote_bored", "emote_cry", "emote_failure", "emote_gasp", "emote_sleep", "emote_sit", "emote_wait", "emote_burp", "emote_smell"] },
    ],
    ship: [
      { label: "NAV", actions: ["v_toggle_qdrive_engagement", "v_master_mode_set_nav", "v_master_mode_set_scm", "v_starmap", "v_invoke_ping", "v_target_hail"] },
      { label: "VOL", actions: ["v_ifcs_vector_decoupling_toggle", "v_ifcs_toggle_gforce_safety", "v_ifcs_toggle_esp", "v_ifcs_proximity_assist_toggle", "v_ifcs_gravity_compensation_toggle", "v_ifcs_speed_limiter_toggle", "v_ifcs_throttle_swap_mode", "v_vtol_toggle"] },
      { label: "ARMES", actions: ["v_weapon_gimbals_state_toggle", "v_weapon_staggered_fire_toggle", "v_weapon_pip_combination_type_toggle", "v_weapon_pip_toggle_lead_lag", "v_weapon_pip_prec_line_toggle", "v_weapon_pip_fade_toggle", "v_weapon_ui_scale_toggle"] },
      { label: "ÉNERGIE", actions: ["v_power_toggle_weapons", "v_power_toggle_shields", "v_power_toggle_thrusters", "v_flightready"] },
      { label: "POSER", actions: ["v_toggle_landing_system", "v_atc_request", "v_atc_loading_area_request", "v_toggle_docking_request", "v_transform_cycle"] },
      { label: "CABINE", actions: ["v_lights", "v_light_amplification_toggle", "v_lock_all_doors", "v_close_all_doors", "v_lock_all_ports"] },
      { label: "MODES", actions: ["v_set_flight_mode", "v_set_guns_mode", "v_set_scan_mode", "v_set_mining_mode", "v_set_salvage_mode", "v_set_refuel_mode", "v_set_quantum_mode"] },
    ],
  };

  // Ce que la roue propose : boutons connus du PC, sans ceux qui demandent un appui long ou une
  // confirmation (une roue se touche vite). Une catégorie vide disparaît.
  function menu(kind, buttons) {
    const usable = (a) => { const b = (buttons || {})["sdk:" + a]; return !!b && !b.protect; };
    return (MENUS[kind] || []).map((c) => ({ label: c.label, actions: c.actions.filter(usable) })).filter((c) => c.actions.length);
  }

  // Assis dans un vaisseau : ses actions ; sinon les émotes.
  const kindFor = (locomotion, inVehicle) => (inVehicle && locomotion === "SEATED" ? "ship" : "emotes");

  // Parts d'un anneau de n secteurs, la première centrée en haut : { path, x, y } (x, y : son milieu).
  function sectors(n, inner, outer, center, gap = 1.2) {
    const out = [], step = 360 / n;
    const at = (r, deg) => { const a = (deg * Math.PI) / 180; return [center + r * Math.sin(a), center - r * Math.cos(a)]; };
    const p = (xy) => xy.map((v) => v.toFixed(2)).join(" ");
    for (let i = 0; i < n; i++) {
      const mid = i * step, a0 = mid - step / 2, a1 = mid + step / 2;
      const trim = (r) => (gap / r) * (180 / Math.PI); // même espace au bord intérieur et extérieur
      const o = trim(outer), k = trim(inner), big = step > 180 ? 1 : 0;
      const [x, y] = at((inner + outer) / 2, mid);
      out.push({ x, y, path: `M${p(at(outer, a0 + o))}A${outer} ${outer} 0 ${big} 1 ${p(at(outer, a1 - o))}L${p(at(inner, a1 - k))}A${inner} ${inner} 0 ${big} 0 ${p(at(inner, a0 + k))}Z` });
    }
    return out;
  }

  const api = { MENUS, menu, kindFor, sectors };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WheelCore = api;
})(typeof window !== "undefined" ? window : globalThis);
