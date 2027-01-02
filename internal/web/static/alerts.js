// DRCTouch : alertes du vaisseau sur tout l'écran et à voix haute, sur toutes les pages (calculs dans
// alerts-core.js). Réglées par appareil, sur DIVERS. Missile et dépressurisation ont leurs boutons au milieu, et un toucher à côté
// les ferme ; les autres ne prennent aucun toucher : les touches dessous marchent toujours. La voix est celle de l'appareil : rien
// ne vient d'Internet.
"use strict";

const ALERT_SCREEN_KEY = "drctouch.alertes.ecran";
const ALERT_VOICE_KEY = "drctouch.alertes.voix";
const ALERT_TRY_MS = 4000;
const ALERT_CLOSE_MS = 400; // un toucher déjà parti vers une touche ne ferme pas l'alerte qui vient d'arriver

const alerts = {
  tracker: new AlertsCore.Tracker(),
  screen: localStorage.getItem(ALERT_SCREEN_KEY) !== "0",
  voice: localStorage.getItem(ALERT_VOICE_KEY) !== "0",
  tryUntil: 0,
  shown: "", since: 0, // alerte à l'écran, et depuis quand
  real: false, // faux pendant un essai : les boutons n'envoient rien
};
// Casque porté ou non, d'après l'oxygène : aussi pour la touche CASQUE (deck-keys.js).
const casque = new CasqueCore.Casque();
const HELMET = { button: "sdk:toggleEquipHelmet" };
const HELMET_FORCE = { button: "helmet_force" }; // appui long : Alt+H au clavier (actions.json), quel que soit l'état deviné
// À appeler juste avant l'appui qui met le casque, qui prendra le numéro suivant (startPress) : faux s'il ne doit pas partir. Si le PC
// ou le jeu le refuse, ou ne répond pas, le casque manque toujours : le bouton remarche et l'alerte revient.
function askHelmet() {
  const id = app.reqId + 1;
  if (!casque.ask(Date.now(), id)) return false;
  followHelmet(id, HELMET);
  return true;
}
// Même chose pour l'appui long, qui part toujours : rend le bouton à presser.
function forceHelmet() {
  const id = app.reqId + 1;
  casque.force(Date.now(), id);
  followHelmet(id, HELMET_FORCE);
  return HELMET_FORCE;
}
function followHelmet(id, { button }) {
  onReply.clear(); // un ancien appui ne compte plus
  onReply.set(id, (status) => {
    if (status === "HOLDING" || status === "CONFIRM_REQUIRED") return; // pas encore la réponse
    onReply.delete(id);
    casque.answer(id, ["OK", "KEYS_SENT", "RELEASED"].includes(status));
    helmetFailed();
    render();
  });
  if (!app.ws || app.ws.readyState !== WebSocket.OPEN || !(app.hello.buttons || {})[button]) onReply.get(id)("OFFLINE"); // rien ne partira
  render();
}
const helmetFailed = () => { if (casque.state === "absent") alerts.tracker.reopen("air"); };

const canSpeak = () => typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";
function alertSpeak(text, volume = 1) {
  if (!canSpeak()) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "fr-FR";
  u.rate = 1.1;
  u.volume = volume;
  const voice = speechSynthesis.getVoices().find((v) => /^fr/i.test(v.lang));
  if (voice) u.voice = voice;
  if (speechSynthesis.speaking) speechSynthesis.cancel(); // la nouvelle alerte passe devant
  speechSynthesis.speak(u);
}
// Safari ne laisse parler une page qu'après un toucher : le premier dit une phrase muette.
function unlockVoice() {
  document.removeEventListener("click", unlockVoice, true);
  document.removeEventListener("touchend", unlockVoice, true);
  if (alerts.voice) alertSpeak(" ", 0);
}
document.addEventListener("click", unlockVoice, true);
document.addEventListener("touchend", unlockVoice, true);

const paintAlert = onChange((id) => {
  const node = $("#alert"), a = AlertsCore.alertOf(id);
  setText($("#alert-text"), a ? a.text : "");
  node.hidden = !a;
  node.dataset.id = id;
  node.classList.toggle("touch", !!(a && a.touch)); // le voile prend alors les touchers
  Object.assign(alerts, { shown: id, since: Date.now() });
});

