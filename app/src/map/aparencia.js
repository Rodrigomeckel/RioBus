// Temas de mapa e escolhas de cor da pessoa (guardadas só no aparelho dela).
import { TEMAS } from "./estilo";

export const MAPAS = { escuro: "Noite", claro: "Claro", preto: "Preto", oceano: "Oceano", floresta: "Floresta", roxo: "Roxo", areia: "Areia", rosa: "Rosé" };
export const CORES = ["#0a84ff", "#30d158", "#ffd60a", "#ff8a24", "#ff453a", "#ff375f", "#bf5af2", "#40c8e0"];
export const PADRAO = { mapa: "escuro", fundo: null, agua: null, ruas: null, onibus: null, brt: null, linha: "#3d9bff", linhaBrt: "#ff8a24", espessura: 1, destaque: "#0a84ff" };

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const misturar = (a, b, p) => {
  const y = rgb(b);
  return `#${rgb(a).map((v, i) => Math.round(v + (y[i] - v) * p).toString(16).padStart(2, "0")).join("")}`;
};
export const eClaro = (h) => { const [r, g, b] = rgb(h); return r * 0.299 + g * 0.587 + b * 0.114 > 140; };

// Monta um tema completo a partir de três cores: fundo, água e ruas.
function derivar(fundo, agua, ruas, verde) {
  const claro = eClaro(fundo), tinta = claro ? "#1c1c1e" : "#ffffff";
  return {
    fundo, agua, terra: misturar(fundo, tinta, 0.02), verde: verde || misturar(fundo, "#3fae6a", claro ? 0.18 : 0.08),
    predio: misturar(fundo, tinta, 0.05), rua: misturar(fundo, ruas, 0.35), media: misturar(fundo, ruas, 0.6),
    principal: misturar(fundo, ruas, 0.8), expressa: ruas, borda: misturar(fundo, "#000000", claro ? 0.1 : 0.25),
    trilho: misturar(fundo, ruas, 0.45), texto: misturar(fundo, tinta, 0.62), textoFraco: misturar(fundo, tinta, 0.4), halo: fundo,
  };
}

const PRESETS = {
  escuro: TEMAS.escuro,
  claro: TEMAS.claro,
  preto: derivar("#000000", "#06101c", "#3a3f4a"),
  oceano: derivar("#0b2233", "#04101d", "#3f7391"),
  floresta: derivar("#112219", "#0a1a20", "#4a7358", "#183524"),
  roxo: derivar("#1b1430", "#0e0a1f", "#6b548f"),
  areia: derivar("#f3ead7", "#a9cfe0", "#ffffff", "#dce5bd"),
  rosa: derivar("#fbecef", "#bcd9ee", "#ffffff"),
};

export function temaDoMapa({ mapa, fundo, agua, ruas }) {
  const base = PRESETS[mapa] || PRESETS.escuro;
  return fundo || agua || ruas ? derivar(fundo || base.fundo, agua || base.agua, ruas || base.expressa) : base;
}

export function lerAparencia() {
  try {
    const salvo = JSON.parse(localStorage.getItem("riobus-aparencia"));
    if (salvo) return { ...PADRAO, ...salvo };
    return { ...PADRAO, mapa: localStorage.getItem("riobus-tema") === "claro" ? "claro" : "escuro" };
  } catch { return PADRAO; }
}
