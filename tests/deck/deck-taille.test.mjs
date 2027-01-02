// Taille des touches du Deck (fitDeck, deck.js), sous Node avec une page de taille choisie :
//   node --test tests/deck/
// La façade doit tenir dans la page sans la faire défiler, marges comprises : en plein écran sur iPad,
// celle du haut laisse la place de la croix de Safari.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { run } from "../aide/faux-dom.mjs";

const DeckCore = createRequire(import.meta.url)("../../internal/web/static/deck-core.js");
const LayoutCore = createRequire(import.meta.url)("../../internal/web/static/layout-core.js");
// Modèles d'un deck.json personnalisé : à molettes, et petit.
const own = (id, columns, rows, encoders) => ({ id, label: id, columns, rows, encoders, pages: [{ name: "Flight", keys: [], dials: encoders ? [{ at: 0 }] : undefined }] });
const plus = own("plus", 4, 2, 4), mini = own("mini", 3, 2);
const { decks } = JSON.parse(readFileSync(new URL("../../internal/config/defaults/deck.json", import.meta.url)));
const read = (f) => readFileSync(new URL("../../internal/web/static/" + f, import.meta.url), "utf8");
const fn = (src, name) => { const m = src.match(new RegExp(`^function ${name}\\([\\s\\S]*?^\\}`, "m")); assert.ok(m, name); return m[0] + "\n"; };
const HEAD = Number(read("deck.js").match(/^const DECK_HEAD_H = (\d+);/m)[1]);

// Écouteurs de deck.js, tels quels.
const listen = read("deck.js").match(/^window\.addEventListener\(.*deckScreenChanged\);$/gm).join("\n");

// Page de w × h (marges comprises, comme clientWidth) ; pad : marges [haut, droite, bas, gauche].
// L'écran prévient par deckScreenChanged, comme dans la page ; ici, le modèle et le sens ne changent pas.
// head : hauteur du choix du modèle, 0 avec le deck.json livré.
function open(m, w, h, pad = [4, 4, 4, 4], shown = undefined, head = 0) {
  const listeners = {}, view = { w, h, pad }, props = {}, below = {}, classes = new Set();
  const side = (k) => { const i = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"].indexOf(k); return i < 0 ? "" : view.pad[i] + "px"; };
  const app = { page: "deck" };
  const page = run(["dom.js"], {
    DeckCore, app, window: { addEventListener: (type, f) => { listeners[type] = f; } }, getComputedStyle: () => new Proxy({}, { get: (_, k) => side(k) }), view,
    face: { style: { setProperty: (k, v) => { props[k] = v; } }, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } }, model: m, shown, head,
    card: { style: { setProperty: (k, v) => { below[k] = v; } } }, // une carte sous les touches (DIVERS)
  }, `Object.defineProperties($("#page"), { clientWidth: { get: () => view.w }, clientHeight: { get: () => view.h } });
const deckFollowScreen = () => false;
${fn(read("deck.js"), "fitDeck")}${fn(read("deck.js"), "deckScreenChanged")}
${listen}
fitDeck([face, card], model, shown, head);
({ fitDeck });`);
  return { ...page, app, view, tight: () => classes.has("tight"), k: () => { assert.equal(below["--k"], props["--k"], "la carte suit la taille des touches"); return parseFloat(props["--k"]); }, fire: (type) => listeners[type]() };
}
// Place prise par la façade et le choix du modèle.
const used = (m, k, page, head = 0) => { const u = DeckCore.faceUnits(m, page); return { w: u.across * k, h: (DeckCore.hasTabs(page) ? (u.down - 0.6) * k + Math.max(44, 0.6 * k) + 10 : u.down * k) + head }; }; // onglets du bloc MODE OP : 44 px au moins
const CROSS = { haut: [64, 4, 4, 4] };

