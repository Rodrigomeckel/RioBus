const AdmZip = require("adm-zip");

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

// Para cada linha, o traçado mais usado em cada sentido.
function carregarRotas(caminho, { rotas }) {
  const zip = new AdmZip(caminho);
  const linhas = (nome) => zip.getEntries().find((e) => e.entryName.split("/").pop() === nome)
    .getData().toString("utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  const { parse } = require("csv-parse/sync");
  const uso = new Map();
  for (const t of parse(linhas("trips.txt").join("\n"), { columns: true })) {
    if (!t.shape_id) continue;
    const chave = `${t.route_id}|${t.direction_id}`;
    const u = uso.get(chave) || uso.set(chave, new Map()).get(chave);
    u.set(t.shape_id, (u.get(t.shape_id) || 0) + 1);
  }
  const escolhidos = [...uso].map(([chave, u]) => [chave.split("|")[0], [...u].sort((a, b) => b[1] - a[1])[0][0]]);
  const pontos = new Map(escolhidos.map(([, s]) => [s, []]));
  const [cab, ...resto] = linhas("shapes.txt");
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
  return saida;
}
module.exports = { carregarRotas };
