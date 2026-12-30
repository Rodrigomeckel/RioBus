
const https = require("https");
const GtfsRealtimeBindings = require("gtfs-realtime-bindings");
const AdmZip = require("adm-zip");

const fontes = [
  {
    nome: "Ônibus convencionais",
    url: "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions"
  },
  {
    nome: "BRT",
    url: "https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions"
  }
];

async function consultar(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(120000),
    headers: { "User-Agent": "RioBus-Diagnostic/1.0" }
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

async function testarFeed(fonte) {
  console.log(`\n========== ${fonte.nome} ==========`);

  try {
    const buffer = await consultar(fonte.url);

    const feed =
      GtfsRealtimeBindings.transit_realtime
        .FeedMessage.decode(buffer);

    const veiculos = feed.entity
      .filter(item => item.vehicle?.position);

    console.log("HTTP: 200");
    console.log("Entidades:", feed.entity.length);
    console.log("Veículos com posição:", veiculos.length);

    const agora = Math.floor(Date.now() / 1000);

    const recentes = veiculos.filter(item => {
      const timestamp = Number(item.vehicle.timestamp || 0);
      return timestamp > 0 && agora - timestamp <= 180;
    });

    console.log("Posições com até 3 minutos:", recentes.length);

    console.log("\nAmostra de veículos:");

    veiculos.slice(0, 5).forEach(item => {
      const v = item.vehicle;

      console.log({
        veiculo: v.vehicle?.id,
        linha: v.trip?.routeId,
        viagem: v.trip?.tripId,
        latitude: v.position.latitude,
        longitude: v.position.longitude,
        timestamp: v.timestamp
      });
    });

  } catch (error) {
    console.log("FALHA:", error.message);
  }
}

async function testarGTFS() {
  console.log("\n========== GTFS ESTÁTICO ==========");

  try {
    const buffer = await consultar(
      "https://dados.mobilidade.rio/gtfs/schedule"
    );

    const zip = new AdmZip(buffer);
    const arquivos = zip.getEntries();

    console.log("Download realizado.");
    console.log("Arquivos encontrados:", arquivos.length);

    for (const nome of [
      "routes.txt",
      "trips.txt",
      "stops.txt",
      "stop_times.txt",
      "shapes.txt",
      "calendar.txt",
      "calendar_dates.txt"
    ]) {
      const arquivo = zip.getEntry(nome);

      if (arquivo) {
        const conteudo = arquivo.getData().toString("utf8");
        const linhas = conteudo.trim().split(/\r?\n/);

        console.log(`${nome}: ${linhas.length - 1} registros`);
      } else {
        console.log(`${nome}: NÃO ENCONTRADO`);
      }
    }

  } catch (error) {
    console.log("FALHA NO GTFS:", error.message);
  }
}

async function iniciar() {
  console.log("DIAGNÓSTICO RIOBUS");
  console.log("Data:", new Date().toLocaleString("pt-BR"));

  for (const fonte of fontes) {
    await testarFeed(fonte);
  }

  await testarGTFS();

  console.log("\nDIAGNÓSTICO FINALIZADO");
}

iniciar();
