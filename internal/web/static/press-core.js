// DRCTouch : appuis en cours, sans DOM (testé sous Node : tests/appuis).
// Le PC attend le relâchement (« release ») d'un bouton protégé ou maintenu. S'il n'arrive jamais, un
// appui long interrompu (éjection) va à son terme, et un bouton maintenu refuse l'appui suivant. Or un
// bouton retiré de la page pendant qu'un doigt le tient ne reçoit plus aucun événement : tous les
// appuis passent donc par ici, et la page termine elle-même ceux qui sont en cours (endAll).
"use strict";

(function (root) {
  // Boutons dont le PC attend le relâchement (docs/protocole.md).
  const needsRelease = (def) => !!def && (!!def.protect || def.mode === "hold");

  class Held {
    // send(message) renvoie faux si la liaison est coupée : le message n'est pas parti.
    constructor(send) {
      this.send = send;
      this.ends = new Set();
      this.used = new Set(); // boutons protégés touchés depuis le début de cette liaison
      this.late = new Set(); // boutons protégés à relâcher au retour de la liaison (lost)
    }

    // Un geste commence ; onEnd le termine. Renvoie la fonction à appeler au relâchement, qui n'agit
    // qu'une fois : pointerup, pointercancel et lostpointercapture arrivent souvent ensemble.
    begin(onEnd) {
      const end = () => { if (this.ends.delete(end)) onEnd(); };
      this.ends.add(end);
      return end;
    }

    // Appui sur un bouton du PC : envoie « press », puis « release » à la fin si le PC l'attend.
    press(button, id, def, onEnd) {
      // Le relâchement en retard part d'abord : le PC, qui tient peut-être encore l'ancien appui, ignorerait
      // sinon celui-ci et compterait la durée depuis l'ancien. L'éjection partirait trop tôt.
      this.flush(button);
      const sent = this.send({ t: "press", button, id });
      if (sent && def.protect) this.used.add(button);
      return this.begin(() => {
        onEnd();
        if (sent && needsRelease(def)) this.send({ t: "release", button });
      });
    }

    // Un doigt tient encore un bouton.
    any() { return this.ends.size > 0; }

    // Termine tous les appuis en cours : page changée ou masquée, liaison perdue.
    endAll() { for (const end of [...this.ends]) end(); }

    // La liaison est perdue. Le PC annule de lui-même les appuis en cours dès qu'il s'en aperçoit, mais cela
    // peut prendre plus longtemps que l'appui long ; et un relâchement envoyé juste avant la coupure a pu se
    // perdre. Chaque bouton protégé touché sur cette liaison sera donc relâché à son retour. Seulement
    // ceux-là : leur relâchement ne peut qu'annuler, ou ne rien faire si aucun appui n'est en cours. Celui
    // d'un bouton maintenu déclencherait l'action en retard.
    lost() {
      this.endAll();
      for (const button of this.used) this.late.add(button);
      this.used.clear();
    }

    // La liaison est revenue : envoie les relâchements en retard.
    reconnected() { for (const button of [...this.late]) this.flush(button); }

    flush(button) { if (this.late.has(button) && this.send({ t: "release", button })) this.late.delete(button); }
  }

  // Glisser et garder le doigt (limiteur de vitesse) : l'action continue tant que le doigt reste, d'autant plus vite
  // qu'il est loin du départ. Par niveau : from, distance où il commence, en hauteurs de touche ; hold et pause, durée
  // de chaque appui et attente avant le suivant, en ms. Une action native tenue ne part qu'au
  // relâchement, avec sa durée (press.go) : au dernier niveau, des appuis de 280 ms s'enchaînent donc presque sans trou,
  // et le jeu s'arrête au plus 280 ms après le doigt. Deux appuis à moins de 200 ms : refusés par le jeu.
  const SLIDE = [{ from: 0.22, hold: 80, pause: 620 }, { from: 0.55, hold: 80, pause: 270 }, { from: 1, hold: 280, pause: 60 }];
  const GAP = 220;
  const KEEP = 0.8; // un niveau reste jusqu'à 80 % de sa distance : un doigt qui tremble n'en change pas

  class Slide {
    // press(sense) appuie dans un sens (1 : haut, -1 : bas) et renvoie la fonction qui relâche ; clock : set, clear, now.
    // steady : cadence du dernier niveau dès le départ, quelle que soit la distance.
    constructor(press, clock, steady) {
      const last = SLIDE[SLIDE.length - 1];
      this.levels = steady ? [{ ...last, from: SLIDE[0].from }] : SLIDE;
      Object.assign(this, { press, clock, sense: 0, level: 0, timer: 0, end: null, started: -Infinity, released: 0, busy: 0 });
    }

    // up : distance vers le haut depuis le départ, en hauteurs de touche. Fixe sense, et level (1 à 3, 0 près du départ).
    move(up) {
      const sense = Math.sign(up), far = Math.abs(up), before = sense === this.sense ? this.level : 0;
      const level = this.levels.filter((l, i) => far >= l.from * (i < before ? KEEP : 1)).length;
      if (level === before && (sense === this.sense || !level)) { if (!level) this.stop(); return; }
      if (!before || !level) { this.stop(); if (level) { this.sense = sense; this.level = level; this.next(this.busy - this.clock.now()); } return; }
      this.level = level;
      const now = this.levels[level - 1];
      this.clock.clear(this.timer);
      if (!this.end) this.next(now.pause - (this.clock.now() - this.released)); // entre deux appuis : le suivant à la nouvelle cadence
      else this.timer = this.clock.set(() => this.pause(), now.hold); // appui en cours : il prend la durée du niveau
    }

    step() {
      this.started = this.clock.now();
      this.end = this.press(this.sense);
      this.timer = this.clock.set(() => this.pause(), this.levels[this.level - 1].hold);
    }
    pause() { this.release(); this.next(this.levels[this.level - 1].pause); }
    next(ms) {
      const wait = Math.max(ms, GAP - (this.clock.now() - this.started));
      if (wait > 0) this.timer = this.clock.set(() => this.step(), wait); else this.step();
    }

    // busy : le jeu joue l'appui après le relâchement, pendant sa durée ; l'autre sens attend qu'il ait fini.
    release() {
      const end = this.end, now = this.clock.now();
      Object.assign(this, { end: null, released: now, busy: now + now - this.started });
      if (end) end();
    }

    // Toujours relâché avant de changer de sens : jamais les deux ensemble.
    stop() { this.clock.clear(this.timer); this.sense = this.level = 0; if (this.end) this.release(); }
  }

  const api = { needsRelease, Held, SLIDE, Slide };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PressCore = api;
})(typeof window !== "undefined" ? window : globalThis);