test("chaque page de chaque modèle tient dans l'écran, avec ou sans la croix de Safari", () => {
  // iPad couché avec le rail, iPad debout avec la barre, grand écran.
  for (const [w, h] of [[924, 768], [1080, 820], [820, 1064], [1820, 1080]]) {
    for (const [name, pad] of Object.entries({ normale: [4, 4, 4, 4], ...CROSS })) {
      for (const m of [...decks, plus, mini]) for (const page of m.pages) for (const head of [0, HEAD]) {
        const k = open(m, w, h, pad, page, head).k(), u = used(m, k, page, head), where = `${m.id}/${page.name}, ${w} × ${h}, ${name}, ${head}`;
        assert.ok(k >= 40 && k <= 150, `${where} : ${k}`);
        if (k === 40) continue; // plus petite taille permise : la page défile
        assert.ok(u.w <= w - pad[1] - pad[3], `${where} : ${u.w} de large`);
        assert.ok(u.h <= h - pad[0] - pad[2], `${where} : ${u.h} de haut`);
      }
    }
  }
});

test("Mobile : tout tient sur un téléphone, couché en 9×3 et debout en 3×9 (BORD, avec sa rangée Mode OP : 9×4 et 5×8)", () => {
  const mobile = decks.find((d) => d.id === "mobile");
  for (const [w, h, min] of [[390, 844, 60], [360, 740, 50], [375, 667, 44], [360, 640, 44], [844, 390, 75], [740, 360, 65]]) {
    const m = DeckCore.fold(mobile, h > w), room = LayoutCore.room(w, h);
    for (const page of m.pages) {
      const k = open(m, room.w, room.h, [4, 4, 4, 4], page).k(), u = used(m, k, page), where = `${w} × ${h}, ${page.name}`;
      assert.ok(k >= (page.name === "Ship" && w > h ? Math.min(min, 54) : min), `${where} : touches de ${k} px`);
      assert.ok(u.w <= room.w - 8 && u.h <= room.h - 8, `${where} : ${u.w} × ${u.h} dans ${room.w} × ${room.h}`);
    }
  }
});

test("la croix arrive ou s'en va : les touches changent de taille", () => {
  const p = open(mini, 924, 400), before = p.k();
  p.view.pad = CROSS.haut;
  p.fire("drctouch-layout");
  const during = p.k();
  assert.ok(during < before, `${before} puis ${during}`);
  p.view.pad = [4, 4, 4, 4];
  p.fire("resize");
  assert.equal(p.k(), before);
  p.view.h = 300;
  p.app.page = "diag";
  p.fire("resize");
  assert.equal(p.k(), before, "autre page affichée : rien à refaire");
});

test("molettes : ◀ ● ▶ tant qu'ils tiennent sous la bande, sinon l'appui seul", () => {
  for (const [w, h, tight] of [[1080, 820, false], [820, 1064, false], [768, 900, false], [744, 1017, false], [390, 688, true], [844, 334, false]]) {
    const p = open(plus, w, h), k = p.k(), dial = (w - 8 - k * (0.24 + 3 * 0.12)) / 4;
    assert.equal(p.tight(), tight, `${w} × ${h}`);
    assert.equal(dial >= 3 * 44 + 2 * 6, !tight, `${w} × ${h} : ${dial} px par molette`);
  }
  const p = open(plus, 1080, 820);
  p.view.w = 390;
  p.fire("resize");
  assert.equal(p.tight(), true, "suit la taille de la page");
  assert.equal(open(decks.find((d) => d.id === "mobile"), 390, 688).tight(), false, "sans molettes");
});

