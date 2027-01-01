// Atlas gerados por tools/render-onibus.py (72 rumos, grade de 9 colunas).
export const MODELOS = {
  SPPO: { url: `${import.meta.env.BASE_URL}onibus/sppo.webp?v=2`, mascara: `${import.meta.env.BASE_URL}onibus/sppo-cor.webp?v=2`, cor: "#1f74e8", quadro: 224, metros: 13.4 },
  BRT: { url: `${import.meta.env.BASE_URL}onibus/brt.webp?v=2`, mascara: `${import.meta.env.BASE_URL}onibus/brt-cor.webp?v=2`, cor: "#f4730c", quadro: 320, metros: 20.4 },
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

// Aplica a cor só onde a máscara marca pintura; o sombreado do render é mantido.
function pintar(img, mascara, cor) {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const cx = c.getContext("2d", { willReadFrequently: true });
  cx.drawImage(mascara, 0, 0);
  const m = cx.getImageData(0, 0, c.width, c.height).data;
  cx.clearRect(0, 0, c.width, c.height);
  cx.drawImage(img, 0, 0);
  const dados = cx.getImageData(0, 0, c.width, c.height), p = dados.data;
  const rgb = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
  for (let i = 0; i < p.length; i += 4) {
    const f = m[i] / 255;
    if (f < 0.03 || !p[i + 3]) continue;
    const luz = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) / 188; // 188 = cinza da pintura ao sol
    for (let k = 0; k < 3; k++) {
      const nova = luz <= 1 ? rgb[k] * luz : rgb[k] + (255 - rgb[k]) * Math.min(1, (luz - 1) * 1.5);
      p[i + k] += (nova - p[i + k]) * f;
    }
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

// Carrega cada atlas e sua máscara. colorir() troca a cor (null = cor original).
export function carregarAtlas(aoCarregar) {
  const atlas = {}, imagens = {}, cores = {};
  const montar = (tipo) => {
    const { base, mascara } = imagens[tipo] || {};
    if (!base?.complete || !mascara?.complete || !base.naturalWidth || !mascara.naturalWidth) return;
    atlas[tipo] = reduzir(pintar(base, mascara, cores[tipo] || MODELOS[tipo].cor), MODELOS[tipo].quadro);
    aoCarregar();
  };
  for (const [tipo, m] of Object.entries(MODELOS)) {
    const base = new Image(), mascara = new Image();
    imagens[tipo] = { base, mascara };
    base.onload = mascara.onload = () => montar(tipo);
    base.src = m.url;
    mascara.src = m.mascara;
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
