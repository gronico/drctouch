// DRCTouch : icônes de la page.
"use strict";

// Icônes dessinées ici (SVG fixe, aucun texte venant du jeu).
const PP_ICONS = {
  "band-place": '<svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="M12 1.5a7.5 7.5 0 0 0-7.5 7.5c0 5.4 7.5 13.5 7.5 13.5S19.5 14.4 19.5 9A7.5 7.5 0 0 0 12 1.5zM12 6a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"/></svg>',
  "band-mission": '<svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M12 2l3 8 7 3-7 2-3 7-3-7-7-2 7-3z"/></svg>',
  combat: '<svg viewBox="0 0 24 24"><path d="M11 2h2v5h-2zM11 17h2v5h-2zM2 11h5v2H2zM17 11h5v2h-5zM12 8a4 4 0 110 8 4 4 0 010-8zm0 2a2 2 0 100 4 2 2 0 000-4z"/></svg>',
  minage: '<svg viewBox="0 0 24 24"><path d="M12 2l7 6-7 14L5 8zm0 3.2L8 8.6l4 8.2 4-8.2z"/></svg>',
  salvage: '<svg viewBox="0 0 24 24"><path d="M4 4h6v2H6v4H4zM20 4h-6v2h4v4h2zM4 20h6v-2H6v-4H4zM20 20h-6v-2h4v-4h2zM9 9h6v6H9z"/></svg>',
  perso: '<svg viewBox="0 0 24 24"><path d="M12 3a4 4 0 110 8 4 4 0 010-8zM4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z"/></svg>',
  energie: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>',
  cockpit: '<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="M2 4h20v13H2zm2 2v9h16V6zM8 19h8v2H8zM11 7.5h2V10h2.5v2H13v2h-2v-2H8.5v-2H11z"/></svg>',
  vaisseau: '<svg viewBox="0 0 24 24"><path d="M12 2l3 7 7 4v3l-7-2-1 5 2 2v1h-8v-1l2-2-1-5-7 2v-3l7-4z"/></svg>',
  son: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 010 7l-1.4-1.4a3 3 0 000-4.2zM18.8 5.7a9 9 0 010 12.6l-1.4-1.4a7 7 0 000-9.8z"/></svg>',
  diag: '<svg viewBox="0 0 24 24"><path d="M2 12h4l3-7 4 14 3-7h6v2h-4.7L13 23 9 9l-1.7 5H2z"/></svg>',
  mfd: '<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="M2 4h20v16H2zm2 2v12h16V6zM6 12h2.5v4H6zM10.7 8h2.6v8h-2.6zM15.5 10H18v6h-2.5z"/></svg>',
  weapons: '<svg viewBox="0 0 24 24"><path d="M6 20V9l1.5-4L9 9v11zM10.5 20V9L12 5l1.5 4v11zM15 20V9l1.5-4L18 9v11z"/></svg>',
  engines: '<svg viewBox="0 0 24 24"><path d="M3 6l5 6-5 6h3l5-6-5-6zM9 6l5 6-5 6h3l5-6-5-6zM15 6l5 6-5 6h3l5-6-5-6z" opacity=".95"/></svg>',
  shields: '<svg viewBox="0 0 24 24"><path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5zm0 3L7 7v4c0 3.5 2.2 6.3 5 7.8 2.8-1.5 5-4.3 5-7.8V7z"/></svg>',
  quantum: '<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="M12 7c5.5 0 10 2.2 10 5s-4.5 5-10 5S2 14.8 2 12s4.5-5 10-5zm0 2c-4.7 0-8 1.7-8 3s3.3 3 8 3 8-1.7 8-3-3.3-3-8-3zM12 2c2.8 0 5 4.5 5 10s-2.2 10-5 10-5-4.5-5-10 2.2-10 5-10zm0 2c-1.3 0-3 3.3-3 8s1.7 8 3 8 3-3.3 3-8-1.7-8-3-8zM12 10.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3z"/></svg>',
  life: '<svg viewBox="0 0 24 24"><path d="M12 21C6 16.5 2 13 2 8.5A5.5 5.5 0 0112 5.3 5.5 5.5 0 0122 8.5C22 13 18 16.5 12 21z"/></svg>',
  radar: '<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="M3 8a11 11 0 0013 13l-5-5 3.500-3.500a2 2 0 10-1.400-1.400L9.600 14.600zM13 2a9 9 0 019 9h-2a7 7 0 00-7-7z"/></svg>',
  cooler: '<svg viewBox="0 0 24 24"><path d="M11 2h2v3.600l2.300-1.300 1 1.700L13 7.900v2.400l2.100-1.200V5.300h2v2.600l3.100-1.800 1 1.700-3.100 1.800 2.300 1.300-1 1.700-3.300-1.900L14 12l2.100 1.300 3.300-1.900 1 1.700-2.300 1.300 3.100 1.800-1 1.700-3.100-1.800v2.600h-2v-3.800L13 13.700v2.400l3.300 1.900-1 1.700-2.300-1.300V22h-2v-3.600l-2.300 1.300-1-1.700 3.300-1.900v-2.400l-2.100 1.200v3.800h-2v-2.600l-3.100 1.800-1-1.700 3.100-1.800-2.300-1.300 1-1.700L7.900 13.300 10 12l-2.100-1.300-3.300 1.900-1-1.700 2.300-1.300-3.100-1.800 1-1.700 3.100 1.800V5.300h2v3.800L11 10.300V7.900L7.700 6l1-1.700L11 5.600z"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>',
  // Pages du Deck (DECK_TAB_ICONS), et grille de touches pour le Deck lui-même.
  "deck-pilote": '<svg viewBox="0 0 24 24"><path d="M9 2h6a2 2 0 012 2v5a2 2 0 01-2 2h-2v6h-2v-6H9a2 2 0 01-2-2V4a2 2 0 012-2zm1 3v2h4V5zM4 18h16v4H4z"/></svg>',
  "deck-bord": '<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="M12 3a10 10 0 0110 10v6H2v-6A10 10 0 0112 3zm0 2a8 8 0 00-8 8v4h16v-4a8 8 0 00-8-8zM11 14.3l4.6-5.4 1.4 1.2-4.6 5.5a1.6 1.6 0 11-1.4-1.3zM5 12h2v1.5H5zM17 12h2v1.5h-2zM11.2 6h1.6v2h-1.6z"/></svg>',
  "deck-armes": '<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="M12 4a8 8 0 110 16 8 8 0 010-16zm0 2a6 6 0 100 12 6 6 0 000-12zM11 1h2v6h-2zM11 17h2v6h-2zM1 11h6v2H1zM17 11h6v2h-6zM12 10.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3z"/></svg>',
  "deck-ifcs": '<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="M6 6h12v12H6zm3 3v6h6V9zM8 2h2v3H8zM14 2h2v3h-2zM8 19h2v3H8zM14 19h2v3h-2zM2 8h3v2H2zM2 14h3v2H2zM19 8h3v2h-3zM19 14h3v2h-3z"/></svg>',
  "deck-a-pied": '<svg viewBox="0 0 24 24"><path d="M13.5 2a2.2 2.2 0 110 4.4 2.2 2.2 0 010-4.4zM10.8 7.4l3.2.6 1.5 3.4 3 1.4-.8 1.8-3.6-1.6-.8-1.6-.9 3.6 2.6 2.6V23h-2v-4.7l-2.6-2.4L9 23H7l2.3-9.3-1.6.8V18h-2v-4.8z"/></svg>',
  "deck-social": '<svg viewBox="0 0 24 24"><path d="M2 3h13a1 1 0 011 1v8a1 1 0 01-1 1H7l-4 3.5V13H2a1 1 0 01-1-1V4a1 1 0 011-1zM18 7h4a1 1 0 011 1v8a1 1 0 01-1 1h-1v3.5L17 17h-7a1 1 0 01-1-1v-1h8a2 2 0 002-2V7z"/></svg>',
  "deck-scan": '<svg viewBox="0 0 24 24" fill-rule="evenodd"><path d="M12 2a10 10 0 110 20 10 10 0 010-20zm0 2a8 8 0 100 16 8 8 0 000-16zm0 3a5 5 0 110 10 5 5 0 010-10zm0 2a3 3 0 100 6 3 3 0 000-6zM12 11l7.1-7.1 1.4 1.4L13.4 12.4A1.5 1.5 0 1112 11z"/></svg>',
  deck: '<svg viewBox="0 0 24 24"><path d="M3 5h5v5H3zM9.5 5h5v5h-5zM16 5h5v5h-5zM3 11.5h5v5H3zM9.5 11.5h5v5h-5zM16 11.5h5v5h-5zM5 19a2 2 0 104 0 2 2 0 00-4 0zM15 19a2 2 0 104 0 2 2 0 00-4 0z"/></svg>',
};
const svgIcon = (name) => { const s = el("span", "pp-ico"); s.innerHTML = PP_ICONS[name] || ""; return s; };
