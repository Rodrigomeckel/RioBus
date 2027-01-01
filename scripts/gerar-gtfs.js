// Gera os dois arquivos derivados do gtfs.zip (rode sempre que a prefeitura publicar um novo):
//   supabase/functions/onibus/gtfs.json  -> linhas, viagens e destinos (usado pela função)
//   app/public/data/rotas.json           -> traçados das linhas (arquivo estático do site)
const fs = require("fs");
const path = require("path");
const AdmZip = require("adm-zip");
const { parse } = require("csv-parse/sync");

const raiz = path.resolve(__dirname, "..");
const caminho = process.argv[2] || path.join(raiz, "gtfs.zip");
const zip = new AdmZip(caminho);
const texto = (nome) => {
  const e = zip.getEntries().find((x) => x.entryName.split("/").pop() === nome);
  if (!e) throw new Error(`${nome} não encontrado no GTFS`);
  return e.getData().toString("utf8").replace(/^\uFEFF/, "");
};
const tabela = (nome) => parse(texto(nome), { columns: true, skip_empty_lines: true, relax_column_count: true });
const gravar = (destino, dados) => {
  const arq = path.join(raiz, destino);
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  fs.writeFileSync(arq, JSON.stringify(dados));
  console.log(destino, (fs.statSync(arq).size / 1024).toFixed(0), "KB");
};

// Douglas-Peucker: remove pontos que não mudam o desenho (~8 m).
function simplificar(p, tol = 0.00008) {
  if (p.length < 3) return p;
  const manter = new Uint8Array(p.length);
  manter[0] = manter[p.length - 1] = 1;
  const pilha = [[0, p.length - 1]];
  while (pilha.length) {
    const [a, b] = pilha.pop();
    const [ax, ay] = p[a], dx = p[b][0] - ax, dy = p[b][1] - ay, len = dx * dx + dy * dy;
    let max = 0, idx = 0;
    for (let i = a + 1; i < b; i++) {
      const t = len ? Math.max(0, Math.min(1, ((p[i][0] - ax) * dx + (p[i][1] - ay) * dy) / len)) : 0;
      const d = Math.hypot(p[i][0] - ax - t * dx, p[i][1] - ay - t * dy);
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol) { manter[idx] = 1; pilha.push([a, idx], [idx, b]); }
  }
  return p.filter((_, i) => manter[i]);
}

const rotas = new Map(tabela("routes.txt").map((r) => [r.route_id, r]));
const trips = tabela("trips.txt");

const destinos = [], indice = new Map(), viagens = {};
for (const t of trips) {
  const d = t.trip_headsign || "";
  if (!indice.has(d)) indice.set(d, destinos.push(d) - 1);
  viagens[t.trip_id] = [t.route_id, indice.get(d)];
}
gravar("supabase/functions/onibus/gtfs.json", {
  rotas: Object.fromEntries([...rotas].map(([id, r]) => [id, [r.route_short_name || null, r.route_long_name || null]])),
  destinos, viagens,
});

// Para cada linha, o traçado mais usado em cada sentido.
const uso = new Map();
for (const t of trips) {
  if (!t.shape_id) continue;
  const chave = `${t.route_id}|${t.direction_id}`;
  const u = uso.get(chave) || uso.set(chave, new Map()).get(chave);
  u.set(t.shape_id, (u.get(t.shape_id) || 0) + 1);
}
const escolhidos = [...uso].map(([chave, u]) => [chave.split("|")[0], [...u].sort((a, b) => b[1] - a[1])[0][0]]);
const pontos = new Map(escolhidos.map(([, s]) => [s, []]));
const [cab, ...resto] = texto("shapes.txt").split(/\r?\n/).filter(Boolean);
const c = cab.split(",");
const [iId, iSeq, iLat, iLon] = ["shape_id", "shape_pt_sequence", "shape_pt_lat", "shape_pt_lon"].map((n) => c.indexOf(n));
for (const l of resto) {
  const v = l.split(",");
  pontos.get(v[iId])?.push([+v[iLat], +v[iLon], +v[iSeq]]);
}
const saida = {};
for (const [routeId, shape] of escolhidos) {
  const p = pontos.get(shape).sort((a, b) => a[2] - b[2]).map(([a, b]) => [a, b]);
  if (p.length < 2) continue;
  const cor = rotas.get(routeId)?.route_color;
  saida[routeId] ||= { cor: cor ? `#${cor}` : "#0a84ff", tracados: [] };
  saida[routeId].tracados.push(simplificar(p));
}
gravar("app/public/data/rotas.json", saida);

// Pontos de parada de cada linha (os das viagens com o traçado escolhido em cada sentido).
const viagemDe = new Map(); // trip_id -> route_id
for (const [routeId, shape] of escolhidos) {
  const t = trips.find((x) => x.route_id === routeId && x.shape_id === shape);
  if (t) viagemDe.set(t.trip_id, routeId);
}
const paradas = new Map(tabela("stops.txt").map((s) => [s.stop_id, s]));
const linhasST = texto("stop_times.txt").split("\n"); // grande demais para o csv-parse
const cabST = linhasST[0].trim().split(",");
const [iViagem, iParada] = ["trip_id", "stop_id"].map((n) => cabST.indexOf(n));
const usadas = new Map(), lista = [], porRota = {};
for (let i = 1; i < linhasST.length; i++) {
  const v = linhasST[i].split(",", Math.max(iViagem, iParada) + 1);
  const routeId = viagemDe.get(v[iViagem]);
  if (!routeId) continue;
  const p = paradas.get(v[iParada]?.trim());
  if (!p) continue;
  if (!usadas.has(p.stop_id)) usadas.set(p.stop_id, lista.push([+(+p.stop_lat).toFixed(5), +(+p.stop_lon).toFixed(5), p.stop_name]) - 1);
  (porRota[routeId] ||= new Set()).add(usadas.get(p.stop_id));
}
gravar("app/public/data/pontos.json", {
  pontos: lista,
  rotas: Object.fromEntries(Object.entries(porRota).map(([id, s]) => [id, [...s]])),
});
