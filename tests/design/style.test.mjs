// Tests unitaires du design (style.css), sous Node, sans navigateur :
//   node --test tests/design/
// Lisibilité des couleurs, couleurs d'état réservées aux états, danger visible sans la couleur.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";

const DIR = new URL("../../internal/web/static/", import.meta.url);
const file = (n) => readFileSync(new URL(n, DIR), "utf8");
const { room } = createRequire(import.meta.url)("../../internal/web/static/layout-core.js");
const css = file("style.css").replace(/\/\*[\s\S]*?\*\//g, "");
const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
const block = (start) => css.slice(css.indexOf(start), css.indexOf("}", css.indexOf(start)));
// Couleurs de chaque habillage : son bloc de variables, et celles de :root pour le reste.
const NAMES = ["anvil", "aegis", "argo", "consolidated", "drake", "kruger", "mirai", "origin", "rsi", "banu", "gatac", "crusader", "misc", "esperia", "greycat", "aopoa", "vanduul", "tumbril"], SKINS = { "": "" };
for (const n of NAMES) SKINS[n] = block(`html[data-skin="${n}"] {`);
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
    assert.ok(contrast(color("text"), color(bg)) >= 7, `valeur sur ${bg}`);
    assert.ok(contrast(color("soft"), color(bg)) >= 4.5, `nom sur ${bg}`);
  }
  for (const bg of ["bg", "well", "surface", "raised"]) assert.ok(contrast(color("muted"), color(bg)) >= 4.5, `note sur ${bg}`);
  for (const bg of ["bg", "well", "surface", "raised"]) assert.ok(contrast(color("edge"), color(bg)) >= 3, `contour d'un voyant éteint sur ${bg}`);
  for (const bg of ["bg", "surface"]) assert.ok(contrast(color("brand-text"), color(bg)) >= 4.5, `lien sur ${bg}`);
});

for (const skin of Object.keys(SKINS)) test(`états lisibles : en texte sur le noir, et en fond sous un texte sombre ${skin}`, () => {
  const color = colorOf(skin);
  for (const s of ["ok", "warn", "bad"]) {
    for (const bg of ["bg", "well", "surface"]) assert.ok(contrast(color(s), color(bg)) >= 4.5, `${s} sur ${bg}`);
    assert.ok(contrast(color("on-state"), color(s)) >= 4.5, `texte sombre sur ${s}`);
  }
});

test("rouge du blason : texte blanc lisible, et bien distinct du rouge d'alerte", () => {
  for (const b of ["brand", "brand-hi"]) assert.ok(contrast("#ffffff", color(b)) >= 4.5, b);
  assert.ok(lum(color("bad")) > 3 * lum(color("brand")), "l'alerte est nettement plus vive que le blason");
});

test("habillages bien différents l'un de l'autre", () => {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), value = (s) => (/--value: /.test(SKINS[s]) ? color("value", s) : color("text", s));
  const gap = (x, y) => Math.hypot(...rgb(x).map((v, i) => v - rgb(y)[i])), far = (n, a, b) => Math.hypot(...rgb(color(n, a)).map((v, i) => v - rgb(color(n, b))[i]));
  const warm = (s) => { const [r, , b] = rgb(color("surface", s)); return r > b; }; // fond chaud (Origin, Drake) ou froid : la différence se voit d'abord là
  // Vanduul reprend Esperia ; Greycat et Tumbril, deux véhicules verts : voyants kaki clair d'un côté, olive sombre de l'autre.
  for (const [i, a] of NAMES.entries()) for (const b of NAMES.slice(i + 1)) assert.ok((a === "esperia" && b === "vanduul") || (a === "greycat" && b === "tumbril" && far("lit", a, b) > 180) || warm(a) !== warm(b) || far("brand", a, b) + far("gauge", a, b) + far("surface", a, b) + gap(value(a), value(b)) > 180, `onglet, jauges, écrans et valeurs : ${a}, ${b}`);
  // Titres d'Aegis : texte blanc lisible, même sur le trait clair des hachures. Rose : le filet des onglets, jamais un texte ni un fond.
  const [, alpha] = SKINS.aegis.match(/--hatch: repeating-linear-gradient\(115deg, rgba\(255, 255, 255, ([.\d]+)\)/);
  const light = "#" + rgb(color("brand", "aegis")).map((v) => Math.round(v + (255 - v) * alpha).toString(16).padStart(2, "0")).join("");
  assert.ok(contrast("#ffffff", light) >= 4.5, "titre sur " + light);
  assert.deepEqual([...css.matchAll(/([a-z-]+): [^;{}]*var\(--accent\)/g)].map((m) => m[1]), ["border-right-color", "border-top-color"]);
});

