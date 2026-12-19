// GroTouch : écran toujours allumé, sans DOM (testé sous Node : tests/veille).
// 1. Screen Wake Lock (navigator.wakeLock) : Safari iPad depuis iPadOS 16.4,
//    Chrome, Edge. Redemandé à chaque toucher (Safari peut refuser tant que la
//    page n'a pas été touchée), au retour sur la page, et quand le système le
//    libère (mode économie d'énergie…).
// 2. Repli : une petite vidéo muette en boucle, qui garde l'écran allumé sur
//    iPad quand le verrou n'existe pas (avant iPadOS 16.4), est refusé, ou
//    dans l'app de l'écran d'accueil (avant iPadOS 18.4, Safari y acceptait
//    le verrou sans garder l'écran allumé). La lecture demande un toucher.
"use strict";

(function (root) {
  // env : {
  //   wakeLock : navigator.wakeLock ou null,
  //   visible() : page affichée,
  //   video() : élément vidéo prêt (muet, en boucle), créé au premier besoin,
  //   videoAlways() : jouer aussi la vidéo quand le verrou est accordé (iPad, app de l'écran d'accueil),
  // }
  function KeepAwake(env) {
    const s = { lock: null, asking: false, videoOn: false, videoStarting: false };
    let videoEl = null;

    function startVideo() {
      if (s.videoOn || s.videoStarting || !env.video) return;
      if (!videoEl) videoEl = env.video();
      if (!videoEl) return;
      s.videoStarting = true;
      Promise.resolve()
        .then(() => videoEl.play())
        .then(() => { s.videoOn = true; }, () => { /* pas encore touchée : au prochain toucher */ })
        .finally(() => { s.videoStarting = false; });
    }

    function stopVideo() {
      if (videoEl && s.videoOn) videoEl.pause();
      s.videoOn = false;
    }

    async function acquire() {
      if (!env.visible()) { s.videoOn = false; return; } // la page cachée coupe la vidéo et le verrou
      let locked = !!s.lock;
      if (!locked && env.wakeLock && !s.asking) {
        s.asking = true;
        try {
          const lock = await env.wakeLock.request("screen");
          s.lock = lock;
          locked = true;
          lock.addEventListener("release", () => {
            if (s.lock !== lock) return;
            s.lock = null;
            acquire(); // libéré par le système : on redemande (rien si la page est cachée)
          });
        } catch (_) { /* refusé : repli sur la vidéo */ }
        finally { s.asking = false; }
      } else if (s.asking) return; // une demande est déjà en cours
      if (!locked || (env.videoAlways && env.videoAlways())) startVideo();
      else stopVideo();
    }

    return { acquire, state: s };
  }

  const api = { KeepAwake };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WakeCore = api;
})(typeof window !== "undefined" ? window : globalThis);
