// DRCTouch s'appelait GroTouch : reprend les clés "grotouch.*" du stockage du
// navigateur sous "drctouch.*" (jeton d'appairage, page, réglages du Deck),
// pour qu'une tablette déjà appairée le reste. Sans DOM (testé sous Node :
// tests/nom). Chargé avant app.js et deck.js.
"use strict";

(function (root) {
  const OLD = "grotouch.";
  const NEW = "drctouch.";

  // storage : localStorage ou sessionStorage (length, key, getItem, setItem, removeItem).
  // Une clé déjà présente sous le nouveau nom n'est jamais écrasée.
  function migrateStorage(storage) {
    if (!storage) return 0;
    const old = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(OLD)) old.push(k);
    }
    let moved = 0;
    for (const k of old) {
      const nk = NEW + k.slice(OLD.length);
      if (storage.getItem(nk) === null) {
        storage.setItem(nk, storage.getItem(k));
        moved++;
      }
      storage.removeItem(k);
    }
    return moved;
  }

  const api = { migrateStorage };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else {
    root.AncienNom = api;
    try { migrateStorage(root.localStorage); } catch (e) { /* stockage refusé */ }
    try { migrateStorage(root.sessionStorage); } catch (e) { /* stockage refusé */ }
  }
})(typeof window !== "undefined" ? window : globalThis);
