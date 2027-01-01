import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import { carregarAtlas, comprimento, desenharOnibus, tipoDe } from "../map/busSprites";

const DURACAO = 2600;
const FOLGA = 0.25; // área extra desenhada em volta da tela: arrastar não redesenha
const suave = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
const giro = (de, para, p) => (de + (((para - de + 540) % 360) - 180) * p + 360) % 360;

// Um único canvas desenha todos os veículos (milhares sem criar elementos no DOM).
function criarCamada(map, aoSelecionar) {
  const pane = map.getPane("onibus") || map.createPane("onibus");
  pane.style.zIndex = 450;
  pane.style.pointerEvents = "none";
  const canvas = L.DomUtil.create("canvas", "camada-onibus leaflet-zoom-animated", pane);
  const ctx = canvas.getContext("2d");
  const itens = new Map();
  let desenhados = [], selecionado = null, frame = 0, ancora, zoomDesenho, declutter = true, ultimoQuadro = 0;
  const { atlas, colorir } = carregarAtlas(() => agendar());
  let cores = { destaque: "#0a84ff" };

  function agendar() { if (!frame) frame = requestAnimationFrame(desenhar); }

  // Durante as transições, 30 quadros por segundo bastam.
  function animar(agora) {
    if (agora - ultimoQuadro < 32) frame = requestAnimationFrame(animar);
    else desenhar(agora);
  }

  function desenhar(agora = performance.now()) {
    cancelAnimationFrame(frame);
    frame = 0;
    ultimoQuadro = agora;
    const tam = map.getSize(), dpr = Math.min(window.devicePixelRatio || 1, 3);
    const folga = tam.multiplyBy(FOLGA).round();
    const total = tam.add(folga.multiplyBy(2));
    if (canvas.width !== Math.round(total.x * dpr) || canvas.height !== Math.round(total.y * dpr)) {
      canvas.width = Math.round(total.x * dpr);
      canvas.height = Math.round(total.y * dpr);
      canvas.style.width = `${total.x}px`;
      canvas.style.height = `${total.y}px`;
    }
    const canto = L.point(-folga.x, -folga.y);
    ancora = map.containerPointToLatLng(canto);
    zoomDesenho = map.getZoom();
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint(canto));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, total.x, total.y);
    ctx.setTransform(dpr, 0, 0, dpr, folga.x * dpr, folga.y * dpr); // coordenadas da tela
    ctx.imageSmoothingQuality = "high";

    const comp = comprimento(zoomDesenho) * (tam.x <= 700 ? 0.92 : 1);
    const margem = comp * 1.6;
    let animando = false;
    const visiveis = [];
    for (const item of itens.values()) {
      if (item.de) {
        const p = Math.min(1, (agora - item.inicio) / DURACAO);
        const e = suave(p);
        item.lat = item.de[0] + (item.v.latitude - item.de[0]) * e;
        item.lng = item.de[1] + (item.v.longitude - item.de[1]) * e;
        if (p >= 1) item.de = null; else animando = true;
      }
      if (item.rumoDe != null) {
        // A rotação termina um pouco antes do deslocamento, como numa curva.
        const p = Math.min(1, (agora - item.inicioGiro) / (DURACAO * 0.6));
        item.rumo = giro(item.rumoDe, item.v.heading, suave(p));
        if (p >= 1) item.rumoDe = null; else animando = true;
      }
      const pt = map.latLngToContainerPoint([item.lat, item.lng]);
      if (pt.x < -folga.x - margem || pt.y < -folga.y - margem || pt.x > tam.x + folga.x + margem || pt.y > tam.y + folga.y + margem) continue;
      item.x = pt.x;
      item.y = pt.y;
      visiveis.push(item);
    }

    // Com o mapa afastado, um modelo por célula; os demais viram pontos discretos.
    const cheios = [], pontos = [];
    if (declutter && zoomDesenho < 17) {
      const celula = comp * (zoomDesenho < 12.5 ? 1.65 : zoomDesenho < 13.5 ? 1.1 : zoomDesenho < 14.5 ? 0.7 : 0.45), ocupadas = new Set();
      const peso = (i) => (i.v.key === selecionado ? 3 : 0) + (i.v.moving ? 1 : 0) + (i.v.heading != null ? 1 : 0);
      for (const item of visiveis.sort((a, b) => peso(b) - peso(a) || (a.v.key < b.v.key ? -1 : 1))) {
        const g = map.project([item.lat, item.lng], zoomDesenho); // grade presa ao mapa, não pisca ao arrastar
        const chave = `${Math.floor(g.x / celula)}:${Math.floor(g.y / celula)}`;
        if (ocupadas.has(chave) && item.v.key !== selecionado) pontos.push(item);
        else { ocupadas.add(chave); cheios.push(item); }
      }
    } else cheios.push(...visiveis);

    for (const item of pontos) {
      ctx.beginPath();
      ctx.arc(item.x, item.y, 1.9, 0, Math.PI * 2);
      ctx.fillStyle = tipoDe(item.v) === "BRT" ? cores.BRT || "#ff9a3d" : cores.SPPO || "#c9d3e3";
      ctx.globalAlpha = 0.5;
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    cheios.sort((a, b) => (a.v.key === selecionado) - (b.v.key === selecionado) || a.y - b.y);
    for (const item of cheios) {
      const tipo = tipoDe(item.v);
      if (item.v.key === selecionado) {
        const r = comp * (tipo === "BRT" ? 0.86 : 0.64);
        ctx.beginPath();
        ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
        ctx.fillStyle = `${cores.destaque}33`;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = cores.destaque;
        ctx.stroke();
      }
      // Sem rumo conhecido: posição padrão, levemente apagado.
      ctx.globalAlpha = item.v.heading == null ? 0.72 : 1;
      desenharOnibus(ctx, atlas, tipo, item.rumo ?? 90, item.x, item.y, comp, dpr);
      ctx.globalAlpha = 1;
    }
    desenhados = [...pontos, ...cheios];
    if (animando && !frame) frame = requestAnimationFrame(animar);
  }

  function acharEm(ponto) {
    const raio = Math.max(22, comprimento(map.getZoom()) * 0.55);
    let melhor = null, menor = raio;
    for (const item of desenhados) {
      const p = map.latLngToContainerPoint([item.lat, item.lng]);
      const d = Math.hypot(p.x - ponto.x, p.y - ponto.y);
      if (d <= menor) { menor = d; melhor = item; } // o último desenhado (de cima) vence empates
    }
    return melhor;
  }

  const redesenhar = () => desenhar();
  const arrastando = () => {
    const sobra = map.getSize().multiplyBy(FOLGA * 0.8);
    const c = map.latLngToContainerPoint(ancora || map.getCenter()).add(map.getSize().multiplyBy(FOLGA));
    if (Math.abs(c.x) > sobra.x || Math.abs(c.y) > sobra.y) desenhar();
  };
  const animarZoom = (e) => {
    if (!ancora) return;
    L.DomUtil.setTransform(canvas, map._latLngToNewLayerPoint(ancora, e.zoom, e.center), map.getZoomScale(e.zoom, zoomDesenho));
  };
  const clicar = (e) => aoSelecionar(acharEm(e.containerPoint)?.v.key ?? null);
  const passar = (e) => { map.getContainer().style.cursor = acharEm(e.containerPoint) ? "pointer" : ""; };
  map.on("move", arrastando).on("zoom viewreset resize zoomend moveend", redesenhar).on("zoomanim", animarZoom)
    .on("click", clicar).on("mousemove", passar);

  return {
    atualizar(veiculos, agrupar) {
      declutter = agrupar;
      const agora = performance.now(), vistos = new Set();
      const area = map.getBounds().pad(0.2);
      for (const v of veiculos) {
        vistos.add(v.key);
        const item = itens.get(v.key);
        if (!item) {
          itens.set(v.key, { v, lat: v.latitude, lng: v.longitude, rumo: v.heading });
          continue;
        }
        const antes = item.v;
        item.v = v;
        const perto = map.getZoom() >= 12 && area.contains([item.lat, item.lng]) &&
          map.distance([item.lat, item.lng], [v.latitude, v.longitude]) < 1000;
        if (antes.latitude !== v.latitude || antes.longitude !== v.longitude) {
          if (perto) { item.de = [item.lat, item.lng]; item.inicio = agora; }
          else { item.de = null; item.lat = v.latitude; item.lng = v.longitude; }
        }
        if (antes.heading !== v.heading) {
          if (perto && item.rumo != null && v.heading != null) { item.rumoDe = item.rumo; item.inicioGiro = agora; }
          else { item.rumoDe = null; item.rumo = v.heading; }
        }
      }
      for (const key of itens.keys()) if (!vistos.has(key)) itens.delete(key);
      agendar();
    },
    selecionar(key) { selecionado = key; agendar(); },
    colorir(novas) { cores = novas; colorir(novas); agendar(); },
    remover() {
      cancelAnimationFrame(frame);
      map.off("move", arrastando).off("zoom viewreset resize zoomend moveend", redesenhar).off("zoomanim", animarZoom)
        .off("click", clicar).off("mousemove", passar);
      canvas.remove();
    },
  };
}

export default function VehicleLayer({ vehicles, selecionado, agrupar, onSelecionar, cor, corBrt, destaque }) {
  const map = useMap();
  const camada = useRef(null);
  const aoSelecionar = useRef(onSelecionar);
  useEffect(() => { aoSelecionar.current = onSelecionar; }, [onSelecionar]);
  useEffect(() => {
    camada.current = criarCamada(map, (k) => aoSelecionar.current(k));
    return () => { camada.current.remover(); camada.current = null; };
  }, [map]);
  useEffect(() => { camada.current?.atualizar(vehicles, agrupar); }, [vehicles, agrupar, map]);
  useEffect(() => { camada.current?.colorir({ SPPO: cor, BRT: corBrt, destaque }); }, [cor, corBrt, destaque, map]);
  useEffect(() => { camada.current?.selecionar(selecionado); }, [selecionado, map]);
  return null;
}
