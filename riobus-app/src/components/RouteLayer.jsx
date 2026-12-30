import { useEffect, useState } from "react";
import { useMap } from "react-leaflet";
import L from "leaflet";

const URL = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const COR = { SPPO: "#3d9bff", BRT: "#ff8a24" };

export default function RouteLayer({ ids, brt, forte, claro }) {
  const map = useMap();
  const [rotas, setRotas] = useState(null);

  useEffect(() => {
    let ativo = true;
    const buscar = () => fetch(`${URL}/storage/v1/object/public/riobus-assets/gtfs-metadata.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Falha ao carregar traçados GTFS"))))
      .then((d) => ativo && setRotas(d.shapes || {}))
      .catch(() => {});
    buscar();
    return () => { ativo = false; };
  }, []);

  useEffect(() => {
    if (!rotas || !ids) return;
    const pane = map.getPane("rotas") || map.createPane("rotas");
    pane.style.zIndex = 350;
    pane.style.pointerEvents = "none";
    const renderer = L.svg({ pane: "rotas", padding: 0.4 });
    const grupo = L.layerGroup().addTo(map);
    const eBrt = new Set(brt.split(","));
    const lista = ids.split(",").filter((id) => rotas[id]);
    for (const casca of [true, false])
      for (const id of lista)
        for (const p of rotas[id].tracados)
          L.polyline(p, {
            renderer, interactive: false, className: "rota", lineCap: "round", lineJoin: "round", smoothFactor: 1.2,
            color: casca ? (claro ? "#ffffff" : "#08101d") : COR[eBrt.has(id) ? "BRT" : "SPPO"],
            weight: casca ? (forte ? 8 : 6) : (forte ? 4 : 3),
            opacity: casca ? 0.9 : (forte ? 1 : 0.8),
          }).addTo(grupo);
    return () => { grupo.remove(); renderer.remove(); };
  }, [map, rotas, ids, brt, forte, claro]);
  return null;
}
