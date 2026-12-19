// Test de bout en bout de la page web dans un vrai navigateur (Playwright).
// Usage : node tests/e2e/run.mjs <chemin de l'exécutable grotouch> [dossier des captures]
// Lance GroTouch avec le faux jeu, appaire un appareil, puis vérifie
// l'affichage des pages, les boutons et deux appareils en parallèle.
import { spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const exe = process.argv[2];
const shots = process.argv[3] || join(tmpdir(), "grotouch-captures");
mkdirSync(shots, { recursive: true });
if (!exe) { console.error("usage : node run.mjs <grotouch>"); process.exit(2); }

const fail = (msg) => { console.error("ÉCHEC :", msg); process.exitCode = 1; throw new Error(msg); };
const data = mkdtempSync(join(tmpdir(), "grotouch-e2e-"));
// Vaisseau du faux jeu : l'Aurora, ou E2E_VAISSEAU=DRAK_Clipper (avec E2E_RSI=1)
// pour vérifier qu'un autre vaisseau s'affiche bien en 3D.
const ship = process.env.E2E_VAISSEAU || "RSI_Aurora_MR";
const aurora = ship === "RSI_Aurora_MR";
// Image du vaisseau du faux jeu déposée par « le joueur » : pas besoin d'Internet.
mkdirSync(join(data, "vaisseaux", "auto"), { recursive: true });
// Données de jeu déjà gardées (Star Citizen Wiki) : défense, armement... sans Internet.
writeFileSync(join(data, "vaisseaux", "auto", "RSI_Aurora_MR.combat.json"), JSON.stringify({ v: 1, title: "Aurora Mk I MR", page: "https://starcitizen.tools/Aurora_Mk_I_MR",
  hull_hp: 2853, shield_hp: 2952, physical_resist: 25, energy_resist: 40, pilot_dps: 615.4, missile_damage: 5840, zero_to_max: 8.1, pitch: 63, yaw: 63, roll: 160,
  quantum_speed: 131.2, quantum_range: 74.3, quantum_spool: 4.6, hydrogen_fuel: 0.6, quantum_fuel: 0.6, em: 9876, ir: 2100, cross_section: 3200 }));
// Liste RSI déjà gardée (comme après une première recherche) : caractéristiques sans Internet.
if (aurora) writeFileSync(join(data, "vaisseaux", "rsi-vaisseaux-2.json"), JSON.stringify([{ name: "Aurora Mk I MR", url: "/pledge/ships/rsi-aurora/Aurora-Mk-I-MR", code: "RSI",
  stats: { manufacturer: "Roberts Space Industries", focus: "Light Fighter", size: "Small", length: 18, beam: 10.5, height: 4, mass: 25000, cargo: 3, min_crew: 1, max_crew: 1,
    scm_speed: 190, max_speed: 1140, weapons: [{ size: 1, count: 4 }], missiles: [{ size: 2, count: 1 }], status: "flight-ready" } }]));
if (aurora) writeFileSync(join(data, "vaisseaux", "RSI_Aurora_MR.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGNgYPj/n4GBgQEADvsB/xVwDrUAAAAASUVORK5CYII=", "base64"));
// Sans E2E_RSI=1, GroTouch ne va pas sur Internet : la page montre l'image du joueur.
// Avec E2E_RSI=1, le vrai modèle 3D est chargé depuis le site de RSI.
const live = process.env.E2E_RSI === "1";
const proc = spawn(exe, ["-fake", "-no-browser", "-data", data, "-https", "127.0.0.1:18443", "-setup", "127.0.0.1:18080"],
  { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GROTOUCH_HORS_LIGNE: live ? "" : "1", GROTOUCH_FAUX_VAISSEAU: ship } });
let out = "";
proc.stdout.on("data", (d) => { out += d; });
proc.stderr.on("data", (d) => { out += d; });

// Mesure de temps : meilleur de n essais, pour ne pas échouer sur un ralentissement
// passager de la machine de test (les runners GitHub sont partagés).
// Temps d'affichage maximal d'une page. Sur le PC ou la tablette, c'est quelques
// dizaines de ms ; la machine partagée de GitHub est parfois 10 à 40 fois plus
// lente, d'où une limite large qui n'attrape que les vraies régressions.
const LIMITE_PAGE = 1000;

// Captures reprises dans la documentation (docs/captures), avec DOC_CAPTURES.
const DOC_SHOTS = ["vol-tablette.png", "energie-tablette.png", "perso-tablette.png", "vaisseau-tablette.png", "debug-tablette.png",
  "vol-telephone.png", "perso-telephone.png", "energie-telephone-portrait.png", "energie-telephone-paysage.png"];

// Capture d'écran sans le message temporaire (toast) qui cacherait la page.
async function shot(p, name, opts = {}) {
  await p.evaluate(() => { const t = document.getElementById("toast"); if (t) t.style.visibility = "hidden"; });
  await p.screenshot({ path: join(shots, name), ...opts });
  await p.evaluate(() => { const t = document.getElementById("toast"); if (t) t.style.visibility = ""; });
}

async function bestOf(n, f) {
  let best = Infinity;
  for (let i = 0; i < n; i++) best = Math.min(best, await f());
  return best;
}

