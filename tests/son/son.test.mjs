// Onglet Son (son.js), sous Node avec un faux document : node --test tests/son/
import { test } from "node:test";
import assert from "node:assert/strict";
import { runPage, writes } from "../aide/faux-dom.mjs";

const STATE = {
  available: true, output: { id: "hp", name: "Haut-parleurs", volume: 0.5, muted: false }, input: { name: "Casque", volume: 1, muted: true },
  outputs: [{ id: "hp", name: "Haut-parleurs" }, { id: "casque", name: "Casque" }],
  apps: [{ id: "sc", name: "Star Citizen", volume: 0.8, muted: false, active: true, sessions: 2, pinned: true, icon: true }, { id: "discord", name: "Discord", volume: 0.3, muted: false, sessions: 1 }],
};
const copy = (x) => JSON.parse(JSON.stringify(x));
function open() {
  const p = runPage(["son-core.js", "son.js"], { device: {}, buttons: {} }, "son, makeSonPage, sonOnState, sonOnLevels");
  p.app.page = "son";
  const page = p.makeSonPage(), node = page.widgets[0].node;
  const row = (id) => node.all("son-row").find((r) => (r.dataset.app || (r.className.includes("son-output") ? "output" : r.className.includes("son-input") ? "input" : "")) === id);
  return { ...p, page, node, row };
}

test("lignes : sortie, micro et applications, avec volume et état", () => {
  const s = open();
  assert.equal(s.node.textContent, "Lecture du son du PC…");
  s.sonOnState(copy(STATE));
  assert.equal(s.node.all("son-row").length, 4);
  assert.equal(s.row("sc").one("son-pct").textContent, "80 %");
  assert.equal(s.row("sc").one("son-sub").textContent, "En lecture · 2 flux");
  assert.equal(s.row("discord").one("son-sub").textContent, "En pause");
  assert.equal(s.row("discord").one("son-fill").style.width, "30%");
  assert.equal(s.row("input").classList.contains("muted"), true);
  assert.equal(s.node.all("son-out").filter((b) => b.classList.contains("on")).map((b) => b.textContent).join(), "Haut-parleurs");
});

test("mêmes réglages reçus : rien n'est réécrit, ni l'icône muet recréée", () => {
  const s = open();
  s.sonOnState(copy(STATE));
  s.sonOnLevels({ output: 10, apps: { sc: 40 } });
  const icon = s.row("sc").one("son-mute").childNodes[0], before = writes.n;
  s.sonOnState(copy(STATE));
  s.sonOnLevels({ output: 10, apps: { sc: 40 } });
  assert.equal(writes.n, before);
  assert.equal(s.row("sc").one("son-mute").childNodes[0], icon);
});

test("un volume change : la même ligne, l'icône change seulement avec le muet", () => {
  const s = open();
  s.sonOnState(copy(STATE));
  const row = s.row("sc"), mute = row.one("son-mute"), icon = mute.childNodes[0], next = copy(STATE);
  next.apps[0].volume = 0.25;
  s.sonOnState(next);
  assert.equal(s.row("sc"), row, "page gardée");
  assert.equal(row.one("son-pct").textContent, "25 %");
  assert.equal(mute.childNodes[0], icon);
  const muted = copy(next);
  muted.apps[0].muted = true;
  s.sonOnState(muted);
  assert.notEqual(mute.childNodes[0], icon);
  assert.equal(mute.getAttribute("aria-pressed"), "true");
  assert.equal(mute.title, "Rétablir le son");
});

test("vumètres : niveau affiché, à zéro quand c'est muet", () => {
  const s = open();
  s.sonOnState(copy(STATE));
  s.sonOnLevels({ output: 35, input: 60, apps: { sc: 80 } });
  const width = (id) => s.row(id).one("son-meter").style.width;
  assert.equal([width("output"), width("input"), width("sc"), width("discord")].join(), "35%,0%,80%,0%");
});

test("une application arrive ou part : la page se refait", () => {
  const s = open();
  s.sonOnState(copy(STATE));
  const next = copy(STATE);
  next.apps.pop();
  s.sonOnState(next);
  assert.equal(s.row("discord"), undefined);
  s.sonOnState({ available: false, error: "Son indisponible" });
  assert.equal(s.node.one("son-empty").textContent, "Son indisponible");
});

test("muet, choix de la sortie : la commande part au PC", () => {
  const s = open();
  s.sonOnState(copy(STATE));
  s.row("sc").one("son-mute").fire("click");
  s.node.all("son-out")[1].fire("click");
  s.node.all("son-out")[0].fire("click"); // déjà choisie
  assert.equal(s.sent.map((m) => JSON.stringify(m.audio)).join("|"), '{"target":"app","app":"sc","op":"mute","on":true}|{"op":"device","device":"casque"}');
});

test("une autre page est affichée : l'état est gardé pour plus tard", () => {
  const s = open();
  s.app.page = "deck";
  s.sonOnState(copy(STATE));
  assert.equal(s.node.all("son-row").length, 0);
  s.app.page = "son";
  assert.equal(s.makeSonPage().widgets[0].node.all("son-row").length, 4);
});

const MEDIA = { title: "Nébuleuse rouge", artist: "Dark Red Crew", playing: true, play: true, pause: true, next: true, previous: false, cover: "abc" };
const withMedia = (media) => { const st = copy(STATE); st.apps[1].media = media; return st; };

test("lecteur : morceau, pochette et boutons, seulement sur la ligne de l'application", () => {
  const s = open();
  s.sonOnState(withMedia(MEDIA));
  assert.equal(s.node.all("son-media").length, 1);
  const row = s.row("discord");
  assert.equal(row.one("son-title").textContent, "Nébuleuse rouge");
  assert.equal(row.one("son-artist").textContent, "Dark Red Crew");
  assert.equal(row.one("son-cover").src, "/api/son/pochette/discord?v=abc");
  assert.equal(row.one("son-cover").hidden, false);
  assert.equal(row.all("son-act").map((b) => b.title + (b.disabled ? " (grisé)" : "")).join(), "Morceau précédent (grisé),Pause,Morceau suivant");
  const before = writes.n;
  s.sonOnState(withMedia(MEDIA));
  assert.equal(writes.n, before, "même morceau : rien n'est réécrit");
});

test("lecteur : il arrive, change et part sans refaire la ligne", () => {
  const s = open();
  s.sonOnState(copy(STATE));
  const row = s.row("discord");
  s.sonOnState(withMedia(MEDIA));
  s.sonOnState(withMedia({ ...MEDIA, title: "", cover: "" }));
  assert.equal(s.row("discord"), row);
  assert.equal(row.one("son-title").textContent, "Titre inconnu");
  assert.equal(row.one("son-cover").hidden, true);
  s.sonOnState(copy(STATE));
  assert.equal(s.row("discord"), row);
  assert.equal(row.all("son-media").length, 0);
});

test("lecteur : les appuis partent au PC, le bouton change tout de suite", () => {
  const s = open();
  s.sonOnState(withMedia(MEDIA));
  const [, toggle, next] = s.row("discord").all("son-act");
  next.fire("click");
  toggle.fire("click");
  assert.equal(toggle.title, "Lecture");
  s.sonOnState(withMedia(MEDIA)); // le PC n'a pas encore suivi
  assert.equal(toggle.title, "Lecture");
  toggle.fire("click");
  assert.equal(s.sent.map((m) => JSON.stringify(m.audio)).join("|"), ["next", "pause", "play"].map((a) => `{"op":"media","app":"discord","action":"${a}"}`).join("|"));
});