// Gros bouton d'une alerte, en photo allumée ; which et long, comme pour une touche du Deck (bindPress) ; note : ce que fait l'appui long.
function alertKey(label, glyph, which, long, note) {
  const node = el("button", "alert-key"), svg = sv("svg", { viewBox: "-5 -5 82 82", class: "alert-svg", "aria-hidden": "true" }, node);
  const icon = svIcon(svg, DeckCore.iconHref(glyph), 21, 9, 30, ""), count = svText(svg, 36, 47, 17, "alert-count"), name = svText(svg, 36, note ? 49 : 60, 11, "alert-name");
  count.wide = name.wide = true; name.min = 5;
  if (note) {
    fitText(svText(svg, 36, 61, 9, "alert-note-long"), note, 9, 60);
    sv("rect", { x: 2, y: 2, width: 68, height: 68, rx: 6.5, pathLength: 100, class: "dk-long-ring" }, svg);
  }
  bindPress(node, which, long);
  // left : ce qui reste, null pour un bouton sans nombre ; off : éteint.
  return { node, draw(text, left, off) {
    setAttr(icon, "transform", note ? "translate(0 -4)" : left === null ? "translate(-7.2 1) scale(1.2)" : "");
    fitText(count, left === null ? "" : left, 17, 46);
    fitText(name, text, 11, 60);
    node.classList.toggle("out", !!off);
    setAttr(node, "aria-label", left === null ? label + (note ? ", appui long pour forcer" : "") : `${label}, reste ${left}`);
  } };
}
// Panneau au milieu de l'écran : LEURRE et BRUIT, ou l'oxygène et le casque. Fait au premier besoin.
let alertPanel = null;
function makeAlertPanel() {
  const node = $("#alert-panel"), oxygen = el("p", "alert-oxygen"), keys = el("div", "alert-keys");
  const real = (button) => () => (alerts.real ? { button } : null);
  const decoy = alertKey("Leurre", "8-other/countermeasures__Engineering_Icon_ItemCountermeasure.svg", real("decoy"));
  const noise = alertKey("Bruit", "6-flight/v_ifcs_wind_compensation_toggle__icon_common_signal_strength.svg", real("noise"));
  const helmet = alertKey("Mettre le casque", "2-player/toggleEquipHelmet__icon_common_helmet.svg", () => (alerts.real && askHelmet() ? HELMET : null), () => (alerts.real ? forceHelmet() : null), "LONG : FORCE");
  keys.append(decoy.node, noise.node, helmet.node);
  node.append(oxygen, keys);
  return (id) => {
    node.hidden = id !== "missile" && id !== "air";
    if (node.hidden) return;
    const air = id === "air", asked = casque.state === "demande";
    for (const [x, on] of [[oxygen, air], [helmet.node, air], [decoy.node, !air], [noise.node, !air]]) x.hidden = !on;
    if (air) {
      setText(oxygen, `OXYGÈNE ${Math.round((casque.oxygen || 0) * 100)} %${asked ? "" : " ↓"}`);
      helmet.draw(asked ? "CASQUE DEMANDÉ" : "METTRE LE CASQUE", null, asked);
      return;
    }
    const left = DeckCore.countermeasures(get("weapons.countermeasures"));
    for (const [k, n, text] of [[decoy, left.decoy, "LEURRE"], [noise, left.noise, "BRUIT"]]) k.draw(text, n === null ? DeckCore.NO_DATA : String(n), n === 0);
  };
}

// Toucher à côté des boutons : l'alerte se ferme, et la touche dessous n'en sait rien. Il doit commencer et finir sur le voile.
function closeOnVeil(node) {
  const onKey = (n) => { for (; n && n !== node; n = n.parentNode) if (n.classList && n.classList.contains("alert-key")) return true; return false; };
  let from = null;
  node.addEventListener("pointerdown", (ev) => { from = !onKey(ev.target) && Date.now() - alerts.since >= ALERT_CLOSE_MS ? { finger: ev.pointerId, id: alerts.shown } : null; });
  node.addEventListener("pointercancel", () => { from = null; });
  node.addEventListener("pointerup", (ev) => {
    const start = from;
    if (!start || start.finger !== ev.pointerId) return;
    from = null;
    // Un doigt reste lié à l'endroit où il s'est posé : on regarde où il se lève.
    if (start.id !== alerts.shown || onKey(document.elementFromPoint(ev.clientX, ev.clientY))) return;
    if (alerts.real) alerts.tracker.close(start.id);
    alerts.tryUntil = 0;
    render();
  });
  // Sans cela, le navigateur rejouerait un clic au même endroit, une fois le voile parti.
  node.addEventListener("touchend", (ev) => ev.preventDefault(), { passive: false });
}
closeOnVeil($("#alert"));

