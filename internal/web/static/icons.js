// DRCTouch : icônes de la page.
"use strict";

// Icônes dessinées ici (SVG fixe, aucun texte venant du jeu).
const PP_ICONS = {
  vol: '<svg viewBox="0 0 24 24"><path d="M12 2l3 8 7 3-7 2-3 7-3-7-7-2 7-3z"/></svg>',
  combat: '<svg viewBox="0 0 24 24"><path d="M11 2h2v5h-2zM11 17h2v5h-2zM2 11h5v2H2zM17 11h5v2h-5zM12 8a4 4 0 110 8 4 4 0 010-8zm0 2a2 2 0 100 4 2 2 0 000-4z"/></svg>',
  minage: '<svg viewBox="0 0 24 24"><path d="M12 2l7 6-7 14L5 8zm0 3.2L8 8.6l4 8.2 4-8.2z"/></svg>',
  salvage: '<svg viewBox="0 0 24 24"><path d="M4 4h6v2H6v4H4zM20 4h-6v2h4v4h2zM4 20h6v-2H6v-4H4zM20 20h-6v-2h4v-4h2zM9 9h6v6H9z"/></svg>',
  perso: '<svg viewBox="0 0 24 24"><path d="M12 3a4 4 0 110 8 4 4 0 010-8zM4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z"/></svg>',
  energie: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>',
  vaisseau: '<svg viewBox="0 0 24 24"><path d="M12 2l3 7 7 4v3l-7-2-1 5 2 2v1h-8v-1l2-2-1-5-7 2v-3l7-4z"/></svg>',
  debug: '<svg viewBox="0 0 24 24"><path d="M9 3h2l.6 2h.8l.6-2h2l-1 3a5 5 0 012 2.2l2.6-1 .7 1.9-2.8 1V12h3v2h-3v.9l2.8 1-.7 1.9-2.6-1A5 5 0 0112 20a5 5 0 01-4.4-2.2l-2.6 1-.7-1.9 2.8-1V14H4v-2h3v-.9l-2.8-1 .7-1.9 2.6 1A5 5 0 0110 6z"/></svg>',
  son: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 010 7l-1.4-1.4a3 3 0 000-4.2zM18.8 5.7a9 9 0 010 12.6l-1.4-1.4a7 7 0 000-9.8z"/></svg>',
  diag: '<svg viewBox="0 0 24 24"><path d="M2 12h4l3-7 4 14 3-7h6v2h-4.7L13 23 9 9l-1.7 5H2z"/></svg>',
  weapons: '<svg viewBox="0 0 24 24"><path d="M6 20V9l1.5-4L9 9v11zM10.5 20V9L12 5l1.5 4v11zM15 20V9l1.5-4L18 9v11z"/></svg>',
  engines: '<svg viewBox="0 0 24 24"><path d="M3 6l5 6-5 6h3l5-6-5-6zM9 6l5 6-5 6h3l5-6-5-6zM15 6l5 6-5 6h3l5-6-5-6z" opacity=".95"/></svg>',
  shields: '<svg viewBox="0 0 24 24"><path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5zm0 3L7 7v4c0 3.5 2.2 6.3 5 7.8 2.8-1.5 5-4.3 5-7.8V7z"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>',
};
const svgIcon = (name) => { const s = el("span", "pp-ico"); s.innerHTML = PP_ICONS[name] || ""; return s; };
