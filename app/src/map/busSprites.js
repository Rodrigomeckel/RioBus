// Atlas gerados por tools/render-onibus.py (72 rumos, grade de 9 colunas).
export const MODELOS = {
  SPPO: { url: `${import.meta.env.BASE_URL}onibus/sppo.webp`, quadro: 192, metros: 13.4 },
  BRT: { url: `${import.meta.env.BASE_URL}onibus/brt.webp`, quadro: 272, metros: 20.4 },
};
export const QUADROS = 72;
export const COLUNAS = 9;
export const ELEVACAO = (49 * Math.PI) / 180;
export const ALTURA_CENTRO = 1.55; // m: altura do ponto que fica no meio do quadro

export const tipoDe = (v) => (v.source === "BRT" ? "BRT" : "SPPO");

// Comprimento aparente do ônibus comum, em px de tela, conforme o zoom.
const ESCALA = [[10, 20], [11, 24], [12, 30], [13, 36], [14, 43], [15, 50], [16, 56], [18, 66]];
export function comprimento(zoom) {
  if (zoom <= ESCALA[0][0]) return ESCALA[0][1];
  for (let i = 1; i < ESCALA.length; i++) {
    const [z1, p1] = ESCALA[i];
    if (zoom <= z1) {
      const [z0, p0] = ESCALA[i - 1];
      return p0 + ((p1 - p0) * (zoom - z0)) / (z1 - z0);
    }
  }
  return ESCALA.at(-1)[1];
}

// Pinta só a lataria (pixels claros e opacos); vidros, rodas e sombra ficam como estão.
function pintar(img, cor) {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const cx = c.getContext("2d", { willReadFrequently: true });
  cx.drawImage(img, 0, 0);
  const dados = cx.getImageData(0, 0, c.width, c.height), p = dados.data;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] < 200) continue;
    const luz = p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114;
    const f = Math.min(1, Math.max(0, (luz - 95) / 55));
    if (!f) continue;
    const k = luz / 205;
    p[i] += (Math.min(255, r * k) - p[i]) * f;
    p[i + 1] += (Math.min(255, g * k) - p[i + 1]) * f;
    p[i + 2] += (Math.min(255, b * k) - p[i + 2]) * f;
  }
  cx.putImageData(dados, 0, 0);
  return c;
}

// Versões reduzidas (evita serrilhado com o mapa afastado).
function reduzir(img, quadro) {
  const niveis = [{ img, quadro }];
  for (let q = quadro / 2; q >= 32; q /= 2) {
    const c = document.createElement("canvas");
    c.width = q * COLUNAS;
    c.height = q * (QUADROS / COLUNAS);
    const cx = c.getContext("2d");
    cx.imageSmoothingQuality = "high";
    cx.drawImage(niveis.at(-1).img, 0, 0, c.width, c.height);
    niveis.push({ img: c, quadro: q });
  }
  return niveis;
}

// Carrega cada atlas. colorir() troca a cor (null = original).
export function carregarAtlas(aoCarregar) {
  const atlas = {}, originais = {}, cores = {};
  const montar = (tipo) => {
    const img = originais[tipo];
    if (!img) return;
    atlas[tipo] = reduzir(cores[tipo] ? pintar(img, cores[tipo]) : img, MODELOS[tipo].quadro);
    aoCarregar();
  };
  for (const [tipo, m] of Object.entries(MODELOS)) {
    const img = new Image();
    img.onload = () => { originais[tipo] = img; montar(tipo); };
    img.src = m.url;
  }
  const colorir = (novas) => {
    for (const tipo in MODELOS) if ((cores[tipo] || null) !== (novas[tipo] || null)) { cores[tipo] = novas[tipo]; montar(tipo); }
  };
  return { atlas, colorir };
}

// Ângulo na tela de um rumo geográfico visto pela câmera inclinada dos sprites.
const naTela = (rumo) => {
  const t = (rumo * Math.PI) / 180;
  const theta = Math.atan2(Math.sin(t) * Math.sin(ELEVACAO), Math.cos(t));
  return Math.atan2(Math.sin(theta), Math.cos(theta) * Math.sin(ELEVACAO));
};

// Desenha o ônibus com o centro do chassi em (x, y), girando em torno dele.
export function desenharOnibus(ctx, atlas, tipo, rumo, x, y, comp, dpr) {
  const niveis = atlas[tipo];
  if (!niveis) return false;
  const m = MODELOS[tipo];
  const pxPorMetro = comp / 11.2;
  const lado = m.metros * pxPorMetro;
  const passo = 360 / QUADROS;
  const i = ((Math.round(rumo / passo) % QUADROS) + QUADROS) % QUADROS;
  let nivel = niveis[0];
  for (const n of niveis) if (n.quadro >= lado * dpr) nivel = n;
  const q = nivel.quadro;
  const dy = ALTURA_CENTRO * Math.cos(ELEVACAO) * pxPorMetro;
  // Pequeno giro extra entre um quadro e outro: rotação contínua.
  const resto = naTela(rumo) - naTela(i * passo);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(Math.sin(resto), Math.cos(resto)));
  ctx.drawImage(nivel.img, (i % COLUNAS) * q, Math.floor(i / COLUNAS) * q, q, q, -lado / 2, -lado / 2 - dy, lado, lado);
  ctx.restore();
  return true;
}
