// DRCTouch : bandeaux de toutes les pages (calculs dans band-core.js). En haut, où est le joueur et sa
// mission suivie ; en bas, son CrimeStat, l'état du jeu et son solde. Pendant un saut quantique, la carte de saut prend la place du haut (jump.js).
"use strict";

const drawBand = (() => {
  const node = $("#band");
  const part = (cls, icon) => {
    const box = el("div", "band-part " + cls), text = el("div", "band-text"), main = el("strong"), sub = el("span", "band-sub"), tags = el("div", "band-tags");
    const ico = svgIcon(icon);
    ico.classList.add("band-ico");
    text.append(main, sub);
    box.append(ico, text, tags);
    node.append(box);
    const tag = (kind) => { const t = el("span", "band-tag " + kind); tags.append(t); return (v) => { setText(t, v); t.hidden = !v; }; };
    return { box, main, sub, tag };
  };
  const where = part("band-place", "band-place"), what = part("band-mission", "band-mission");
  const steps = what.tag(""), left = what.tag("time");
  const fill = (p, main, known) => { setText(p.main, main); p.box.classList.toggle("none", !known); };
  // Ligne du lieu : zone, juridiction, chemin ; ce qui manque ne laisse rien, pas même un séparateur (CSS).
  const [zone, law, path] = ["band-zone", "band-law", "band-path"].map((c) => { const s = el("span", c); where.sub.append(s); return s; });
  const show = (n, v) => { setText(n, v); n.hidden = !v; };
  return (place, mission, live) => {
    node.classList.toggle("off", !live);
    fill(where, place.name, place.known);
    show(zone, place.zone); show(law, place.law); show(path, place.path);
    zone.classList.toggle("safe", place.safe);
    where.sub.hidden = !place.zone && !place.law && !place.path;
    fill(what, mission.title, mission.known);
    show(what.sub, mission.objective);
    steps(mission.steps); left(mission.left);
  };
})();

const drawFoot = (() => {
  const node = $("#foot");
  const right = el("div", "foot-right"); // jeu et solde : le thème reste au milieu (theme.js)
  const item = (label, into, cls = "") => { const box = el("div", "foot-item " + cls), v = el("strong"); box.append(el("span", "", label), v); into.append(box); return v; };
  const crime = item("CrimeStat", node), state = item("Jeu", right, "foot-game"), uec = item("Solde", right, "foot-uec"), more = el("small");
  state.parentNode.append(more); node.append(right);
  return (p, g, live) => {
    node.classList.toggle("off", !live);
    setText(crime, p.crime); setText(uec, p.uec); setText(state, g.text); setText(more, g.more);
    for (const l of ["ok", "warn", "bad"]) state.classList.toggle(l, g.level === l);
    crime.classList.toggle("warn", p.level === "warn"); crime.classList.toggle("bad", p.level === "bad");
  };
})();

app.always.push({ update() {
  const live = !!app.link && app.link.state === "connected";
  drawBand(BandCore.place(get), BandCore.mission(get, Date.now()), live);
  drawFoot(BandCore.pilot(get), BandCore.game(get, app.link && app.link.state, typeof deckStale !== "undefined" && deckStale(), $("#latency").textContent), live);
} });
