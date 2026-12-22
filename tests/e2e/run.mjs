// Test de bout en bout de la page web dans un vrai navigateur (Playwright).
// Usage : node tests/e2e/run.mjs <chemin de l'exécutable drctouch> [dossier des captures]
// Lance DRCTouch avec le faux jeu, appaire un appareil, puis vérifie la barre
// des onglets (Deck, Vaisseau, Diagnostic, Son), ces pages, les boutons et deux
// appareils en parallèle. L'onglet Deck lui-même est vérifié par deck.mjs.
import { spawn } from "node:child_process";
import { copyFileSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const exe = process.argv[2];
const shots = process.argv[3] || join(tmpdir(), "drctouch-captures");
mkdirSync(shots, { recursive: true });
if (!exe) { console.error("usage : node run.mjs <drctouch>"); process.exit(2); }

const fail = (msg) => { console.error("ÉCHEC :", msg); process.exitCode = 1; throw new Error(msg); };
const data = mkdtempSync(join(tmpdir(), "drctouch-e2e-"));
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
// Sans E2E_RSI=1, DRCTouch ne va pas sur Internet : la page montre l'image du joueur.
// Avec E2E_RSI=1, le vrai modèle 3D est chargé depuis le site de RSI.
const live = process.env.E2E_RSI === "1";
const proc = spawn(exe, ["-fake", "-no-browser", "-no-tray", "-data", data, "-https", "127.0.0.1:18443", "-setup", "127.0.0.1:18080"],
  { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, DRCTOUCH_HORS_LIGNE: live ? "" : "1", DRCTOUCH_FAUX_VAISSEAU: ship } });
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
// Les pages Vol, Énergie et Personnage ne sont plus affichées (le Deck les remplace).
const DOC_SHOTS = ["vaisseau-tablette.png", "rotation-tablette.png", "onglets-paysage-0.png", "onglets-paysage-90.png", "onglets-telephone-paysage-0.png", "onglets-telephone-paysage-90.png", "diag-tablette.png", "son-tablette.png", "son-telephone.png", "diag-suite-tablette.png"];

// Capture d'écran sans le message temporaire (toast) qui cacherait la page.
async function shot(p, name, opts = {}) {
  await p.evaluate(() => { const t = document.getElementById("toast"); if (t) t.style.visibility = "hidden"; });
  await p.screenshot({ path: join(shots, name), ...opts });
  await p.evaluate(() => { const t = document.getElementById("toast"); if (t) t.style.visibility = ""; });
}

// Largeur dépassée ? <body> ne défile plus : c'est #page qui montrerait un débordement.
const overflows = (p) => p.evaluate(() => { const g = document.querySelector("#page"); return document.documentElement.scrollWidth > innerWidth || g.scrollWidth > g.clientWidth + 1; });

