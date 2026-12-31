// DRCTouch lancé par les tests navigateur (run.mjs et deck.mjs) avec le faux jeu.
// Port 0 : le système donne deux ports libres à chaque lancement. Un port fixe
// peut être pris, par exemple par l'antivirus qui essaie de son côté un exe
// tout juste construit.
import { spawn } from "node:child_process";

const SIGNALS = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };

// startServer lance exe sur le dossier data. Le serveur est arrêté par stop(),
// et de toute façon à la fin du script : erreur, Ctrl+C ou fenêtre fermée.
// run et host remplacent spawn et process dans les tests.
export function startServer(exe, data, env = {}, run = spawn, host = process) {
  const proc = run(exe, ["-fake", "-no-browser", "-no-tray", "-data", data, "-https", "127.0.0.1:0", "-setup", "127.0.0.1:0"],
    { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } });
  let out = "";
  proc.stdout.on("data", (d) => { out += d; });
  proc.stderr.on("data", (d) => { out += d; });
  proc.on("error", (e) => { out += `lancement impossible : ${e.message}\n`; });

  let stopped = false;
  const stop = () => { if (!stopped) { stopped = true; proc.kill(); } };
  host.once("exit", stop);
  for (const [sig, code] of Object.entries(SIGNALS)) host.once(sig, () => { stop(); host.exit(code); });

  return {
    stop,
    output: () => out,
    // Adresse d'administration, avec le port et la clé ; undefined avant le démarrage.
    admin: () => (out.match(/Administration : (http:\/\/\S+)\s/) || [])[1],
  };
}

// pairing demande un appairage au PC et renvoie l'adresse à ouvrir : le port
// HTTPS vient de la réponse, l'hôte devient localhost.
export async function pairing(admin, get = fetch) {
  const u = new URL(admin);
  const r = await get(`${u.origin}/admin/api/pairing`, {
    method: "POST", headers: { "X-Admin-Key": u.hash.replace("#k=", ""), "Content-Type": "application/json" }, body: "{}",
  });
  const pair = new URL((await r.json()).pair_url);
  return `https://localhost:${pair.port}/${pair.hash}`;
}

// Le faux vaisseau est un RSI : sans choix gardé, la page s'ouvre dans le thème DRCTouch, celui des captures de la doc.
export const baseTheme = (context) => context.addInitScript(() => { try { if (!localStorage.getItem("drctouch.theme")) localStorage.setItem("drctouch.theme", "drctouch"); } catch (e) { /* page vide */ } });