for (const skin of ["argo", "drake"]) test(`${skin} : jaune ou ambre normal, l'alerte est orange ou rouge, jamais prise pour un décor`, () => {
  const c = colorOf(skin), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...rgb(c(a)).map((v, i) => v - rgb(c(b))[i]));
  assert.ok(contrast(c("on-title"), c("title")) >= 4.5, "titre");
  assert.equal(c("minor-bg"), c("warn"), "à surveiller : plein, de l'orange des alertes");
  assert.ok(contrast(c("on-minor"), c("minor-bg")) >= 4.5, "nom sur ce plein");
  assert.ok(far("ok", "warn") > 80 && far("gauge", "warn") > 80, "actif et jauges, loin de l'orange d'alerte");
  if (skin === "argo") assert.ok(far("brand", "warn") > 120 && lum(c("warn")) > 3 * lum(c("brand")) && lum(c("bad")) > 2 * lum(c("brand")), "onglet orange brûlé, bien plus sombre qu'une alerte");
  if (skin === "drake") for (const n of ["on-title", "brand-text", "soft", "muted", "amber"]) assert.ok(far(n, "warn") > 70, "ambre terne : " + n);
  assert.ok(!/html\[data-skin="(argo|drake)"\] \.(dk-key|btn)\.(auto|danger|protected)/.test(css), "ping auto et danger : ceux de DRCTouch");
});

test("Mirai : le magenta n'est qu'un trait, loin du rouge des alertes", () => {
  const c = colorOf("mirai"), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  assert.ok(Math.hypot(...rgb(c("magenta")).map((v, i) => v - rgb(c("bad"))[i])) > 100);
  for (const [, prop] of css.matchAll(/([a-z-]+): [^;{}]*var\(--magenta\)/g)) assert.match(prop, /^(--side|--frame|border-right-color|border-top-color)$/);
  assert.ok(contrast(c("on-title"), c("title")) >= 4.5 && contrast(c("on-minor"), c("minor-bg")) >= 4.5, "titres et voyant à surveiller");
});

test("Origin : le bordeaux du décor laisse ressortir l'alerte, le danger et les rayures", () => {
  const c = colorOf("origin"), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  for (const bg of ["bg", "well", "surface", "raised", "raised-hi"]) {
    const [r, g] = rgb(c(bg));
    assert.ok(r < 64 && r - g < 24, "fond foncé et peu saturé : " + bg);
    assert.ok(contrast(c("bad"), c(bg)) >= 4.5, "rouge vif sur " + bg);
  }
  assert.ok(lum(c("bad")) > 2.5 * lum(c("coral")), "filet corail bien plus sombre qu'une alerte");
  for (const [, prop] of css.matchAll(/([a-z-]+): [^;{}]*var\(--coral\)/g)) assert.equal(prop, "--frame", "un filet, jamais un texte ni un voyant");
  assert.ok(contrast(c("on-minor"), c("minor-bg")) >= 7);
});

test("RSI : l'actif doré est un trait et un texte, un plein orange est une alerte", () => {
  const c = colorOf("rsi"), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...rgb(c(a)).map((v, i) => v - rgb(c(b))[i]));
  assert.ok(far("ok", "minor-bg") > 90 && far("ok", "warn") > 55, "doré, loin du plein orange");
  assert.ok(contrast(c("on-minor"), c("minor-bg")) >= 4.5 && contrast(c("on-title"), c("title")) >= 4.5);
  assert.match(css, /html\[data-skin="rsi"\] \.dk-toggle\[data-state="on"\] \.dk-lamp-box \{ fill: var\(--well\); stroke: var\(--ok\);/);
  assert.ok(!/html\[data-skin="rsi"\] \.(dk-key|btn)\.(auto|danger|protected)/.test(css), "ping auto et danger : ceux de DRCTouch");
});

