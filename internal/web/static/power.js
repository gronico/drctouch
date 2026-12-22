// DRCTouch : panneau d'énergie (type « power_panel » de layout.json).
"use strict";

// Le jeu dit seulement si chaque système est alimenté, pas son niveau : pas de
// jauge, seul le bouton ON / OFF s'allume quand le système est alimenté.
function makePowerPanel(w) {
  const node = el("div", "w span4 pp");
  node.dataset.type = "power_panel";
  const parts = [];
  const btn = (spec) => { const b = spec && makeButton(spec); if (b) parts.push(b); return b ? b.node : el("span"); };

  // Bandeau des systèmes : voyants du jeu puis systèmes allumés ou non.
  const strip = el("div", "pp-strip");
  const pills = (w.strip || []).map((p) => {
    const pill = el("span", "pp-pill", p.label);
    strip.append(pill);
    return [p, pill];
  });

  const cols = el("div", "pp-cols");
  const colParts = (w.columns || []).map((c) => {
    const col = el("div", "pp-col");
    const head = el("div", "pp-head");
    const state = el("span", "pp-state");
    head.append(svgIcon(c.icon), el("span", "pp-name", c.label), state);
    col.append(
      head,
      btn({ button: c.max, text: "MAX", cls: "pp-small" }),
      btn({ button: c.up, text: "+", cls: "pp-step" }),
      btn({ button: c.down, text: "−", cls: "pp-step" }),
      btn({ button: c.min, text: "MIN", cls: "pp-small" }),
      btn({ button: c.toggle, state_path: c.state_path, on: [true], text: "ON / OFF", cls: "pp-toggle" }),
    );
    cols.append(col);
    return [c, col, state];
  });

  const center = el("div", "pp-col pp-center");
  const g = w.global || {};
  const bolt = btn({ button: g.power, state_path: g.state_path, on: [true], text: "", cls: "pp-bolt" });
  bolt.prepend(svgIcon("bolt"));
  const thr = el("div", "pp-row");
  thr.append(btn({ button: g.throttle_down, text: "−", cls: "pp-step" }), el("span", "pp-name", "Puissance"), btn({ button: g.throttle_up, text: "+", cls: "pp-step" }));
  center.append(el("div", "pp-head", "Vaisseau"), bolt, btn({ button: g.reset, text: "Répartition égale", cls: "pp-small" }), thr);
  cols.append(center);

  node.append(strip, cols);
  return { node, update() {
    for (const p of parts) p.update();
    for (const [p, pill] of pills) {
      const v = get(p.path);
      let cls;
      if (p.kind === "ann") cls = v || "OFF";
      else if (p.kind === "quantum") cls = v && v !== "OFF" ? "ON" : "OFF";
      else cls = v ? "ON" : "OFF";
      pill.className = "pp-pill " + cls;
    }
    for (const [c, col, state] of colParts) {
      const on = get(c.state_path) === true;
      col.classList.toggle("off", !on);
      state.textContent = on ? "Alimenté" : "Coupé";
    }
  } };
}
