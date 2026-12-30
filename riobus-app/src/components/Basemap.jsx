import { useEffect, useRef, useState } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";
import "maplibre-gl/dist/maplibre-gl.css";
import { estilo } from "../map/estilo";
import urlTrabalhador from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

const temWebGL = () => {
  try { return Boolean(document.createElement("canvas").getContext("webgl2")); } catch { return false; }
};
const ESRI = (t) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${t}_Gray_Base/MapServer/tile/{z}/{y}/{x}`;

export default function Basemap({ claro }) {
  const map = useMap();
  const gl = useRef(null);
  const [reserva, setReserva] = useState(() => !temWebGL());
  const tema = claro ? "claro" : "escuro";
  const temaInicial = useRef(tema);

  // Mapa vetorial (preferido). O plugin é carregado sob demanda.
  useEffect(() => {
    if (reserva) return;
    let ativo = true, camada, prazo;
    const credito = '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://openmaptiles.org">OpenMapTiles</a> · dados © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
    Promise.all([import("maplibre-gl"), import("@maplibre/maplibre-gl-leaflet")]).then(([gljs]) => {
      if (!ativo) return;
      gljs.setWorkerUrl(urlTrabalhador);
      camada = L.maplibreGL({ style: estilo(temaInicial.current), interactive: false }).addTo(map);
      map.attributionControl?.addAttribution(credito);
      gl.current = camada.getMaplibreMap();
      // Se os dados do mapa não chegarem, cai para o mapa em imagens.
      let carregou = false;
      gl.current.on("sourcedata", (e) => { if (e.sourceId === "osm" && e.isSourceLoaded) carregou = true; });
      prazo = setTimeout(() => { if (!carregou && navigator.onLine && !document.hidden) setReserva(true); }, 12000);
    }).catch(() => ativo && setReserva(true));
    return () => {
      ativo = false; clearTimeout(prazo); gl.current = null;
      if (camada) { camada.remove(); map.attributionControl?.removeAttribution(credito); }
    };
  }, [map, reserva]);

  useEffect(() => {
    temaInicial.current = tema;
    gl.current?.setStyle(estilo(tema));
  }, [tema]);

  // Reserva: camada Esri sem rótulos (a mesma da versão anterior).
  useEffect(() => {
    if (!reserva) return;
    const camada = L.tileLayer(ESRI(claro ? "Light" : "Dark"), {
      maxNativeZoom: 16, maxZoom: 19,
      attribution: '© <a href="https://www.esri.com/">Esri</a>, HERE, Garmin, USGS, EPA, NPS',
    }).addTo(map);
    return () => { camada.remove(); };
  }, [map, reserva, claro]);

  return null;
}
