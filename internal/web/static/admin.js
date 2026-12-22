// Administration de DRCTouch, ouverte sur le PC uniquement.
"use strict";
const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

// La clé arrive dans le fragment de l'adresse ouverte par DRCTouch.
const frag = new URLSearchParams(location.hash.slice(1));
if (frag.get("k")) { sessionStorage.setItem("drctouch.admin", frag.get("k")); history.replaceState(null, "", location.pathname); }
// « Appairer un appareil… » du menu de l'icône ajoute pair=control : les QR codes
// d'appairage s'affichent tout de suite (une seule fois : le fragment est effacé).
const PAIR = frag.get("pair");
const KEY = sessionStorage.getItem("drctouch.admin") || sessionStorage.getItem("grotouch.admin") || "";

async function api(path, body) {
  const r = await fetch("/admin/api/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "X-Admin-Key": KEY, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

const LINK = { connected: "Connecté", connecting: "Connexion…", no_game: "Jeu absent ou télémétrie désactivée", bad_secret: "Phrase secrète refusée : copie la nouvelle depuis le jeu (Options › Comms, FOIP, VR & Head Tracking) ou laisse DRCTouch la relire dans le profil",
  no_secret: "Le jeu n'a pas encore de phrase secrète : mets « Game Telemetry » sur Oui dans les options du jeu",
  too_many: "Trop d'essais refusés : le jeu bloque une seconde", stalled: "Le jeu n'envoie plus rien : reconnexion", error: "Erreur" };

function showPairing(p) {
  if (!p) { $("#pairing").hidden = true; return; }
  $("#pairing").hidden = false;
  $("#setup-qr").src = p.setup_qr || "";
  $("#setup-url").textContent = p.setup_url || "";
  $("#pair-qr").src = p.pair_qr || "";
  $("#code").textContent = p.code;
  const left = Math.max(0, Math.round((new Date(p.expires) - Date.now()) / 1000));
  $("#expires").textContent = `${p.role === "read" ? "lecture seule" : "avec boutons"}, valable ${left} s`;
}

async function refresh() {
  try {
    const { status: s, pairing } = await api("status");
    $("#err").textContent = "";
    $("#link").textContent = LINK[s.link] || s.link;
    $("#link-msg").textContent = s.link_message || "";
    $("#pass-src").textContent = s.passphrase_source || "aucune";
    if (document.activeElement !== $("#channel")) $("#channel").value = s.channel;
    showPairing(pairing);
    const online = new Map((s.clients || []).map((c) => [c.device, c]));
    $("#devices").replaceChildren(...(s.devices || []).map((d) => {
      const li = el("li"), left = el("span"), right = el("span");
      const c = online.get(d.id);
      left.append(el("b", "", d.name), el("span", "small", c ? ` · connecté, page ${c.page || "?"}, ${c.latency_ms} ms` : ` · vu ${new Date(d.last_seen).toLocaleString("fr-FR")}`));
      const role = el("button", "", d.role === "control" ? "Avec boutons" : "Lecture seule");
      role.title = "Changer les droits";
      role.onclick = () => api(`devices/${d.id}/role`, { role: d.role === "control" ? "read" : "control" }).then(refresh);
      const rev = el("button", "", "Révoquer");
      rev.onclick = () => { if (confirm(`Révoquer ${d.name} ?`)) api(`devices/${d.id}/revoke`, {}).then(refresh); };
      right.append(role, " ", rev);
      li.append(left, right);
      return li;
    }));
    if (!(s.devices || []).length) $("#devices").replaceChildren(el("li", "small", "Aucun appareil pour l'instant."));
    const rows = [
      ["Version", s.version], ["Adresses", (s.urls || []).join("  ")], ["Installation", (s.setup_urls || []).join("  ")],
      ["Schéma", s.schema_source], ["Actions proposées par le jeu", String(s.game_actions)], ["Boutons configurés", String(s.buttons)],
      ["Dossier de configuration", s.data_dir], ["Empreinte du certificat", s.ca_fingerprint],
    ];
    $("#details").replaceChildren(...rows.map(([k, v]) => { const li = el("li"); li.append(el("span", "small", k), el("code", "", v || "")); return li; }));
  } catch (e) {
    $("#err").textContent = e.message;
  }
}

$("#pair-control").onclick = () => api("pairing", { role: "control" }).then(showPairing).then(refresh);
$("#pair-read").onclick = () => api("pairing", { role: "read" }).then(showPairing).then(refresh);
$("#pass-form").onsubmit = (ev) => { ev.preventDefault(); api("passphrase", { passphrase: $("#pass").value }).then(() => { $("#pass").value = ""; refresh(); }, (e) => { $("#err").textContent = e.message; }); };
$("#channel").onchange = () => api("channel", { channel: $("#channel").value }).then(refresh);
$("#usercfg").onclick = () => api("usercfg", {}).then((r) => {
  $("#usercfg-msg").textContent = r.added && r.added.length ? `Ajouté : ${r.added.join(", ")}. Relance le jeu.` : "Déjà en place.";
}, (e) => { $("#usercfg-msg").textContent = e.message; });
if (PAIR === "control" || PAIR === "read") {
  api("pairing", { role: PAIR }).then(showPairing).then(refresh).then(() => $("#pairing").scrollIntoView({ block: "center" }), (e) => { $("#err").textContent = e.message; });
} else {
  refresh();
}
setInterval(refresh, 2000);