test("Banu : le rouge et l'orange du décor restent sombres ou en traits, loin des alertes", () => {
  const c = colorOf("banu"), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...rgb(c(a)).map((v, i) => v - rgb(c(b))[i]));
  assert.ok(lum(c("bad")) > 3 * lum(c("brand")) && lum(c("warn")) > 5 * lum(c("brand")), "onglet et titres bien plus sombres qu'une alerte");
  assert.ok(far("ok", "warn") > 80 && far("ok", "bad") > 120, "actif jaune citron");
  for (const n of ["soft", "muted", "rose", "warm"]) assert.ok(far(n, "bad") > 60 && far(n, "warn") > 45, "décor : " + n);
  for (const [, prop] of css.matchAll(/([a-z-]+): [^;{}]*var\(--(?:rose|warm)\)/g)) assert.match(prop, /^(--up|--down|--rail|background|box-shadow|border-(right|top|bottom)-color)$/, "des traits, jamais un texte");
  assert.ok(contrast(c("on-title"), c("title")) >= 7);
  assert.ok(!/html\[data-skin="banu"\] \.(dk-key|btn)\.(auto|danger|protected)/.test(css), "ping auto et danger : ceux de DRCTouch");
});

test("Gatac : violet et lavande, voyant à surveiller bien distinct d'un voyant allumé", () => {
  const c = colorOf("gatac"), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...rgb(c(a)).map((v, i) => v - rgb(c(b))[i]));
  for (const n of ["violet", "lavender", "brand", "gauge", "value"]) { const [r, g, b] = rgb(c(n)); assert.ok(b > r && r > g, "violet, pas magenta ni bleu : " + n); }
  assert.ok(far("minor", "lit-line") > 180 && far("minor-bg", "lit") > 80, "cadre et fond");
  assert.ok(contrast(c("on-minor"), c("minor-bg")) >= 4.5 && contrast(c("on-title"), c("title")) >= 7);
});

test("Crusader : titres lisibles, voyant allumé bien distinct d'un éteint", () => {
  const c = colorOf("crusader"), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  assert.ok(contrast(c("on-brand"), c("brand")) >= 7, "titre : sombre sur clair, pas blanc sur blanc comme dans le jeu");
  assert.ok(contrast(c("on-lit"), c("lit")) >= 7 && contrast(c("on-minor"), c("minor-bg")) >= 7);
  const [r, , b] = rgb(c("on-lit")), [mr, , mb] = rgb(c("muted"));
  assert.ok(b - r > 80 && mb - mr < 30, "allumé : nom bleu ; éteint : nom gris");
});

test("MISC : l'or du décor ne passe pas pour un voyant à surveiller", () => {
  const c = colorOf("misc");
  assert.ok(contrast(c("on-lit"), c("lit")) >= 7 && contrast(c("on-minor"), c("minor-bg")) >= 7);
  assert.ok(contrast(c("minor-bg"), c("lit")) >= 7, "allumé : fond brun sombre ; à surveiller : fond jaune plein");
  assert.ok(contrast(c("on-title"), c("title")) >= 7, "titre blanc sur brun-rouge");
});

for (const skin of ["esperia", "vanduul"]) test(`${skin} : décor rouge, mais un aplat rouge vif veut toujours dire danger`, () => {
  const c = colorOf(skin), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...rgb(c(a)).map((v, i) => v - rgb(c(b))[i]));
  for (const n of ["ok", "gauge", "value", "brand", "title", "lit", "surface"]) assert.ok(far(n, "bad") > 110, `${n} trop proche du rouge d'alerte`);
  assert.ok(contrast(c("on-lit"), c("lit")) >= 7 && contrast(c("on-minor"), c("minor-bg")) >= 7);
  assert.match(css, /data-skin="esperia"\], \[data-skin="vanduul"\]\) \.dk-lampbox\[data-lamp="major"\]::before \{ box-shadow: inset 0 0 0 calc\(var\(--k\) \* \.028\) #ffffff/, "voyant grave cerné de blanc");
});

