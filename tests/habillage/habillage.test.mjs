// Habillage d'après le constructeur du vaisseau (skin-core.js, skin.js), sous Node : node --test tests/habillage/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runPage } from "../aide/faux-dom.mjs";

const { PATHS, SKINS, LOOKS, LOGO_NAMES, leadingZeros, BASE, AUTO, THEMES, settings, shownTheme, HOLD_MS, Skin } = createRequire(import.meta.url)("../../internal/web/static/skin-core.js");
const from = (values) => (k) => values[k];
const ship = (name, manufacturer, cls) => from({ "vehicle.name": name, "vehicle.manufacturer": manufacturer, "vehicle.class_name": cls });
const shown = (get, live = true) => new Skin().next(get, live, 0);
const HORNET = ship("Anvil F7C Hornet Mk II", "Anvil Aerospace", "ANVL_Hornet_F7C_Mk2"), NONE = from({});

test("Anvil reconnu à son nom, à son constructeur ou à sa classe", () => {
  for (const get of [HORNET, ship("Anvil Carrack"), ship("ANVL Arrow"), ship("Hornet", "Anvil Aerospace"), ship(undefined, undefined, "ANVL_Carrack"), ship("", "", "ANVL_Arrow")]) assert.equal(shown(get), "anvil");
});

test("Aegis reconnu, et passage d'un habillage à l'autre sans repasser par les couleurs de DRCTouch", () => {
  const gladius = ship("Aegis Gladius", "Aegis Dynamics", "AEGS_Gladius"), s = new Skin();
  for (const get of [gladius, ship("Gladius", "Aegis Dynamics"), ship("", "", "AEGS_Sabre")]) assert.equal(shown(get), "aegis");
  assert.deepEqual([s.next(HORNET, true, 0), s.next(NONE, true, 500), s.next(gladius, true, 1000), s.next(HORNET, true, 1001)], ["anvil", "anvil", "aegis", "anvil"]);
});

test("Argo reconnu, et chaque habillage de la table a son bloc de couleurs", () => {
  for (const get of [ship("Argo MOLE", "Argo Astronautics", "ARGO_MOLE"), ship("MOLE", "Argo Astronautics"), ship("", "", "ARGO_RAFT")]) assert.equal(shown(get), "argo");
  const css = readFileSync(new URL("../../internal/web/static/themes.css", import.meta.url), "utf8");
  for (const skin of Object.values(SKINS)) assert.ok(css.includes(`html[data-skin="${skin}"] {`), skin);
});

test("Consolidated Outland, en deux mots, reconnu à son nom, son constructeur ou sa classe", () => {
  for (const get of [ship("Consolidated Outland Mustang Alpha", "Consolidated Outland", "CNOU_Mustang_Alpha"), ship("Mustang Alpha", "Consolidated Outland"), ship("C.O. Nomad", "Consolidated Outland"), ship("CO Nomad", "Consolidated Outland"), ship("Consolidated Outland Nomad"), ship("", "", "CNOU_Nomad")]) assert.equal(shown(get), "consolidated");
});

test("Kruger reconnu", () => {
  for (const get of [ship("Kruger L-21 Wolf", "Kruger Intergalactic", "KRIG_L21_Wolf"), ship("P-52 Merlin", "Kruger Intergalactic"), ship("Kruger P-72 Archimedes"), ship("", "", "KRIG_P52_Merlin")]) assert.equal(shown(get), "kruger");
});

test("Mirai reconnu", () => {
  for (const get of [ship("Mirai Fury", "Mirai", "MRAI_Fury"), ship("Fury MX", "Mirai"), ship("Mirai Guardian"), ship("", "", "MRAI_Pulse")]) assert.equal(shown(get), "mirai");
});

test("Origin reconnu", () => {
  for (const get of [ship("Origin 300i", "Origin Jumpworks", "ORIG_300i"), ship("300i", "Origin Jumpworks"), ship("Origin 600i Explorer"), ship("", "", "ORIG_890Jump")]) assert.equal(shown(get), "origin");
});

test("RSI reconnu", () => {
  for (const get of [ship("RSI_Aurora_MR_1001", "Roberts Space Industries", "RSI_Aurora_MR"), ship("Aurora MR", "Roberts Space Industries"), ship("RSI Constellation Andromeda"), ship("", "", "RSI_Zeus_CL")]) assert.equal(shown(get), "rsi");
});

