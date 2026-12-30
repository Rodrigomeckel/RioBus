
const AdmZip = require("adm-zip");
const { parse } = require("csv-parse/sync");
const GTFS = require("gtfs-realtime-bindings");

const FONTES = [
  {
    nome: "CONVENCIONAL",
    url: "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions"
  },
  {
    nome: "BRT",
    url: "https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions"
  }
];

const URL_GTFS = "https://dados.mobilidade.rio/gtfs/schedule";

async function baixar(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(120000)
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

function lerCSV(zip, nome) {
  const entry = zip.getEntries().find(e =>
    e.entryName.split("/").pop() === nome
  );

  if (!entry) throw new Error(`${nome} não encontrado`);

  return parse(entry.getData(), {
    columns: true,
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true
  });
}

async function iniciar() {
  console.log("================================");
  console.log(" RIOBUS - CRUZAMENTO GTFS");
  console.log("================================");

  console.log("\nBaixando GTFS estático...");

  const arquivo = await baixar(URL_GTFS);
  const zip = new AdmZip(arquivo);

  const rotas = lerCSV(zip, "routes.txt");
  const viagens = lerCSV(zip, "trips.txt");

  const mapaRotas = new Map(
    rotas.map(r => [r.route_id, r])
  );

  const mapaViagens = new Map(
    viagens.map(v => [v.trip_id, v])
  );

  console.log("Rotas cadastradas:", rotas.length);
  console.log("Viagens cadastradas:", viagens.length);

  for (const fonte of FONTES) {
    console.log(`\n========== ${fonte.nome} ==========`);

    try {
      const buffer = await baixar(fonte.url);

      const feed =
        GTFS.transit_realtime.FeedMessage.decode(buffer);

      const veiculos = feed.entity
        .filter(e => e.vehicle?.position)
        .map(e => e.vehicle);

      const rotasEncontradas = new Set();
      const rotasNaoEncontradas = new Set();

      let viagensEncontradas = 0;
      let viagensNaoEncontradas = 0;

      for (const v of veiculos) {
        const routeId = v.trip?.routeId;
        const tripId = v.trip?.tripId;

        if (routeId && mapaRotas.has(routeId)) {
          rotasEncontradas.add(routeId);
        } else if (routeId) {
          rotasNaoEncontradas.add(routeId);
        }

        if (tripId && mapaViagens.has(tripId)) {
          viagensEncontradas++;
        } else {
          viagensNaoEncontradas++;
        }
      }

      console.log("Veículos:", veiculos.length);
      console.log("IDs de linhas encontrados:", rotasEncontradas.size);
      console.log("IDs de linhas sem correspondência:", rotasNaoEncontradas.size);
      console.log("Viagens encontradas:", viagensEncontradas);
      console.log("Viagens sem correspondência:", viagensNaoEncontradas);

      console.log("\nLINHAS IDENTIFICADAS:");

      for (const id of rotasEncontradas) {
        const r = mapaRotas.get(id);

        console.log({
          route_id: r.route_id,
          numero: r.route_short_name,
          nome: r.route_long_name,
          empresa: r.agency_id
        });
      }

      console.log("\nIDs SEM CORRESPONDÊNCIA:");

      console.log([...rotasNaoEncontradas].slice(0, 20));

    } catch (error) {
      console.log("ERRO:", error.message);
    }
  }

  console.log("\nCRUZAMENTO FINALIZADO");
}

iniciar().catch(console.error);
