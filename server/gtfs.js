const AdmZip = require("adm-zip");
const { parse } = require("csv-parse/sync");

// Lido uma única vez, na inicialização.
function carregarGTFS(caminho) {
  const zip = new AdmZip(caminho);
  const ler = (nome) => {
    const e = zip.getEntries().find((x) => x.entryName.split("/").pop() === nome);
    if (!e) throw new Error(`${nome} não encontrado no GTFS`);
    return parse(e.getData(), { columns: true, bom: true, skip_empty_lines: true, relax_column_count: true });
  };
  const viagens = ler("trips.txt");
  return {
    destinos: new Map(viagens.map((t) => [t.trip_id, t.trip_headsign || null])),
    rotas: new Map(ler("routes.txt").map((r) => [r.route_id, r])),
    viagens: new Map(viagens.map((t) => [t.trip_id, t.route_id])),
  };
}
module.exports = { carregarGTFS };