test("Banu reconnu", () => {
  for (const get of [ship("Banu Defender", "Banu", "BANU_Defender"), ship("Defender", "Banu"), ship("Banu Merchantman"), ship("", "", "BANU_Defender")]) assert.equal(shown(get), "banu");
});

test("Gatac reconnu", () => {
  for (const get of [ship("Gatac Syulen", "Gatac Manufacture", "GAMA_Syulen"), ship("Syulen", "Gatac Manufacture"), ship("Gatac Railen"), ship("", "", "GAMA_Syulen")]) assert.equal(shown(get), "gatac");
});

test("Crusader reconnu", () => {
  for (const get of [ship("Crusader C2 Hercules", "Crusader Industries", "CRUS_Starlifter_C2"), ship("C1 Spirit", "Crusader Industries"), ship("Crusader Mercury Star Runner"), ship("", "", "CRUS_Spirit_C1")]) assert.equal(shown(get), "crusader");
});

test("MISC reconnu", () => {
  for (const get of [ship("MISC Starlancer MAX", "Musashi Industrial & Starflight Concern", "MISC_Starlancer_MAX"), ship("MISC Freelancer"), ship("", "", "MISC_Prospector")]) assert.equal(shown(get), "misc");
});

test("Esperia et Vanduul reconnus, chacun le sien", () => {
  for (const get of [ship("Esperia Glaive", "Esperia", "ESPR_Glaive"), ship("Esperia Prowler"), ship("", "", "ESPR_Talon")]) assert.equal(shown(get), "esperia");
  for (const get of [ship("Scythe", "Vanduul", "VNCL_Scythe"), ship("Vanduul Blade"), ship("", "", "VNCL_Blade")]) assert.equal(shown(get), "vanduul");
  assert.equal(shown(ship("Blade", "Esperia", "VNCL_Blade")), "esperia", "réplique d'Esperia : le constructeur d'abord");
});

test("Greycat reconnu, au volant d'un véhicule au sol", () => {
  for (const get of [ship("Greycat ROC", "Greycat Industrial", "GRIN_ROC"), ship("Greycat PTV"), ship("", "", "GRIN_STV")]) assert.equal(shown(get), "greycat");
});

test("Aopoa reconnu, classes XNAA et XIAN", () => {
  for (const get of [ship("Aopoa San'tok.yāi", "Aopoa", "XNAA_SanTokYai"), ship("Aopoa Khartu-al"), ship("", "", "XNAA_SanTokYai"), ship("", "", "XIAN_Nox")]) assert.equal(shown(get), "aopoa");
});

test("Tumbril reconnu", () => {
  for (const get of [ship("Tumbril Storm", "Tumbril Land Systems", "TMBL_Storm"), ship("Tumbril Nova"), ship("", "", "TMBL_Cyclone")]) assert.equal(shown(get), "tumbril");
});

test("Drake reconnu", () => {
  for (const get of [ship("Drake Cutlass Black", "Drake Interplanetary", "DRAK_Cutlass_Black"), ship("Cutlass Black", "Drake Interplanetary"), ship("Drake Clipper"), ship("", "", "DRAK_Clipper")]) assert.equal(shown(get), "drake");
});

test("autre constructeur, à pied, jeu pas connecté : couleurs de DRCTouch", () => {
  for (const get of [ship("Inconnu Machin", "Inconnu"), ship("", "", "Anvilla_X"), NONE]) assert.equal(shown(get), "");
  assert.equal(shown(HORNET, false), "");
});

test("changer de vaisseau : tout de suite dans les deux sens", () => {
  const s = new Skin();
  assert.equal(s.next(HORNET, true, 0), "anvil");
  assert.equal(s.next(ship("Tumbril Nova"), true, 1), "tumbril");
  assert.equal(s.next(HORNET, true, 2), "anvil");
});