// Temps d'affichage d'une page, mesuré dans la page : de l'appui sur l'onglet à
// l'image suivante, quand « ready » est vrai. Ne compte pas les vérifications et
// nouvelles tentatives de clic de Playwright (onglet qui défile, etc.).
async function pageTime(page, id, ready) {
  // ready : liste de [sélecteur, nombre, exact] (au moins ce nombre si exact est faux).
  return page.evaluate(async ([id, ready]) => {
    const ok = () => ready.every(([sel, n, exact]) => { const c = document.querySelectorAll(sel).length; return exact ? c === n : c >= n; });
    const t = performance.now();
    document.querySelector(`#tabs button[data-page="${id}"]`).click();
    while (!ok()) {
      if (performance.now() - t > 5000) return 99999;
      await new Promise((r) => requestAnimationFrame(r));
    }
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    return Math.round(performance.now() - t);
  }, [id, ready]);
}

async function waitFor(f, what, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); }
  fail("délai dépassé : " + what + "\n" + out);
}

let browser;
try {
  const admin = await waitFor(() => (out.match(/Administration : (http:\/\/\S+)/) || [])[1], "démarrage");
  const key = admin.split("#k=")[1];
  const pairing = async (role) => {
    const r = await fetch("http://localhost:18080/admin/api/pairing", {
      method: "POST", headers: { "X-Admin-Key": key, "Content-Type": "application/json" }, body: JSON.stringify({ role }),
    });
    const j = await r.json();
    return `https://localhost:18443/#pair=${new URL(j.pair_url).hash.split("=")[1]}`;
  };

  const proxy = live && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "localhost,127.0.0.1" } : undefined;
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, proxy,
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] }); // WebGL sans carte graphique
  // Tablette (iPad paysage) avec boutons.
  const tab = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1180, height: 820 }, hasTouch: true });
  const page = await tab.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); else if (m.type() === "warning") console.log("console :", m.text()); });
  await page.goto(await pairing("control"));
  await page.waitForSelector("#tabs button", { timeout: 10000 });
  const tabs = await page.$$eval("#tabs button", (bs) => bs.map((b) => b.textContent));
  if (tabs.length !== 10 || tabs[8] !== "Deck" || tabs[9] !== "Debug") fail("8 pages, l'onglet Deck et l'onglet Debug attendus, obtenu " + tabs.join(", "));
  await waitFor(() => page.evaluate(() => /^\d+/.test(document.querySelector('[data-type="value"] .val')?.textContent || "")), "vitesse affichée");
  await waitFor(() => page.evaluate(() => document.querySelector("#link-text").textContent === "Jeu connecté"), "liaison");
  await page.waitForTimeout(500);
  // Check boutons : chaque bouton à état a son interrupteur (curseur à droite
  // quand il est allumé), les autres boutons et ceux du panneau d'énergie n'en ont pas.
  const CHECKS = ["Train", "VTOL", "Feux", "NAV", "SCM", "Découplé", "G-safe", "ESP", "Assist. proximité", "Compens. gravité", "Régulateur", "Limiteur de vitesse", "Saut quantique"];
  const C = await page.evaluate(() => [...document.querySelectorAll("#page .btn")].map((b) => {
    const sw = b.querySelector(".sw"), knob = sw && getComputedStyle(sw, "::after");
    return { name: b.childNodes[0].textContent, check: b.classList.contains("check"), sw: !!sw, on: b.classList.contains("on"),
      pressed: b.getAttribute("aria-pressed"), knob: knob ? parseFloat(knob.left) : null, swRight: sw ? Math.round(b.getBoundingClientRect().right - sw.getBoundingClientRect().right) : null };
  }));
  const checkNames = C.filter((b) => b.check).map((b) => b.name);
  if (JSON.stringify(checkNames) !== JSON.stringify(CHECKS)) fail("check boutons de la page Vol : " + JSON.stringify(checkNames));
  for (const b of C) {
    if (b.check !== b.sw) fail("interrupteur mal placé : " + JSON.stringify(b));
    if (!b.check) continue;
    if (b.pressed !== String(b.on) || (b.on ? b.knob < 15 : b.knob > 8)) fail("interrupteur qui ne suit pas l'état : " + JSON.stringify(b));
    if (b.swRight < 0 || b.swRight > 20) fail("interrupteur pas à droite du bouton : " + JSON.stringify(b));
  }
  // Train : l'appui bascule l'état du faux jeu, l'interrupteur suit.
  const train = page.locator(".btn.check", { hasText: "Train" });
  const wasOn = await train.evaluate((b) => b.classList.contains("on"));
  await train.dispatchEvent("pointerdown", { pointerId: 11 });
  await train.dispatchEvent("pointerup", { pointerId: 11 });
  await waitFor(() => train.evaluate((b, was) => b.getAttribute("aria-pressed") === String(!was) &&
    (parseFloat(getComputedStyle(b.querySelector(".sw"), "::after").left) > 15) === !was, wasOn), "interrupteur du train basculé");
  await shot(page, "vol-tablette.png");

  // Version du serveur en haut à droite, après les autres pastilles.
  const ver = await page.evaluate(() => {
    const v = document.querySelector("#version"), r = v.getBoundingClientRect();
    const others = [...document.querySelectorAll("#status > :not(#version)")].filter((e) => e.offsetParent);
    return { text: v.textContent, title: v.title, right: r.right, last: others.every((e) => e.getBoundingClientRect().right <= r.left + 1), width: innerWidth };
  });
  if (!/^v\S+/.test(ver.text) || !ver.title.startsWith("GroTouch ") || !ver.last || ver.width - ver.right > 40) fail("version en haut à droite : " + JSON.stringify(ver));
  if ((await page.getAttribute("#version", "href")) !== "/docs/guide.md") fail("la version doit mener à l'aide");
  if (await page.locator('#status a:has-text("?")').count()) fail("le bouton ? doit avoir disparu");
  await waitFor(() => page.evaluate(() => /^\d+ ms$/.test(document.querySelector("#link #latency").textContent)), "latence sous « Jeu connecté »");

  // Bouton plein écran : entre puis sort du mode plein écran.
  if (await page.isHidden("#fullscreen")) fail("bouton plein écran absent");
  await page.click("#fullscreen");
  await waitFor(() => page.evaluate(() => !!document.fullscreenElement && document.querySelector("#fullscreen").getAttribute("aria-pressed") === "true"), "plein écran activé");
  await page.click("#fullscreen");
  await waitFor(() => page.evaluate(() => !document.fullscreenElement && document.querySelector("#fullscreen").getAttribute("aria-pressed") === "false"), "plein écran quitté");
  // Navigateur sans API plein écran (iPhone) : message d'aide au lieu d'une erreur.
  await page.evaluate(() => {
    Object.defineProperty(document.documentElement, "requestFullscreen", { value: undefined, configurable: true });
    Object.defineProperty(document.documentElement, "webkitRequestFullscreen", { value: undefined, configurable: true });
  });
  await page.click("#fullscreen");
  await waitFor(() => page.evaluate(() => /écran d'accueil/.test(document.querySelector("#toast").textContent)), "conseil écran d'accueil");
  // iPad avec Chrome pour iOS : le conseil est d'ouvrir GroTouch dans Safari.
  const ipadChrome = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1024, height: 768 }, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1" });
  const ip = await ipadChrome.newPage();
  await ip.goto(await pairing("read"));
  await ip.waitForSelector("#fullscreen");
  await ip.evaluate(() => {
    Object.defineProperty(document.documentElement, "requestFullscreen", { value: undefined, configurable: true });
    Object.defineProperty(document.documentElement, "webkitRequestFullscreen", { value: undefined, configurable: true });
  });
  await ip.click("#fullscreen");
  await waitFor(() => ip.evaluate(() => /Safari/.test(document.querySelector("#toast").textContent)), "conseil Safari sur iPad");
  // En plein écran sur iPad, les onglets laissent la place à la croix de Safari.
  const left = await ip.evaluate(() => {
    document.documentElement.classList.add("fs-ios");
    return document.querySelector("#tabs button").getBoundingClientRect().left;
  });
  if (left < 60) fail("onglets sous la croix de Safari : " + left);
  await ipadChrome.close();

  // Le bouton Train bascule réellement le train du faux jeu.
  const gear = page.locator(".btn", { hasText: "Train" });
  const before = await gear.evaluate((b) => b.classList.contains("on"));
  await gear.dispatchEvent("pointerdown", { pointerId: 1 });
  await gear.dispatchEvent("pointerup", { pointerId: 1 });
  await waitFor(() => gear.evaluate((b, was) => b.classList.contains("on") !== was, before), "état du train mis à jour");

  // Appui long annulé sur l'éjection : rien ne part, message d'annulation.
  await page.click("#tabs button:has-text('Vaisseau')");
  if (live) {
    // Modèle 3D officiel : le canevas s'affiche, l'image fixe est cachée
    // (même celle du joueur) et la mention cite RSI.
    await waitFor(() => page.evaluate(() => {
      const c = document.querySelector('[data-type="ship"] canvas.holo'), img = document.querySelector('[data-type="ship"] img');
      return c && !c.hidden && c.width > 0 && img.hidden && document.querySelector('[data-type="ship"] .credit').textContent.includes("RSI");
    }), "modèle 3D du vaisseau", 60000);
    console.log("modèle 3D :", await page.textContent('[data-type="ship"] .credit'));
    await page.waitForTimeout(1500);
    await shot(page, "vaisseau-3d.png");
  } else {
    // Image du vaisseau : celle du joueur, avec sa mention.
    await waitFor(() => page.evaluate(() => {
      const img = document.querySelector('[data-type="ship"] img');
      return img && !img.hidden && img.naturalWidth === 2 && document.querySelector('[data-type="ship"] .credit').textContent.includes("la tienne");
    }), "image du vaisseau");
  }
  // Case Modèle : caractéristiques officielles (liste RSI gardée), plus d'indicateurs en double.
  if (aurora) await waitFor(() => page.evaluate(() => {
    const c = document.querySelector('[data-type="ship_stats"]');
    const t = c ? c.textContent : "";
    return t.includes("Roberts Space Industries") && t.includes("4 × S1") && t.includes("3 SCU") && t.includes("Fiche : RSI (Aurora Mk I MR)");
  }), "caractéristiques du vaisseau");
  // Données de jeu (Star Citizen Wiki) : coque, boucliers, résistances, voyage.
  await waitFor(() => page.evaluate(() => {
    const c = document.querySelector('[data-type="ship_stats"]');
    const t = c ? c.textContent : "";
    return /Coque[\d\s\u202f]+PV/.test(t) && /Boucliers[\d\s\u202f]+PV/.test(t) && t.includes("Défense") &&
      t.includes("Résistance de la coque") && t.includes("Portée quantique") && t.includes("Données de jeu : Star Citizen Wiki");
  }), "données de jeu du vaisseau", live ? 60000 : 10000);
  if (aurora && !live) {
    const t = await page.textContent('[data-type="ship_stats"]');
    for (const want of ["2\u202f853 PV", "2\u202f952 PV", "25 % phys.", "40 % énergie", "615", "74,3 Gm", "63 / 63 / 160 °/s"])
      if (!t.includes(JSON.parse(`"${want}"`))) fail("donnée de jeu absente : " + want + " dans " + t);
  }
  console.log("fiche :", (await page.textContent('[data-type="ship_stats"]')).replace(/\s+/g, " ").slice(0, 400));
  const dup = await page.evaluate(() => [...document.querySelectorAll(".w .lbl")].map((l) => l.textContent).filter((t) => ["Portes", "Verrous", "Feux", "Vision nocturne"].includes(t)));
  if (dup.length) fail("indicateurs en double sur la page Vaisseau : " + dup.join());
  const vbtn = await page.$$eval(".btn", (bs) => bs.map((b) => b.childNodes[0].textContent.trim()));
  for (const gone of ["Allumer", "Tout éteindre", "Fermer les portes", "Verrouiller", "Ouvrir les portes", "Déverrouiller"])
    if (vbtn.includes(gone)) fail("bouton en double sur la page Vaisseau : " + gone);
  for (const keep of ["Portes", "Verrous", "Feux", "Vision nocturne", "Verrouiller les sas", "Déverrouiller les sas"])
    if (!vbtn.includes(keep)) fail("bouton manquant sur la page Vaisseau : " + keep + " (" + vbtn.join(", ") + ")");
  const eject = page.locator(".btn", { hasText: "Éjection" });
  await eject.dispatchEvent("pointerdown", { pointerId: 2 });
  await page.waitForTimeout(300);
  await eject.dispatchEvent("pointerup", { pointerId: 2 });
  await waitFor(() => page.evaluate(() => document.querySelector("#toast").textContent.includes("Annulé")), "annulation de l'éjection : " + (await page.textContent("#toast")));
  await shot(page, "vaisseau-tablette.png");

  // Page Énergie : systèmes alimentés, note sur les limites du jeu, boutons plus et moins.
  await page.click("#tabs button:has-text('Énergie')");
  await waitFor(() => page.evaluate(() => document.querySelector(".pp")), "panneau d'énergie");
  if (await page.locator(".page-note").count()) fail("la page Énergie ne doit plus avoir de texte d'explication");
  for (const label of ["Armes +", "Armes −", "Moteurs +", "Boucliers −", "Boucliers max", "Répartition égale", "Vaisseau on/off", "Puissance +"]) {
    if (!(await page.locator(`.pp .btn[aria-label="${label}"]`).count())) fail("bouton absent : " + label);
  }
  // Plus de jauges (le jeu ne donne pas les niveaux) : le bouton ON / OFF de chaque système alimenté s'allume.
  if (await page.locator(".pp-gauge").count()) fail("la page Énergie ne doit plus avoir de jauges");
  if (await page.locator(".pp .btn.check, .pp .sw").count()) fail("les boutons du panneau d'énergie ne doivent pas devenir des check boutons");
  await waitFor(() => page.evaluate(() => document.querySelectorAll(".pp-col:not(.off) .btn.pp-toggle.on").length === 3), "trois systèmes alimentés");
  await waitFor(() => page.evaluate(() => document.querySelectorAll(".pp-pill.ON, .pp-pill.NOMINAL").length >= 6), "bandeau des systèmes");
  if (!(await page.locator(".pp .btn.pp-bolt.on").count())) fail("bouton éclair non allumé");
  // Appui sur « Armes + » : la touche part (⌨).
  await page.locator('.pp .btn[aria-label="Armes +"]').dispatchEvent("pointerdown", { pointerId: 5 });
  await page.locator('.pp .btn[aria-label="Armes +"]').dispatchEvent("pointerup", { pointerId: 5 });
  await waitFor(() => page.evaluate(() => document.querySelector('.pp .btn[aria-label="Armes +"] .via')?.textContent === "⌨"), "appui Armes +");
  // Sous le panneau : les autres boutons liés à l'énergie, en trois zones : Allumage (Prêt au vol seul), Quantique, Radar.
  const ezones = await page.evaluate(() => [...document.querySelectorAll('.w[data-type="panel"]')].map((z) => [z.querySelector(".lbl").textContent, [...z.querySelectorAll(".btn")].map((b) => b.childNodes[0].textContent)]));
  const ewant = [["Allumage", ["Prêt au vol"]], ["Quantique", ["Mode quantique", "Saut quantique"]], ["Radar", ["Mode scan", "Ping radar"]]];
  if (JSON.stringify(ezones) !== JSON.stringify(ewant)) fail("zones de boutons de la page Énergie : " + JSON.stringify(ezones));
  await shot(page, "energie-tablette.png", { fullPage: true });
  // Performance : aller-retour vers la page Énergie, tout est dessiné en moins de LIMITE_PAGE.
  const dt = await bestOf(3, async () => {
    await page.click("#tabs button:has-text('Vol')");
    return pageTime(page, "energie", [[".pp .btn", 19, false], ['.w[data-type="panel"] .btn', 5, true]]);
  });
  if (dt > LIMITE_PAGE) fail("page Énergie trop lente à s'afficher : " + dt + " ms");
  console.log("page Énergie affichée en", dt, "ms");

  // Page Vol : les mesures sont réunies par blocs (Propulsion, Altitudes,
  // Instruments de vol, Carburant, Défense), sans case séparée en double.
  const FLIGHT = '.w[data-type="group"].inline';
  const VOL_BLOCS = [["Propulsion", ["Vitesse", "Boost"]], ["Altitudes", ["Altitude", "Alt. radar"]],
    ["Instruments de vol", ["Cap", "Vit. verticale", "G"]], ["Carburant", ["Hydrogène", "Quantique"]], ["Défense", ["Boucliers", "Coque"]]];
  const flightBlock = (p) => p.evaluate(() => {
    const top = [...document.querySelectorAll("#page > .w")];
    const blocs = top.filter((c) => c.dataset.type === "panel" || c.dataset.type === "group").map((c) => {
      const rows = [...c.querySelectorAll(".grp-row")], kids = [...c.querySelectorAll(".panel-grid > .w")];
      const r = c.getBoundingClientRect();
      return { label: c.querySelector(".lbl").textContent, type: c.dataset.type,
        names: rows.length ? rows.map((x) => x.querySelector(".grp-name").textContent) : kids.map((k) => k.querySelector(".lbl").textContent),
        vals: rows.map((x) => x.querySelector(".grp-val").textContent),
        lines: new Set((rows.length ? rows : kids).map((x) => Math.round(x.getBoundingClientRect().top))).size,
        top: Math.round(r.top), width: Math.round(r.width), bars: c.querySelectorAll(".bar").length, faces: c.querySelectorAll(".faces").length,
        overflow: c.scrollWidth > c.clientWidth + 1 };
    });
    const measures = ["Vitesse", "Boost", "Altitude", "Alt. radar", "Cap", "Vit. verticale", "G", "Hydrogène", "Quantique", "Boucliers", "Coque"];
    return { blocs, page: Math.round(document.querySelector("#page").getBoundingClientRect().width),
      alone: top.map((c) => c.querySelector(".lbl")?.textContent).filter((t) => measures.includes(t)),
      overflow: document.documentElement.scrollWidth > innerWidth };
  });
  const checkBlocks = (F, where) => {
    const got = F.blocs.map((b) => [b.label, b.names]);
    if (JSON.stringify(got) !== JSON.stringify(VOL_BLOCS)) fail("blocs de la page Vol (" + where + ") : " + JSON.stringify(got));
    if (F.alone.length) fail("case en double à côté des blocs de la page Vol (" + where + ") : " + F.alone.join());
    if (F.overflow || F.blocs.some((b) => b.overflow)) fail("la page Vol déborde (" + where + ") : " + JSON.stringify(F));
    const by = Object.fromEntries(F.blocs.map((b) => [b.label, b]));
    if (by["Carburant"].bars !== 2 || by["Propulsion"].bars !== 1 || by["Défense"].bars !== 1 || by["Défense"].faces !== 1)
      fail("jauges et boucliers des blocs de la page Vol (" + where + ") : " + JSON.stringify(F.blocs));
    return by;
  };
  await page.click("#tabs button:has-text('Vol')");
  await waitFor(() => page.evaluate((sel) => { const v = [...document.querySelectorAll(sel + " .grp-val")]; return v.length === 5 && v.every((x) => /\d/.test(x.textContent)); }, FLIGHT), "blocs de la page Vol");
  const F = checkBlocks(await flightBlock(page), "tablette");
  const [alt, ra] = F["Altitudes"].vals, [cap, vs] = F["Instruments de vol"].vals;
  if (!alt.endsWith("m") || !ra.endsWith("m") || !cap.endsWith("°") || !vs.endsWith("m/s")) fail("unités des blocs de la page Vol : " + JSON.stringify([alt, ra, cap, vs]));
  // Sur la tablette, chaque bloc tient sur une ligne, et Propulsion, Altitudes et Instruments de vol partagent la première.
  if (Object.values(F).some((b) => b.lines !== 1)) fail("mesures d'un bloc pas côte à côte sur la tablette : " + JSON.stringify(F));
  if (F["Propulsion"].top !== F["Altitudes"].top || F["Altitudes"].top !== F["Instruments de vol"].top) fail("première ligne de la page Vol : " + JSON.stringify(F));
  await shot(page, "vol-tablette.png");
  // Performance : aller-retour vers la page Vol, tous les blocs dessinés en moins de LIMITE_PAGE.
  const dtv = await bestOf(3, async () => {
    await page.click("#tabs button:has-text('Énergie')");
    return pageTime(page, "vol", [[FLIGHT + " .grp-row", 5, true], ['.w[data-type="panel"] .panel-grid > .w', 6, true]]);
  });
  if (dtv > LIMITE_PAGE) fail("page Vol trop lente à s'afficher : " + dtv + " ms");
  console.log("page Vol affichée en", dtv, "ms");

  // Ping radar : appui long = ping automatique (le bouton pulse), appui long à nouveau = arrêt.
  await page.click("#tabs button:has-text('Vol')");
  const ping = page.locator(".btn", { hasText: "Ping radar" });
  await ping.dispatchEvent("pointerdown", { pointerId: 7 });
  await page.waitForTimeout(900);
  await ping.dispatchEvent("pointerup", { pointerId: 7 });
  await waitFor(() => page.evaluate(() => [...document.querySelectorAll(".btn.has-long")].some((b) => b.classList.contains("auto"))), "ping automatique allumé");
  await ping.dispatchEvent("pointerdown", { pointerId: 8 });
  await page.waitForTimeout(900);
  await ping.dispatchEvent("pointerup", { pointerId: 8 });
  await waitFor(() => page.evaluate(() => ![...document.querySelectorAll(".btn.has-long")].some((b) => b.classList.contains("auto"))), "ping automatique arrêté");
  // Appui court : un ping normal (résultat OK du faux jeu).
  await ping.dispatchEvent("pointerdown", { pointerId: 9 });
  await ping.dispatchEvent("pointerup", { pointerId: 9 });
  await waitFor(() => page.evaluate(() => document.querySelector(".btn.has-long.flash-ok")), "ping court");

  // Keep Alive (page Personnage) : allumé par la tablette, cycle lancé, puis éteint.
  await page.click("#tabs button:has-text('Personnage')");
  const kaText = await page.evaluate(() => document.querySelector(".ka-info").textContent);
  if (kaText !== "Arrêté. Active la lampe et accroupis le personnage au hasard toutes les 2 à 3 minutes.") fail("explication du Keep Alive : " + kaText);
  await page.click(".ka-btn");
  await waitFor(() => page.evaluate(() => document.querySelector(".ka-btn").classList.contains("on") && /Actif · prochain geste dans [0-3]:\d\d/.test(document.querySelector(".ka-info").textContent)), "Keep Alive allumé");
  const kaSize = await page.evaluate(() => { const r = document.querySelector(".ka-btn").getBoundingClientRect(), c = document.querySelector('.w[data-type="keepalive"]').getBoundingClientRect(); return [Math.round(r.height), Math.round(r.width), Math.round(c.width)]; });
  if (kaSize[0] > 44 || kaSize[1] > kaSize[2]) fail("le bouton Keep Alive doit être petit (hauteur, largeur, carte) : " + JSON.stringify(kaSize));
  // Personnage : santé, oxygène, faim et soif en jauges rondes ; mesures regroupées par carte.
  const perso = await page.evaluate(() => ({
    rings: [...document.querySelectorAll('.w[data-type="ring"]')].map((c) => [c.querySelector(".lbl").textContent, c.querySelector(".ring-val").textContent, c.querySelector(".ring-arc").getAttribute("stroke-dashoffset")]),
    groups: [...document.querySelectorAll('.w[data-type="group"]')].map((c) => [c.querySelector(".lbl").textContent, [...c.querySelectorAll(".grp-name")].map((n) => n.textContent)]),
  }));
  if (perso.rings.map((r) => r[0]).join() !== "Santé,Oxygène,Faim,Soif" || !perso.rings.every((r) => /^\d+%$/.test(r[1])))
    fail("jauges rondes du Personnage : " + JSON.stringify(perso.rings));
  if (JSON.stringify(perso.groups) !== JSON.stringify([["Corps", ["Temp. corps", "Cœur"]], ["Environnement", ["Temp. extérieure", "Radiations", "Pression", "Gravité", "Air respirable"]]]))
    fail("cartes groupées du Personnage : " + JSON.stringify(perso.groups));
  const zones = await page.evaluate(() => [...document.querySelectorAll('.w[data-type="panel"]')].map((z) => [z.querySelector(".lbl").textContent, z.querySelectorAll(".btn").length]));
  if (JSON.stringify(zones) !== JSON.stringify([["Communication", 2], ["Interface", 3], ["Interactions", 12]])) fail("zones de boutons du Personnage : " + JSON.stringify(zones));
  const iface = await page.evaluate(() => [...document.querySelectorAll('.w[data-type="panel"]')].find((z) => z.querySelector(".lbl").textContent === "Interface")?.querySelector(".btn:last-child")?.textContent || "");
  // Position et Communication empilées dans la même colonne, chacune à peu près à mi-hauteur ;
  // Keep Alive sur une colonne, Interface sur trois.
  const geo = await page.evaluate(() => {
    const r = (sel) => document.querySelector(sel).getBoundingClientRect();
    const zone = (name) => [...document.querySelectorAll('.w[data-type="panel"]')].find((z) => z.querySelector(".lbl").textContent === name).getBoundingClientRect();
    const pos = r('.w[data-type="location"]'), com = zone("Communication"), env = [...document.querySelectorAll('.w[data-type="group"]')].find((g) => g.querySelector(".lbl").textContent === "Environnement").getBoundingClientRect();
    const ka = r('.w[data-type="keepalive"]'), itf = zone("Interface");
    return { sameCol: Math.abs(pos.left - com.left) < 2 && com.top > pos.bottom, posH: pos.height, envH: env.height, rowBottom: Math.abs(com.bottom - env.bottom) < 2, kaW: ka.width, itfW: itf.width };
  });
  if (!geo.sameCol || !geo.rowBottom || geo.posH > geo.envH * 0.6) fail("Position et Communication doivent être empilées à côté d'Environnement : " + JSON.stringify(geo));
  if (geo.kaW * 2.5 > geo.itfW) fail("Keep Alive sur une colonne, Interface sur trois : " + JSON.stringify(geo));
  if (!/Lampe/.test(iface)) fail("la lampe doit être dans la zone Interface : " + iface);
  const comm = await page.evaluate(() => [...document.querySelectorAll('.w[data-type="panel"]')].find((z) => z.querySelector(".lbl").textContent === "Communication")?.textContent || "");
  if (!/Parler \(radio\)/.test(comm) || !/Parler \(proximité\)/.test(comm)) fail("radio et proximité doivent être dans la zone Communication : " + comm);
  const loc = await page.evaluate(() => [...document.querySelectorAll('.w[data-type="location"] .grp-name')].map((n) => n.textContent).join());
  const pil = await page.evaluate(() => { const c = document.querySelector('.w[data-type="contract"]'); return c && [c.querySelector(".lbl").textContent, [...c.querySelectorAll(".grp-name")].map((n) => n.textContent).join(), c.textContent.includes("Contrat suivi"), c.querySelector(".val").textContent, c.querySelector(".grp-val").textContent, c.querySelectorAll(".grp-val")[1].textContent.replace(/\D/g, "")]; });
  if (!pil || pil[0] !== "Pilote" || pil[1] !== "Nom,Solde,CrimeStat" || !pil[2] || !pil[3] || !pil[4].startsWith("Testeur") || pil[5] === "0") fail("carte Pilote (nom, solde, CrimeStat, contrat) : " + JSON.stringify(pil));
  if (loc !== "Zone d'armistice") fail("l'armistice doit être dans la carte Position : " + loc);
  if (await page.$('.w[data-type="value"] .lbl >> text=/^Pilote$/i')) fail("le pilote doit être dans une carte groupée");
  await shot(page, "perso-tablette.png");
  // Même page sur un iPad de 1024 px (6 colonnes au lieu de 7).
  await page.setViewportSize({ width: 1024, height: 768 });
  await shot(page, "perso-ipad.png");
  await page.setViewportSize({ width: 1180, height: 820 });
  // Performance : aller-retour vers la page Personnage, les deux zones de boutons dessinées en moins de LIMITE_PAGE.
  const dtp = await bestOf(3, async () => {
    await page.click("#tabs button:has-text('Vol')");
    return pageTime(page, "perso", [['.w[data-type="panel"] .btn', 17, true]]);
  });
  if (dtp > LIMITE_PAGE) fail("page Personnage trop lente à s'afficher : " + dtp + " ms");
  console.log("page Personnage affichée en", dtp, "ms");
  await page.click(".ka-btn");
  await waitFor(() => page.evaluate(() => !document.querySelector(".ka-btn").classList.contains("on") && document.querySelector(".ka-info").textContent.startsWith("Arrêté")), "Keep Alive éteint");

  // Téléphone en lecture seule, sur une autre page en même temps.
  const ph = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const phone = await ph.newPage();
  await phone.goto(await pairing("read"));
  await phone.waitForSelector("#tabs button");
  await phone.click("#tabs button:has-text('Personnage')");
  await waitFor(() => phone.evaluate(() => [...document.querySelectorAll(".w .val, .ring-val")].some((v) => v.textContent.includes("%"))), "constantes vitales");
  const disabled = await phone.$$eval(".btn", (bs) => bs.length > 0 && bs.every((b) => b.disabled));
  if (!disabled) fail("les boutons doivent être désactivés en lecture seule");
  await shot(phone, "perso-telephone.png");

  // Portrait / paysage : on tourne le téléphone, la mise en page suit toute seule.
  const layout = () => phone.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const cols = getComputedStyle(document.querySelector(".pp-cols")).gridTemplateColumns.split(" ").length;
    return { o: document.body.dataset.orientation, tabsBelow: r("#tabs").top >= r("#status").bottom - 1, bar: r("#bar").height,
      cols, overflow: document.documentElement.scrollWidth > innerWidth || document.querySelector(".pp-cols").scrollWidth > document.querySelector(".pp-cols").clientWidth + 1 };
  });
  await phone.click("#tabs button:has-text('Énergie')");
  await phone.waitForSelector(".pp-cols");
  let L = await layout();
  if (L.o !== "portrait" || !L.tabsBelow || L.cols !== 3 || L.overflow) fail("téléphone debout mal mis en page : " + JSON.stringify(L));
  const tabVisible = () => phone.evaluate(() => { const b = document.querySelector('#tabs button[aria-current="page"]').getBoundingClientRect(), t = document.querySelector("#tabs").getBoundingClientRect(); return b.left >= t.left - 1 && b.right <= t.right + 1; });
  if (!(await tabVisible())) fail("onglet actif hors de vue sur le téléphone debout");
  await shot(phone, "energie-telephone-portrait.png");
  await phone.setViewportSize({ width: 844, height: 390 });
  await waitFor(async () => (await layout()).o === "paysage", "passage en paysage");
  L = await layout();
  if (L.tabsBelow || L.cols !== 4 || L.overflow || L.bar > 56) fail("téléphone couché mal mis en page : " + JSON.stringify(L));
  await shot(phone, "energie-telephone-paysage.png");
  await phone.setViewportSize({ width: 390, height: 844 });
  await waitFor(async () => (await layout()).o === "portrait", "retour en portrait");
  if (!(await tabVisible())) fail("onglet actif hors de vue après rotation");
  // Blocs de la page Vol sur le téléphone debout : toute la largeur, deux mesures par ligne, rien ne déborde.
  await phone.click("#tabs button:has-text('Vol')");
  await phone.waitForSelector(FLIGHT + " .grp-row");
  const PFall = await flightBlock(phone), PF = checkBlocks(PFall, "téléphone");
  if (Object.values(PF).some((b) => b.width < PFall.page - 40)) fail("blocs de la page Vol pas sur toute la largeur du téléphone : " + JSON.stringify(PFall));
  if (PF["Instruments de vol"].lines !== 2 || PF["Altitudes"].lines !== 1 || PF["Carburant"].lines !== 1) fail("mesures des blocs sur le téléphone : " + JSON.stringify(PF));
  await shot(phone, "vol-telephone.png");
  // Onglet Debug sur le téléphone en lecture seule : tout est là, rien ne déborde, aucun bouton actif.
  await phone.click("#tabs button[data-page='debug']");
  await phone.waitForSelector(".dbg-sdk .dbg-cell");
  const PD = await phone.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth,
    active: [...document.querySelectorAll(".dbg .btn:not(.dbg-refresh)")].filter((b) => !b.disabled).length }));
  if (PD.overflow || PD.active) fail("onglet Debug sur le téléphone : " + JSON.stringify(PD));
  await shot(phone, "debug-telephone.png");

  // Onglet Debug : toutes les valeurs, tous les boutons, toutes les actions du jeu.
  const d0 = Date.now();
  await page.click("#tabs button[data-page='debug']");
  await page.waitForSelector(".dbg-sdk .dbg-cell");
  const dbgMs = Date.now() - d0;
  console.log("onglet Debug affiché en", dbgMs, "ms");
  if (dbgMs > 800) fail("onglet Debug trop lent à s'afficher : " + dbgMs + " ms");
  const D = await page.evaluate(() => {
    const d = app.hello.debug, b = app.hello.buttons;
    return {
      rows: document.querySelectorAll(".dbg-tel .dbg-row").length, tel: d.telemetry.length,
      sdk: document.querySelectorAll(".dbg-sdk .dbg-cell").length, acts: d.actions.length,
      cfg: document.querySelectorAll(".dbg-btns .dbg-cell").length, cfgWant: Object.keys(b).filter((k) => !k.startsWith("sdk:")).length,
      keysOnly: document.querySelectorAll(".dbg-btns")[1].querySelectorAll(".dbg-cell").length,
      modes: document.querySelectorAll(".dbg-modes .dbg-cell").length,
      speed: [...document.querySelectorAll(".dbg-row")].find((r) => r.querySelector(".dbg-path").textContent === "vehicle.flight.instruments.speed")?.querySelector(".dbg-val").textContent,
    };
  });
  if (D.tel < 150 || D.rows !== D.tel) fail("valeurs de télémétrie dans l'onglet Debug : " + JSON.stringify(D));
  if (D.acts < 190 || D.sdk !== D.acts) fail("actions du jeu dans l'onglet Debug : " + JSON.stringify(D));
  if (D.cfg !== D.cfgWant || D.keysOnly < 5) fail("boutons d'actions.json dans l'onglet Debug : " + JSON.stringify(D));
  if (D.modes !== 2) fail("automatismes dans l'onglet Debug : " + JSON.stringify(D));
  await waitFor(async () => (await page.evaluate(() => [...document.querySelectorAll(".dbg-row")].find((r) => r.querySelector(".dbg-path").textContent === "vehicle.flight.instruments.speed").querySelector(".dbg-val").textContent)) !== D.speed, "vitesse qui bouge dans l'onglet Debug");
  // Performance : une mise à jour de tout l'onglet (≈ 500 éléments) reste très en dessous des 100 ms entre deux envois.
  const upd = await page.evaluate(() => { const t = performance.now(); for (let i = 0; i < 20; i++) for (const w of app.widgets) w.update(); return (performance.now() - t) / 20; });
  console.log("mise à jour de l'onglet Debug :", upd.toFixed(2), "ms");
  if (upd > 25) fail("mise à jour de l'onglet Debug trop lente : " + upd + " ms");
  await shot(page, "debug-tablette.png");
  // Filtre.
  await page.fill(".dbg-search", "lights_enabled");
  const shownRows = await page.$$eval(".dbg-row", (rs) => rs.filter((r) => !r.hidden).map((r) => r.querySelector(".dbg-path").textContent));
  if (JSON.stringify(shownRows) !== JSON.stringify(["vehicle.lights_enabled"])) fail("filtre de l'onglet Debug : " + shownRows);
  if (!(await page.evaluate(() => document.querySelector(".dbg-modes").hidden))) fail("une zone vide doit disparaître pendant le filtre");
  await page.fill(".dbg-search", "");
  // Une action du jeu, appuyée depuis l'onglet Debug, agit vraiment.
  const lightsVal = () => page.evaluate(() => [...document.querySelectorAll(".dbg-row")].find((r) => r.querySelector(".dbg-path").textContent === "vehicle.lights_enabled").querySelector(".dbg-val").textContent);
  const lightsBefore = await lightsVal();
  await page.locator(".dbg-sdk .btn", { hasText: /^v_lights$/ }).click();
  await waitFor(async () => (await lightsVal()) !== lightsBefore, "feux basculés par sdk:v_lights");
  // Commande dangereuse : protégée même dans l'onglet Debug.
  if (!(await page.locator(".dbg-sdk .btn", { hasText: /^v_self_destruct$/ }).evaluate((b) => b.classList.contains("protected")))) fail("v_self_destruct non protégée dans l'onglet Debug");
  await page.click("#tabs button:has-text('Vol')");
  if (await page.locator(".dbg").count()) fail("l'onglet Debug ne doit rien laisser sur les autres pages");

  // La tablette continue d'être mise à jour pendant ce temps.
  await page.click("#tabs button:has-text('Vol')");
  const v1 = await page.textContent('[data-type="value"] .val');
  await page.waitForTimeout(1500);
  const v2 = await page.textContent('[data-type="value"] .val');
  if (v1 === v2) fail("la vitesse ne change plus sur la tablette");

  if (errors.length) fail("erreurs JavaScript : " + errors.join(" | "));
  // DOC_CAPTURES=docs/captures : les captures servent d'illustrations à la documentation.
  if (process.env.DOC_CAPTURES) {
    mkdirSync(process.env.DOC_CAPTURES, { recursive: true });
    for (const f of DOC_SHOTS) copyFileSync(join(shots, f), join(process.env.DOC_CAPTURES, f));
    console.log("captures de la documentation mises à jour dans", process.env.DOC_CAPTURES);
  }
  console.log("OK : pages, boutons, protections et deux appareils vérifiés. Captures dans", shots);
} finally {
  if (browser) await browser.close();
  proc.kill("SIGINT");
}