// Avec les cartes, à chaque image utile et toutes les 500 ms (app.always).
app.always.push({ update() {
  const now = Date.now();
  const live = !!app.link && app.link.state === "connected" && now - app.lastMessage < 5000;
  const has = (g) => app.state.has(g), before = casque.state, helmet = casque.update(get, has, now, live);
  if (helmet !== before) render(); // la touche CASQUE, dessinée avant les alertes
  if (before === "demande") helmetFailed(); // pas de réponse
  const { show, say } = alerts.tracker.update(get, has, now, live, helmet === "absent" || helmet === "demande");
  if (say && alerts.voice && !(say.id === "air" && helmet === "demande")) alertSpeak(say.say); // demandé : pas la peine de le redire
  alerts.real = !!show;
  const id = !alerts.screen ? "" : show ? show.id : now < alerts.tryUntil ? "missile" : "";
  paintAlert(id);
  if (id && !alertPanel) alertPanel = makeAlertPanel();
  if (alertPanel) alertPanel(id);
} });

function setAlertOption(key, name, on) {
  alerts[name] = on;
  localStorage.setItem(key, on ? "1" : "0");
  render();
}

// Bloc de réglage de DIVERS (touche « alert-row », deck-keys.js) : un interrupteur à la marque du thème pour l'écran et pour la voix, et
// l'essai. Un clic, pas l'appui des autres touches : Safari ne laisse parler la page qu'après un vrai toucher.
const PLAY = "M6 3.6v16.8a1 1 0 0 0 1.5.86l14-8.4a1 1 0 0 0 0-1.72l-14-8.4A1 1 0 0 0 6 3.6Z";
function makeAlertRow() {
  const box = el("div", "dk-switches");
  box.style.setProperty("--n", 3);
  const toggle = (label, icon, key, name, title, able = true) => {
    const b = el("button", "dk-switch"), svg = keyFrame(""), set = basculeKey(svg, label, DeckCore.iconHref(icon));
    b.append(svg);
    b.disabled = !able;
    setAttr(b, "aria-label", label);
    setAttr(b, "title", title);
    b.addEventListener("click", () => setAlertOption(key, name, !alerts[name]));
    box.append(b);
    return () => { const on = able && alerts[name]; set(!able ? "unknown" : on ? "on" : "off", !able ? "- - -" : on ? "ON" : "OFF"); setAttr(b, "aria-pressed", on); };
  };
  const draw = [
    toggle("ALERTE", "3-ship/v_self_destruct__icon_common_warning_destroyed.svg", ALERT_SCREEN_KEY, "screen", "Alertes du vaisseau et du casque sur tout l'écran, sur cet appareil"),
    toggle("VOIX", "2-player/foip_pushtotalk__icon_common_comms_audio.svg", ALERT_VOICE_KEY, "voice", canSpeak() ? "Alertes à voix haute, sur cet appareil" : "Ce navigateur ne sait pas parler", canSpeak()),
  ];
  const last = el("div", "dk-actions"), tryIt = el("button", "dk-key cap"), svg = capFrame("", 78);
  last.style.setProperty("--n", 1);
  sv("path", { d: PLAY, transform: "translate(25 13) scale(1.2)", class: "dk-icon-ink" }, svg);
  fitText(svText(svg, 39, 59, 13, "dk-name"), "ESSAYER", 13, CAP_ROOM);
  tryIt.append(svg);
  setAttr(tryIt, "aria-label", "ESSAYER");
  setAttr(tryIt, "title", "Montre l'alerte MISSILE, sans rien envoyer au jeu");
  tryIt.addEventListener("click", () => {
    alerts.tryUntil = Date.now() + ALERT_TRY_MS;
    alertSpeak(AlertsCore.alertOf("missile").say);
    render();
  });
  last.append(tryIt); box.append(last);
  return { svg: box, title: "Alertes du vaisseau et du casque, sur cet appareil", update() { for (const f of draw) f(); } };
}