test("valeur absente un instant : aucun clignotement ; absente pour de bon : retour à la normale", () => {
  const s = new Skin();
  s.next(HORNET, true, 0);
  assert.equal(s.next(NONE, true, 1000), "anvil");
  assert.equal(s.next(HORNET, false, 1000 + HOLD_MS - 1), "anvil", "jeu coupé un instant");
  assert.equal(s.next(HORNET, true, 5000), "anvil", "revenue : l'attente repart de zéro");
  assert.equal(s.next(NONE, true, 9000), "anvil");
  assert.equal(s.next(NONE, true, 9000 + HOLD_MS), "", "descendu du vaisseau");
  assert.equal(s.next(NONE, true, 99999), "");
});

test("chaque habillage de la table a ses couleurs dans themes.css, et l'inverse", () => {
  const css = readFileSync(new URL("../../internal/web/static/themes.css", import.meta.url), "utf8");
  assert.deepEqual([...new Set([...css.matchAll(/data-skin="([a-z]+)"/g)].map((m) => m[1]))].sort(), [BASE, ...Object.values(SKINS)].sort());
});

test("logo de PILOTE : chaque thème a son nom sur une ou deux lignes, sauf Esperia qui l'a déjà dans son logo", () => {
  assert.deepEqual(Object.keys(LOGO_NAMES).sort(), [BASE, ...Object.values(SKINS)].sort());
  for (const [id, lines] of Object.entries(LOGO_NAMES)) { assert.ok(id === "esperia" ? lines.length === 0 : lines.length === 1 || lines.length === 2, id); for (const l of lines) assert.equal(l, l.toUpperCase()); }
  assert.deepEqual(LOGO_NAMES.drctouch, ["DRC", "DARK RED CREW"]); assert.deepEqual(LOGO_NAMES.rsi, ["ROBERTS SPACE", "INDUSTRIES"]);
  const p = runPage(["jump-core.js", "band-core.js", "deck-core.js", "skin-core.js", "jump.js", "band.js", "deck-svg.js", "skin.js"], { device: {}, buttons: {} }, "theme, setTheme, makeLogo");
  const logo = p.makeLogo(true), small = p.makeLogo(false), read = () => logo.childNodes.map((n) => n.className + " " + n.textContent).join(" | ");
  p.document.querySelectorAll = (s) => (s.includes(".dk-logo") ? [logo, small] : []);
  assert.equal(read(), "dk-logo-name DRC | dk-logo-sub DARK RED CREW"); assert.ok(logo.childNodes.every((n) => Number(n.style["--em"]) > 1), "largeur du texte, pour le réduire");
  p.setTheme({ choice: "banu" }); assert.equal(read(), "dk-logo-name BANU"); p.setTheme({ choice: "esperia" }); assert.equal(read(), "");
  assert.equal(small.childNodes.length, 0, "deux cases seulement : le logo sans nom");
});

test("police de chaque marque : la même dans la table, la feuille des thèmes et polices.css ; celle du système en secours", () => {
  const read = (n) => readFileSync(new URL("../../internal/web/static/" + n, import.meta.url), "utf8"), themes = read("themes.css"), fonts = read("polices.css"), page = read("index.html");
  assert.deepEqual(Object.keys(LOOKS).sort(), [BASE, ...Object.values(SKINS)].sort());
  for (const [skin, { font }] of Object.entries(LOOKS)) {
    const block = themes.slice(themes.indexOf(`html[data-skin="${skin}"] {`)), [, first, second] = block.match(/--font-num: "([^"]+)", "([^"]+)"/);
    assert.deepEqual([first, second], ["DRC " + font, "Bahnschrift"], skin);
    assert.ok(fonts.includes(`font-family: "DRC ${font}"`), font);
  }
  const used = new Set(Object.values(LOOKS).map((l) => "DRC " + l.font));
  for (const [, family] of fonts.matchAll(/font-family: "([^"]+)"/g)) assert.ok(used.has(family), "police sans thème : " + family);
  assert.ok(!read("style.css").includes("DRC "), "pages d'aide : police du système, rien à charger");
  assert.ok(page.indexOf("/style.css") < page.indexOf("/themes.css") && page.indexOf("/themes.css") < page.indexOf("/theme-debut.js"));
});

