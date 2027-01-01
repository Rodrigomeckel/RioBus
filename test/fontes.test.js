// Respostas SIMULADAS no formato das APIs de GPS; nada aqui é dado real.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { pathToFileURL } = require("url");
const GTFS = require("gtfs-realtime-bindings");

test("APIs completam a linha, sem duplicar ônibus, e uma fonte fora não derruba as outras", async () => {
  const n = await import(pathToFileURL(path.join(__dirname, "../supabase/functions/onibus/nucleo.mjs")).href);
  const gtfs = n.prepararGTFS({ rotas: { O0753AAA0A: ["753", "Santa Cruz - Coelho Neto"] }, destinos: [], viagens: {} });
  const agora = Date.now(), seg = Math.floor(agora / 1000);
  const iso = (ms) => new Date(ms).toISOString();
  const feed = (id, routeId) => GTFS.transit_realtime.FeedMessage.encode({
    header: { gtfsRealtimeVersion: "2.0", timestamp: seg },
    entity: [{ id: "1", vehicle: { vehicle: { id }, trip: { routeId }, timestamp: seg - 30, position: { latitude: -22.9, longitude: -43.6 } } }],
  }).finish();
  const ping = (id, ms, extra) => ({ id_veiculo: id, servico: "753", latitude: "-22,91", longitude: "-43,61", datetime: iso(ms), velocidade: 20, ...extra });

  let itsFora = false;
  const original = global.fetch;
  global.fetch = async (u) => {
    const url = new URL(u);
    if (url.host === "feed") return new Response(feed(url.pathname === "/brt" ? "E1" : "D33138", url.pathname === "/brt" ? "X" : "O0753AAA0A"));
    if (url.host === "its") {
      if (itsFora) return new Response("erro", { status: 503 });
      if (!url.searchParams.get("cursor")) return Response.json({ next_cursor: "p2", data: [ping("D33138", agora - 5000), ping("D2", agora - 60000), ping("D2", agora - 20000)] });
      return Response.json({ next_cursor: null, data: [ping("D3", agora - 3600000), ping("D4", agora, { servico: "" })] });
    }
    // Conecta: horário de Brasília marcado como "Z"
    return Response.json([ping("D5", agora - 10000 - 3 * 3600000)]);
  };
  const opcoes = {
    GTFS, gtfs, urls: { SPPO: "http://feed/sppo", BRT: "http://feed/brt" },
    apis: { its: { url: "http://its/v", de: "datetime_inicio", ate: "datetime_fim" }, conecta: { url: "http://conecta/v", de: "dataInicial", ate: "dataFinal" } },
  };
  try {
    let estado = await n.atualizar(n.estadoVazio(), opcoes);
    const por = () => new Map(estado.fontes.SPPO.vehicles.map((v) => [v.vehicle_id, v]));
    assert.deepStrictEqual([...por().keys()].sort(), ["D2", "D33138", "D5"]);
    assert.strictEqual(por().get("D33138").last_update, Math.floor((agora - 5000) / 1000), "fica a posição mais nova");
    assert.strictEqual(por().get("D2").route_id, "O0753AAA0A");
    assert.strictEqual(por().get("D2").last_update, Math.floor((agora - 20000) / 1000));
    assert.strictEqual(por().get("D5").last_update, Math.floor((agora - 10000) / 1000));
    assert.strictEqual(por().get("D2").speed_kmh, 20);
    assert.strictEqual(estado.fontes.BRT.vehicles.length, 1);
    assert.ok(!JSON.stringify(n.montarResposta(estado)).includes("amostra"), "diagnóstico não vai para o site");

    itsFora = true;
    estado = await n.atualizar(estado, opcoes);
    assert.strictEqual(estado.fontes.SPPO.ok, true);
    assert.strictEqual(estado.fontes.SPPO.diag.its.ok, false);
    assert.strictEqual(por().size, 3, "quem era recente continua no mapa");
  } finally {
    global.fetch = original;
  }
});
