// Os feeds daqui são SIMULADOS e existem só no teste; o app usa apenas os feeds oficiais.
const test = require("node:test");
const assert = require("node:assert");
const http = require("http");
const { spawn } = require("child_process");
const GTFS = require("gtfs-realtime-bindings");

const amostra = require("../riobus-data.json").vehicles; // coleta real já salva no projeto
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
  const app = spawn("node", ["server/index.js"], {
    env: { ...process.env, PORT: "0", POLL_MS: "1000", SPPO_URL: `${base}/SPPO`, BRT_URL: `${base}/BRT` },
  });
  try {
    const porta = await new Promise((r) => app.stdout.on("data", (d) => { const m = /porta (\d+)/.exec(d); if (m) r(m[1]); }));
    const ler = async () => (await fetch(`http://localhost:${porta}/api/vehicles`)).json();
    await espera(2500);
    const a = await ler();
    for (const f of ["SPPO", "BRT"]) assert.ok(a.sources[f].ok && a.sources[f].count > 0, f);
    assert.equal(new Set(a.vehicles.map((v) => v.key)).size, a.vehicles.length);
    assert.ok(a.vehicles.some((v) => v.route_number), "cruzamento com GTFS");
    console.log("contagens:", a.sources.SPPO.count, a.sources.BRT.count);

    const rotas = await (await fetch(`http://localhost:${porta}/api/routes`)).json();
    const comTracado = a.vehicles.filter((v) => rotas[v.route_id]).length;
    console.log("rotas:", Object.keys(rotas).length, "veículos com traçado:", comTracado, "de", a.vehicles.length);
    assert.ok(comTracado > 0);

    desloc = 0.001; modo.BRT = "erro"; await espera(2500);
    const b = await ler();
    assert.notEqual(b.vehicles[0].latitude, a.vehicles[0].latitude);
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