test("grandes touches : les noms et la seconde action en entier, dans la largeur de chaque marque", () => {
  const { fitText } = createRequire(import.meta.url)("../../internal/web/static/deck-core.js");
  for (const [skin, look] of Object.entries(LOOKS)) {
    const fit = (text, base, room, min) => fitText(text, base, Math.min(60, room || 60), { scale: look.scale, em: (s) => [...s].length * (look.char + look.ls) }, min);
    for (const t of ["AUTODESTR", "TOURELLE 1", "AMARRAGE", "PRÉCISION"]) assert.equal(fit(t, 13, look.name).text, t, skin);
    for (const t of ["LONG : CARGO", "LONG : VERROU"]) assert.equal(fit(t, 9, look.long, 6).text, t, skin); // note, deck-keys.js
  }
});

test("RSI : zéros de tête selon la mesure, jamais sur un texte, un signe ou une valeur absente", () => {
  assert.deepEqual([["speed", "68"], ["speed", "1234"], ["speed", "25k"], ["boost_reserves", "90%"], ["boost_reserves", "100%"], ["alt", "133"], ["heading", "—"], ["heading", "-5"], ["inconnu", "5"]].map(([f, t]) => leadingZeros(f, t)), ["00", "", "", "0", "", "00", "", "", ""]);
});

test("textes du Deck : habillés au changement de thème, puis comme avant avec DRC", () => {
  const p = runPage(["jump-core.js", "band-core.js", "deck-core.js", "skin-core.js", "jump.js", "band.js", "deck-svg.js", "skin.js"], { device: {}, buttons: {} }, "theme, setTheme, sv, svText, fitText");
  const svg = p.sv("svg", { class: "dk-svg" }), name = p.svText(svg, 36, 14, 11, "dk-label"), speed = p.svText(svg, 36, 47, 30, "dk-value");
  speed.field = "speed"; p.document.querySelectorAll = () => [name, speed];
  p.fitText(name, "VITESSE", 11, 62); p.fitText(speed, "68", 30, 66);
  assert.ok(!["dk-tag", "dk-tag-top"].some((c) => svg.one(c).getAttribute("d")), "DRC : aucun dessin derrière un nom");
  p.setTheme({ choice: "rsi" });
  assert.equal(speed.textContent, "0068"); assert.equal(speed.one("dk-zeros").textContent, "00");
  assert.ok(svg.one("dk-tag").getAttribute("d") && svg.one("dk-plate").getAttribute("d"), "plaques");
  p.setTheme({ choice: "aegis" });
  assert.equal(speed.textContent, "68"); assert.equal(name.getAttribute("text-anchor"), "start", "languette : nom à gauche");
  p.setTheme({ choice: "drctouch" });
  assert.deepEqual([name.getAttribute("x"), name.getAttribute("text-anchor"), name.getAttribute("font-size"), speed.getAttribute("font-size"), svg.one("dk-tag").getAttribute("d")], ["36", "middle", "11", "30", ""]);
});

test("la page : attribut posé puis retiré sans recharger, chemins demandés sur toutes les pages", () => {
  const nav = readFileSync(new URL("../../internal/web/static/nav.js", import.meta.url), "utf8");
  assert.match(nav, /SkinCore\.PATHS/);
  assert.deepEqual(PATHS, ["vehicle.name", "vehicle.manufacturer", "vehicle.class_name"]);
  // skin.js seul, avec une horloge à la main.
  let now = 0;
  const html = { dataset: {} }, app = { always: [], link: { state: "connected" } };
  let values = { "vehicle.manufacturer": "Anvil Aerospace" };
  const source = readFileSync(new URL("../../internal/web/static/skin.js", import.meta.url), "utf8");
  const onChange = (f) => { let last; return (v) => { if (v !== last) { last = v; f(v); } }; };
  new Function("onChange", "document", "SkinCore", "app", "get", "Date", "localStorage", source)(onChange, { documentElement: html }, { BASE, settings, shownTheme, Skin }, app, (k) => values[k], { now: () => now }, { getItem: () => null });
  app.always[0].update();
  assert.equal(html.dataset.skin, "anvil");
  values = {}; app.always[0].update(); now = HOLD_MS; app.always[0].update();
  assert.equal(html.dataset.skin, BASE, "à pied : le thème par défaut");
});

