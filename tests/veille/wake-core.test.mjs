// Tests unitaires de l'écran toujours allumé (wake-core.js), sous Node :
//   node --test tests/veille/
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { KeepAwake } = require("../../internal/web/static/wake-core.js");
const tick = () => new Promise((r) => setTimeout(r, 0));

// Faux verrou : accepte ou refuse, et peut être libéré par le « système ».
function fakeLock({ refuse = false } = {}) {
  const w = { asked: 0, refuse, locks: [] };
  w.request = async (type) => {
    assert.equal(type, "screen");
    w.asked++;
    if (w.refuse) throw new Error("NotAllowedError");
    const l = { handlers: [], addEventListener(ev, f) { if (ev === "release") this.handlers.push(f); }, release() { this.handlers.forEach((f) => f()); } };
    w.locks.push(l);
    return l;
  };
  return w;
}
// Fausse vidéo : play() refusé tant que la page n'a pas été touchée.
function fakeVideo() {
  const v = { touched: false, playing: false, plays: 0, created: 0 };
  v.el = { play: async () => { v.plays++; if (!v.touched) throw new Error("NotAllowedError"); v.playing = true; }, pause: () => { v.playing = false; } };
  v.make = () => { v.created++; return v.el; };
  return v;
}
function setup({ lock = fakeLock(), video = fakeVideo(), always = false } = {}) {
  const page = { visible: true };
  const k = KeepAwake({ wakeLock: lock, visible: () => page.visible, video: video.make, videoAlways: () => always });
  return { k, lock, video, page };
}

test("verrou accordé : pas de vidéo", async () => {
  const { k, lock, video } = setup();
  await k.acquire(); await tick();
  assert.equal(lock.asked, 1);
  assert.ok(k.state.lock);
  assert.equal(video.created, 0);
  await k.acquire();
  assert.equal(lock.asked, 1, "pas de deuxième demande tant que le verrou tient");
});

test("verrou libéré par le système : redemandé", async () => {
  const { k, lock } = setup();
  await k.acquire();
  lock.locks[0].release(); await tick();
  assert.equal(lock.asked, 2);
  assert.ok(k.state.lock);
});

test("page cachée : rien n'est demandé, redemandé au retour", async () => {
  const { k, lock, page } = setup();
  await k.acquire();
  page.visible = false;
  lock.locks[0].release(); await tick();
  assert.equal(lock.asked, 1);
  assert.equal(k.state.lock, null);
  page.visible = true;
  await k.acquire();
  assert.equal(lock.asked, 2);
});

test("verrou refusé avant le premier toucher : redemandé au toucher", async () => {
  const lock = fakeLock({ refuse: true });
  const { k, video } = setup({ lock });
  await k.acquire(); await tick();
  assert.equal(k.state.lock, null);
  assert.equal(video.playing, false, "la vidéo demande aussi un toucher");
  lock.refuse = false; video.touched = true;
  await k.acquire(); await tick();
  assert.ok(k.state.lock);
  assert.equal(lock.asked, 2);
});

test("sans verrou (vieil iPad) : vidéo lancée au toucher, une seule fois", async () => {
  const { k, video } = setup({ lock: null });
  await k.acquire(); await tick();
  assert.equal(video.playing, false);
  video.touched = true;
  await k.acquire(); await tick();
  assert.equal(video.playing, true);
  assert.equal(k.state.videoOn, true);
  await k.acquire(); await tick();
  assert.equal(video.plays, 2, "pas relancée quand elle tourne");
  assert.equal(video.created, 1, "un seul élément vidéo");
});

test("app de l'écran d'accueil sur iPad : vidéo en plus du verrou", async () => {
  const video = fakeVideo(); video.touched = true;
  const { k, lock } = setup({ video, always: true });
  await k.acquire(); await tick();
  assert.ok(k.state.lock);
  assert.equal(video.playing, true);
  assert.equal(lock.asked, 1);
});

test("verrou revenu : la vidéo de repli s'arrête", async () => {
  const lock = fakeLock({ refuse: true });
  const video = fakeVideo(); video.touched = true;
  const { k } = setup({ lock, video });
  await k.acquire(); await tick();
  assert.equal(video.playing, true);
  lock.refuse = false;
  await k.acquire(); await tick();
  assert.ok(k.state.lock);
  assert.equal(video.playing, false);
});

test("page cachée : la vidéo est relancée au retour", async () => {
  const { k, video, page } = setup({ lock: null });
  video.touched = true;
  await k.acquire(); await tick();
  page.visible = false; video.playing = false; // le navigateur la coupe
  await k.acquire(); await tick();
  assert.equal(k.state.videoOn, false);
  page.visible = true;
  await k.acquire(); await tick();
  assert.equal(video.playing, true);
});

test("demandes simultanées : un seul verrou demandé", async () => {
  const { k, lock } = setup();
  await Promise.all([k.acquire(), k.acquire(), k.acquire()]);
  assert.equal(lock.asked, 1);
});
