// DRCTouch : sélecteur de thème, au milieu du bandeau du bas (calculs dans skin-core.js, thème posé par skin.js).
"use strict";

(() => {
  // Pastille : couleurs lues dans le bloc de variables du thème (style.css), pour ne pas les répéter ici.
  const rules = [...(document.styleSheets || [])].flatMap((s) => [...s.cssRules]);
  const swatch = (id) => {
    const node = el("span", "theme-swatch"), sel = id === SkinCore.BASE ? ":root" : `html[data-skin="${id}"]`;
    const rule = rules.find((r) => r.selectorText === sel && r.style.getPropertyValue("--brand"));
    if (rule) for (const v of ["surface", "brand", "ok"]) node.style.setProperty("--s-" + v, rule.style.getPropertyValue("--" + v));
    return node;
  };
  const save = (key, v) => { try { localStorage.setItem(key, v); } catch (e) { /* stockage refusé : le temps de la page */ } };

  // Bouton du bandeau : « Auto · Drake », ou « Drake » pour un choix à la main.
  const button = el("button", "theme-button"), dot = el("span", "theme-dot"), mode = el("span", "theme-mode", "Auto ·"), name = el("span", "theme-name");
  button.append(dot, mode, name);
  setAttr(button, "aria-haspopup", "dialog"); setAttr(button, "aria-expanded", "false");
  const foot = $("#foot"), [crime, uec] = foot.childNodes;
  foot.replaceChildren(crime, button, uec);

  // Panneau : une ligne par thème, à gauche le choix, à droite le thème par défaut.
  const panel = $("#themes"), box = el("div", "theme-box"), list = el("div", "theme-list"), rows = [];
  const row = (id, title, note, code) => {
    const node = el("div", "theme-row"), pick = el("button", "theme-pick"), text = el("span", "theme-text"), logo = el("span", "theme-logo");
    const href = code && DeckCore.makerLogo("", code);
    if (href) logo.style.setProperty("--logo", `url("${href}")`); else logo.classList.add(id === SkinCore.BASE ? "blason" : code ? "vide" : "none"); // vide : marque sans logo, le nom reste aligné
    text.append(el("strong", "", title));
    if (note) text.append(el("small", "", note));
    pick.append(logo, text);
    if (id !== SkinCore.AUTO) pick.append(swatch(id));
    pick.addEventListener("click", () => { theme.choice = id; save(THEME_KEY, id); applyTheme(); draw(); close(); });
    node.append(pick);
    let star = null;
    if (id !== SkinCore.AUTO) {
      star = el("button", "theme-star");
      setAttr(star, "aria-label", "Par défaut : " + title);
      star.addEventListener("click", () => { theme.fallback = id; save(THEME_DEFAULT_KEY, id); applyTheme(); draw(); });
      node.append(star);
    }
    list.append(node);
    rows.push({ id, node, pick, star });
  };
  row(SkinCore.AUTO, "Auto", "Suit la marque de ton vaisseau", "");
  for (const t of SkinCore.THEMES) row(t.id, t.name, "", t.code);
  const title = el("h2", "", "Thème");
  title.id = "themes-title";
  box.append(title, list, el("p", "theme-help", "★ Par défaut : le thème qu'Auto affiche à pied, hors du jeu ou quand la marque du vaisseau n'est pas reconnue."));
  panel.append(box);

  const draw = () => {
    const shown = SkinCore.THEMES.find((t) => t.id === theme.shown), auto = theme.choice === SkinCore.AUTO;
    setText(name, shown.name);
    mode.hidden = !auto;
    setAttr(button, "aria-label", `Thème : ${auto ? "Auto, " : ""}${shown.name}. Changer`);
    for (const r of rows) {
      setAttr(r.pick, "aria-pressed", r.id === theme.choice);
      if (!r.star) continue;
      setAttr(r.star, "aria-pressed", r.id === theme.fallback);
      setText(r.star, r.id === theme.fallback ? "★ Par défaut" : "☆");
    }
  };
  const open = () => { panel.hidden = false; setAttr(button, "aria-expanded", "true"); const r = rows.find((x) => x.id === theme.choice); if (r.pick.focus) r.pick.focus(); };
  const close = () => { if (panel.hidden) return; panel.hidden = true; setAttr(button, "aria-expanded", "false"); if (button.focus) button.focus(); };
  button.addEventListener("click", open);
  panel.addEventListener("click", (ev) => { if (ev.target === panel) close(); });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") close(); });
  panel.hidden = true;
  draw();
  app.always.push({ update: draw });
})();
