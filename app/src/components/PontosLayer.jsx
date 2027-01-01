import { useEffect, useRef, useState } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import { medir, prever, situarParadas } from "../map/previsao";
import "./Pontos.css";

const ZOOM_MINIMO = 11, ZOOM_PLACA = 14; // afastado, só bolinhas; de perto, plaquinhas
const placa = L.divIcon({
  className: "ponto-placa",
  html: '<svg viewBox="0 0 18 26" aria-hidden="true"><rect x="8" y="16" width="2" height="10" fill="#8a94a6"/><rect x="1" y="1" width="16" height="16" rx="4" fill="#1d4ed8" stroke="#fff" stroke-width="1.4"/><rect x="5" y="4.5" width="8" height="8" rx="1.6" fill="#fff"/><rect x="6.2" y="6" width="5.6" height="3" fill="#1d4ed8"/><rect x="5.8" y="12" width="1.8" height="1.8" fill="#fff"/><rect x="10.4" y="12" width="1.8" height="1.8" fill="#fff"/></svg>',
  iconSize: [18, 26], iconAnchor: [9, 26], popupAnchor: [0, -24],
});

// ids: route_id (separados por vírgula) das linhas cujos pontos devem aparecer.
export default function PontosLayer({ ids, onibus, agora }) {
  const map = useMap();
  const rotasRef = useRef(null);            // traçados, para a previsão
  const vivos = useRef({ onibus, agora });  // posições mais recentes, sem redesenhar os pontos
  const atualizarAberto = useRef(() => {});
  const [dados, setDados] = useState(null);
  const precisa = Boolean(ids);

  useEffect(() => {
    if (!precisa || dados) return;
    let ativo = true, timer;
    const buscar = () => fetch(`${import.meta.env.BASE_URL}data/paradas.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(async (d) => {
        const r = await fetch(`${import.meta.env.BASE_URL}data/rotas.json`);
        if (!r.ok) throw new Error();
        rotasRef.current = await r.json();
        if (ativo) setDados(d);
      })
      .catch(() => { if (ativo) timer = setTimeout(buscar, 15000); });
    buscar();
    return () => { ativo = false; clearTimeout(timer); };
  }, [precisa, dados]);

  useEffect(() => {
    if (!dados || !ids) return;
    const pane = map.getPane("pontos") || map.createPane("pontos");
    pane.style.zIndex = 450; // acima dos trajetos, abaixo dos ônibus
    const renderer = L.svg({ pane: "pontos", padding: 0.4 });
    const grupo = L.layerGroup().addTo(map);
    const rotas = ids.split(",");
    const indices = new Set(rotas.flatMap((id) => (dados.rotas[id] || []).flatMap((g) => g.p)));
    const medidas = new Map(); // traçado medido uma vez por linha e sentido

    const medida = (id, n) => {
      const chave = `${id}|${n}`;
      if (!medidas.has(chave)) {
        const trechos = medir(rotasRef.current[id]?.tracados[n] || []);
        const g = dados.rotas[id][n];
        medidas.set(chave, { trechos, posicoes: situarParadas(trechos, g.p.map((i) => dados.pontos[i])), tempos: g.t });
      }
      return medidas.get(chave);
    };

    // Conteúdo do balão: nome do ponto e os próximos ônibus em cada linha/sentido que passa ali.
    const balao = (i) => {
      const raiz = document.createElement("div");
      const linha = (classe, texto) => {
        const el = document.createElement("div"); // textContent: nada vira HTML
        el.className = classe;
        el.textContent = texto;
        raiz.append(el);
      };
      linha("ponto-titulo", dados.pontos[i][2]);
      const { onibus: lista = [], agora: hora } = vivos.current;
      for (const id of rotas) (dados.rotas[id] || []).forEach((g, n) => {
        const alvo = g.p.indexOf(i);
        if (alvo < 0) return;
        const daLinha = lista.filter((v) => v.route_id === id);
        const destino = dados.pontos[g.p[g.p.length - 1]][2].replace(/^ponto final:\s*/i, "");
        const numero = daLinha[0]?.route_number;
        linha("ponto-sentido", `${numero ? `${numero} ` : ""}sentido ${destino}`);
        const [a, b] = prever({ ...medida(id, n), alvo, onibus: daLinha, agora: hora });
        const minutos = (x) => Math.round(x.segundos / 60);
        if (!a) return linha("ponto-vazio", "Nenhum ônibus a caminho com sinal agora");
        linha("ponto-tempo", minutos(a) < 1 ? "Chegando" : `cerca de ${minutos(a)} min`);
        linha("ponto-detalhe", `${a.id} a ${a.metros < 1000 ? `${Math.round(a.metros / 10) * 10} m` : `${(a.metros / 1000).toFixed(1).replace(".", ",")} km`}${b ? ` · depois em ~${minutos(b)} min` : ""}`);
      });
      return raiz;
    };


    const desenhar = () => {
      grupo.clearLayers();
      const zoom = map.getZoom();
      if (zoom < ZOOM_MINIMO) return;
      const area = map.getBounds().pad(0.2); // só o que está na tela
      for (const i of indices) {
        const [lat, lon, nome] = dados.pontos[i];
        if (!area.contains([lat, lon])) continue;
        const marca = zoom >= ZOOM_PLACA
          ? L.marker([lat, lon], { icon: placa, pane: "pontos", title: nome, alt: nome })
          : L.circleMarker([lat, lon], { renderer, radius: 3.5, color: "#fff", weight: 1.5, fillColor: "#1d4ed8", fillOpacity: 1, bubblingMouseEvents: false });
        marca.bindPopup(() => balao(i), { className: "ponto-nome", closeButton: false, autoPanPaddingTopLeft: [20, 60], autoPanPaddingBottomRight: [70, 20], minWidth: 190 }).addTo(grupo);
      }
    };
    // Não redesenha enquanto o nome de um ponto está aberto (mover o mapa fecharia o aviso).
    let aberto = null;
    const abriu = (e) => { aberto = e.popup; }, fechou = () => { aberto = null; };
    const mover = () => { if (!aberto) desenhar(); };
    atualizarAberto.current = () => aberto?.update();
    map.on("popupopen", abriu).on("popupclose", fechou).on("moveend", mover);
    desenhar();
    return () => {
      map.off("popupopen", abriu).off("popupclose", fechou).off("moveend", mover);
      grupo.remove();
      renderer.remove();
      atualizarAberto.current = () => {};
    };
  }, [map, dados, ids]);

  // Posições novas chegaram: atualiza a previsão do balão que estiver aberto.
  useEffect(() => {
    vivos.current = { onibus, agora };
    atualizarAberto.current();
  }, [onibus, agora]);

  return null;
}
