// Test de bout en bout de l'onglet Deck (profils de StarDeck) dans un vrai navigateur.
// Usage : node tests/e2e/deck.mjs <chemin de l'exécutable drctouch> [dossier des captures]
// Avec DOC_CAPTURES=docs/captures, les captures de la documentation sont mises à jour.
import { copyFileSync, mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { settle as attend } from "../aide/attendre.mjs";
import { baseTheme, pairing as askPairing, startServer } from "../aide/serveur.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const exe = process.argv[2];
const shots = process.argv[3] || join(tmpdir(), "drctouch-captures");
mkdirSync(shots, { recursive: true });
if (!exe) { console.error("usage : node deck.mjs <drctouch>"); process.exit(2); }

const fail = (msg) => { console.error("ÉCHEC :", msg); process.exitCode = 1; throw new Error(msg); };
// Relit une valeur jusqu'à ce qu'elle convienne (2 s au plus), au lieu de la lire une seule fois.
const settle = (read, ok, what) => attend(read, ok, what, fail);
const data = mkdtempSync(join(tmpdir(), "drctouch-deck-"));
const server = startServer(exe, data, { DRCTOUCH_HORS_LIGNE: "1" });

const DOC_SHOTS = ["deck-xl-tablette.png", "deck-bord-tablette.png", "deck-mode-minage.png", "deck-mode-recup.png", "deck-mode-scan.png", "deck-a-pied-tablette.png", "deck-divers-tablette.png", "deck-divers-telephone.png", "deck-a-pied-telephone.png", "deck-telephone.png", "deck-telephone-couche.png",
  "anvil-pilote-tablette.png", "anvil-bord-tablette.png", "anvil-pilote-telephone.png",
  "aegis-pilote-tablette.png", "aegis-bord-tablette.png", "aegis-pilote-telephone.png",
  "argo-pilote-tablette.png", "argo-bord-tablette.png", "argo-pilote-telephone.png",
  "consolidated-pilote-tablette.png", "consolidated-bord-tablette.png", "consolidated-pilote-telephone.png",
  "drake-pilote-tablette.png", "drake-bord-tablette.png", "drake-pilote-telephone.png",
  "kruger-pilote-tablette.png", "kruger-bord-tablette.png", "kruger-pilote-telephone.png",
  "mirai-pilote-tablette.png", "mirai-bord-tablette.png", "mirai-pilote-telephone.png",
  "origin-pilote-tablette.png", "origin-bord-tablette.png", "origin-pilote-telephone.png",
  "rsi-pilote-tablette.png", "rsi-bord-tablette.png", "rsi-pilote-telephone.png",
  "banu-pilote-tablette.png", "banu-bord-tablette.png", "banu-pilote-telephone.png",
  "gatac-pilote-tablette.png", "gatac-bord-tablette.png", "gatac-pilote-telephone.png",
  "crusader-pilote-tablette.png", "crusader-bord-tablette.png", "crusader-pilote-telephone.png",
  "misc-pilote-tablette.png", "misc-bord-tablette.png", "misc-pilote-telephone.png",
  "esperia-pilote-tablette.png", "esperia-bord-tablette.png", "esperia-pilote-telephone.png",
  "greycat-pilote-tablette.png", "greycat-bord-tablette.png", "greycat-pilote-telephone.png",
  "aopoa-pilote-tablette.png", "aopoa-bord-tablette.png", "aopoa-pilote-telephone.png",
  "vanduul-pilote-tablette.png", "vanduul-bord-tablette.png", "vanduul-pilote-telephone.png",
  "tumbril-pilote-tablette.png", "tumbril-bord-tablette.png", "tumbril-pilote-telephone.png",
  "theme-panneau-tablette.png", "theme-panneau-telephone.png"];
const LIMITE_PAGE = 1000;
let other; // deuxième faux jeu, à bord d'un vaisseau qui a son habillage

async function waitFor(f, what, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); }
  fail("délai dépassé : " + what + "\n" + server.output().slice(-2000));
}
// Capture sans le message temporaire (toast).
async function shot(p, name) {
  const hide = (v) => p.evaluate((x) => { document.getElementById("toast").style.visibility = x; }, v);
  await hide("hidden");
  await p.screenshot({ path: join(shots, name) });
  await hide("");
}
const overflows = (p) => p.evaluate(() => { const g = document.querySelector("#page"); return g.scrollWidth > g.clientWidth + 1; });
const keyAt = (p, x, y) => p.locator(`.dk-key[data-x="${x}"][data-y="${y}"]`);
const keyText = (p, x, y) => keyAt(p, x, y).evaluate((b) => [...b.querySelectorAll("text")].map((t) => t.textContent).join(" | "));
const PILOTE_KEYS = 22; // PILOTE sur Tablette : ses touches, ses blocs et ses places vides
const deckPageName = (p) => p.evaluate(() => deck.page);