test("bandes tactiles : à parts égales sur toute la largeur ; une molette à boutons garde sa place", () => {
  const row = (m, page) => run(["dom.js"], { DeckCore, m, page }, `const makeDial = (d) => ({ node: el("div", "dk-dial", d.dial) });
${fn(read("deck.js"), "deckDials")}
const { row, dials } = deckDials(m, page);
({ n: dials.length, low: row.classList.contains("low"), all: row.childNodes.map((x) => x.textContent || "vide").join(" "), style: row.style });`);
  const tablette = decks.find((d) => d.id === "tablette"), flight = row(tablette, tablette.pages.find((p) => p.name === "Flight"));
  assert.equal(flight.all, "instruments", "une seule zone");
  assert.equal(flight.low, false);
  assert.equal(row(tablette, { dials: [{ at: 0, dial: "encoder-pilot" }] }).low, true, "deck.json personnalisé avec une seule bande : basse");
  const holes = { dials: [{ at: 5, dial: "b" }, { at: 0, dial: "a" }] };
  assert.equal(row(tablette, holes).all, "a b", "deck.json personnalisé avec des trous");
  assert.equal(row({ ...plus, encoders: 6 }, holes).all, "a vide vide vide vide b");
});

test("choix gardé par l'appareil : modèle retiré remplacé d'après l'écran, modèle personnalisé gardé", () => {
  const code = read("deck.js").match(/^const deckPhone = [\s\S]*?^};/m)[0];
  const pick = (model, w, h, list = decks) => run([], {
    DeckCore, LayoutCore, deck: { model, data: { decks: list } }, viewSize: () => ({ w, h }), window: { matchMedia: () => ({ matches: true }), screen: { width: w, height: h } },
  }, code + "\ndeckModel().id;");
  for (const gone of ["xl", "mk2", "galleon", ""]) {
    assert.equal(pick(gone, 1080, 820), "tablette", `« ${gone} » sur une tablette`);
    assert.equal(pick(gone, 390, 760), "mobile", `« ${gone} » sur un téléphone debout`);
    assert.equal(pick(gone, 760, 390), "mobile", `« ${gone} » sur un téléphone couché`);
  }
  assert.equal(pick("plus", 1080, 820, [...decks, plus]), "plus", "modèle personnalisé : gardé");
  assert.equal(pick("xl", 1080, 820, [...decks, { id: "xl", columns: 7, rows: 4, pages: [] }]), "xl", "deck.json personnalisé");
});

test("DIVERS : touches de la taille de PILOTE et de BORD, sur Tablette comme sur Mobile", () => {
  for (const [id, portrait, w, h] of [["tablette", false, 1084, 744], ["tablette", false, 820, 1000], ["mobile", false, 836, 290], ["mobile", true, 390, 660]]) {
    const m = DeckCore.fold(decks.find((d) => d.id === id), portrait), k = (name) => open(m, w, h, [4, 4, 4, 4], m.pages.find((p) => p.name === name)).k();
    // BORD sur Mobile a une rangée de plus : ses touches sont plus petites, comme avant. PILOTE sur Tablette laisse la place de ses instruments.
    if (id === "tablette") assert.ok(Math.abs(k("Misc") - k("On Foot")) < 1 && k("Misc") >= k("Flight"), `${id} ${w} × ${h}`);
    else assert.equal(k("Misc"), k("Flight"), `${id} ${w} × ${h}`);
  }
});

