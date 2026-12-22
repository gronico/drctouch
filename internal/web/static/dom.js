// DRCTouch : petits outils de page, chargés avant les autres scripts.
// Les textes venant du jeu passent toujours par textContent, jamais innerHTML.
"use strict";

const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
