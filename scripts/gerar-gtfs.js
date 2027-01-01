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

// Pontos de parada de cada linha, em ordem, um grupo por traçado (mesma ordem de rotas.json).
// "t" = segundos desde o início da viagem (usado na previsão de chegada).
const linhasST = texto("stop_times.txt").split("\n"); // grande demais para o csv-parse
const cabST = linhasST[0].trim().split(",");
const [iViagem, iSeqP, iParada, iHora] = ["trip_id", "stop_sequence", "stop_id", "arrival_time"].map((n) => cabST.indexOf(n));
const ultimoCampo = Math.max(iViagem, iSeqP, iParada, iHora) + 1;
const segundos = (h) => { const [a, b, c] = String(h).split(":").map(Number); return Number.isFinite(c) ? a * 3600 + b * 60 + c : null; };
const grupos = escolhidos.filter(([, shape]) => pontos.get(shape).length >= 2);
const candidatas = new Map(); // trip_id -> paradas, só das viagens com os traçados escolhidos
const chaves = new Set(grupos.map(([r, s]) => `${r}|${s}`));
for (const t of trips) if (chaves.has(`${t.route_id}|${t.shape_id}`)) candidatas.set(t.trip_id, []);
for (let i = 1; i < linhasST.length; i++) {
  const v = linhasST[i].split(",", ultimoCampo);
  candidatas.get(v[iViagem])?.push([+v[iSeqP], v[iParada].trim(), segundos(v[iHora])]);
}
const paradas = new Map(tabela("stops.txt").map((s) => [s.stop_id, s]));
const usadas = new Map(), lista = [], porRota = {};
for (const [routeId, shape] of grupos) {
  // Das viagens com esse traçado, a de duração mediana (nem a da madrugada, nem a do pico).
  const viagens = trips.filter((t) => t.route_id === routeId && t.shape_id === shape)
    .map((t) => candidatas.get(t.trip_id).sort((a, b) => a[0] - b[0])).filter((p) => p.length > 1)
    .sort((a, b) => (a.at(-1)[2] - a[0][2]) - (b.at(-1)[2] - b[0][2]));
  const grupo = { p: [], t: [] };
  const viagem = viagens[viagens.length >> 1] || [];
  for (const [, stopId, hora] of viagem) {
    const parada = paradas.get(stopId);
    if (!parada) continue;
    if (!usadas.has(stopId)) usadas.set(stopId, lista.push([+(+parada.stop_lat).toFixed(5), +(+parada.stop_lon).toFixed(5), parada.stop_name]) - 1);
    grupo.p.push(usadas.get(stopId));
    grupo.t.push(hora == null || viagem[0][2] == null ? null : hora - viagem[0][2]);
  }
  (porRota[routeId] ||= []).push(grupo);
}
gravar("app/public/data/paradas.json", { pontos: lista, rotas: porRota });

// Horários de saída dos terminais, por sentido e tipo de dia (U = útil, S = sábado, D = domingo/feriado).
const frequencias = new Map();
for (const f of tabela("frequencies.txt")) {
  (frequencias.get(f.trip_id) || frequencias.set(f.trip_id, []).get(f.trip_id)).push([segundos(f.start_time), segundos(f.end_time), +f.headway_secs]);
}
const saidaDe = new Map(); // trip_id -> [sequência, horário, parada] da primeira parada
const iSaida = cabST.indexOf("departure_time");
for (let i = 1; i < linhasST.length; i++) {
  const v = linhasST[i].split(",", Math.max(iViagem, iSeqP, iParada, iSaida) + 1);
  const atual = saidaDe.get(v[iViagem]);
  if (v[iViagem] && (!atual || +v[iSeqP] < atual[0])) saidaDe.set(v[iViagem], [+v[iSeqP], segundos(v[iSaida]), v[iParada].trim()]);
}
const porSentido = new Map();
for (const t of trips) {
  const p = saidaDe.get(t.trip_id), dia = t.service_id[0];
  if (!p || p[1] == null || !"USD".includes(dia)) continue;
  const chave = `${t.route_id}|${t.direction_id}`;
  const s = porSentido.get(chave) || porSentido.set(chave, { terminais: new Map(), dias: {} }).get(chave);
  const terminal = (paradas.get(p[2])?.stop_name || "Terminal").replace(/^ponto final:\s*/i, "");
  s.terminais.set(terminal, (s.terminais.get(terminal) || 0) + 1);
  const horas = (s.dias[dia] ||= new Set());
  const janelas = frequencias.get(t.trip_id);
  const somar = (seg) => horas.add(Math.round(seg / 60) % 1440);
  if (janelas) for (const [a, b, h] of janelas) for (let x = a; x < b; x += h) somar(x);
  else somar(p[1]);
}
// Períodos em que há saídas; mais de 2 h sem nenhuma separa um período do outro.
function periodos(conjunto) {
  const h = [...conjunto].sort((a, b) => a - b);
  const inicios = h.map((x, i) => i).filter((i) => (h[i] - h[(i + h.length - 1) % h.length] + 1440) % 1440 > 120 || h.length === 1);
  if (!inicios.length) return [[0, 1440]]; // o dia todo
  return inicios.map((i, n) => [h[i], h[(inicios[(n + 1) % inicios.length] + h.length - 1) % h.length]]);
}
const linhasHorario = {};
for (const [chave, s] of porSentido) {
  const routeId = chave.split("|")[0], r = rotas.get(routeId);
  (linhasHorario[routeId] ||= { n: r.route_short_name, nome: r.route_long_name, s: [] }).s.push({
    de: [...s.terminais].sort((a, b) => b[1] - a[1])[0][0],
    d: Object.fromEntries(Object.entries(s.dias).map(([d, c]) => [d, periodos(c)])),
  });
}
// Datas em que vale a tabela de domingo.
const feriados = tabela("calendar_dates.txt").filter((x) => x.service_id.startsWith("D") && x.exception_type === "1").map((x) => x.date);
gravar("app/public/data/horarios.json", { feriados, linhas: linhasHorario });