// Page du Deck avec le vrai makeDeckPage ; touches et molettes de décor.
test("choix du modèle : absent avec le deck.json livré, « Automatique » en tête avec un deck.json personnalisé", () => {
  const page = (list, phone, model = "", at = "", group = "Signal") => run(["dom.js"], { DeckCore, LayoutCore, list, phone, model, at, group }, `
const kept = { m: model }, localStorage = { setItem: (k, v) => { kept[k] = v; }, removeItem: (k) => { delete kept[k]; } }, DECK_MODEL_KEY = "m", DECK_HEAD_H = ${HEAD};
const calls = [], heads = [], app = { page: "deck" }, deck = { model, data: { decks: list }, page: at, shape: "", group };
const DECK_CARDS = { perf: () => ({ node: el("div", "perf"), paths: ["game.debug"], update() {} }), alertes: () => ({ node: el("div", "alertes"), update() {} }), courbes: () => ({ node: el("div", "courbes"), update() {} }) };
const window = { matchMedia: () => ({ matches: true }), screen: phone ? { width: 390, height: 844 } : { width: 1180, height: 820 } }, viewSize = () => ({ w: window.screen.width, h: window.screen.height });
${read("deck.js").match(/^const deckPhone = [\s\S]*?^};/m)[0]}
${read("deck.js").match(/^const deckPortrait = .*$/m)[0]}
${read("deck.js").match(/^const deckPage = .*$/m)[0]}
const deckNoPower = () => false, deckKeys = () => ({ grid: el("div", "dk-grid"), keys: [], setMode: () => false }), keyNeeds = () => [], deckDials = () => ({ row: null, dials: [] }), deckHistory = () => () => {};
const buildTabs = () => calls.push("onglets"), showPage = (id) => calls.push(id), fitDeck = (face, m, page, head) => heads.push(m.id + " " + head);
${["deckShape", "makeDeckPage", "deckModelSelect"].map((n) => fn(read("deck.js"), n)).join("")}
const made = makeDeckPage();
({ made, node: made.widgets[0].node, heads, calls, kept, deck });`);
  for (const phone of [true, false]) {
    const p = page(decks, phone);
    assert.equal(p.node.one("dk-model"), undefined);
    assert.equal(p.heads.join(), phone ? "mobile 0" : "tablette 0", "toute la hauteur va aux touches");
  }
  const p = page([...decks, plus], true), sel = p.node.one("dk-model"), names = () => sel.childNodes.map((o) => o.textContent);
  assert.deepEqual(names(), ["Automatique (Mobile)", "Tablette (8×4)", "Mobile (3×9)", "plus (4×2 + 4 molettes)"]);
  assert.equal(sel.childNodes.some((o) => o.selected), false, "aucun choix : la première ligne, Automatique");
  assert.equal(p.heads.join(), "mobile " + HEAD);
  sel.value = "plus"; sel.fire("change");
  assert.deepEqual({ ...p.kept }, { m: "plus" });
  assert.equal(p.deck.model + " " + p.deck.shape, "plus plus");
  assert.equal(p.calls.splice(0).join(), "onglets,deck");
  sel.value = ""; sel.fire("change");
  assert.deepEqual({ ...p.kept }, {}, "Automatique : plus rien de gardé");
  assert.equal(p.deck.shape, "mobile:debout");
  const forced = page([...decks, plus], false, "mobile");
  assert.equal(forced.heads.join(), "mobile " + HEAD, "choix à la main respecté sur une tablette");
  assert.equal(forced.node.one("dk-model").childNodes.find((o) => o.selected).value, "mobile");
  // DIVERS : ses trois cartes sous les touches, larges comme la grille ; le PC sait que cette page montre les performances.
  for (const phone of [false, true]) {
    const misc = page(decks, phone, "", "Misc");
    assert.equal(misc.deck.page, "Misc");
    assert.equal(misc.made.widgets.slice(1).map((w) => w.node.className).join(), "perf dk-below,alertes dk-below,courbes dk-below");
    assert.equal(misc.made.widgets[1].node.style["--cols"], phone ? "3" : "9");
    assert.equal(misc.made.id, "divers"); assert.ok(misc.made.paths.includes("game.debug"));
    assert.equal(misc.deck.group, "", "groupe d'émotes refermé en quittant À PIED");
    const foot = page(decks, phone, "", "On Foot");
    assert.equal(foot.made.id + " " + foot.made.widgets.length + " " + foot.deck.group, "deck 1 Signal");
    assert.equal(page(decks, phone, "", "On Foot", "").deck.group, phone ? "" : "Signal", "Tablette : le premier groupe déjà ouvert ; Mobile : aucun");
    assert.equal(page(decks, phone, "", "On Foot", "Mood").deck.group, "Mood", "le groupe ouvert le reste");
  }
});