test("Greycat : kaki allumé et jaune-orangé à surveiller ne se confondent pas", () => {
  const c = colorOf("greycat"), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...rgb(c(a)).map((v, i) => v - rgb(c(b))[i]));
  assert.ok(far("lit", "minor-bg") > 110 && far("ok", "warn") > 110, "aplats bien distincts");
  assert.ok(contrast(c("on-lit"), c("lit")) >= 7 && contrast(c("on-minor"), c("minor-bg")) >= 7);
  assert.match(css, /data-skin="greycat"\] \.dk-lampbox\[data-lamp="minor"\]::before \{ box-shadow: inset 0 0 0 2px #ffffff/, "à surveiller : cadre blanc en plus");
});

test("Aopoa : le turquoise va à l'actif et aux jauges, les valeurs restent blanches", () => {
  const c = colorOf("aopoa");
  assert.equal(c("ok"), c("gauge")); assert.equal(c("value"), "#ffffff");
  assert.ok(contrast(c("on-lit"), c("lit")) >= 7 && contrast(c("on-minor"), c("minor-bg")) >= 7);
});

test("Tumbril : textes lisibles sur le bronze des écrans, olive allumé et orange à surveiller bien distincts", () => {
  const c = colorOf("tumbril"), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...rgb(c(a)).map((v, i) => v - rgb(c(b))[i]));
  const [, bronze] = SKINS.tumbril.match(/--screen: linear-gradient\(180deg, (#[0-9a-f]{6})/);
  for (const n of ["text", "soft", "muted", "value", "gauge", "ok", "edge"]) assert.ok(contrast(c(n), bronze) >= 4.5, n + " sur le haut des écrans");
  assert.ok(far("lit", "minor-bg") > 110 && far("ok", "minor-bg") > 110 && contrast(c("on-lit"), c("lit")) >= 7 && contrast(c("on-minor"), c("minor-bg")) >= 7);
});

test("Consolidated : une valeur vert-jaune n'est pas l'alerte jaune, et le cadre de métal le distingue", () => {
  const c = colorOf("consolidated"), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), far = (a, b) => Math.hypot(...rgb(c(a)).map((v, i) => v - rgb(c(b))[i]));
  for (const bg of ["well", "surface", "raised-hi"]) assert.ok(contrast(c("value"), c(bg)) >= 7, "valeur sur " + bg);
  assert.ok(far("value", "minor") > 100 && far("value", "warn") > 100, "loin du jaune et de l'orange d'alerte");
  assert.ok(contrast(c("on-minor"), c("minor-bg")) >= 4.5, "nom d'un voyant à surveiller");
  assert.ok(contrast(c("metal"), c("surface")) >= 4.5, "cadre de métal clair");
  // Une valeur en alerte garde sa couleur : --value n'est que la couleur par défaut.
  assert.match(css, /\.w \.val\.warn \{ color: var\(--warn\); \}/);
});

for (const skin of NAMES) test(`habillage ${skin} : onglet ouvert, titres et voyants lisibles, états bien distincts`, () => {
  const c = colorOf(skin);
  assert.ok(SKINS[skin].length > 100, "bloc de variables");
  assert.ok(contrast(c("on-brand"), c("brand")) >= 4.5 && contrast(c("on-brand"), c("brand-hi")) >= 4.5, "texte sur le bandeau");
  assert.ok(contrast(c("brand"), c("surface")) >= (skin === "anvil" ? 7 : 2.3), "onglet ouvert, plus clair que les autres (sauf Anvil : un trait clair en plus)");
  for (const skin of Object.keys(SKINS)) assert.ok(contrast(color(/--on-lit: /.test(SKINS[skin]) ? "on-lit" : "text", skin), color("lit", skin)) >= 4.5, "voyant allumé : nom lisible sur le carré plein " + skin);
  for (const bg of ["well", "surface"]) {
    assert.ok(contrast(c("minor"), c(bg)) >= 4.5, "voyant à surveiller, sur " + bg);
    assert.ok(contrast(c("edge"), c(bg)) >= 4.5, "voyant éteint, le nom seul, sur " + bg);
    assert.ok(contrast(c(skin === "anvil" ? "lit" : "ok"), c(bg)) >= 3, "carré allumé (sauf Anvil : son cadre), sur " + bg);
    assert.ok(contrast(c("gauge"), c(bg)) >= 4.5, "jauge, sur " + bg);
  }
  // Orange, rouge, hachures et rayures : ceux de DRCTouch, jamais repris par l'habillage.
  assert.ok(!/--(warn|bad|warn-dim|bad-dim|hazard|hazard-dim|test-stripes|sign|on-state): /.test(SKINS[skin]));
  // Ni place ni taille : les couleurs et les traits seulement.
  for (const [, props] of css.slice(css.indexOf('html[data-skin="anvil"] {')).matchAll(/\{([^}]*)\}/g)) {
    for (const [, prop] of props.matchAll(/(?:^|[;\n])\s*([a-z-]+):/g)) {
      if (!prop.startsWith("--")) assert.match(prop, /^(background|color|fill|stroke|stroke-width|box-shadow|border-radius|clip-path|background-color|border-color|border-(top|bottom|right)-color)$/);
    }
  }
});

