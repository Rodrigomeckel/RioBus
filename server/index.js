const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { carregarGTFS } = require("./gtfs");
const { carregarRotas } = require("./rotas");
const { normalizar } = require("./feeds");
const { orientar, limpar } = require("./rumo");

const env = process.env;
const PORT = Number(env.PORT ?? 3001);
const INTERVALO = Number(env.POLL_MS || 5000);
const TIMEOUT = Number(env.TIMEOUT_MS || 12000);
const BASE = "https://dados.mobilidade.rio/gtfs/realtime";
const URLS = {
  SPPO: env.SPPO_URL || `${BASE}/onibus/vehicle-positions`,
  BRT: env.BRT_URL || `${BASE}/brt/vehicle-positions`,
};
const DIST = path.resolve(__dirname, "../riobus-app/dist");
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webp": "image/webp", ".woff2": "font/woff2" };

const CAMINHO_GTFS = env.GTFS_PATH || path.resolve(__dirname, "../gtfs.zip");
const gtfs = carregarGTFS(CAMINHO_GTFS);
const tracados = JSON.stringify(carregarRotas(CAMINHO_GTFS, gtfs)); // calculado uma vez
const estado = {};
const memoria = new Map(); // histórico curto para o rumo de cada veículo
let versao = Date.now(); // muda só quando chegam posições diferentes
for (const f in URLS) estado[f] = { vehicles: [], ok: false, lastSuccess: null, feedTime: null, error: null };

async function atualizar(fonte) {
  const s = estado[fonte];
  try {
    const r = await fetch(URLS[fonte], { signal: AbortSignal.timeout(TIMEOUT), headers: { "User-Agent": "RioBus/1.0" } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const dados = normalizar(Buffer.from(await r.arrayBuffer()), fonte, gtfs);
    if (!dados.vehicles.length) throw new Error("feed sem veículos válidos");
    dados.vehicles = orientar(memoria, dados.vehicles);
    limpar(memoria);
    if (JSON.stringify(dados.vehicles) !== JSON.stringify(s.vehicles)) versao = Math.max(versao + 1, Date.now());
    Object.assign(s, dados, { ok: true, lastSuccess: Date.now(), error: null });
  } catch (e) {
    // Mantém os últimos dados válidos.
    Object.assign(s, { ok: false, error: e.message });
    console.error(`[${fonte}] ${e.message}`);
  }
}

// Cada fonte tem seu ciclo: uma lenta não atrasa a outra, e não há sobreposição.
async function ciclo(fonte) {
  const inicio = Date.now();
  await atualizar(fonte);
  setTimeout(ciclo, Math.max(1000, INTERVALO - (Date.now() - inicio)), fonte);
}

function responder(req, res, status, corpo, tipo, extra = {}) {
  const h = { "Content-Type": tipo, "Access-Control-Allow-Origin": env.CORS_ORIGIN || "*", ...extra };
  if (/gzip/.test(req.headers["accept-encoding"] || "")) {
    corpo = zlib.gzipSync(corpo);
    h["Content-Encoding"] = "gzip";
  }
  res.writeHead(status, h);
  res.end(corpo);
}

const server = http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  if (url === "/api/vehicles" || url === "/api/health") {
    const sources = {};
    for (const [f, { vehicles, ...s }] of Object.entries(estado)) sources[f] = { ...s, count: vehicles.length };
    const corpo = { serverTime: Date.now(), versao, sources };
    const conhecida = new URLSearchParams(req.url.split("?")[1]).get("v");
    // Sem novidade, a resposta vai sem a lista (economiza internet).
    if (url === "/api/vehicles" && conhecida !== String(versao)) corpo.vehicles = Object.values(estado).flatMap((s) => s.vehicles);
    return responder(req, res, 200, JSON.stringify(corpo), "application/json", { "Cache-Control": "no-store" });
  }
  if (url === "/api/routes")
    return responder(req, res, 200, tracados, "application/json", { "Cache-Control": "max-age=3600" });
  // Em produção, o mesmo serviço pode entregar o frontend compilado.
  let arquivo = path.join(DIST, path.normalize(url === "/" ? "/index.html" : url));
  if (!arquivo.startsWith(DIST + path.sep) || !fs.existsSync(arquivo) || !fs.statSync(arquivo).isFile())
    return responder(req, res, 404, "Não encontrado", "text/plain; charset=utf-8");
  responder(req, res, 200, fs.readFileSync(arquivo), TIPOS[path.extname(arquivo)] || "application/octet-stream");
});

server.listen(PORT, () => {
  console.log(`RioBus API na porta ${server.address().port}`);
  Object.keys(URLS).forEach(ciclo);
});