let browser;
try {
  const admin = await waitFor(server.admin, "démarrage");
  const pairing = () => askPairing(admin);
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });

  // ---------- Tablette (iPad paysage) ----------
  const tab = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1180, height: 820 }, hasTouch: true });
  await baseTheme(tab);
  const page = await tab.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // « Failed to load resource » ne donne pas l'adresse : les réponses en erreur
  // sont relevées à part, avec leur adresse. Hors ligne, le PC
  // n'a pas le modèle du vaisseau pour l'écran des boucliers : ces 404 sont normaux.
  page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(m.text()); });
  page.on("response", (r) => {
    if (r.status() < 400) return;
    if (r.status() === 404 && new URL(r.url()).pathname.startsWith("/api/vaisseau/")) return;
    errors.push(`${r.status()} ${r.url()}`);
  });
  // Modèle choisi du temps des six modèles, encore gardé par l'appareil.
  await page.addInitScript(() => { localStorage.setItem("drctouch.deck.modele", "mini"); localStorage.setItem("drctouch.deck.auto", "1"); });
  await page.goto(await pairing());
  // Le Deck est l'affichage principal : ses pages en premier dans la barre des
  // onglets, puis seulement Diagnostic et Son.
  await page.waitForSelector("#tabs button.tab-deck");
  const tabs = await page.$$eval("#tabs button", (bs) => bs.map((b) => b.dataset.deck || b.dataset.page));
  const appTabs = tabs.filter((t) => ["perso", "vaisseau", "diag", "son", "debug"].includes(t));
  if (tabs.slice(-2).join() !== "diag,son" || appTabs.length !== 2) fail("Diagnostic puis Son attendus après les pages du Deck : " + tabs.join(", "));
  if (tabs.some((t) => ["vol", "combat", "minage", "salvage", "energie", "cockpit", "mfd", "deck"].includes(t))) fail("anciennes pages encore là : " + tabs.join(", "));
  if ((await page.getAttribute("#page", "data-page")) !== "deck") fail("le Deck doit s'ouvrir par défaut");
  await waitFor(() => page.evaluate(() => document.querySelector("#link-text").textContent === "Jeu connecté"), "liaison");

  // Temps d'affichage : de l'appui sur l'onglet aux touches dessinées (profils déjà chargés au 2e essai).
  const pageTime = () => page.evaluate(async () => {
    const t = performance.now();
    showPage("deck");
    while (!document.querySelector(".dk-key[data-kind]")) {
      if (performance.now() - t > 5000) return 99999;
      await new Promise((r) => requestAnimationFrame(r));
    }
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    return Math.round(performance.now() - t);
  });
  const first = await pageTime();
  let best = Infinity;
  for (let i = 0; i < 3; i++) { await page.click('#tabs button[data-page="son"]'); best = Math.min(best, await pageTime()); }
  console.log(`onglet Deck : ${first} ms au premier affichage (profils téléchargés), ${best} ms ensuite`);
  if (best > LIMITE_PAGE) fail("onglet Deck trop lent : " + best + " ms");

  // Modèle d'après l'appareil : Tablette, sans choix à l'écran ; un ancien choix gardé est effacé.
  if (await page.locator(".dk-model").count()) fail("deck.json livré : aucun choix du modèle attendu");
  const kept = await page.evaluate(() => [localStorage.getItem("drctouch.deck.modele"), localStorage.getItem("drctouch.deck.auto")]);
  if (kept[0] !== null || kept[1] !== "1") fail("ancien choix du modèle : " + JSON.stringify(kept));
  // 9×5 touches, page PILOT choisie toute seule (siège pilote, mode vol).
  await page.waitForSelector(".dk-key[data-kind]");
  if ((await page.locator(".dk-key").count()) !== PILOTE_KEYS) fail("Tablette : cases de PILOTE, " + (await page.locator(".dk-key").count()));
  if (await page.locator('.dk-key[data-kind="page"]').count()) fail("Tablette, page PILOTE : aucune touche ne doit doubler un onglet");
  const deckTabs = await page.$$eval("#tabs button.tab-deck", (bs) => bs.map((b) => b.textContent).join(" "));
  if (deckTabs !== "PILOTE BORD À PIED DIVERS") fail("onglets des pages de la Tablette : " + deckTabs);
  await waitFor(async () => (await deckPageName(page)) === "Flight", "page PILOT automatique");
  // Bandeau du haut : lieu et mission.
  await waitFor(async () => /Crusader.*Zone libre.*UEE.*Stanton.*Livraison vers Area18.*\d\/5/.test(await page.textContent("#band")), "bandeau : lieu, zone, juridiction et mission", 25000);
  await settle(() => page.textContent("#foot"), (t) => /^CrimeStat0Auto ·DRCJeuEN JEU\d+ (ms|FPS)Solde1\s284\s355 aUEC$/.test(t), "bandeau du bas : CrimeStat, thème, jeu et solde");
  // La vitesse affiche « — » tant que la première télémétrie n'est pas arrivée :
  // on attend la première valeur chiffrée au lieu de lire la touche une seule fois.
  const speed = await waitFor(async () => { const t = /VITESSE \| m\/s \| \d+/.exec(await keyText(page, 0, 0)); return t && t[0]; }, "touche VITESSE chiffrée");
  await waitFor(async () => !(await keyText(page, 0, 0)).includes(speed + " |"), "vitesse qui bouge sur la touche");
  for (const [x, y, re] of [[0, 0, /BOUCLIER \| \d+% \| COQUE \| 97%.*BOOST \| \d+%.*CARB H2 \| 82% \| CARB QT \| \d+%/], [7, 0, /ÉJECTION/], [8, 0, /SORTIE/], [7, 1, /PORTS/], [8, 1, /PORTES.*LONG : VERROU/], [0, 3, /ATC \| LONG : CARGO/], [1, 3, /PING/], [2, 3, /LEURRES \| \d+ \| BRUIT \| \d+/], [3, 3, /^$/], [0, 4, /MODE \| SCM/], [1, 4, /QUANTIQUE \| PRÊT/], [2, 4, /ÉNERGIE/], [4, 4, /^$/]]) {
    await settle(() => keyText(page, x, y), (t) => re.test(t), `touche ${x},${y}`);
  }
  // Bloc de voyants : les dix, allumés, rien de coupé, sur la place prévue, et rien au toucher.
  const lampBlock = (p, cells, where) => settle(() => p.evaluate(() => { const b = document.querySelector('.dk-key[data-kind="annunciators"]'), r = b.getBoundingClientRect(), k = document.querySelector('.dk-key[data-kind="master-mode"]').offsetWidth;
    return { names: [...b.querySelectorAll(".dk-lampbox")].map((s) => s.textContent).join(" "), lit: b.querySelectorAll('[data-lamp="nominal"]').length, cut: [...b.querySelectorAll(".dk-lampbox")].some((s) => s.scrollWidth > s.clientWidth),
      wide: (r.width / k - 1) / 1.12 + 1, high: r.height / k, through: !b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }; }),
  (d) => d.names === "PWR WPN THR SHLD COOL QTM RADR PROX HIT MISL" && d.lit === 10 && !d.cut && Math.abs(d.wide - cells) < 0.05 && Math.abs(d.high - 1) < 0.05 && d.through, where + " : bloc de voyants");
  await lampBlock(page, 5, "tablette");
  // Zone INSTRUMENTS : sept mesures sur toute la largeur des touches, rien de coupé, et rien au toucher.
  const instruments = (where) => settle(() => page.evaluate(() => { const r = (x) => x.getBoundingClientRect(), z = document.querySelector(".dk-instruments"), g = r(document.querySelector(".dk-grid")), f = r(document.querySelector(".dk-face")), b = r(z);
    return { n: document.querySelectorAll(".dk-dial").length, values: [...z.querySelectorAll(".dk-instr-v")].map((v) => v.textContent), wide: Math.abs(b.left - g.left) < 2 && Math.abs(b.right - g.right) < 2, inside: f.bottom <= innerHeight + 1,
      cut: [...z.querySelectorAll(".dk-instr")].some((c) => [...c.children].some((x) => r(x).width > r(c).width + 1)), buttons: z.querySelectorAll("button, [role=button]").length, through: !z.contains(document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2)) }; }),
  (z) => z.n === 1 && z.values.length === 7 && /\d/.test(z.values[1]) && z.wide && z.inside && !z.cut && !z.buttons && z.through, "zone INSTRUMENTS, " + where);
  await instruments("tablette couchée");
  const still = () => page.$eval(".dk-instruments", (z) => z.outerHTML.replace(/>[^<]*</g, "><").replace(/ long/g, "")), zone = await page.locator(".dk-instruments").boundingBox(), quiet = await still();
  await page.evaluate(() => { window.__out = []; const s = app.ws.send.bind(app.ws); app.ws.send = (m) => { window.__out.push(JSON.parse(m).t); s(m); }; });
  await page.touchscreen.tap(zone.x + 60, zone.y + zone.height / 2);
  await page.mouse.move(zone.x + 60, zone.y + zone.height / 2); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.move(zone.x + 500, zone.y + zone.height / 2, { steps: 5 }); await page.mouse.up();
  if ((await still()) !== quiet || (await deckPageName(page)) !== "Flight" || (await page.evaluate(() => window.__out)).some((t) => t === "press" || t === "mode")) fail("zone INSTRUMENTS : le toucher ne doit rien faire");
  // Mise à jour de toute la page : bien en dessous des 100 ms entre deux envois.
  const upd = await page.evaluate(() => { const t = performance.now(); for (let i = 0; i < 50; i++) for (const w of app.widgets) w.update(); return (performance.now() - t) / 50; });
  console.log("mise à jour de la page PILOT :", upd.toFixed(2), "ms");
  if (upd > 25) fail("mise à jour du Deck trop lente : " + upd + " ms");
  await page.waitForTimeout(600);
  await shot(page, "deck-xl-tablette.png");
  await page.setViewportSize({ width: 820, height: 1180 });
  await instruments("tablette debout");
  await page.waitForTimeout(400);
  await shot(page, "deck-tablette-debout.png");
  const faceK = () => page.$eval(".dk-face", (f) => parseInt(f.style.getPropertyValue("--k"), 10)), standing = await faceK();
  console.log("touches de PILOTE debout :", standing);
  await page.setViewportSize({ width: 1180, height: 820 });
  await settle(faceK, (k) => k > standing, "tablette recouchée : touches plus grandes que debout");
  await instruments("tablette recouchée");
  console.log("touches de PILOTE couchée :", await faceK());

  // PING : appui long, le ping automatique s'allume ; la touche reste orange en changeant de page, un nouvel appui long l'arrête.
  const longPing = async (key) => { const b = await key.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up(); };
  const autoKey = (key) => key.evaluate((b) => ({ auto: b.classList.contains("auto"), beat: b.querySelector(".dk-svg").dataset.beat, pill: getComputedStyle(b.querySelector(".dk-long-pill")).display !== "none", anim: getComputedStyle(b.querySelector(".dk-long-ring")).animationName }));
  await longPing(keyAt(page, 1, 3));
  const lit = await settle(() => autoKey(keyAt(page, 1, 3)), (k) => k.auto && k.pill && /^dk-empty-/.test(k.anim), "PING automatique : touche orange, pastille et contour");
  await waitFor(async () => (await autoKey(keyAt(page, 1, 3))).beat !== lit.beat, "contour relancé au ping suivant", 5000);
  await page.waitForTimeout(700);
  await shot(page, "deck-ping-auto.png");
  await page.click('#tabs button[data-deck="On Foot"]');
  await waitFor(async () => (await deckPageName(page)) === "On Foot", "page À PIED");
  await page.click('#tabs button[data-deck="Flight"]');
  await waitFor(async () => (await deckPageName(page)) === "Flight", "retour sur PILOTE");
  await settle(() => autoKey(keyAt(page, 1, 3)), (k) => k.auto && k.pill, "PING : toujours automatique au retour sur la page");
  await longPing(keyAt(page, 1, 3));
  await settle(() => autoKey(keyAt(page, 1, 3)), (k) => !k.auto && !k.pill && k.anim === "none", "PING automatique arrêté");

  // Interrupteur : GEAR bascule dans le jeu, la touche suit.
  const gear = page.locator(".dk-switch").first();
  const gearState = () => gear.locator(".dk-bascule").getAttribute("data-state");
  const g0 = await settle(gearState, (v) => ["on", "off"].includes(v), "état du train");
  await gear.click();
  await waitFor(async () => (await gearState()) !== g0, "train basculé depuis le Deck");
  // VITESSE : un appui long bascule le limiteur, un appui court rien.
  const limiter = () => page.locator(".dk-core-touch svg").getAttribute("data-hold"), l0 = await limiter(), dial = await page.locator(".dk-core-touch").boundingBox();
  const holdSpeed = async (ms) => { await page.mouse.move(dial.x + dial.width / 2, dial.y + dial.height / 2); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up(); };
  await holdSpeed(150); await page.waitForTimeout(400);
  if ((await limiter()) !== l0) fail("VITESSE : un appui court ne doit pas toucher au limiteur");
  await holdSpeed(900);
  await waitFor(async () => (await limiter()) !== l0, "VITESSE : limiteur basculé par un appui long");
  await holdSpeed(900);
  await waitFor(async () => (await limiter()) === l0, "VITESSE : limiteur remis");
  // Écran des boucliers : rien de coupé ni de superposé, cinq touches d'au moins 44 px, un bouton chacune ; rien ne part au PC ici.
  await settle(() => page.evaluate(() => { const r = (x) => x.getBoundingClientRect(), box = r(document.querySelector(".dk-shields")), keys = [...document.querySelectorAll(".dk-shields-key")].map(r);
    const notes = [...document.querySelectorAll(".dk-shields-note, .dk-shields-total")].map(r), hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    return { n: keys.length, small: keys.some((k) => k.width < 44 || k.height < 44), out: [...keys, ...notes].some((k) => k.left < box.left - 1 || k.right > box.right + 1 || k.top < box.top - 1 || k.bottom > box.bottom + 1),
      over: keys.some((k) => notes.some((n) => hit(k, n))), values: [...document.querySelectorAll(".dk-shields-value")].filter((t) => /^(\d+%|MAX)$/.test(t.textContent)).length }; }),
  (s) => s.n === 5 && !s.small && !s.out && !s.over && s.values === 5, "écran des boucliers");
  const shieldKeys = await page.evaluate(async () => { const ws = app.ws, send = ws.send, out = []; ws.send = (m) => { out.push(JSON.parse(m)); };
    try { for (const b of document.querySelectorAll(".dk-shields-key")) { b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 7 })); b.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 7 })); b.click(); await new Promise((f) => setTimeout(f, 60)); } } finally { ws.send = send; }
    return out.filter((m) => m.t === "press").map((m) => m.button).join(" "); });
  if (shieldKeys !== "shield_front shield_back shield_left shield_right shield_reset") fail("écran des boucliers : " + shieldKeys);
  // Mode maître : SCM → NAV (appui NAV/SCM de StarDeck).
  await keyAt(page, 0, 4).click();
  await waitFor(async () => /MODE \| NAV/.test(await keyText(page, 0, 4)), "mode maître NAV");

  // Page choisie à la main : elle reste, puis l'automatique reprend au changement de place.
  await page.click('#tabs button[data-deck="Ship"]');
  if ((await page.getAttribute('#tabs button[data-deck="Ship"]', "aria-current")) !== "page") fail("onglet SHIP non allumé");
  await page.waitForTimeout(1500);
  if ((await deckPageName(page)) !== "Ship") fail("une page ouverte à la main doit rester");
  if (await page.locator('.dk-key[data-kind="page"]').count()) fail("Tablette, page BORD : aucune touche ne doit doubler un onglet");
  // Le faux jeu est en mode vol : les touches de visée, utiles en mode CANONS seulement, laissent leurs places vides.
  await waitFor(async () => (await page.locator(".dk-key.empty").count()) === 5 && !/GIMBAL/.test(await page.textContent(".dk-grid")) && /ÉNERGIE.*ARMES.*MOTEURS.*BCL/.test(await keyText(page, 0, 1)), "Tablette, page BORD : touches de visée masquées hors du mode CANONS", 5000);
  if ((await page.locator(".dk-key").count()) !== 20 || !(await page.locator('.dk-mode-tab[aria-pressed="true"]').textContent()).includes("NAV") || !/AMARRAGE/.test(await keyText(page, 5, 2)) || !/HÉLER/.test(await keyText(page, 4, 2)) || /GSF BST|FREIN/.test(await page.textContent(".dk-grid")) || !/G-SAFE.*PRÉCISION.*PROX.*COMP VNT.*COMP GRV.*NOYAU.*ATMO.*STAB/.test(await keyText(page, 0, 4)) || (await page.locator(".dk-switch").count()) !== 11 || !/DÉCOUPLÉ.*HUD AVANCÉ.*RÉGUL/.test(await keyText(page, 4, 3)) || !/SORTIE/.test(await keyText(page, 8, 0)) || !/AUTODESTR/.test(await keyText(page, 8, 2)) || !/TOURELLE 1.*TOURELLE 2.*TOURELLE 3.*EXIT.*LONG : FORCE/.test(await keyText(page, 0, 3))) fail("Tablette, page BORD : grille 9×5, blocs MODE OP et Circuit, AMARRAGE, HÉLER et la rangée, sans GSF BST ni FREIN, " + (await keyText(page, 0, 4)));
  if (await page.locator(".dk-info").count()) fail("la ligne d'état du Deck doit avoir disparu");
  // Liste des armes : quatre modèles sur quatre lignes, rien ne dépasse du cadre, et un toucher la traverse.
  const rack = await page.$eval('.dk-key[data-kind="weapon-rack"]', (b) => { const r = b.getBoundingClientRect(), lines = [...b.querySelectorAll(".dk-rack-line:not([hidden])")]; return { head: b.querySelector(".dk-rack-head").textContent, lines: lines.map((l) => l.textContent), lit: b.querySelectorAll("i.lit").length, out: lines.some((l) => l.getBoundingClientRect().bottom > r.bottom || l.lastChild.getBoundingClientRect().right > r.right), events: getComputedStyle(b).pointerEvents }; });
  if (rack.head !== "ARMESGroupe 17 / 9 PRÊTES" || rack.lines.join("|") !== "×4CF-227 BADGERRÉPÉTEUR LASER|×2CANON LASER S2BEHR|×2RÉPÉTEUR LASER S3KLWE|×1CANON LASER S3BEHR" || rack.lit !== 7 || rack.out || rack.events !== "none") fail("liste des armes : " + JSON.stringify(rack));
  // Mode minage dans le jeu : BORD reste ouvert, et sa rangée Mode OP passe sur le minage (après le délai de 1 s).
  const setMode = (p, name) => p.evaluate((n) => send({ t: "press", button: "sdk:v_set_" + n + "_mode", id: ++app.reqId }), name);
  const zoneText = (p) => p.$$eval(".dk-key[data-zone], .dk-modes-keys .dk-key", (bs) => bs.map((b) => [...b.querySelectorAll("text")].map((t) => t.textContent).join(" ")).join(" | "));
  const zoneMode = (p) => p.$eval("[data-zone]", (b) => b.dataset.zone); // Tablette : le bloc MODE OP ; Mobile : la première touche de la zone
  await setMode(page, "scan");
  await page.waitForTimeout(1800);
  if ((await deckPageName(page)) !== "Ship") fail("mode changé dans le jeu : BORD doit rester ouvert, " + (await deckPageName(page)));
  await waitFor(async () => (await zoneMode(page)) === "SCANNING", "BORD : rangée Mode OP sur le scan", 5000);
  const t0 = Date.now();
  await setMode(page, "mining");
  await waitFor(async () => (await zoneMode(page)) === "MINING", "zone Mode OP sur le minage", 5000);
  const delay = Date.now() - t0;
  console.log("zone Mode OP sur le minage :", delay, "ms");
  if ((await page.locator(".dk-key").count()) !== 26 || (await page.locator(".dk-modes-keys .dk-key").count()) !== 6) fail("bloc MODE OP : 6 touches de minage");
  // Bloc haut : des onglets d'au moins 44 px, des touches hautes comme les autres, et le bloc Circuit juste dessous, haut de deux rangées, son bas aligné sur HÉLER.
  const sizes = await page.evaluate(() => { const box = (s) => document.querySelector(s).getBoundingClientRect(), b = box('.dk-key[data-kind="mode-tabs"]'), next = box('.dk-key[data-kind="power-circuit"]'); return { onglet: box(".dk-mode-tab").height, touche: box(".dk-modes-keys .dk-key").height, tuile: box('.dk-key[data-x="4"][data-y="2"]').height, vide: next.top - b.bottom, haut: next.height, bas: next.bottom - box('.dk-key[data-x="4"][data-y="2"]').bottom, ecart: box('.dk-key[data-x="0"][data-y="4"]').top - box('.dk-key[data-x="0"][data-y="3"]').bottom }; });
  if (sizes.onglet < 43.5 || Math.abs(sizes.touche - sizes.tuile) > 1.5 || Math.abs(sizes.vide - sizes.ecart) > 1.5 || sizes.haut < 2.1 * sizes.tuile || Math.abs(sizes.bas) > 1.5) fail("bloc MODE OP : tailles " + JSON.stringify(sizes));
  if (!/MODULE 1.*LARGUER MAINTENIR/.test(await zoneText(page))) fail("minage : MODULE 1 à LARGUER attendues, " + (await zoneText(page)));
  if (delay < 900) fail("la zone Mode OP doit attendre la seconde de StarDeck : " + delay + " ms");
  await page.waitForTimeout(300);
  await shot(page, "deck-mode-minage.png");
  // Récupération et scan : seule la rangée Mode OP change. Les 20 touches de la page, places vides comprises, et les sept onglets sont les mêmes.
  await page.evaluate(() => { window.__kept = [...document.querySelectorAll(".dk-key:not(.dk-modes-keys .dk-key), .dk-mode-tab")]; });
  for (const [name, op, file] of [["salvage", "SALVAGE", "recup"], ["scan", "SCANNING", "scan"]]) {
    await setMode(page, name);
    await waitFor(async () => (await zoneMode(page)) === op, "zone Mode OP : " + op, 5000);
    if (op === "SCANNING" && !/FOCUS SLIDE/.test(await zoneText(page))) fail("scan : FOCUS attendu, " + (await zoneText(page)));
    if ((await page.locator('.dk-mode-tab[aria-pressed="true"]').allTextContents()).join() !== { salvage: "RÉCUP", scan: "SCAN" }[name]) fail(name + " : son onglet seul allumé");
    await page.waitForTimeout(300);
    await shot(page, `deck-mode-${file}.png`);
  }
  if (!(await page.evaluate(() => window.__kept.length === 27 && window.__kept.every((b) => b.isConnected)))) fail("zone Mode OP : le reste de la page ne doit pas être refait");
  // Onglets du bloc MODE OP : commande directe, et MISSILES en deux appuis, le second quand le jeu annonce CANONS.
  await page.evaluate(() => { window.__modes = []; const s = app.ws.send.bind(app.ws); app.ws.send = (m) => { const x = JSON.parse(m); if (x.t === "press") window.__modes.push(x.button); s(m); }; });
  const tabOf = (name) => page.locator(".dk-mode-tab", { hasText: name }), litTab = async () => (await page.locator('.dk-mode-tab[aria-pressed="true"]').allTextContents()).join();
  await tabOf("SCAN").click();
  await tabOf("MISSILES").click();
  await waitFor(async () => (await litTab()) === "MISSILES", "onglet MISSILES", 5000);
  await tabOf("RAVITAIL").click();
  await waitFor(async () => (await litTab()) === "RAVITAIL", "onglet RAVITAIL", 5000);
  await tabOf("SCAN").click();
  await waitFor(async () => (await zoneMode(page)) === "SCANNING", "onglet SCAN", 5000);
  const tapped = await page.evaluate(() => { delete app.ws.send; return window.__modes.join(" "); });
  if (tapped !== "sdk:v_set_guns_mode sdk:v_operator_mode_cycle_forward sdk:v_set_refuel_mode sdk:v_set_scan_mode") fail("bloc MODE OP : " + tapped);
  if ((await deckPageName(page)) !== "Ship") fail("bloc MODE OP : la page ne doit pas changer");
  // PILOTE : ni MODE OP ni touche de mode, rien n'y est refait quand le mode change.
  await page.click('#tabs button[data-deck="Flight"]');
  await waitFor(async () => (await deckPageName(page)) === "Flight", "PILOTE ouverte à la main");
  await instruments("mode scan");
  await page.evaluate(() => { window.__kept = [...document.querySelectorAll(".dk-key")]; });
  await setMode(page, "mining");
  await page.waitForTimeout(1800);
  if (!(await page.evaluate((n) => window.__kept.length === n && window.__kept.every((b) => b.isConnected), PILOTE_KEYS)) || (await page.locator('[data-zone], .dk-key[data-kind="operator-mode"]').count())) fail("PILOTE : rien ne doit changer avec le mode opérateur");
  if (!/ATC \| LONG : CARGO/.test(await keyText(page, 0, 3)) || !/PING/.test(await keyText(page, 1, 3))) fail("PILOTE en minage : ATC et PING doivent rester");
  await page.click('#tabs button[data-deck="Ship"]');
  await waitFor(async () => (await zoneMode(page)) === "MINING", "retour sur BORD : rangée Mode OP sur le minage", 5000);
  // Plus de bouton Auto : la pastille « Jeu connecté » coupe le changement automatique.
  if (await page.locator(".dk-auto").count()) fail("le bouton Auto du Deck doit avoir disparu");
  await page.click("#link");
  const off = await page.evaluate(() => ({ chip: document.querySelector("#link").dataset.auto,
    shown: getComputedStyle(document.querySelector("#link-auto")).display !== "none", saved: localStorage.getItem("drctouch.deck.auto") }));
  if (off.chip !== "off" || !off.shown || off.saved !== "0") fail("pastille d'état : auto coupé attendu, " + JSON.stringify(off));
  // Auto coupé : la zone Mode OP suit toujours le jeu, mais la page ne change plus.
  await setMode(page, "flight");
  await waitFor(async () => (await zoneMode(page)) === "defaut" && !/MODULE/.test(await zoneText(page)), "auto coupé : la rangée Mode OP suit toujours le jeu", 5000);
  await setMode(page, "mining");
  await page.waitForTimeout(1800);
  if ((await deckPageName(page)) !== "Ship") fail("auto coupé : la page ne doit plus changer");
  await setMode(page, "flight");
  await page.waitForTimeout(1500);
  await page.click("#link");
  if ((await page.getAttribute("#link", "data-auto")) !== "on") fail("pastille d'état : auto rallumé attendu");
  await waitFor(async () => (await deckPageName(page)) === "Flight", "auto rallumé : retour sur PILOTE");

  // À PIED : les émotes s'ouvrent sous les touches, sans quitter la page. Depuis Son, un onglet du Deck ramène sur le Deck.
  const pilotK = await faceK();
  await page.click('#tabs button[data-page="son"]');
  await page.click('#tabs button[data-deck="On Foot"]');
  await waitFor(async () => (await deckPageName(page)) === "On Foot" && (await page.locator(".dk-key").count()) === 30, "À PIED : grille 9×5, dont le bandeau d'état de huit cases et la barre des émotes de neuf");
  if ((await faceK()) !== pilotK) fail("À PIED : touches de " + (await faceK()) + " px, " + pilotK + " sur PILOTE");
  await page.waitForTimeout(300);
  await shot(page, "deck-a-pied-tablette.png");
  const emotes = (p, group) => p.locator(`.dk-key[data-group="${group}"]`).count(), groupTab = (p, label) => p.locator(".dk-group-tab", { hasText: label }), openGroup = (p) => p.$$eval('.dk-group-tab[aria-pressed="true"]', (bs) => bs.map((b) => b.textContent).join());
  await waitFor(async () => (await emotes(page, "Signal")) === 11, "SIGNES : déjà ouvert, onze émotes sous les onglets");
  await settle(() => keyText(page, 0, 3), (t) => /COUCOU/.test(t), "première émote, au début de la rangée libre");
  await settle(() => openGroup(page), (t) => t === "SIGNES", "SIGNES : onglet allumé");
  if ((await deckPageName(page)) !== "On Foot" || (await page.locator(".dk-key").count()) !== 30 || (await page.locator('.dk-key[data-kind="back"]').count())) fail("émotes ouvertes : même page, même grille, sans touche RETOUR");
  await groupTab(page, "JOIE").click();
  await waitFor(async () => (await emotes(page, "Happy")) === 9 && (await emotes(page, "Signal")) === 0, "JOIE remplace SIGNES");
  await settle(() => openGroup(page), (t) => t === "JOIE", "JOIE seule allumée");
  await groupTab(page, "JOIE").click();
  await page.waitForTimeout(300);
  if ((await emotes(page, "Happy")) !== 9 || (await openGroup(page)) !== "JOIE") fail("JOIE touchée à nouveau : sur Tablette, le groupe reste ouvert");

  // SORTIE : rouge, sans appui long ; un simple appui part tout de suite.
  await settle(() => keyText(page, 8, 0), (t) => /SORTIE$/.test(t.trim()), "touche SORTIE");
  if (!(await keyAt(page, 8, 0).evaluate((b) => b.classList.contains("danger")))) fail("SORTIE : touche rouge attendue");
  await page.evaluate(() => { window.__exit = []; const s = app.ws.send.bind(app.ws); app.ws.send = (m) => { window.__exit.push(JSON.parse(m)); s(m); }; });
  await keyAt(page, 8, 0).click();
  await waitFor(() => page.evaluate(() => window.__exit.some((m) => m.t === "press" && m.button === "sdk:v_emergency_exit")), "SORTIE : un simple appui part au PC");
  if (await keyAt(page, 8, 0).evaluate((b) => b.classList.contains("holding"))) fail("SORTIE : aucun appui long attendu");
  // DIVERS : touches de la taille de PILOTE, puis les performances et les courbes, larges comme la grille, sans défiler.
  const below = (p) => p.evaluate(() => { const r = (e) => e.getBoundingClientRect(), g = r(document.querySelector(".dk-grid")), row = [...document.querySelectorAll('.dk-key[data-y="0"]')].map(r), root = document.querySelector("#page"), cards = [...document.querySelectorAll(".dk-below")];
    return { types: cards.map((c) => c.dataset.type).join(), aligned: cards.every((c) => Math.abs(r(c).left - row[0].left) < 8 && Math.abs(r(c).right - row[row.length - 1].right) < 8), full: cards.every((c) => c.scrollHeight <= c.clientHeight + 1), order: cards.every((c, i) => r(c).top >= (i ? r(cards[i - 1]).bottom : g.bottom) - 1),
      cut: [...document.querySelectorAll(".dk-below *")].some((e) => r(e).width && r(e).right > innerWidth + 1), wide: root.scrollWidth > root.clientWidth + 1, scrolls: root.scrollHeight > root.clientHeight + 1,
      touch: Math.min(...[...document.querySelectorAll('[data-kind="alert-row"] button')].map((b) => Math.min(r(b).width, r(b).height))), perf: document.querySelector('[data-type="perf"]').textContent }; });
  await page.click('#tabs button[data-deck="Misc"]');
  await waitFor(async () => (await deckPageName(page)) === "Misc" && (await page.locator(".dk-key").count()) === 8, "DIVERS : une rangée de neuf cases, dont le bloc des alertes de trois et sa touche ESSAYER");
  if ((await faceK()) !== pilotK) fail("DIVERS : touches de " + (await faceK()) + " px, " + pilotK + " sur PILOTE");
  await settle(() => below(page), (d) => d.types === "perf,courbes" && d.aligned && d.full && d.order && !d.cut && !d.wide && !d.scrolls && d.touch >= 44 && /28[.,]6/.test(d.perf), "tablette, DIVERS : performances puis courbes sous les touches");
  // KEEP ALIVE : l'appui demande l'automatisme au PC. La demande est retenue ici : allumé, il jouerait un geste au clavier.
  await page.evaluate(() => { window.__send = app.ws.send; window.__modes = []; app.ws.send = (m) => { const x = JSON.parse(m); if (x.t === "mode") window.__modes.push(x.name + " " + x.on); else window.__send.call(app.ws, m); }; });
  await keyAt(page, 4, 0).click();
  await settle(() => page.evaluate(() => window.__modes.join()), (t) => t === "keepalive true", "KEEP ALIVE : l'appui demande l'automatisme");
  await page.evaluate(() => onMessage({ t: "mode", name: "keepalive", now: "2026-12-30T22:27:11+01:00", state: { on: true, next: "2026-12-30T22:29:41+01:00", result: "OK", gesture: "flashlight" } }));
  await settle(() => keyText(page, 4, 0), (t) => /KEEP ALIVE/.test(t) && /2:[12]\d/.test(t), "KEEP ALIVE allumé : le voyant montre le temps avant le prochain geste, qui descend");
  await page.waitForTimeout(500);
  await shot(page, "deck-divers-tablette.png");
  await page.evaluate(() => { onMessage({ t: "mode", name: "keepalive", state: { on: false } }); app.ws.send = window.__send; });
  await settle(() => keyText(page, 4, 0), (t) => /OFF/.test(t), "KEEP ALIVE éteint");
  // DEBUG : l'onglet Diagnostic disparaît, puis revient.
  for (const n of [0, 1]) {
    await keyAt(page, 8, 0).click();
    await settle(() => page.locator('#tabs button[data-page="diag"]').count(), (c) => c === n, "DEBUG : onglet Diagnostic " + (n ? "revenu" : "caché"));
  }
  // Alertes : l'écran rouge se coupe et se rallume, l'essai le montre.
  const redKey = page.locator('[data-kind="alert-row"] .dk-switch').first();
  await redKey.click();
  await settle(() => redKey.getAttribute("aria-pressed"), (v) => v === "false", "ALERTE coupée");
  await redKey.click();
  await settle(() => redKey.getAttribute("aria-pressed"), (v) => v === "true", "ALERTE rallumée");
  await page.click('[data-kind="alert-row"] .dk-key');
  await waitFor(() => page.locator("#alert").isVisible(), "ESSAYER : écran rouge");
  await waitFor(async () => !(await page.locator("#alert").isVisible()), "essai terminé");
  // Commande protégée (ÉJECTION, sur PILOTE) : appui long (barre qui se remplit), relâcher annule.
  await page.click('#tabs button[data-deck="Flight"]');
  const exit = keyAt(page, 7, 0);
  await settle(() => keyText(page, 7, 0), (t) => /ÉJECTION/.test(t) && /MAINTENIR/.test(t), "touche ÉJECTION");
  const box = await exit.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  if (!(await exit.evaluate((b) => b.classList.contains("holding")))) fail("ÉJECTION : appui long attendu");
  await page.waitForTimeout(300);
  await page.mouse.up();
  await waitFor(() => page.evaluate(() => document.querySelector("#toast").textContent.includes("Annulé")), "ÉJECTION relâchée trop tôt : annulée");
  if (await exit.evaluate((b) => b.classList.contains("holding"))) fail("relâcher doit arrêter l'appui long");

  // États : OFFLINE (gris), mort (teinte rouge). Rien ne force le dessin : la page doit le faire seule.
  await page.evaluate(() => setLink("no_game", ""));
  await waitFor(() => page.evaluate(() => document.querySelector(".dk-face").classList.contains("offline")), "OFFLINE");
  await page.evaluate(() => { setLink("connected", ""); app.events.unshift({ type: "ACTOR_DEAD", time_ms: Date.now() }); render(); });
  await waitFor(() => page.evaluate(() => document.querySelector(".dk-face").classList.contains("dead") && !document.querySelector(".dk-face").classList.contains("offline")), "teinte rouge à la mort");
  await page.evaluate(() => { app.events.unshift({ type: "ACTOR_RESPAWN", time_ms: Date.now() }); render(); });
  await waitFor(() => page.evaluate(() => !document.querySelector(".dk-face").classList.contains("dead")), "teinte retirée à la réapparition");

  // Tablette : zone INSTRUMENTS sur PILOTE, aucune sur BORD, dont les touches tiennent dans l'écran.
  await page.click('#tabs button[data-deck="Flight"]');
  await page.waitForSelector(".dk-dial[data-dial]");
  await page.click('#tabs button[data-deck="Ship"]');
  await waitFor(async () => (await page.locator(".dk-key:not(.dk-modes-keys .dk-key)").count()) === 20, "Tablette, page BORD : grille 9×5");
  if (await page.locator(".dk-dials").count()) fail("Tablette, page BORD : les bandes tactiles doivent avoir disparu");
  await settle(() => page.evaluate(() => { const f = document.querySelector(".dk-face").getBoundingClientRect(); return f.right > window.innerWidth + 1 || f.bottom > window.innerHeight + 1; }), (spill) => !spill, "Tablette, page BORD : la façade déborde de l'écran");
  await page.waitForTimeout(800); // valeurs et icônes de la page arrivées
  await shot(page, "deck-bord-tablette.png");

  // deck.json personnalisé : un modèle de plus (4×2 touches, 4 molettes) fait apparaître le choix du modèle.
  const own = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1180, height: 820 }, hasTouch: true });
  await baseTheme(own);
  const op = await own.newPage();
  op.on("pageerror", (e) => errors.push("deck.json personnalisé : " + e.message));
  await op.route("**/api/deck", async (r) => {
    const res = await r.fetch(), d = await res.json(), flight = d.decks.find((m) => m.id === "tablette").pages.find((p) => p.name === "Flight");
    d.decks[0].pages.find((p) => p.name === "On Foot").dials = [{ at: 0, dial: "encoder-pilot" }];
    d.decks.push({ id: "perso", label: "Perso", columns: 4, rows: 2, encoders: 4, pages: [{ name: "Flight", label: "PILOTE",
      keys: flight.keys.filter((k) => !k.w).slice(0, 8).map((k, i) => ({ ...k, x: i % 4, y: Math.floor(i / 4) })),
      dials: ["encoder-pilot", "encoder-navigation", "encoder-mission", "encoder-instruments"].map((dial, at) => ({ at, dial })) }] });
    await r.fulfill({ contentType: "application/json", body: JSON.stringify(d) });
  });
  await op.goto(await pairing());
  await op.waitForSelector(".dk-model");
  const choices = await op.$$eval(".dk-model option", (os) => os.map((o) => o.textContent));
  if (choices[0] !== "Automatique (Tablette)" || choices.length !== 4 || (await op.inputValue(".dk-model")) !== "") fail("choix du modèle : " + choices.join(", "));
  await op.selectOption(".dk-model", "perso");
  await op.waitForSelector(".dk-dial[data-dial]");
  if ((await op.locator(".dk-key").count()) !== 8 || (await op.locator(".dk-dial[data-dial]").count()) !== 4) fail("modèle personnalisé : 8 touches et 4 molettes");
  const nav = op.locator('.dk-dial[data-dial="encoder-navigation"]');
  const navTab = () => nav.locator('.dk-tab[aria-current="true"]').textContent();
  const strip = (dial) => () => op.locator(`.dk-dial[data-dial="${dial}"] .dk-strip-body`).textContent();
  await settle(navTab, (t) => t === "LIEU", "molette navigation : onglet LIEU d'abord");
  await settle(strip("encoder-navigation"), (t) => /Crusader/.test(t), "bande tactile : lieu attendu");
  await nav.locator(".dk-turn").nth(1).click();
  await waitFor(async () => (await navTab()) === "QT", "tourner la molette change d'onglet", 2000);
  await settle(strip("encoder-navigation"), (t) => /Quantique/.test(t), "onglet QT : état quantique attendu");
  await nav.locator(".dk-tab", { hasText: "LIEU" }).click();
  await waitFor(async () => (await navTab()) === "LIEU", "toucher un onglet le choisit", 2000);
  await settle(strip("encoder-pilot"), (t) => /Testeur/.test(t) && /1,284,355 aUEC/.test(t), "molette pilote");
  await settle(() => op.evaluate(() => { const f = document.querySelector(".dk-face").getBoundingClientRect(); return f.right > window.innerWidth + 1 || f.left < -1; }), (spill) => !spill, "la façade déborde de l'écran");
  await op.selectOption(".dk-model", "");
  await waitFor(async () => (await op.locator(".dk-key").count()) === PILOTE_KEYS, "Automatique : retour sur la Tablette");
  // Une page de la Tablette avec une seule bande : basse, onglets de 44 px et valeurs sur la même ligne, rien de coupé.
  const lowStrip = (where) => settle(() => op.evaluate(() => { const r = (e) => e.getBoundingClientRect(), s = r(document.querySelector(".dk-strip")), tabs = [...document.querySelectorAll(".dk-tab")].map(r), lines = [...document.querySelectorAll(".dk-line")].map(r);
    return { n: document.querySelectorAll(".dk-dial").length, h: s.height, touch: Math.min(...tabs.map((t) => Math.min(t.width, t.height))), lines: lines.length,
      row: new Set([...tabs, ...lines].map((t) => Math.round((t.top + t.bottom) / 2 / 6))).size <= 2, cut: [...document.querySelectorAll(".dk-line-v")].some((v) => v.scrollWidth > v.clientWidth + 1), end: Math.max(...lines.map((l) => l.right)) <= s.right }; }),
  (d) => d.n === 1 && d.h <= 80 && d.touch >= 44 && d.lines === 3 && d.row && !d.cut && d.end, where + " : bande basse d'une ligne");
  await op.click('#tabs button[data-deck="On Foot"]');
  await lowStrip("page personnalisée");
  await own.close();

  // ---------- Téléphone : modèle adapté à l'écran ----------
  const phone = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await baseTheme(phone);
  const pp = await phone.newPage();
  pp.on("pageerror", (e) => errors.push("téléphone : " + e.message));
  await pp.goto(await pairing());
  await pp.waitForSelector("#tabs button.tab-deck");
  await pp.waitForSelector(".dk-key[data-kind]"); // le Deck s'ouvre par défaut
  const model = await pp.evaluate(() => deckModel().id);
  if (model !== "mobile" || (await pp.locator(".dk-model").count())) fail("téléphone : modèle " + model + ", sans choix à l'écran attendu");
  // Debout, la grille 9×3 est repliée en 3×9 ; couchée, elle s'étale. Rien ne déborde, l'onglet reste.
  const grid = () => pp.evaluate(() => {
    const f = document.querySelector(".dk-face").getBoundingClientRect(), g = document.querySelector("#page").getBoundingClientRect(), cases = (b, name) => +b.style.getPropertyValue(name) || 1; // un bloc compte toutes ses cases (--w, --h)
    const xy = [...document.querySelectorAll(".dk-grid > .dk-key")].map((b) => [+b.dataset.x + cases(b, "--w") - 1, +b.dataset.y + cases(b, "--h") - 1]);
    return { size: Math.max(...xy.map((p) => p[0])) + 1 + "×" + (Math.max(...xy.map((p) => p[1])) + 1), page: deck.page, spill: f.left < g.left - 1 || f.right > g.right + 1 || f.top < g.top - 1 || f.bottom > g.bottom + 1 };
  });
  // setViewportSize rend la main avant l'événement resize : la page peut encore avoir ses anciennes
  // tailles. On attend donc la mise en page finale ; un vrai débordement, lui, reste et fait échouer.
  const checkGrid = async (size, name, where) => {
    await settle(grid, (g) => g.size === size && !g.spill && g.page === name, `${where}, grille ${size} attendue`);
  };
  await waitFor(async () => (await deckPageName(pp)) === "Flight", "téléphone : page PILOTE");
  await checkGrid("3×9", "Flight", "téléphone debout");
  await lampBlock(pp, 3, "téléphone debout");
  await pp.waitForTimeout(500);
  await shot(pp, "deck-telephone.png");
  await pp.setViewportSize({ width: 360, height: 740 });
  await checkGrid("3×9", "Flight", "petit téléphone debout");
  await pp.setViewportSize({ width: 360, height: 640 });
  await checkGrid("3×9", "Flight", "très petit téléphone debout");
  await lampBlock(pp, 3, "très petit téléphone debout");
  await settle(() => keyAt(pp, 0, 0).evaluate((k) => k.offsetWidth), (w) => w >= 44, "très petit téléphone debout : touches de 44 px au moins, bandeau compris");
  if (!(await pp.locator("#band").isVisible())) fail("très petit téléphone debout : bandeau absent");
  // Bandeau du bas entier, sans recouvrir ni les touches, ni l'état du jeu, ni le plein écran.
  const footFree = (where) => settle(() => pp.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), f = r("#foot"), hit = (o) => o.width && f.left < o.right - 1 && f.right > o.left + 1 && f.top < o.bottom - 1 && f.bottom > o.top + 1;
    return { h: f.height, over: ["#page", "#link", "#fullscreen", "#tabs"].filter((q) => hit(r(q))), cut: [...document.querySelectorAll("#foot strong, #foot .theme-name")].some((x) => x.scrollWidth > x.clientWidth + 1), out: f.right > innerWidth || f.bottom > innerHeight }; }),
  (d) => d.h > 0 && !d.over.length && !d.cut && !d.out, where + " : bandeau du bas");
  await footFree("très petit téléphone debout");
  await pp.setViewportSize({ width: 844, height: 390 });
  await checkGrid("9×3", "Flight", "téléphone couché");
  await lampBlock(pp, 3, "téléphone couché");
  await footFree("téléphone couché");
  await pp.waitForTimeout(500);
  await shot(pp, "deck-telephone-couche.png");
  // Rangée Mode OP de BORD sur Mobile : huit places après MODE OP, couché puis debout.
  await pp.click('#tabs button[data-deck="Ship"]');
  await waitFor(async () => (await deckPageName(pp)) === "Ship", "téléphone : page BORD");
  await setMode(pp, "mining");
  await waitFor(async () => (await zoneMode(pp)) === "MINING" && (await pp.locator(".dk-key[data-zone]").count()) === 8, "téléphone : zone Mode OP sur le minage", 5000);
  await checkGrid("9×4", "Ship", "téléphone couché, minage");
  await shot(pp, "deck-mode-minage-telephone.png");
  await pp.setViewportSize({ width: 390, height: 844 });
  await checkGrid("5×8", "Ship", "téléphone debout, minage");
  if ((await zoneMode(pp)) !== "MINING") fail("téléphone tourné : la zone Mode OP doit rester sur le minage");
  await setMode(pp, "flight");
  await waitFor(async () => (await zoneMode(pp)) === "defaut", "téléphone : rangée Mode OP sans touche de minage", 5000);
  await pp.setViewportSize({ width: 844, height: 390 });
  await checkGrid("9×4", "Ship", "téléphone recouché");
  // À PIED : les émotes s'ouvrent sous les touches, la page défile jusqu'à elles, les touches gardent leur taille.
  const phoneK = () => pp.$eval(".dk-face", (f) => parseInt(f.style.getPropertyValue("--k"), 10));
  const emotesOpen = async (label, group, n, where, picture) => {
    await pp.click('#tabs button[data-deck="On Foot"]');
    await waitFor(async () => (await deckPageName(pp)) === "On Foot", where + " : page À PIED");
    const k = await phoneK(), key = groupTab(pp, label);
    await key.click();
    await waitFor(async () => (await emotes(pp, group)) === n && (await openGroup(pp)) === label, `${where} : ${label}, ${n} émotes`);
    await settle(() => pp.evaluate(() => { const all = document.querySelectorAll(".dk-key[data-group]"), b = all[all.length - 1].getBoundingClientRect(), g = document.querySelector("#page").getBoundingClientRect(); return b.bottom <= g.bottom + 2 && b.top >= g.top - 2; }), (seen) => seen, where + " : dernière émote en vue");
    if ((await phoneK()) !== k || (await overflows(pp))) fail(where + " : émotes ouvertes, touches rapetissées ou page qui déborde");
    if (picture) await shot(pp, picture);
    await key.click();
    await waitFor(async () => (await pp.locator(".dk-key[data-group]").count()) === 0, where + " : émotes refermées");
  };
  await emotesOpen("SIGNES", "Signal", 11, "téléphone couché");
  await pp.setViewportSize({ width: 390, height: 844 });
  await checkGrid("3×9", "On Foot", "téléphone debout");
  await emotesOpen("HUMEUR", "Mood", 8, "téléphone debout", "deck-a-pied-telephone.png");
  // DIVERS : mêmes touches et mêmes cartes, rien ne dépasse en largeur.
  const standingK = await phoneK();
  await pp.click('#tabs button[data-deck="Misc"]');
  await checkGrid("3×3", "Misc", "téléphone debout, DIVERS");
  if ((await phoneK()) !== standingK) fail("téléphone, DIVERS : touches de " + (await phoneK()) + " px au lieu de " + standingK);
  await settle(() => below(pp), (d) => d.types === "perf,courbes" && d.full && d.order && !d.cut && !d.wide && d.touch >= 44, "téléphone debout, DIVERS : performances puis courbes sous les touches");
  await pp.waitForTimeout(400);
  await shot(pp, "deck-divers-telephone.png");
  await pp.setViewportSize({ width: 844, height: 390 });
  await checkGrid("9×1", "Misc", "téléphone couché, DIVERS");
  // Dossier RÉGLAGES de BORD : gardé à la rotation, onglet BORD allumé, RETOUR en haut à gauche.
  await pp.click('#tabs button[data-deck="Ship"]');
  await pp.locator('.dk-key[data-kind="folder"]').click();
  await waitFor(async () => (await deckPageName(pp)) === "Settings", "téléphone : dossier RÉGLAGES");
  await pp.setViewportSize({ width: 390, height: 844 });
  await checkGrid("3×9", "Settings", "téléphone tourné, dossier ouvert");
  if ((await pp.getAttribute('#tabs button[data-deck="Ship"]', "aria-current")) !== "page") fail("RÉGLAGES ouvert : l'onglet BORD doit rester allumé");
  await settle(() => keyText(pp, 0, 0), (t) => /RETOUR/.test(t), "RÉGLAGES : touche retour absente");
  await keyAt(pp, 0, 0).click();
  await settle(() => deckPageName(pp), (n) => n === "Ship", "retour de RÉGLAGES vers BORD");
  // Changer de page (par l'onglet : aucune touche ne le double) n'agit pas dans le jeu ; une touche d'action, si.
  await pp.evaluate(() => { window.__sent = []; const s = app.ws.send.bind(app.ws); app.ws.send = (m) => { window.__sent.push(JSON.parse(m).t); s(m); }; });
  if (await pp.locator('.dk-key[data-kind="page"]').count()) fail("téléphone : aucune touche ne doit doubler un onglet");
  await pp.click('#tabs button[data-deck="Ship"]');
  await waitFor(async () => (await deckPageName(pp)) === "Ship", "téléphone : onglet BORD");
  if ((await pp.evaluate(() => window.__sent)).includes("press")) fail("téléphone : un onglet ne doit rien envoyer au jeu");
  const trig = pp.locator('.dk-key[data-kind="state-toggle"], .dk-key[data-kind="trigger"]').first();
  if (await trig.count()) {
    await trig.click();
    await settle(() => pp.evaluate(() => window.__sent), (sent) => sent.includes("press"), "téléphone : l'appui doit partir au PC");
  }

  await settle(() => pp.evaluate(() => document.querySelector(".dk-face").getBoundingClientRect().right > window.innerWidth + 1), (spill) => !spill, "téléphone : la façade déborde");

  // ---------- Habillages : un autre faux jeu, à bord d'un Hornet, d'un Gladius, d'une MOLE, d'une Mustang, d'un Cutlass, d'un Wolf, d'une Fury, d'un 300i, d'une Aurora, d'un Defender, d'un Syulen, d'un Spirit, d'un Starlancer, d'un Glaive, d'un ROC, d'un San'tok.yāi, d'un Scythe puis d'un Storm ----------
  const skinOf = (p) => p.evaluate(() => document.documentElement.dataset.skin || "");
  if ((await skinOf(page)) !== "drctouch" || (await skinOf(pp)) !== "drctouch") fail("thème DRC choisi : attendu même à bord d'un RSI");
  // Sélecteur de thème : choix à la main gardé au rechargement, étoile du défaut, Auto qui suit la marque (sans marque : tests/habillage).
  for (const [p, name] of [[page, "tablette"], [pp, "telephone"]]) {
    await p.click(".theme-button");
    await waitFor(() => p.locator(".theme-box").isVisible(), name + " : panneau des thèmes");
    if (await p.evaluate(() => { const b = document.querySelector(".theme-box").getBoundingClientRect(); return b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight || [...document.querySelectorAll(".theme-pick, .theme-star")].some((x) => x.offsetHeight < 44 || x.offsetWidth < 44); })) fail(name + " : panneau des thèmes hors de l'écran, ou bouton de moins de 44 px");
    // Capture : logos des marques chargés, message de l'appui précédent parti.
    await p.evaluate(() => Promise.all([...document.querySelectorAll(".theme-logo")].map((n) => { const i = new Image(), u = n.style.getPropertyValue("--logo").match(/"(.+)"/); if (!u) return null; i.src = u[1]; return i.decode().catch(() => null); })));
    await waitFor(() => p.evaluate(() => !document.querySelector("#toast").classList.contains("show")), name + " : message parti");
    await p.waitForTimeout(400);
    await shot(p, `theme-panneau-${name}.png`);
    await p.keyboard.press("Escape");
    if (await p.locator("#themes").isVisible()) fail(name + " : Échap doit fermer le panneau des thèmes");
  }
  const pick = async (name) => { await page.click(".theme-button"); await page.locator(".theme-pick", { hasText: name }).click(); };
  await page.click(".theme-button");
  await page.locator('.theme-star[aria-label="Par défaut : Aegis"]').click();
  await page.keyboard.press("Escape");
  if ((await skinOf(page)) !== "drctouch" || (await page.evaluate(() => localStorage.getItem("drctouch.theme.defaut"))) !== "aegis") fail("étoile : défaut gardé, thème choisi à la main inchangé");
  await pick("Drake");
  if ((await skinOf(page)) !== "drake") fail("thème choisi à la main : tout de suite");
  await page.reload();
  if ((await skinOf(page)) !== "drake") fail("thème choisi à la main : gardé, posé dès l'ouverture");
  await waitFor(() => page.locator(".theme-button").isVisible(), "page rechargée");
  await page.evaluate(() => { for (const k of ["drctouch.theme", "drctouch.theme.defaut", "drctouch.theme.date"]) localStorage.removeItem(k); });
  await page.reload();
  await waitFor(async () => (await skinOf(page)) === "drake" && (await page.evaluate(() => localStorage.getItem("drctouch.theme.defaut"))) === "aegis", "thème et défaut retrouvés sur le PC, stockage du navigateur vidé");
  await pick("Auto");
  await waitFor(async () => (await skinOf(page)) === "rsi", "Auto : la marque du vaisseau, avant le défaut");
  await page.click(".theme-button");
  await page.locator('.theme-star[aria-label="Par défaut : DRC"]').click();
  await page.keyboard.press("Escape");
  await pick("DRC");
  if ((await skinOf(page)) !== "drctouch") fail("retour au thème DRC");
  for (const [skin, ship] of [["anvil", "ANVL_Hornet_F7C"], ["aegis", "AEGS_Gladius"], ["argo", "ARGO_MOLE"], ["consolidated", "CNOU_Mustang_Alpha"], ["drake", "DRAK_Cutlass_Black"], ["kruger", "KRIG_L21_Wolf"], ["mirai", "MRAI_Fury"], ["origin", "ORIG_300i"], ["rsi", "RSI_Aurora_MR"], ["banu", "BANU_Defender"], ["gatac", "GAMA_Syulen"], ["crusader", "CRUS_Spirit_C1"], ["misc", "MISC_Starlancer_MAX"], ["esperia", "ESPR_Glaive"], ["greycat", "GRIN_ROC"], ["aopoa", "XNAA_SanTokYai"], ["vanduul", "VNCL_Scythe"], ["tumbril", "TMBL_Storm"]]) {
    other = startServer(exe, mkdtempSync(join(tmpdir(), `drctouch-${skin}-`)), { DRCTOUCH_HORS_LIGNE: "1", DRCTOUCH_FAUX_VAISSEAU: ship });
    const otherAdmin = await waitFor(other.admin, "démarrage du faux jeu " + skin);
    for (const [name, size] of [["tablette", { viewport: { width: 1180, height: 820 } }], ["telephone", { viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 2 }]]) {
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true, hasTouch: true, ...size }), ap = await ctx.newPage();
      ap.on("pageerror", (e) => errors.push(skin + " : " + e.message));
      await ap.goto(await askPairing(otherAdmin));
      await waitFor(async () => (await skinOf(ap)) === skin, `${name} : habillage ${skin}`);
      await waitFor(async () => (await ap.locator('.dk-lampbox[data-lamp="nominal"]').count()) > 0, `${name}, ${skin} : voyants allumés`);
      await ap.waitForTimeout(500);
      await shot(ap, `${skin}-pilote-${name}.png`);
      if (name === "tablette") {
        await ap.click('#tabs button[data-deck="Ship"]');
        await settle(() => ap.locator(".dk-rack-line:not([hidden])").count(), (n) => n > 0, skin + " : page BORD");
        if ((await skinOf(ap)) !== skin) fail("l'habillage doit rester en changeant de page");
        await ap.waitForTimeout(500);
        await shot(ap, skin + "-bord-tablette.png");
      }
      await ctx.close();
    }
    other.stop();
  }

  if (errors.length) fail("erreurs JavaScript : " + errors.join(" | "));
  if (process.env.DOC_CAPTURES) {
    mkdirSync(process.env.DOC_CAPTURES, { recursive: true });
    for (const f of DOC_SHOTS) copyFileSync(join(shots, f), join(process.env.DOC_CAPTURES, f));
    console.log("captures de la documentation mises à jour dans", process.env.DOC_CAPTURES);
  }
  console.log("OK : onglet Deck vérifié (touches, interrupteur, mode maître, pages automatiques, dossier, émotes, DIVERS, appui long, OFFLINE, mort, molettes, téléphone, habillages Anvil, Aegis, Argo, Consolidated, Drake, Kruger, Mirai, Origin, RSI, Banu, Gatac, Crusader, MISC, Esperia, Greycat, Aopoa, Vanduul et Tumbril, sélecteur de thème). Captures dans", shots);
} finally {
  server.stop();
  if (other) other.stop();
  if (browser) await browser.close();
}
