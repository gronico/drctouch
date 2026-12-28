// Lancement de DRCTouch par les tests navigateur, sans exe ni navigateur :
// node --test tests/aide/
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { pairing, startServer } from "./serveur.mjs";

function start() {
  const proc = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kills: 0 });
  proc.kill = () => { proc.kills++; };
  const host = Object.assign(new EventEmitter(), { codes: [] });
  host.exit = (c) => { host.codes.push(c); host.emit("exit"); };
  let call;
  const srv = startServer("drctouch", "dossier", { X_TEST: "1" }, (exe, args, opts) => { call = { exe, args, opts }; return proc; }, host);
  return { proc, host, srv, call };
}

test("ports choisis par le système, jamais fixes", () => {
  const { call } = start();
  assert.equal(call.exe, "drctouch");
  assert.equal(call.args[call.args.indexOf("-https") + 1], "127.0.0.1:0");
  assert.equal(call.args[call.args.indexOf("-setup") + 1], "127.0.0.1:0");
  assert.equal(call.args[call.args.indexOf("-data") + 1], "dossier");
  assert.equal(call.opts.env.X_TEST, "1");
  for (const f of ["run.mjs", "deck.mjs"]) {
    const src = readFileSync(new URL(`../e2e/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /(localhost|127\.0\.0\.1):\d/, `${f} : port fixe`);
  }
});

test("adresse d'administration lue une fois la ligne entière", () => {
  const { proc, srv } = start();
  assert.equal(srv.admin(), undefined);
  proc.stdout.emit("data", "DRCTouch est lancé. Administration : http://localhost:50");
  assert.equal(srv.admin(), undefined);
  proc.stdout.emit("data", "123/admin#k=abc\n");
  assert.equal(srv.admin(), "http://localhost:50123/admin#k=abc");
});

test("appairage : port d'administration, clé et port HTTPS suivis", async () => {
  let asked;
  const url = await pairing("http://localhost:50123/admin#k=abc", async (u, o) => {
    asked = { u, key: o.headers["X-Admin-Key"] };
    return { json: async () => ({ pair_url: "https://192.168.1.20:50456/#pair=secret" }) };
  });
  assert.deepEqual(asked, { u: "http://localhost:50123/admin/api/pairing", key: "abc" });
  assert.equal(url, "https://localhost:50456/#pair=secret");
});

test("serveur arrêté une seule fois, à la fin, sur erreur ou sur Ctrl+C", () => {
  const end = start();
  end.srv.stop();
  end.host.emit("exit");
  assert.equal(end.proc.kills, 1);

  const crash = start();
  crash.host.emit("exit");
  assert.equal(crash.proc.kills, 1);

  for (const [sig, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) {
    const s = start();
    s.host.emit(sig);
    assert.equal(s.proc.kills, 1, sig);
    assert.deepEqual(s.host.codes, [code], sig);
  }
});

test("exe introuvable : dit dans le journal, sans exception", () => {
  const { proc, srv } = start();
  proc.emit("error", new Error("ENOENT"));
  assert.match(srv.output(), /lancement impossible : ENOENT/);
});