test("couleurs de DRCTouch : ni cyan ni bleu, une couleur froide n'existe que dans un habillage", () => {
  for (const f of ["style.css", ...readdirSync(DIR).filter((n) => n.endsWith(".js"))]) {
    for (const [hex] of file(f).replace(/html\[data-skin="[a-z]+"\] \{[^}]*\}/g, "").matchAll(/#[0-9a-f]{6}\b/gi)) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      assert.ok(b - r < 40 || g - b > 60, `${f} : ${hex}`);
    }
  }
});

test("onglets de test : rayures sous le nom, qui reste lisible, onglet ouvert compris", () => {
  const [, alpha] = css.match(/--test-stripes: repeating-linear-gradient\(135deg, rgba\(255, 88, 71, ([.\d]+)\)/);
  const over = (bg) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(color("bad").slice(i, i + 2), 16) * alpha + parseInt(bg.slice(i, i + 2), 16) * (1 - alpha)).toString(16).padStart(2, "0")).join("");
  assert.equal(color("bad").toLowerCase(), "#ff5847", "même rouge que --bad");
  for (const c of Object.keys(SKINS).map(colorOf)) {
    assert.ok(contrast(c("soft"), over(c("surface"))) >= 4.5, "onglet fermé");
    assert.ok(contrast(c("on-brand"), over(c("brand"))) >= 4.5, "onglet ouvert");
  }
  const at = (rule) => { const i = css.indexOf(rule); assert.ok(i >= 0, rule); return i; };
  assert.ok(at("#bar #tabs button.tab-test {") > at('#bar #tabs button[aria-current="page"] {'), "après la règle de l'onglet ouvert, qui effacerait les rayures");
});

test("aucune ressource distante : les polices des thèmes viennent de DRCTouch", () => {
  const fonts = file("polices.css");
  assert.ok(!/@import|@font-face/.test(css) && !/@import|https?:/.test(fonts));
  for (const [, url] of fonts.matchAll(/url\("?([^")]+)/g)) assert.match(url, /^\/polices\/[\w-]+\.woff2$/);
  for (const [, url] of css.matchAll(/url\("?([^")]+)/g)) assert.match(url, /^(data:image\/svg\+xml,|\/)/);
});

test("danger reconnaissable sans la couleur : hachures et panneau ⚠", () => {
  for (const rule of [".btn.protected::before", ".btn.protected::after", ".dk-key.danger::before", "#confirm .box::before", "#confirm-text::before"]) {
    const i = css.indexOf(rule + " {");
    assert.ok(i >= 0, `${rule} absent`);
    assert.match(css.slice(i, css.indexOf("}", i)), /var\(--(hazard|sign)\)/, rule);
  }
  assert.match(file("deck-keys.js"), /if \(danger\) \{ svSign\(/, "panneau sur les touches qui déclenchent");
  assert.match(file("deck-keys.js"), /if \(danger\) svSign\(/, "panneau sur les touches qui basculent");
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
