import { useEffect, useState } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import "./Pontos.css";

const ZOOM_MINIMO = 11, ZOOM_PLACA = 14; // afastado, só bolinhas; de perto, plaquinhas
const placa = L.divIcon({
  className: "ponto-placa",
  html: '<svg viewBox="0 0 18 26" aria-hidden="true"><rect x="8" y="16" width="2" height="10" fill="#8a94a6"/><rect x="1" y="1" width="16" height="16" rx="4" fill="#1d4ed8" stroke="#fff" stroke-width="1.4"/><rect x="5" y="4.5" width="8" height="8" rx="1.6" fill="#fff"/><rect x="6.2" y="6" width="5.6" height="3" fill="#1d4ed8"/><rect x="5.8" y="12" width="1.8" height="1.8" fill="#fff"/><rect x="10.4" y="12" width="1.8" height="1.8" fill="#fff"/></svg>',
  iconSize: [18, 26], iconAnchor: [9, 26], popupAnchor: [0, -24],
});

// ids: route_id (separados por vírgula) das linhas cujos pontos devem aparecer.
export default function PontosLayer({ ids }) {
  const map = useMap();
  const [dados, setDados] = useState(null);
  const precisa = Boolean(ids);

  useEffect(() => {
    if (!precisa || dados) return;
    let ativo = true, timer;
    const buscar = () => fetch(`${import.meta.env.BASE_URL}data/pontos.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => ativo && setDados(d))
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
    const indices = new Set(ids.split(",").flatMap((id) => dados.rotas[id] || []));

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
        const texto = document.createElement("span"); // textContent: nome nunca vira HTML
        texto.textContent = nome;
        marca.bindPopup(texto, { className: "ponto-nome", closeButton: false, autoPan: false }).addTo(grupo);
      }
    };
    // Não redesenha enquanto o nome de um ponto está aberto (mover o mapa fecharia o aviso).
    let aberto = null;
    const abriu = (e) => { aberto = e.popup; }, fechou = () => { aberto = null; };
    const mover = () => { if (!aberto) desenhar(); };
    map.on("popupopen", abriu).on("popupclose", fechou).on("moveend", mover);
    desenhar();
    return () => {
      map.off("popupopen", abriu).off("popupclose", fechou).off("moveend", mover);
      grupo.remove();
      renderer.remove();
    };
  }, [map, dados, ids]);

  return null;
}
