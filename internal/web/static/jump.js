// DRCTouch : carte de saut quantique, au-dessus de la page pendant l'alignement et le voyage, quelle que
// soit la page (calculs dans jump-core.js). Elle remplace le bandeau (band.js) sans couvrir les touches. Un
// toucher la ferme jusqu'au prochain saut.
"use strict";

const jump = { core: new JumpCore.Jump(), shown: false };

const drawJump = (() => {
  const node = $("#jump"), head = el("div", "jump-dest"), title = el("span", "lbl"), dest = el("strong");
  const cell = () => { const c = el("div", "jump-cell"), l = el("span", "lbl"), v = el("strong"); c.append(l, v); node.append(c); return { c, l, v }; };
  head.append(title, dest);
  node.append(head);
  const a = cell(), b = cell(), fuel = cell(), bar = el("div", "jump-bar"), fill = el("i");
  setText(fuel.l, "Carburant");
  bar.append(fill);
  node.append(bar);
  node.title = "Toucher pour fermer jusqu'au prochain saut";
  node.addEventListener("click", () => { jump.core.dismiss(); render(); });
  const width = onChange((v) => { fill.style.width = v; });
  return (j) => {
    setText(title, j.title);
    setText(dest, j.destination);
    [a, b].forEach((x, i) => { setText(x.l, j.cells[i][0]); setText(x.v, j.cells[i][1]); });
    setText(fuel.v, j.fuel.text);
    setClass(fuel.c, "jump-cell " + j.fuel.level);
    setClass(bar, "jump-bar" + (j.traveling ? " go" : ""));
    width((j.progress * 100).toFixed(1) + "%");
  };
})();

app.always.push({ update() {
  const linked = !!app.link && app.link.state === "connected";
  const j = linked ? jump.core.update(get) : null;
  if (j) drawJump(j);
  // La page change de hauteur : jamais sous un doigt qui tient un bouton.
  if (!!j === jump.shown || held.any()) return;
  jump.shown = !!j;
  $("#jump").hidden = !j;
  $("#band").hidden = !!j;
  window.dispatchEvent(new Event("drctouch-rotation")); // le Deck refait ses touches
} });