test("thèmes : DRC, puis chaque marque de la table, nommée et avec son logo (Vanduul n'en a pas)", () => {
  assert.deepEqual(THEMES[0], { id: "drctouch", name: "DRC", code: "" }, "renommé, sans perdre le choix gardé par les appareils"); assert.deepEqual(THEMES.map((t) => t.id), [BASE, ...Object.values(SKINS)]);
  const { makerLogo } = createRequire(import.meta.url)("../../internal/web/static/deck-core.js");
  for (const t of THEMES.slice(1)) assert.ok((t.name !== t.code || ["RSI", "MISC"].includes(t.code)) && (makerLogo("", t.code) !== "") === (t.code !== "VNCL"), t.id);
});

test("thème montré : le choix à la main d'abord, puis la marque du vaisseau, puis le thème par défaut", () => {
  assert.equal(shownTheme(settings(null, null), ""), BASE, "d'origine : Auto et DRC");
  assert.equal(shownTheme(settings(AUTO, "argo"), "drake"), "drake", "Auto : la marque du vaisseau");
  assert.equal(shownTheme(settings(AUTO, "argo"), ""), "argo", "à pied, ou marque non reconnue");
  assert.equal(shownTheme(settings("anvil", "argo"), "drake"), "anvil", "choix à la main, quel que soit le vaisseau");
  assert.equal(shownTheme(settings(BASE, "argo"), "drake"), BASE);
  assert.deepEqual(settings("inconnu", "auto"), { choice: AUTO, fallback: BASE }, "valeurs inconnues : celles d'origine");
});

// Page neuve avec ce stockage, puis « hello » du PC : ce qui est montré, gardé et envoyé.
function hello(saved, fromPC, open = true) {
  const p = runPage(["jump-core.js", "band-core.js", "deck-core.js", "skin-core.js", "jump.js", "band.js", "skin.js", "theme.js"], { device: {}, buttons: {} }, "theme, setTheme", { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; }, removeItem() {} });
  if (open) p.onMessage({ t: "hello", buttons: {}, device: { theme: fromPC } });
  return { ...p, skin: () => p.document.documentElement.dataset.skin, themes: () => p.sent.filter((m) => m.t === "theme").map((m) => m.theme) };
}
const stored = (choice, fallback, at) => ({ "drctouch.theme": choice, "drctouch.theme.defaut": fallback, "drctouch.theme.date": String(at) });

test("thème gardé sur le PC : retrouvé quand le navigateur est vidé ou l'adresse du PC changée", () => {
  const saved = {}, p = hello(saved, { choice: "auto", fallback: "argo", at: 5 });
  assert.equal(p.skin(), "argo"); assert.deepEqual(saved, stored("auto", "argo", 5), "copie pour la prochaine ouverture"); assert.deepEqual(p.themes(), []);
  assert.equal(hello({ ...saved }, null, false).skin(), "argo", "page rechargée, avant même la liaison");
});

test("thème réglé avant cette fonction (sans date) : repris une fois sur le PC, sinon le PC vaut", () => {
  const saved = { "drctouch.theme.defaut": "drake" }, p = hello(saved, undefined);
  assert.equal(p.skin(), "drake"); assert.equal(p.themes().length, 1);
  const { at, ...sent } = p.themes()[0];
  assert.deepEqual(sent, { choice: "auto", fallback: "drake" }); assert.ok(at > 0); assert.equal(saved["drctouch.theme.date"], String(at));
  assert.deepEqual(hello(saved, p.themes()[0]).themes(), [], "déjà sur le PC : plus d'envoi");
  assert.equal(hello({ "drctouch.theme": "anvil" }, { choice: "rsi", fallback: "argo", at: 5 }).skin(), "rsi");
  const fresh = {}; assert.deepEqual(hello(fresh, undefined).themes(), [], "jamais réglé : rien à envoyer"); assert.deepEqual(fresh, {});
});

test("thème différent sur l'appareil et le PC : le plus récent vaut, même choisi sans liaison", () => {
  const saved = stored("anvil", "argo", 5), p = hello(saved, null, false);
  p.app.ws.readyState = 3; p.setTheme({ choice: "misc" }); assert.deepEqual(p.themes(), [], "PC injoignable : gardé sur l'appareil");
  p.app.ws.readyState = 1; p.onMessage({ t: "hello", buttons: {}, device: { theme: { choice: "anvil", fallback: "argo", at: 5 } } });
  assert.equal(p.skin(), "misc"); assert.equal(p.themes()[0].choice, "misc", "envoyé à la reconnexion");
  assert.equal(hello(stored("anvil", "argo", 5), { choice: "origin", fallback: "argo", at: 9 }).skin(), "origin", "PC plus récent");
  const odd = hello(stored("anvil", "argo", 5), { choice: "zzz", fallback: "zzz", at: 9 });
  assert.equal(odd.skin(), BASE, "valeur inconnue : réglages d'origine"); assert.deepEqual(odd.themes(), []);
});

