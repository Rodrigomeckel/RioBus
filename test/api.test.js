// Os feeds daqui são SIMULADOS e existem só no teste; o app usa apenas os feeds oficiais.
const test = require("node:test");
const assert = require("node:assert");
const http = require("http");
const { spawn } = require("child_process");
const GTFS = require("gtfs-realtime-bindings");

const amostra = require("./amostra.json").vehicles; // coleta real salva no projeto
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

test("atualização, falha, recuperação e duplicatas", async () => {
  const modo = { SPPO: "ok", BRT: "ok" };
  let desloc = 0;
  const mock = http.createServer((q, r) => {
    const f = q.url.slice(1);
    if (modo[f] === "erro") return r.writeHead(503).end();
    if (modo[f] === "lixo") return r.end("<html>erro</html>");
    const agora = Math.floor(Date.now() / 1000);
    const entity = amostra.filter((v) => v.source === f).map((v, i) => ({
      id: String(i),
      vehicle: {
        vehicle: { id: v.vehicle_id }, trip: { routeId: v.route_id, tripId: v.trip_id }, timestamp: agora,
        position: { latitude: v.latitude + desloc, longitude: v.longitude },
      },
    }));
    entity.push({ ...entity[0], id: "duplicado" });
    r.end(GTFS.transit_realtime.FeedMessage.encode({ header: { gtfsRealtimeVersion: "2.0", timestamp: agora }, entity }).finish());
  });
  await new Promise((r) => mock.listen(0, r));
  const base = `http://localhost:${mock.address().port}`;
  const app = spawn("node", ["server/local.js"], {
    env: { ...process.env, PORT: "0", POLL_MS: "1000", SPPO_URL: `${base}/SPPO`, BRT_URL: `${base}/BRT` },
  });
  try {
    const porta = await new Promise((r) => app.stdout.on("data", (d) => { const m = /porta (\d+)/.exec(d); if (m) r(m[1]); }));
    const ler = async (v = "") => (await fetch(`http://localhost:${porta}/api/onibus?v=${v}`)).json();
    await espera(2500);
    const a = await ler();
    for (const f of ["SPPO", "BRT"]) assert.ok(a.sources[f].ok && a.sources[f].count > 0, f);
    assert.equal(new Set(a.vehicles.map((v) => `${v[1]}:${v[0]}`)).size, a.vehicles.length);
    assert.ok(a.vehicles.some((v) => a.linhas[v[2]]), "cruzamento com GTFS");
    assert.ok(a.destinos.length > 0);
    assert.equal((await ler(a.versao)).vehicles, undefined, "sem novidade, sem lista");

    desloc = 0.00025; modo.BRT = "erro"; await espera(2500);
    const b = await ler();
    assert.notEqual(b.vehicles[0][4], a.vehicles[0][4]);
    assert.equal(b.vehicles[0][7], 0, "sentido norte calculado");
    assert.equal(b.sources.BRT.ok, false);
    assert.equal(b.sources.BRT.count, a.sources.BRT.count);

    modo.BRT = "ok"; modo.SPPO = "lixo"; await espera(2500);
    const c = await ler();
    assert.ok(c.sources.BRT.ok && !c.sources.SPPO.ok);
    assert.equal(c.sources.SPPO.count, a.sources.SPPO.count);

    modo.SPPO = "ok"; await espera(2500);
    assert.ok((await ler()).sources.SPPO.ok);
  } finally {
    app.kill(); mock.close();
  }
});
