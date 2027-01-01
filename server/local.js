// Servidor só para testar no seu computador, sem Supabase. Usa a mesma lógica da Edge Function.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const GTFS = require("gtfs-realtime-bindings");

const env = process.env;
const DIST = path.resolve(__dirname, "../app/dist"); // site compilado (npm run build)
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webp": "image/webp", ".woff2": "font/woff2" };
const nucleoURL = pathToFileURL(path.resolve(__dirname, "../supabase/functions/onibus/nucleo.mjs"));

(async () => {
  const { atualizar, estadoVazio, montarResposta, prepararGTFS, URLS } = await import(nucleoURL);
  const gtfs = prepararGTFS(require("../supabase/functions/onibus/gtfs.json"));
  const urls = { SPPO: env.SPPO_URL || URLS.SPPO, BRT: env.BRT_URL || URLS.BRT };
  let estado = estadoVazio();

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://local");
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (url.pathname !== "/api/onibus") {
      const arquivo = path.join(DIST, path.normalize(url.pathname === "/" ? "/index.html" : url.pathname));
      if (!arquivo.startsWith(DIST + path.sep) || !fs.existsSync(arquivo) || !fs.statSync(arquivo).isFile())
        return res.writeHead(404).end("Não encontrado");
      res.writeHead(200, { "Content-Type": TIPOS[path.extname(arquivo)] || "application/octet-stream" });
      return res.end(fs.readFileSync(arquivo));
    }
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(montarResposta(estado, url.searchParams.get("v"))));
  });

  async function ciclo() {
    estado = await atualizar(estado, { GTFS, gtfs, urls, apis: env.SPPO_URL ? {} : undefined }); // com feed simulado, sem APIs reais
    setTimeout(ciclo, Number(env.POLL_MS || 10000));
  }
  server.listen(Number(env.PORT ?? 3001), () => {
    console.log(`RioBus API local na porta ${server.address().port}`);
    ciclo();
  });
})();
