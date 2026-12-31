// Tests unitaires du design (style.css, themes.css), sous Node, sans navigateur :
//   node --test tests/design/
// Lisibilité des couleurs, couleurs d'état réservées aux états, danger visible sans la couleur.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";

const DIR = new URL("../../internal/web/static/", import.meta.url);
const file = (n) => readFileSync(new URL(n, DIR), "utf8");
const require = createRequire(import.meta.url), { room } = require("../../internal/web/static/layout-core.js");
const { caps } = require("../../internal/web/static/bascule-core.js"), { SKINS: MAKERS } = require("../../internal/web/static/skin-core.js");
const css = file("style.css").replace(/\/\*[\s\S]*?\*\//g, "");
const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
// Couleurs de chaque habillage : ses blocs de variables (themes.css), et celles de :root pour le reste.
const NAMES = ["drctouch", "anvil", "aegis", "argo", "consolidated", "drake", "kruger", "mirai", "origin", "rsi", "banu", "gatac", "crusader", "misc", "esperia", "greycat", "aopoa", "vanduul", "tumbril"], SKINS = { "": "" };
const themes = file("themes.css").replace(/\/\*[\s\S]*?\*\//g, "");
for (const n of NAMES) SKINS[n] = [...themes.matchAll(new RegExp(`^html\\[data-skin="${n}"\\] \\{([^}]*)\\}`, "gm"))].map((m) => m[1]).join(" ");
test("HUD AVANCÉ : crochets épais, visibles éteints, sans masque ni couleur à part", () => {
  const rule = css.match(/\.dk-icon:has\(image\[href\*="([^"]+)"\]\) \.dk-icon-ink \{([^}]*)\}/);
  assert.ok(rule); assert.match(rule[2], /mask: none/); assert.doesNotMatch(rule[2], /fill|opacity/, "la couleur suit l'état, comme les autres icônes");
  assert.match(JSON.parse(readFileSync(new URL("../../internal/config/defaults/deck.json", import.meta.url), "utf8")).actions.v_flight_advanced_hud_toggle.glyph, new RegExp(rule[1].slice(1)));
  const pts = rule[2].match(/polygon\(([^)]*)\)/)[1].split(",").map((p) => p.trim().split(/\s+/).map(parseFloat));
  assert.ok(pts.every((p) => p.length === 2 && p.every((v) => v >= 0 && v <= 100)));
  const xs = [...new Set(pts.map((p) => p[0]))].sort((a, b) => a - b), ys = [...new Set(pts.map((p) => p[1]))].sort((a, b) => a - b);
  assert.ok(xs[1] - xs[0] >= 10 && ys[1] - ys[0] >= 10, "traits d'au moins un dixième du dessin");
});
test("logo de PILOTE : un par thème, sauf Vanduul qui n'a que son nom ; le nom se réduit pour tenir dans deux cases", () => {
  for (const cls of ["name", "sub"]) assert.match(themes, new RegExp(`\\.dk-logo-${cls} \\{[^}]*font-size: min\\(calc\\(var\\(--k\\) \\* [.\\d]+\\), calc\\(var\\(--k\\) \\* 2\\.02 / var\\(--em, 6\\)\\)\\)`));
  assert.match(themes, /data-skin="vanduul"\] \.dk-logo\.high::before \{ content: none; \}/);
  for (const n of NAMES) assert.equal(/--logo: transparent/.test(SKINS[n]), n === "vanduul", n);
  assert.match(themes, /\.dk-logo \{[^}]*pointer-events: none/, "à regarder, jamais à toucher");
});
test("BORD : à côté du bloc MODE OP, plus haut, SORTIE garde sa taille et s'aligne sur le haut du bloc", () => {
  assert.match(css, /\.dk-grid\.tabbed > \.dk-key:not\(\.tall, \[data-kind="mode-tabs"\]\) \{ align-self: start; \}/);
});
test("RESTE à zéro : plaque rouge et texte sombre, plus forts que l'encre des grandes touches", () => {
  assert.match(css, /\.dk-svg\[data-left="none"\] \.dk-left-plate \{ fill: var\(--bad\); \}/);
  assert.match(themes, /html\[data-skin\] \.dk-key\.cap\.dk-key \.dk-svg\[data-left="none"\] \.dk-left \{ fill: var\(--on-state\); \}/);
  assert.match(css, /\.dk-left-plate \{ fill: none; \}/, "sinon, rien derrière le nombre");
});
// Couleurs opaques d'un dégradé, écrites en entier.
const stops = (paint) => [...paint.matchAll(/#[0-9a-f]{3,8}\b/gi)].map(([h]) => (h.length <= 5 ? "#" + [...h.slice(1)].map((c) => c + c).join("") : h)).filter((h) => h.length === 7);
const painted = (name, skin) => { const m = SKINS[skin].match(new RegExp(`--${name}: ([^;]+);`)); assert.ok(m, `${skin} : --${name} absente`); return m[1]; };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
const color = (name, skin = "") => {
  const m = SKINS[skin].match(new RegExp(`--${name}: (#[0-9a-f]{6});`)) || root.match(new RegExp(`--${name}: (#[0-9a-f]{6});`));
  assert.ok(m, `variable --${name} absente`);
  return m[1];
};
const colorOf = (skin) => (name) => color(name, skin);
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

for (const skin of Object.keys(SKINS)) test(`textes et valeurs lisibles sur chaque surface ${skin}`, () => {
  const color = colorOf(skin);
  for (const bg of ["bg", "well", "surface", "raised", "raised-hi"]) {
    assert.ok(contrast(color("text"), color(bg)) >= (skin ? 4.5 : 7), `valeur sur ${bg}`);
    assert.ok(contrast(color("soft"), color(bg)) >= 4.5, `nom sur ${bg}`);
  }
  for (const bg of ["bg", "well", "surface", "raised"]) assert.ok(contrast(color("muted"), color(bg)) >= 4.5, `note sur ${bg}`);
  for (const bg of ["bg", "well", "surface", "raised"]) assert.ok(contrast(color("edge"), color(bg)) >= 3, `contour d'un voyant éteint sur ${bg}`);
  for (const bg of ["bg", "surface"]) assert.ok(contrast(color("brand-text"), color(bg)) >= 4.5, `lien sur ${bg}`);
});

for (const skin of Object.keys(SKINS)) test(`états lisibles : en texte sur les fonds, et en fond sous un texte sombre ${skin}`, () => {
  const color = colorOf(skin);
  // Habillages : une valeur grave est sur une plaque ; Tumbril en a une aussi à surveiller, sur son bronze.
  for (const s of ["ok", "warn", "bad"]) {
    for (const bg of skin && s !== "ok" ? ["well"] : ["bg", "well", "surface"]) assert.ok(contrast(color(s), color(bg)) >= 4.5, `${s} sur ${bg}`);
    assert.ok(contrast(color("on-state"), color(s)) >= 4.5, `texte sombre sur ${s}`);
  }
});

test("rouge du blason : texte blanc lisible, et bien distinct du rouge d'alerte", () => {
  for (const b of ["brand", "brand-hi"]) assert.ok(contrast("#ffffff", color(b)) >= 4.5, b);
  assert.ok(lum(color("bad")) > 3 * lum(color("brand")), "l'alerte est nettement plus vive que le blason");
});

test("habillages bien différents l'un de l'autre", () => {
  for (const [i, a] of NAMES.entries()) for (const b of NAMES.slice(i + 1)) {
    const gap = ["surface", "raised", "brand", "gauge", "value"].reduce((sum, n) => sum + far(color(n, a), color(n, b)), 0);
    assert.ok(gap > 150, `écrans, touches, onglet, jauges et valeurs : ${a}, ${b}`);
  }
});

for (const skin of NAMES) test(`habillage ${skin} : noms, valeurs, titres et états lisibles sur leurs dégradés`, () => {
  const s = (name) => stops(painted(name, skin));
  const readable = (ink, paint, why) => { for (const a of [].concat(ink)) for (const b of [].concat(paint)) assert.ok(contrast(a, b) >= 4.5, `${why} : ${a} sur ${b}`); };
  // Une bande claire au bord d'une touche (MISC) ou d'un voyant (Gatac) n'est pas sous le texte : la couleur du fond est l'autre.
  const face = skin === "misc" ? s("bfill").slice(-2) : s("bfill");
  readable(s("value"), s("fill"), "valeur d'un écran");
  readable(s("name"), face, "nom d'une commande");
  if (skin !== "rsi") { readable(s("label"), s("fill"), "titre d'un écran"); readable(s("label"), face, "titre d'une commande"); } // RSI : nom sombre sur une plaque claire, plus bas
  readable(s("on-ink"), s("on"), "état allumé");
  readable(s("on-brand"), s("sel"), "onglet ouvert");
  if (skin !== "gatac") readable(s("on-title"), s("title"), "titre des instruments"); // Gatac : deux traits au-dessus du titre, pas de fond
  readable([color("soft", skin), color("text", skin)], [...s("rail-bg"), ...s("band-bg")], "onglets et bandeaux");
});
for (const skin of NAMES) test(`habillage ${skin} : grande touche en photo, ses quatre images, son icône et son nom lisibles au repos, enfoncée et en danger`, () => {
  const code = skin === "drctouch" ? "DRC" : Object.entries(MAKERS).find(([, id]) => id === skin)[0];
  assert.deepEqual(["cap", "cap-on", "cap-risk", "cap-risk-on"].map((n) => painted(n, skin).match(/^url\("([^"]+)"\)$/)[1]), caps(code), "les images de sa marque, celles chargées d'avance");
  // Dessus de la touche au repos, ses zones les plus claires et les plus sombres : anthracite, ou aluminium chez Origin.
  const light = skin === "origin", face = light ? ["#adb0b8", "#c6cacf"] : ["#2d2d2d", skin === "misc" ? "#4e4a42" : "#46454c"], [name] = stops(painted(light ? "cap-name" : "name", skin));
  for (const bg of face) for (const ink of [painted("cap-ink", skin), name, light ? "#5c2c00" : "#ffc27a"]) assert.ok(contrast(ink, bg) >= 4.5, `${ink} sur ${bg}`);
});
test("grande touche : l'image change à l'appui et dans un groupe ouvert, danger rouge chez toutes les marques, ni cadre ni agrandissement", () => {
  const rule = (selector) => { const i = themes.indexOf(selector + " {"); assert.ok(i >= 0, selector); return themes.slice(i, themes.indexOf("}", i)); }, cap = "html[data-skin] .dk-key.cap";
  assert.match(rule(cap), /--face: var\(--cap\);.*background: none; clip-path: none;/);
  assert.match(rule(cap + "::before"), /background: var\(--face\) center \/ contain no-repeat;/);
  assert.match(rule(cap + ":not(.danger):is(.pressed, :active, .open)"), /--face: var\(--cap-on\); --face-ink: #160a06; --face-name: #160a06;/);
  assert.match(rule(cap + ".danger"), /--face: var\(--cap-risk\);.*--face-name: #ffffff;/); assert.match(rule(cap + ".danger:is(.pressed, :active)"), /var\(--cap-risk-on\)/);
  assert.match(css, /\.dk-key\.cap:is\(\.pressed, :active\):not\(\.empty\) \{ transform: none; filter: none;/);
  assert.match(css, /\.dk-face:is\(\.offline, \.stale\) \.dk-key\.cap::before \{ filter: grayscale/, "hors ligne ou figé : grise aussi");
  for (const [, selector] of themes.matchAll(/([^{}]+)\{/g)) if (/key\.cap\b/.test(selector) && !/data-skin\]/.test(selector)) assert.match(selector, /data-skin="origin"\] \.dk-key\.cap\.auto/, "mêmes règles pour toutes : " + selector.trim());
});
test("RSI : noms sombres sur une plaque claire", () => {
  const rule = themes.match(/html\[data-skin="rsi"\] \.dk-tag, [^{]*\{ fill: (#[0-9a-f]{3,6})/);
  assert.ok(rule, "plaque");
  for (const ink of stops(painted("label", "rsi"))) assert.ok(contrast(ink, stops(rule[1])[0]) >= 4.5);
});

for (const skin of NAMES) test(`habillage ${skin} : voyants allumé, à surveiller et grave lisibles et bien distincts`, () => {
  const lamp = (name) => stops(painted(name, skin))[0], kinds = ["lamp", "minor", "major"];
  for (const k of kinds) assert.ok(contrast(lamp(k + "-ink"), lamp(k + "-fill")) >= 4.5, "nom d'un voyant " + k);
  for (const [a, b] of [["lamp", "minor"], ["lamp", "major"], ["minor", "major"]]) assert.ok(Math.max(far(lamp(a + "-fill"), lamp(b + "-fill")), far(lamp(a + "-line"), lamp(b + "-line"))) > 70, `${a} et ${b}`);
  const c = (n) => color(n, skin);
  assert.ok(far(c("warn"), c("bad")) > 60, "orange et rouge");
  assert.ok(far(c("gauge"), c("warn")) > 35 && far(c("ok"), c("warn")) > 40, "actif et jauges, pas de l'orange d'alerte");
  // Décor rouge : une jauge grave devient blanche, sinon elle garde le rouge d'alerte.
  assert.ok(far(c("gauge"), /--bad-gauge: /.test(SKINS[skin]) ? c("bad-gauge") : c("bad")) > 60, "jauge normale et jauge grave");
});

test("habillages : une valeur grave est sur une plaque, le danger est hachuré, jaune si le décor est rouge", () => {
  assert.match(themes, /:is\(\[data-level="danger"\], \[data-level="critical"\], \[data-level="bad"\]\) > \.dk-plate \{ fill: var\(--bad\); \}/);
  assert.match(themes, /\[data-skin="banu"\], \[data-skin="esperia"\], \[data-skin="vanduul"\]\) \{ --risk: #ffd84a; --risk-fill: repeating-linear-gradient/);
  assert.match(themes, /\.dk-key\.danger::before \{ background: var\(--risk-fill\)/);
  assert.match(themes, /\.dk-key\.cap\.auto \{[^}]*--glow: #ff9d2e;/, "ping automatique : orange");
  for (const [ink, note, dark] of [["#ff7466", "#ffc4bd", "#1c0a09"], ["#ffe27a", "#ffe9a0", "#141004"]]) for (const c of ["#ffffff", ink, note]) assert.ok(themes.includes(`--risk-dark: ${dark}`) && contrast(c, dark) >= 4.5, "noms détourés de sombre");
  assert.ok(!/animation: (?!dk-pulse)|@keyframes|backdrop-filter/.test(themes), "aucune animation de décor ni flou coûteux");
});

test("habillages : rien ne change de place, seules la taille du texte et la peau d'une touche varient", () => {
  for (const [, selector, props] of themes.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (/::(before|after)|\.dk-(logo|lamps|instruments|instr|lampbox|zeros|level)|\.bar|\.val|\.grp-val|\.heading|#band|\.son-pct|\.mfd/.test(selector)) continue; // dessins, et zones dont la grille ne bouge pas
    for (const [, prop] of props.matchAll(/(?:^|;)\s*([a-z-]+):/g)) if (!prop.startsWith("--")) assert.ok(!/^(width|height|min-|max-|margin|grid|flex|top|left|right|bottom|transform)/.test(prop), selector.trim() + " : " + prop);
  }
});

test("couleurs de DRCTouch : ni cyan ni bleu, une couleur froide n'existe que dans un habillage", () => {
  for (const f of ["style.css", ...readdirSync(DIR).filter((n) => n.endsWith(".js") && !["bascule-core.js", "chasseur-core.js"].includes(n))]) {
    for (const [hex] of file(f).replace(/html\[data-skin="[a-z]+"\] \{[^}]*\}/g, "").matchAll(/#[0-9a-f]{6}\b/gi)) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      assert.ok(b - r < 40 || g - b > 60, `${f} : ${hex}`);
    }
  }
});

test("aucune ressource distante : les polices des thèmes viennent de DRCTouch", () => {
  const fonts = file("polices.css");
  assert.ok(!/@import|@font-face/.test(css) && !/@import|https?:/.test(fonts));
  for (const [, url] of fonts.matchAll(/url\("?([^")]+)/g)) assert.match(url, /^\/polices\/[\w-]+\.woff2$/);
  let inner = 0;
  for (const sheet of [css, themes]) for (const [, quoted, bare] of sheet.matchAll(/url\((?:"([^"]*)"|([^")]*))\)/g)) {
    const url = quoted ?? bare;
    if (!url.startsWith("data:")) { assert.match(url, /^\/[^/]/, "fichier de DRCTouch"); continue; }
    // Dessin SVG écrit dans la feuille : il ne montre que ses propres dégradés et motifs, et chacun existe.
    assert.match(url, /^data:image\/svg\+xml,/);
    const svg = decodeURIComponent(url.slice(url.indexOf(",") + 1));
    for (const [, ref] of [...svg.matchAll(/url\(\s*['"]?([^'")]*)/g), ...svg.matchAll(/href\s*=\s*['"]?([^'"\s>]*)/g)]) {
      assert.match(ref, /^#[\w-]+$/, "référence interne seulement");
      assert.ok(svg.includes(`id='${ref.slice(1)}'`), "dégradé absent du dessin : " + ref);
      inner++;
    }
    assert.ok(!/\/\//.test(svg.replaceAll("http://www.w3.org/2000/svg", "")), "aucune adresse cachée dans un dessin");
  }
  assert.ok(inner > 0, "les dégradés internes sont bien relus");
  assert.ok(!/@import|@font-face/.test(themes));
  for (const [url] of themes.matchAll(/https?:[^' ")]+/g)) assert.equal(url, "http://www.w3.org/2000/svg", "seul nom d'espace SVG, jamais demandé");
});

test("danger reconnaissable sans la couleur : hachures et panneau ⚠", () => {
  for (const rule of [".btn.protected::before", ".btn.protected::after", ".dk-key.danger::before", "#confirm .box::before", "#confirm-text::before"]) {
    const i = css.indexOf(rule + " {");
    assert.ok(i >= 0, `${rule} absent`);
    assert.match(css.slice(i, css.indexOf("}", i)), /var\(--(hazard|sign)\)/, rule);
  }
  assert.match(file("deck-keys.js"), /if \(sign\) svSign\(svg, 54/, "panneau sur les touches qui déclenchent");
  assert.match(file("deck-keys.js"), /if \(sign\) svSign\(svg, 4,/, "panneau sur les touches qui basculent");
  // Sans panneau (ÉJECTION, SORTIE, PORTS, PORTES, AUTODESTR, LARGUER) : hachures gardées, lettrage du thème.
  for (const part of [".dk-svg .dk-name", ".dk-svg .dk-sub", ".dk-icon-ink"]) {
    assert.ok(file("themes.css").includes(`.dk-key.danger:not(.unsigned) ${part}`), part); assert.ok(!file("themes.css").includes(`.dk-key.danger ${part}`), part);
  }
});

test("la mise en page suit la taille de la page : attributs et classes posés par screen.js", () => {
  const screen = file("screen.js");
  assert.match(screen, /\["nav", "size", "orient"\]/);
  for (const [, c] of css.matchAll(/html\.([a-z-]+)/g)) {
    const set = screen.includes(`"${c}"`);
    assert.ok(set, `html.${c} : classe que screen.js ne pose pas`);
  }
  // @media ne voit que l'écran réel : permis seulement pour les pages d'aide et le mouvement réduit.
  for (const [, cond, body] of css.matchAll(/@media ([^{]+)\{([\s\S]*?)\n?\}\s*(?=\n|$)/g)) {
    assert.ok(/prefers-reduced-motion/.test(cond) || /^\s*\.docs/.test(body), `@media ${cond}`);
  }
});

test("barre du bas : la place prévue par layout-core.js est celle que prend la CSS", () => {
  const px = (selector, prop) => {
    const rule = css.split("\n").find((l) => l.startsWith(selector + " {"));
    assert.ok(rule, selector);
    const m = rule.match(new RegExp(`${prop}: (\\d+)px`));
    assert.ok(m, `${selector} : ${prop}`);
    return Number(m[1]);
  };
  const tab = Number(file("nav.js").match(/"--tab-h", rail \? f\.h \+ "px" : "(\d+)px"/)[1]);
  const around = 2 * px("#bar", "padding") + px('html[data-nav="bar"] #bar', "border-top");
  const band = (of) => Number(css.match(new RegExp(of + "[^}]*--band: (\\d+)px"))[1]), small = band("html\\.short, html\\.tiny \\{");
  const foot = (of) => Number(css.match(new RegExp(of + "[^}]*--foot: (\\d+)px"))[1]);
  assert.equal(820 - room(1180, 820).h, band(":root \\{") + foot(":root \\{"), "tablette : les bandeaux seuls, les onglets sont dans le rail");
  assert.equal(390 - room(844, 390).h, tab + around + small + foot("html\\.short \\{"), "téléphone couché : une ligne");
  const touch = Number(root.match(/--touch: (\d+)px/)[1]);
  const two = touch + px("html.stacked #bar", "gap") + 2 * tab + px("#tabs", "gap");
  const phone = 844 - room(390, 844).h;
  assert.equal(phone, two + around + band("html\\.narrow \\{") + foot("html\\.narrow \\{"), "téléphone debout : l'état du jeu, puis deux lignes d'onglets");
  assert.equal(640 - room(360, 640).h, two + around + small, "petit téléphone debout : le bandeau du bas est dans la ligne de l'état du jeu");
});

test("mouvement réduit : tout s'arrête, sauf la barre d'un appui long", () => {
  const i = css.indexOf("prefers-reduced-motion: reduce");
  assert.ok(i > 0);
  const rule = css.slice(i, i + 260);
  assert.match(rule, /:not\(\.holding\)/);
  assert.match(rule, /:not\(\.fill\)/);
});
