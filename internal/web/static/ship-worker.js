// Charge et décode le modèle 3D officiel d'un vaisseau (.ctm) depuis le site
// de RSI, hors du fil principal pour ne pas figer la page.
/* global CTM */
importScripts("/vendor/openctm/lzma.js", "/vendor/openctm/ctm.js");

const MAX_BYTES = 40 << 20;
const allowed = (u) => /^https:\/\/(media\.)?robertsspaceindustries\.com\/[^?#]*\.ctm$/.test(u);

function normalsOf(pos, idx) {
  const n = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return n;
}

onmessage = async (e) => {
  const url = e.data && e.data.url;
  try {
    if (!allowed(url)) throw new Error("adresse refusée");
    const r = await fetch(url, { mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    if (Number(r.headers.get("Content-Length") || 0) > MAX_BYTES) throw new Error("modèle trop gros");
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error("modèle trop gros");
    const file = new CTM.File(new CTM.Stream(buf));
    const pos = file.body.vertices, idx = file.body.indices;
    const nor = file.body.normals || normalsOf(pos, idx);
    // Les tableaux du décodeur partagent souvent le même tampon.
    postMessage({ url, positions: pos, normals: nor, indices: idx }, [...new Set([pos.buffer, nor.buffer, idx.buffer])]);
  } catch (err) {
    postMessage({ url, error: String(err && err.message || err) });
  }
};
