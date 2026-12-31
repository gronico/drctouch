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

  // Frappes de clavier d'un glissé (niveaux d'énergie) : une seule à la fois pour tout l'appareil, car les boutons « moins » partagent
  // LAlt. La suivante part REST ms après la réponse du PC, donc une fois les touches relâchées : le jeu voit chaque relâchement, même à
  // 20 images par seconde. Deux boîtes réglées ensemble alternent. Sans réponse au bout de REPLY ms : tant pis pour ce glissé.
  const REST = 60, REPLY = 2500;

  class KeyQueue {
    // press(node, button) envoie l'appui et renvoie son numéro, 0 s'il ne part pas. clock : set, clear.
    constructor(press, clock) { Object.assign(this, { press, clock, turns: [], busy: null, resting: false }); }

    add(slide) { if (!this.turns.includes(slide)) this.turns.push(slide); this.pump(); }

    pump() {
      while (!this.busy && !this.resting && this.turns.length) {
        const slide = this.turns.shift(), button = slide.next();
        if (!button) continue; // plus rien à envoyer
        const id = this.press(slide.node, button);
        if (!id) { slide.drop(true); continue; }
        this.busy = { id, slide, timer: this.clock.set(() => this.done(id, "TIMEOUT"), REPLY) };
      }
    }

    // Réponse du PC à un appui ; faux s'il ne vient pas d'ici.
    done(id, status) {
      if (!this.busy || this.busy.id !== id) return false;
      const { slide, timer } = this.busy;
      this.clock.clear(timer);
      this.busy = null;
      if (status === "DEBOUNCED") slide.again(); // un autre appareil vient d'appuyer : à refaire
      else if (status !== "OK" && status !== "KEYS_SENT") slide.drop(true); // refusé : le dire une fois, pas huit
      if (!this.turns.includes(slide)) this.turns.push(slide); // en fin de file : chacun son tour
      this.resting = true;
      this.clock.set(() => { this.resting = false; this.pump(); }, REST);
      return true;
    }
  }

  // Glisser sur une boîte à niveaux : un appui « up » ou « down » par segment parcouru, le premier au départ du glissé (la distance de
  // VITESSE, ou un segment et 24 px au moins sur une boîte haute). want : segments voulus d'après le doigt, sent : appuis partis ; revenir en arrière retire donc d'abord ce qui n'est pas parti.
  // Doigt sorti par le haut ou par le bas de la boîte : un seul « max » ou « min », et le compte repart de ce bord.
  const START_PX = 24;

  class LevelSlide {
    // buttons : { up, down, max, min } ; can() : le système est allumé ; segments : par hauteur de boîte.
    constructor(node, buttons, can, segments, queue) {
      Object.assign(this, { node, buttons, can, segments, queue, want: 0, sent: 0, edge: "", last: 0, refused: false, sense: 0, level: 0 });
    }

    // Le doigt se pose en y ; box : haut et bas de la boîte. Ce que le glissé d'avant doit encore finit de partir.
    start(box, y) {
      const height = box.bottom - box.top, size = height / this.segments;
      Object.assign(this, { box, from: y, size, begin: Math.min(SLIDE[0].from * height, Math.max(size, START_PX)), origin: null, out: "", refused: false, sent: this.sent - this.want, want: 0 });
    }

    move(_, y) {
      if (this.origin === null) {
        const up = this.from - y;
        if (Math.abs(up) < this.begin) return;
        this.level = 1;
        this.origin = this.from + Math.sign(up) * (this.size - this.begin); // un segment au départ du glissé
      }
      if (!this.can()) this.drop(true); // coupé pendant le glissé : il ne reprend pas
      if (this.refused) return;
      const out = y < this.box.top && y < this.from ? "max" : y > this.box.bottom && y > this.from ? "min" : "";
      if (out) {
        if (out === this.out) return;
        Object.assign(this, { out, edge: out, want: 0, sent: 0, origin: out === "max" ? this.box.top : this.box.bottom, sense: out === "max" ? 1 : -1 });
      } else {
        const at = (this.origin - y) / this.size + 1e-6 * Math.sign(this.origin - y), before = this.want;
        while (at - this.want >= 1) this.want++;
        while (this.want - at >= 1) this.want--;
        if (this.want === before) return;
        this.sense = Math.sign(this.want - before); this.out = "";
      }
      this.queue.add(this);
    }

    // Prochain bouton à envoyer, "" s'il n'y en a plus.
    next() {
      if (!this.can()) this.drop(true);
      if (this.edge) { this.last = this.edge; this.edge = ""; return this.buttons[this.last]; }
      this.last = Math.sign(this.want - this.sent);
      this.sent += this.last;
      return this.last ? this.buttons[this.last > 0 ? "up" : "down"] : "";
    }

    again() { if (typeof this.last === "string") this.edge = this.edge || this.last; else this.sent -= this.last; }

    // Oublie ce qui n'est pas parti ; refused : jusqu'au prochain appui du doigt.
    drop(refused) { this.sent = this.want; this.edge = ""; this.refused = this.refused || !!refused; }

    // lifted : le doigt s'est levé, ce qui est dû part encore. Sinon (page quittée, geste interrompu) : rien de plus.
    stop(lifted) { this.sense = this.level = 0; if (!lifted) this.drop(); }
  }

  const api = { needsRelease, Held, SLIDE, Slide, KeyQueue, LevelSlide, REST };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PressCore = api;
})(typeof window !== "undefined" ? window : globalThis);
