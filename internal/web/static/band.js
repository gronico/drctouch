// DRCTouch : bandeau du haut, sur toutes les pages : où est le joueur, et sa mission suivie (calculs
// dans band-core.js). Pendant un saut quantique, la carte de saut prend sa place (jump.js).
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
  const armistice = where.tag("safe"), steps = what.tag(""), left = what.tag("time");
  const fill = (p, main, sub, known) => { setText(p.main, main); setText(p.sub, sub); p.sub.hidden = !sub; p.box.classList.toggle("none", !known); };
  return (place, mission, live) => {
    node.classList.toggle("off", !live);
    fill(where, place.name, place.path, place.known);
    armistice(place.armistice ? "Armistice" : "");
    fill(what, mission.title, mission.objective, mission.known);
    steps(mission.steps); left(mission.left);
  };
})();

app.always.push({ update() {
  drawBand(BandCore.place(get), BandCore.mission(get, Date.now()), !!app.link && app.link.state === "connected");
} });
