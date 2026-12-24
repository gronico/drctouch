// DRCTouch : alertes du vaisseau sur tout l'écran et à voix haute, sur toutes les pages (calculs dans
// alerts-core.js). Réglées par appareil, dans l'onglet Son. Le rouge ne prend aucun toucher : les
// boutons dessous marchent toujours. La voix est celle de l'appareil : rien ne vient d'Internet.
"use strict";

const ALERT_SCREEN_KEY = "drctouch.alertes.ecran";
const ALERT_VOICE_KEY = "drctouch.alertes.voix";
const ALERT_TRY_MS = 4000;

const alerts = {
  tracker: new AlertsCore.Tracker(),
  screen: localStorage.getItem(ALERT_SCREEN_KEY) !== "0",
  voice: localStorage.getItem(ALERT_VOICE_KEY) !== "0",
  tryUntil: 0,
};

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
});

// Avec les cartes, à chaque image utile et toutes les 500 ms (app.always).
app.always.push({ update() {
  const now = Date.now();
  const live = !!app.link && app.link.state === "connected" && now - app.lastMessage < 5000;
  const { show, say } = alerts.tracker.update(get, (g) => app.state.has(g), now, live);
  if (say && alerts.voice) alertSpeak(say.say);
  const trying = now < alerts.tryUntil ? "missile" : "";
  paintAlert(alerts.screen && show ? show.id : trying);
} });

function setAlertOption(key, name, on) {
  alerts[name] = on;
  localStorage.setItem(key, on ? "1" : "0");
  render();
}

// Carte de réglage, sous le mélangeur de l'onglet Son.
function makeAlertSettings() {
  const node = el("div", "w span4 alert-set");
  node.dataset.type = "alertes";
  const row = el("div", "alert-row");
  const toggle = (label, key, name) => {
    const b = el("button", "btn check", label), sw = el("span", "sw");
    sw.setAttribute("aria-hidden", "true");
    b.append(sw);
    b.addEventListener("click", () => setAlertOption(key, name, !alerts[name]));
    row.append(b);
    return () => { b.classList.toggle("on", alerts[name]); setAttr(b, "aria-pressed", alerts[name]); };
  };
  const draw = [toggle("Écran rouge", ALERT_SCREEN_KEY, "screen"), toggle("Voix", ALERT_VOICE_KEY, "voice")];
  const tryIt = el("button", "btn", "Essayer");
  tryIt.addEventListener("click", () => {
    alerts.tryUntil = Date.now() + ALERT_TRY_MS;
    alertSpeak(AlertsCore.alertOf("missile").say);
    render();
  });
  row.append(tryIt);
  node.append(el("div", "lbl", "Alertes du vaisseau, sur cet appareil"), row,
    el("p", "alert-note", canSpeak() ? "Missile en approche, collision, coque critique, boucliers tombés. Sur iPad et iPhone, la voix marche après un premier toucher de la page."
      : "Missile en approche, collision, coque critique, boucliers tombés. Ce navigateur ne sait pas parler : seul l'écran rouge marche."));
  return { node, needs: [], update() { for (const f of draw) f(); } };
}