test("sélecteur : bouton entre CrimeStat et solde, choix qui ferme, étoile qui règle le défaut, réglages gardés", () => {
  const saved = {}, p = runPage(["jump-core.js", "band-core.js", "deck-core.js", "skin-core.js", "jump.js", "band.js", "skin.js", "theme.js"], { device: {}, buttons: {} }, "theme", { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; }, removeItem() {} });
  const foot = p.document.querySelector("#foot"), panel = p.document.querySelector("#themes"), button = foot.one("theme-button"), html = p.document.documentElement;
  const label = () => (button.one("theme-mode").hidden ? "" : "Auto ") + button.one("theme-name").textContent;
  const row = (name) => panel.all("theme-row").find((r) => r.one("theme-text").childNodes[0].textContent === name);
  const board = (cls) => { p.app.link = { state: "connected" }; p.app.state.replace(cls ? { "vehicle.class_name": cls } : {}); p.render(); p.frame(); };
  assert.equal(foot.childNodes[1], button);
  assert.equal(panel.all("theme-row").length, THEMES.length + 1);
  assert.equal(panel.hidden, true);
  assert.equal(label(), "Auto DRC");
  board("DRAK_Clipper");
  assert.equal(label(), "Auto Drake"); assert.equal(html.dataset.skin, "drake");
  button.fire("click"); assert.equal(panel.hidden, false);
  row("Argo").one("theme-star").fire("click");
  assert.equal(panel.hidden, false, "l'étoile laisse le panneau ouvert");
  assert.equal(label(), "Auto Drake", "la marque du vaisseau passe avant le défaut");
  row("Anvil").one("theme-pick").fire("click");
  assert.equal(panel.hidden, true); assert.equal(label(), "Anvil"); assert.equal(html.dataset.skin, "anvil");
  board("DRAK_Clipper"); assert.equal(label(), "Anvil", "reste, quel que soit le vaisseau");
  const { "drctouch.theme.date": date, ...kept } = saved;
  assert.deepEqual(kept, { "drctouch.theme.defaut": "argo", "drctouch.theme": "anvil" }); assert.ok(Number(date) > 0);
  assert.deepEqual(p.sent.filter((m) => m.t === "theme").at(-1).theme, { choice: "anvil", fallback: "argo", at: Number(date) }, "envoyé au PC à chaque choix");
  row("DRC").one("theme-pick").fire("click"); assert.equal(html.dataset.skin, BASE);
  board("ZZZZ_Inconnu"); row("Auto").one("theme-pick").fire("click");
  const real = Date.now; Date.now = () => real() + HOLD_MS; board("ZZZZ_Inconnu"); Date.now = real;
  assert.equal(label(), "Auto Argo", "marque non reconnue : le défaut");
  button.fire("click"); panel.fire("click", { target: panel }); assert.equal(panel.hidden, true, "toucher à côté ferme");
});

test("premier dessin : thème gardé posé avant la page, sans passer par un autre", () => {
  const dir = "../../internal/web/static/", file = (n) => readFileSync(new URL(dir + n, import.meta.url), "utf8"), source = file("theme-debut.js");
  const first = (saved) => { const dataset = {}; new Function("localStorage", "document", source)({ getItem: (k) => saved[k] ?? null }, { documentElement: { dataset } }); return dataset.skin; };
  assert.equal(first({}), BASE);
  assert.equal(first({ "drctouch.theme": "drake" }), "drake");
  assert.equal(first({ "drctouch.theme": "auto", "drctouch.theme.defaut": "argo" }), "argo");
  assert.equal(first({ "drctouch.theme": "drctouch", "drctouch.theme.defaut": "argo" }), BASE);
  assert.ok(file("index.html").indexOf("/theme-debut.js") < file("index.html").indexOf("<body>"));
});