// Onglets à la taille de l'écran (tabs-core.js) : quatre appuis sur ⟲ (0°, 270°, 180°, 90°, puis
// retour à 0°). À chaque angle : la page tournée remplit l'écran (largeur et hauteur échangées à
// 90° et 270°), ni le rail ni la barre ne défilent, chaque onglet y est entier, son icône aussi.
// Captures <prefix>-0.png (droit) et <prefix>-90.png (tourné) pour la documentation.
async function tabsFitEachAngle(p, what, prefix) {
  const measure = () => p.evaluate(() => {
    const nav = document.querySelector("#tabs"), bs = [...nav.querySelectorAll("button")];
    return {
      angle: Number(localStorage.getItem("drctouch.rotation") || 0), iw: innerWidth, ih: innerHeight,
      bw: document.body.offsetWidth, bh: document.body.offsetHeight,
      nav: document.documentElement.dataset.nav,
      scroll: nav.scrollWidth > nav.clientWidth + 1 || nav.scrollHeight > nav.clientHeight + 1 || nav.classList.contains("tabs-scroll"),
      n: bs.length, cut: bs.filter((b) => b.offsetLeft < nav.offsetLeft - 1 || b.offsetLeft + b.offsetWidth > nav.offsetLeft + nav.clientWidth + 1
        || b.offsetTop < nav.offsetTop - 1 || b.offsetTop + b.offsetHeight > nav.offsetTop + nav.clientHeight + 1).map((b) => b.textContent),
      icons: bs.filter((b) => { const s = b.querySelector(".pp-ico svg"); return s && parseFloat(getComputedStyle(s).width) > b.clientWidth + 1; }).map((b) => b.textContent),
      tabW: bs.length ? bs[0].offsetWidth : 0, tabH: bs.length ? bs[0].offsetHeight : 0, compact: nav.classList.contains("tabs-compact"),
    };
  });
  for (let i = 0; i <= 4; i++) {
    if (i) await p.click("#rotate");
    await p.waitForTimeout(150);
    const m = await measure();
    const turned = m.angle % 180 !== 0;
    const fills = turned ? Math.abs(m.bw - m.ih) <= 2 && Math.abs(m.bh - m.iw) <= 2 : Math.abs(m.bw - m.iw) <= 2 && Math.abs(m.bh - m.ih) <= 2;
    if (!fills || m.scroll || m.cut.length || m.icons.length || m.n < 5)
      fail(`${what} à ${m.angle}° : onglets ou page mal ajustés ` + JSON.stringify(m));
    console.log(`${what} à ${m.angle}° : ${m.nav === "rail" ? "rail" : "barre"}, ${m.n} onglets de ${m.tabW} × ${m.tabH} px${m.compact ? " (icônes seules)" : ""}`);
    if (i === 0) await shot(p, prefix + "-0.png");
    if (i === 1) await shot(p, prefix + "-90.png");
  }
  if ((await measure()).angle !== 0) fail(what + " : quatre appuis doivent revenir à 0°");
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
  // Le Deck est l'affichage principal : ses pages d'abord, puis seulement
  // Vaisseau, Diagnostic et Son ; les autres pages de layout.json ne sont plus montrées.
  await page.waitForSelector("#tabs button.tab-deck", { timeout: 10000 });
  const tabs = await page.$$eval("#tabs button", (bs) => bs.map((b) => (b.dataset.deck ? "deck:" : "") + b.textContent));
  const appTabs = tabs.filter((t) => !t.startsWith("deck:"));
  if (JSON.stringify(appTabs) !== JSON.stringify(["Vaisseau", "Diagnostic", "Son"]) || tabs.length < 6 || tabs.slice(-3).some((t) => t.startsWith("deck:")))
    fail("pages du Deck puis Vaisseau, Diagnostic et Son attendus, obtenu " + tabs.join(", "));
  // Tablette en paysage : rail à gauche. Son en bas des onglets, contre plein écran et rotation.
  const rail = await page.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect(), bar = r("#bar");
    return { nav: document.documentElement.dataset.nav, left: bar.left, height: bar.height, ih: innerHeight, page: r("#page").left - bar.right,
      sonGap: r("#rotate").top - r("#tabs button.tab-son").bottom };
  });
  if (rail.nav !== "rail" || Math.abs(rail.left) > 1 || Math.abs(rail.height - rail.ih) > 2 || Math.abs(rail.page) > 1) fail("rail à gauche attendu : " + JSON.stringify(rail));
  if (rail.sonGap < 0 || rail.sonGap > 20) fail("onglet Son collé contre la rotation attendu, écart " + rail.sonGap);
  if (!(await page.isHidden("#follow"))) fail("le bouton Auto des anciennes pages doit disparaître");
  await page.waitForSelector(".dk-key[data-kind]");
  await waitFor(() => page.evaluate(() => document.querySelector("#link-text").textContent === "Jeu connecté"), "liaison");
  await page.waitForTimeout(500);

  // Bouton ⟲ de rotation en bas du rail, dernier de tous ; plus de numéro de version.
  if (await page.locator("#version").count()) fail("le numéro de version doit avoir laissé la place au bouton de rotation");
  const rot = await page.evaluate(() => {
    const v = document.querySelector("#rotate"), r = v.getBoundingClientRect();
    const others = [...document.querySelectorAll("#status > :not(#rotate), #tabs button")].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect());
    return { bottom: r.bottom, n: others.length, last: others.every((o) => o.right <= r.left + 1 || o.bottom <= r.top + 1), height: innerHeight };
  });
  if (!rot.last || rot.n < 9 || rot.height - rot.bottom > 40) fail("bouton de rotation en bas du rail : " + JSON.stringify(rot));
  // Chaque appui tourne de -90° : à 270°, <body> prend la hauteur de l'écran en largeur ; quatre appuis reviennent à 0°.
  const turned = [];
  for (let i = 0; i < 4; i++) {
    await page.click("#rotate");
    turned.push(await page.evaluate(() => ({ cls: document.documentElement.className, saved: localStorage.getItem("drctouch.rotation"),
      w: document.body.offsetWidth, h: document.body.offsetHeight, iw: innerWidth, ih: innerHeight })));
    if (i === 0) await shot(page, "rotation-tablette.png");
  }
  const t90 = turned[0];
  if (!/rot-270/.test(t90.cls) || t90.saved !== "270" || Math.abs(t90.w - t90.ih) > 2 || Math.abs(t90.h - t90.iw) > 2)
    fail("rotation de -90° (270°) : " + JSON.stringify(t90));
  if (turned[1].saved !== "180" || turned[2].saved !== "90") fail("rotation de -90° à chaque appui : " + turned.map((t) => t.saved).join(", "));
  if (/rot-/.test(turned[3].cls) || turned[3].saved !== "0") fail("quatre appuis doivent revenir à 0° : " + JSON.stringify(turned[3]));
  // Tablette paysage : à chaque angle, tous les onglets tiennent dans le rail (la barre, page debout) et la page remplit l'écran.
  await tabsFitEachAngle(page, "tablette paysage", "onglets-paysage");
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
  // iPad avec Chrome pour iOS : le conseil est d'ouvrir DRCTouch dans Safari.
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
  // En plein écran sur iPad, le haut du rail laisse la place à la croix de Safari.
  // Les onglets arrivent avec les pages du Deck (/api/deck) : on les attend.
  await ip.waitForSelector("#tabs button");
  const top = await ip.evaluate(() => {
    document.documentElement.classList.add("fs-ios");
    return Math.min(...[...document.querySelectorAll("#link, #tabs button")].map((e) => e.getBoundingClientRect().top));
  });
  if (top < 60) fail("rail sous la croix de Safari : " + top);
  await ipadChrome.close();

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

  // Page Diagnostic : liaison, état du jeu, mesures et journal, puis la suite (debug.js), vérifiée plus bas.
  await page.click("#tabs button[data-page='diag']");
  await waitFor(() => page.evaluate(() => document.querySelector('[data-type="link"] .val')?.textContent === "Jeu connecté" && document.querySelectorAll("#page > .w:not(.dbg)").length >= 10 && !!document.querySelector(".dbg-sdk .dbg-cell")), "page Diagnostic");
  await shot(page, "diag-tablette.png");
  // Performance : aller-retour Vaisseau → Diagnostic, page dessinée en moins de LIMITE_PAGE.
  const dtd = await bestOf(3, async () => {
    await page.click("#tabs button[data-page='vaisseau']");
    return pageTime(page, "diag", [["#page > .w:not(.dbg)", 12, true]]);
  });
  if (dtd > LIMITE_PAGE) fail("page Diagnostic trop lente à s'afficher : " + dtd + " ms");
  console.log("page Diagnostic affichée en", dtd, "ms");

  // Onglet Son : son imaginaire du faux jeu (Star Citizen, Discord, Chrome en
  // premier), curseurs, muet et choix de la sortie.
  await page.click("#tabs button[data-page='son']");
  await page.waitForSelector('.son-row[data-app="spotify"] img');
  const sonApps = await page.$$eval(".son-apps .son-row", (rs) => rs.map((r) => r.dataset.app));
  if (JSON.stringify(sonApps) !== JSON.stringify(["starcitizen", "discord", "chrome", "spotify", "systeme"])) fail("ordre des applications de l'onglet Son : " + sonApps.join(", "));
  const pctOf = (id) => page.textContent(`.son-row[data-app="${id}"] .son-pct`);
  const track = await page.locator('.son-row[data-app="discord"] .son-track').boundingBox();
  await page.mouse.click(track.x + track.width * 0.3, track.y + track.height / 2);
  await waitFor(async () => (await pctOf("discord")) === "30 %", "volume de Discord réglé à 30 % : " + (await pctOf("discord")));
  await page.waitForTimeout(1000); // la valeur du PC reprend la main : elle doit être la même
  if ((await pctOf("discord")) !== "30 %") fail("volume de Discord revenu à " + (await pctOf("discord")));
  await page.click('.son-row[data-app="chrome"] .son-mute');
  await waitFor(() => page.evaluate(() => son.state.apps.find((a) => a.id === "chrome").muted), "Chrome coupé");
  await page.click(".son-out:not(.on)");
  await waitFor(() => page.evaluate(() => son.state.output.name.startsWith("Haut-parleurs")), "sortie par défaut changée");
  await page.click(".son-out:not(.on)"); // retour au casque, pour la capture
  await waitFor(() => page.evaluate(() => son.state.output.name.startsWith("Casque")), "retour au casque");
  await waitFor(() => page.evaluate(() => [...document.querySelectorAll(".son-meter")].some((m) => parseFloat(m.style.width) > 0)), "vumètres qui bougent");
  await shot(page, "son-tablette.png");

  // Téléphone en lecture seule, sur une autre page en même temps.
  const ph = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const phone = await ph.newPage();
  await phone.goto(await pairing("read"));
  await phone.waitForSelector("#tabs button.tab-deck");
  await phone.click("#tabs button[data-page='vaisseau']");
  await phone.waitForSelector("#page .btn");
  const disabled = await phone.$$eval("#page .btn", (bs) => bs.length > 0 && bs.every((b) => b.disabled));
  if (!disabled) fail("les boutons doivent être désactivés en lecture seule");

  // Portrait / paysage : on tourne le téléphone, la mise en page suit toute seule.
  // La barre est en bas dans les deux sens ; debout, les onglets passent sous l'état du jeu.
  const layout = async () => ({ ...await phone.evaluate(() => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    return { o: document.body.dataset.orientation, tabsBelow: r("#tabs").top >= r("#status").bottom - 1, bar: r("#bar").height,
      atBottom: Math.abs(r("#bar").bottom - innerHeight) <= 2 && r("#page").bottom <= r("#bar").top + 1 };
  }), overflow: await overflows(phone) });
  await phone.click("#tabs button[data-page='diag']");
  await phone.waitForSelector('[data-type="events"]');
  let L = await layout();
  if (L.o !== "portrait" || !L.tabsBelow || !L.atBottom || L.overflow) fail("téléphone debout mal mis en page : " + JSON.stringify(L));
  const tabVisible = () => phone.evaluate(() => { const b = document.querySelector('#tabs button[aria-current="page"]').getBoundingClientRect(), t = document.querySelector("#tabs").getBoundingClientRect(); return b.left >= t.left - 1 && b.right <= t.right + 1 && b.top >= t.top - 1 && b.bottom <= t.bottom + 1; });
  if (!(await tabVisible())) fail("onglet actif hors de vue sur le téléphone debout");
  await phone.setViewportSize({ width: 844, height: 390 });
  await waitFor(async () => (await layout()).o === "paysage", "passage en paysage");
  L = await layout();
  if (L.tabsBelow || !L.atBottom || L.overflow || L.bar > 56) fail("téléphone couché mal mis en page : " + JSON.stringify(L));
  // Téléphone couché : à chaque angle, tous les onglets tiennent dans la barre et la page remplit l'écran.
  await tabsFitEachAngle(phone, "téléphone paysage", "onglets-telephone-paysage");
  await phone.setViewportSize({ width: 390, height: 844 });
  await waitFor(async () => (await layout()).o === "portrait", "retour en portrait");
  if (!(await tabVisible())) fail("onglet actif hors de vue après rotation");
  // Suite de Diagnostic sur le téléphone en lecture seule : tout est là, rien ne déborde, aucun bouton actif
  // sauf « Afficher les appuis », réglage de l'appareil qui n'envoie rien au PC.
  await phone.click("#tabs button[data-page='diag']");
  await phone.waitForSelector(".dbg-sdk .dbg-cell");
  const PD = { overflow: await overflows(phone),
    active: await phone.evaluate(() => [...document.querySelectorAll(".dbg:not(.dbg-local) .btn:not(.dbg-refresh)")].filter((b) => !b.disabled).length),
    fingers: await phone.evaluate(() => [...document.querySelectorAll(".dbg-local .btn")].filter((b) => !b.disabled).length) };
  if (PD.overflow || PD.active || PD.fingers !== 1) fail("suite de Diagnostic sur le téléphone : " + JSON.stringify(PD));
  await phone.evaluate(() => document.querySelector(".dbg-bar").scrollIntoView());
  await shot(phone, "diag-suite-telephone.png");
  // Onglet Son sur le téléphone en lecture seule : visible, rien de réglable.
  await phone.click("#tabs button[data-page='son']");
  await phone.waitForSelector(".son-apps .son-row");
  const PS = { overflow: await overflows(phone),
    active: await phone.evaluate(() => [...document.querySelectorAll(".son button")].filter((b) => !b.disabled).length) };
  if (PS.overflow || PS.active) fail("onglet Son sur le téléphone : " + JSON.stringify(PS));
  await shot(phone, "son-telephone.png");

  // Suite de Diagnostic : toutes les valeurs, tous les boutons, toutes les actions du jeu.
  const d0 = Date.now();
  await page.click("#tabs button[data-page='diag']");
  await page.waitForSelector(".dbg-sdk .dbg-cell");
  const dbgMs = Date.now() - d0;
  console.log("suite de Diagnostic affichée en", dbgMs, "ms");
  if (dbgMs > 800) fail("suite de Diagnostic trop lente à s'afficher : " + dbgMs + " ms");
  const D = await page.evaluate(() => {
    const d = app.hello.debug, b = app.hello.buttons;
    return {
      rows: document.querySelectorAll(".dbg-tel .dbg-row").length, tel: d.telemetry.length,
      sdk: document.querySelectorAll(".dbg-sdk .dbg-cell").length, acts: d.actions.length,
      cfg: document.querySelectorAll(".dbg-btns .dbg-cell").length, cfgWant: Object.keys(b).filter((k) => !k.startsWith("sdk:")).length,
      keysOnly: document.querySelectorAll(".dbg-btns")[1].querySelectorAll(".dbg-cell").length,
      modes: document.querySelectorAll(".dbg-modes .dbg-cell").length, journals: document.querySelectorAll("#page .events").length,
      speed: [...document.querySelectorAll(".dbg-row")].find((r) => r.querySelector(".dbg-path").textContent === "vehicle.flight.instruments.speed")?.querySelector(".dbg-val").textContent,
    };
  });
  if (D.tel < 150 || D.rows !== D.tel) fail("valeurs de télémétrie dans la page Diagnostic : " + JSON.stringify(D));
  if (D.acts < 190 || D.sdk !== D.acts) fail("actions du jeu dans la page Diagnostic : " + JSON.stringify(D));
  if (D.cfg !== D.cfgWant || D.keysOnly < 5) fail("boutons d'actions.json dans la page Diagnostic : " + JSON.stringify(D));
  if (D.modes !== 2) fail("automatismes dans la page Diagnostic : " + JSON.stringify(D));
  if (D.journals !== 1) fail("un seul journal attendu sur la page Diagnostic : " + JSON.stringify(D));
  await waitFor(async () => (await page.evaluate(() => [...document.querySelectorAll(".dbg-row")].find((r) => r.querySelector(".dbg-path").textContent === "vehicle.flight.instruments.speed").querySelector(".dbg-val").textContent)) !== D.speed, "vitesse qui bouge dans la page Diagnostic");
  // Performance : une mise à jour de toute la page (≈ 500 éléments) reste très en dessous des 100 ms entre deux envois.
  const upd = await page.evaluate(() => { const t = performance.now(); for (let i = 0; i < 20; i++) for (const w of app.widgets) w.update(); return (performance.now() - t) / 20; });
  console.log("mise à jour de la page Diagnostic :", upd.toFixed(2), "ms");
  if (upd > 25) fail("mise à jour de la page Diagnostic trop lente : " + upd + " ms");
  await page.evaluate(() => document.querySelector(".dbg-bar").scrollIntoView());
  await shot(page, "diag-suite-tablette.png");
  // Filtre.
  await page.fill(".dbg-search", "lights_enabled");
  const shownRows = await page.$$eval(".dbg-row", (rs) => rs.filter((r) => !r.hidden).map((r) => r.querySelector(".dbg-path").textContent));
  if (JSON.stringify(shownRows) !== JSON.stringify(["vehicle.lights_enabled"])) fail("filtre de la page Diagnostic : " + shownRows);
  if (!(await page.evaluate(() => document.querySelector(".dbg-modes").hidden))) fail("une zone vide doit disparaître pendant le filtre");
  await page.fill(".dbg-search", "");
  // Une action du jeu, appuyée depuis la page Diagnostic, agit vraiment.
  const lightsVal = () => page.evaluate(() => [...document.querySelectorAll(".dbg-row")].find((r) => r.querySelector(".dbg-path").textContent === "vehicle.lights_enabled").querySelector(".dbg-val").textContent);
  const lightsBefore = await lightsVal();
  await page.locator(".dbg-sdk .btn", { hasText: /^v_lights$/ }).click();
  await waitFor(async () => (await lightsVal()) !== lightsBefore, "feux basculés par sdk:v_lights");
  // Commande dangereuse : protégée même dans la page Diagnostic.
  if (!(await page.locator(".dbg-sdk .btn", { hasText: /^v_self_destruct$/ }).evaluate((b) => b.classList.contains("protected")))) fail("v_self_destruct non protégée dans la page Diagnostic");
  await page.click("#tabs button[data-page='vaisseau']");
  if (await page.locator(".dbg").count()) fail("la page Diagnostic ne doit rien laisser sur les autres pages");

  // De retour sur le Deck, la tablette continue d'être mise à jour.
  await page.click("#tabs button.tab-deck");
  await page.waitForSelector(".dk-key[data-kind]");
  const f1 = await page.textContent(".dk-face");
  await waitFor(async () => (await page.textContent(".dk-face")) !== f1, "valeurs du Deck qui bougent");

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
