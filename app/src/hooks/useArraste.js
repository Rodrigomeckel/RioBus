import { useEffect, useRef, useState } from "react";

// Arraste vertical com o dedo (ou mouse) em qualquer parte do elemento.
// aceita(dy, alvo): decide se o gesto arrasta a folha (true) ou segue como rolagem/toque normal.
export function useArraste(ref, opcoes) {
  const atual = useRef(opcoes);
  useEffect(() => { atual.current = opcoes; });

  const [el, setEl] = useState(null);
  useEffect(() => { if (ref.current !== el) setEl(ref.current); });

  useEffect(() => {
    if (!el) return;
    let g = null, arrastou = 0;

    const comecar = (x, y, alvo) => {
      g = atual.current.ativo && !alvo.closest("input[type=color]")
        ? { x, y, alvo, dono: null, altura: el.offsetHeight, y1: y, t1: performance.now(), v: 0 }
        : null;
    };
    const mover = (x, y) => {
      if (!g || g.dono === false) return false;
      const dx = x - g.x, dy = y - g.y;
      if (g.dono === null) {
        if (!dx && !dy) return false;
        g.dono = Math.abs(dy) >= Math.abs(dx) && atual.current.aceita(dy, g.alvo);
        if (!g.dono) return false;
      }
      const t = performance.now();
      if (t > g.t1) { g.v = (y - g.y1) / (t - g.t1); g.y1 = y; g.t1 = t; } // px/ms, positivo = para baixo
      if (Math.abs(dy) > 4) { g.moveu = true; atual.current.aoMover(dy, g.altura); }
      return true;
    };
    const soltar = () => {
      if (g?.moveu) {
        arrastou = performance.now();
        const parado = performance.now() - g.t1 > 120;
        atual.current.aoSoltar(g.y1 - g.y, parado ? 0 : g.v, g.altura);
      }
      g = null;
    };

    const toqueIni = (e) => { if (e.touches.length === 1) comecar(e.touches[0].clientX, e.touches[0].clientY, e.target); };
    const toqueMov = (e) => { if (mover(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault(); };
    const mouseMov = (e) => mover(e.clientX, e.clientY);
    const mouseFim = () => { soltar(); window.removeEventListener("mousemove", mouseMov); window.removeEventListener("mouseup", mouseFim); };
    const mouseIni = (e) => {
      if (e.button !== 0 || e.target.closest("input")) return;
      comecar(e.clientX, e.clientY, e.target);
      window.addEventListener("mousemove", mouseMov);
      window.addEventListener("mouseup", mouseFim);
    };
    // Quem arrastou não queria tocar no botão que estava embaixo do dedo.
    const clique = (e) => { if (performance.now() - arrastou < 350) { e.stopPropagation(); e.preventDefault(); } };

    el.addEventListener("touchstart", toqueIni, { passive: true });
    el.addEventListener("touchmove", toqueMov, { passive: false });
    el.addEventListener("touchend", soltar);
    el.addEventListener("touchcancel", soltar);
    el.addEventListener("mousedown", mouseIni);
    el.addEventListener("click", clique, true);
    return () => {
      el.removeEventListener("touchstart", toqueIni);
      el.removeEventListener("touchmove", toqueMov);
      el.removeEventListener("touchend", soltar);
      el.removeEventListener("touchcancel", soltar);
      el.removeEventListener("mousedown", mouseIni);
      el.removeEventListener("click", clique, true);
      window.removeEventListener("mousemove", mouseMov);
      window.removeEventListener("mouseup", mouseFim);
    };
  }, [el]);
}

// Folha que se fecha puxando para baixo.
export function usePuxarParaFechar(ref, ativo, fechar) {
  const rolagemNoTopo = (alvo) => {
    for (let n = alvo; n && n !== ref.current?.parentElement; n = n.parentElement) if (n.scrollTop > 0) return false;
    return true;
  };
  const mover = (y) => {
    const s = ref.current.style;
    s.transition = y == null ? "" : "none";
    s.transform = y == null ? "" : `translateY(${y}px)`;
  };
  useArraste(ref, {
    ativo,
    aceita: (dy, alvo) => dy > 0 && rolagemNoTopo(alvo),
    aoMover: (dy) => mover(Math.max(0, dy)),
    aoSoltar: (dy, v) => { mover(null); if (dy > 110 || v > 0.5) fechar(); },
  });
}