// Écran tourné : deckFollowScreen, avec une page et un écran de décor.
test("téléphone tourné : la grille se replie, la page ouverte reste, un doigt posé fait attendre", () => {
  const p = run([], { DeckCore, LayoutCore, decks }, `
const calls = [], view = { w: 844, h: 390 }, touch = { down: false }, window = { matchMedia: () => ({ matches: true }), screen: { width: 390, height: 844 } };
const app = { page: "deck", hello: {} }, held = { any: () => touch.down }, viewSize = () => view;
const deck = { model: "", data: { decks }, page: "Settings", shape: "" };
const buildTabs = () => calls.push("onglets"), showPage = (id) => calls.push(id);
function fitDeck() {} fitDeck.apply = () => calls.push("taille");
${read("deck.js").match(/^const deckPhone = [\s\S]*?^};/m)[0]}
${read("deck.js").match(/^const deckPortrait = .*$/m)[0]}
${read("deck.js").match(/^const deckPage = .*$/m)[0]}
${["deckShape", "deckFollowScreen", "deckScreenChanged"].map((n) => fn(read("deck.js"), n)).join("")}
deck.shape = deckShape();
({ app, calls, view, touch, deck, window, deckScreenChanged, deckFollowScreen, page: () => deckPage(deckModel()).name });`);
  const did = () => p.calls.splice(0).join();
  assert.equal(p.deck.shape, "mobile");
  p.deckScreenChanged();
  assert.equal(did(), "taille", "même sens : seulement la taille des touches");
  Object.assign(p.view, { w: 390, h: 844 });
  p.touch.down = true;
  p.deckScreenChanged();
  assert.equal(did(), "taille", "un doigt tient une touche");
  p.touch.down = false;
  assert.equal(p.deckFollowScreen(), true, "relâché : la page suit à la mise à jour suivante");
  assert.equal(did(), "onglets,deck");
  assert.equal(p.deck.shape, "mobile:debout");
  assert.equal(p.page(), "Settings", "RÉGLAGES reste ouvert");
  assert.equal(p.deckFollowScreen(), false);
  // Autre modèle (écran externe) : le dossier n'y est pas, on ouvre BORD.
  Object.assign(p.window.screen, { width: 1180, height: 820 });
  Object.assign(p.view, { w: 1180, h: 820 });
  p.deckScreenChanged();
  assert.equal(did(), "onglets,deck");
  assert.equal(p.page(), "Ship");
  // Hors du Deck : les onglets seulement.
  p.app.page = "diag";
  Object.assign(p.window.screen, { width: 390, height: 844 });
  p.deckScreenChanged();
  assert.equal(did(), "onglets");
});

// screen.js : la place de la croix est prise au passage en plein écran, parfois après « resize ».
test("plein écran : le Deck est prévenu quand la croix arrive ou s'en va, une fois", () => {
  const events = [], state = { full: false, ios: true };
  const { update, html } = run(["dom.js"], {
    state, Event: class { constructor(type) { this.type = type; } }, window: { dispatchEvent: (e) => events.push(e.type) },
  }, `document.documentElement = document.createElement("html");
const fs = { element: () => (state.full ? {} : null), standalone: () => false }, isIOS = () => state.ios;
${fn(read("screen.js"), "updateFullscreenButton")}
({ update: updateFullscreenButton, html: document.documentElement });`);
  update();
  assert.deepEqual(events, [], "rien n'a changé");
  state.full = true;
  update(); update();
  assert.equal(html.classList.contains("fs-ios"), true);
  assert.deepEqual(events, ["drctouch-layout"]);
  state.full = false;
  update();
  assert.equal(html.classList.contains("fs-ios"), false);
  assert.equal(events.length, 2);
  Object.assign(state, { full: true, ios: false });
  update();
  assert.equal(events.length, 2, "pas de croix hors de l'iPad");
});
