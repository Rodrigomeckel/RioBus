
const fs = require("fs");
const path = require("path");
const AdmZip = require("adm-zip");
const { parse } = require("csv-parse/sync");
const GTFS = require("gtfs-realtime-bindings");

const FONTES = [
  {
    nome: "SPPO",
    descricao: "Ônibus convencionais",
    url: "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions"
  },
  {
    nome: "BRT",
    descricao: "BRT",
    url: "https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions"
  }
];

const URL_GTFS =
  "https://dados.mobilidade.rio/gtfs/schedule";

async function baixar(url) {
  const resposta = await fetch(url, {
    signal: AbortSignal.timeout(120000),
    headers: {
      "User-Agent": "RioBus/1.0"
    }
  });

  if (!resposta.ok) {
    throw new Error(`Erro HTTP ${resposta.status}`);
  }

  return Buffer.from(await resposta.arrayBuffer());
}

function lerCSV(zip, nome) {
  const arquivo = zip.getEntries().find(entry =>
    entry.entryName.split("/").pop() === nome
  );

  if (!arquivo) {
    throw new Error(`Arquivo ${nome} não encontrado no GTFS`);
  }

  return parse(arquivo.getData(), {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true
  });
}

function converterTimestamp(valor) {
  if (!valor) return null;

  if (typeof valor.toNumber === "function") {
    return valor.toNumber();
  }

  return Number(valor);
}

async function buscarVeiculos(fonte, rotas, viagens) {
  console.log(`\nConsultando ${fonte.descricao}...`);

  const buffer = await baixar(fonte.url);

  const feed =
    GTFS.transit_realtime.FeedMessage.decode(buffer);

  const resultado = [];

  for (const entidade of feed.entity) {
    const v = entidade.vehicle;

    if (!v || !v.position) continue;

    const latitude = Number(v.position.latitude);
    const longitude = Number(v.position.longitude);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      continue;
    }

    const tripId = v.trip?.tripId || null;

    let routeId = v.trip?.routeId || null;

    // Tenta identificar a linha diretamente pelo GPS.
    let rota = routeId ? rotas.get(routeId) : null;

    // Se necessário, tenta descobrir a linha pela viagem.
    if (!rota && tripId) {
      const viagem = viagens.get(tripId);

      if (viagem) {
        routeId = viagem.route_id;
        rota = rotas.get(routeId);
      }
    }

    const timestamp = converterTimestamp(v.timestamp);

    resultado.push({
      vehicle_id: v.vehicle?.id || entidade.id || null,

      route_id: rota?.route_id || routeId || null,

      route_number: rota?.route_short_name || null,

      route_name: rota?.route_long_name || null,

      agency_id: rota?.agency_id || null,

      trip_id: tripId,

      latitude,
      longitude,

      source: fonte.nome,

      last_update: timestamp,

      position_age_seconds: timestamp
        ? Math.max(0, Math.floor(Date.now() / 1000) - timestamp)
        : null,

      matched_route: Boolean(rota)
    });
  }

  console.log(`Veículos encontrados: ${resultado.length}`);

  console.log(
    `Linhas identificadas: ${
      resultado.filter(v => v.matched_route).length
    }`
  );

  return resultado;
}

async function iniciar() {
  console.log("==================================");
  console.log("       RIOBUS - MOTOR DE DADOS");
  console.log("==================================");

  try {
    console.log("\nBaixando GTFS oficial...");

    const arquivoGTFS = fs.readFileSync(
  path.join(__dirname, "gtfs.zip")
);
    const zip = new AdmZip(arquivoGTFS);

    const rotasCSV = lerCSV(zip, "routes.txt");
    const viagensCSV = lerCSV(zip, "trips.txt");

    const rotas = new Map(
      rotasCSV.map(r => [r.route_id, r])
    );

    const viagens = new Map(
      viagensCSV.map(v => [v.trip_id, v])
    );

    console.log(`Rotas carregadas: ${rotas.size}`);
    console.log(`Viagens carregadas: ${viagens.size}`);

    let todosVeiculos = [];

    for (const fonte of FONTES) {
      try {
        const veiculos = await buscarVeiculos(
          fonte,
          rotas,
          viagens
        );

        todosVeiculos = todosVeiculos.concat(veiculos);

      } catch (erro) {
        console.error(
          `Falha na fonte ${fonte.nome}:`,
          erro.message
        );
      }
    }

    const resultado = {
      system: "RioBus",

      generated_at: new Date().toISOString(),

      total_vehicles: todosVeiculos.length,

      matched_vehicles: todosVeiculos.filter(
        v => v.matched_route
      ).length,

      unmatched_vehicles: todosVeiculos.filter(
        v => !v.matched_route
      ).length,

      sources: {
        SPPO: todosVeiculos.filter(
          v => v.source === "SPPO"
        ).length,

        BRT: todosVeiculos.filter(
          v => v.source === "BRT"
        ).length
      },

      vehicles: todosVeiculos
    };

    const destino = path.join(
      __dirname,
      "riobus-data.json"
    );

    fs.writeFileSync(
      destino,
      JSON.stringify(resultado, null, 2),
      "utf8"
    );

    console.log("\n==================================");
    console.log("       RESULTADO DO RIOBUS");
    console.log("==================================");

    console.log("Total de veículos:", resultado.total_vehicles);
    console.log("Linhas identificadas:", resultado.matched_vehicles);
    console.log("Sem correspondência:", resultado.unmatched_vehicles);
    console.log("Ônibus convencionais:", resultado.sources.SPPO);
    console.log("BRT:", resultado.sources.BRT);

    console.log("\nArquivo gerado com sucesso:");
    console.log(destino);

  } catch (erro) {
    console.error("\nERRO NO MOTOR DE DADOS:");
    console.error(erro);
  }
}

iniciar();
