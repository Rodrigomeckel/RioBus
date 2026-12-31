// Cartografia própria do RioBus sobre os vetores do OpenFreeMap (esquema OpenMapTiles).
// Sem chave de API. Atribuição exigida: OpenFreeMap, © OpenMapTiles, dados do OpenStreetMap.
export const TEMAS = {
  escuro: {
    fundo: "#111826", terra: "#131c2a", verde: "#13212a", agua: "#0a101b", predio: "#18212f",
    rua: "#1d2838", media: "#27344a", principal: "#33425b", expressa: "#41536f", borda: "#0d1420",
    trilho: "#222e42", texto: "#8a98ae", textoFraco: "#5d6b81", halo: "#111826",
  },
  claro: {
    fundo: "#eeeef1", terra: "#ececef", verde: "#dfe9dd", agua: "#c5d9ec", predio: "#e3e3e8",
    rua: "#ffffff", media: "#ffffff", principal: "#ffffff", expressa: "#fbe3b4", borda: "#d8d9df",
    trilho: "#d3d4da", texto: "#5f6672", textoFraco: "#8b919c", halo: "#f4f4f6",
  },
};

const largura = (...p) => ["interpolate", ["exponential", 1.6], ["zoom"], ...p];
const classe = (...c) => ["match", ["get", "class"], c, true, false];

export function estilo(nome) {
  const c = TEMAS[nome];
  const via = (id, filtro, cor, w, minzoom, extra = {}) => ({
    id, type: "line", source: "osm", "source-layer": "transportation", minzoom, filter: filtro,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": cor, "line-width": w, ...extra },
  });
  const rotulo = (id, camada, filtro, tamanho, cor, minzoom, maxzoom, extra = {}) => ({
    id, type: "symbol", source: "osm", "source-layer": camada, minzoom, ...(maxzoom && { maxzoom }), filter: filtro,
    layout: {
      "text-field": ["coalesce", ["get", "name:pt"], ["get", "name"]],
      "text-font": ["Noto Sans Regular"], "text-size": tamanho, "text-padding": 24, ...extra,
    },
    paint: { "text-color": cor, "text-halo-color": c.halo, "text-halo-width": 1.4 },
  });

  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
    layers: [
      { id: "fundo", type: "background", paint: { "background-color": c.fundo } },
      { id: "terra", type: "fill", source: "osm", "source-layer": "landuse", filter: classe("residential", "industrial", "commercial"), paint: { "fill-color": c.terra } },
      { id: "mata", type: "fill", source: "osm", "source-layer": "landcover", filter: classe("wood", "grass"), paint: { "fill-color": c.verde } },
      { id: "parque", type: "fill", source: "osm", "source-layer": "park", paint: { "fill-color": c.verde } },
      { id: "agua", type: "fill", source: "osm", "source-layer": "water", paint: { "fill-color": c.agua } },
      { id: "predios", type: "fill", source: "osm", "source-layer": "building", minzoom: 14.5, paint: { "fill-color": c.predio } },
      via("trilho", classe("rail", "transit"), c.trilho, 1, 11),
      via("rua", classe("minor", "service"), c.rua, largura(12, 0.4, 15, 3, 18, 12), 12),
      via("media", classe("secondary", "tertiary"), c.media, largura(10, 0.5, 15, 4.5, 18, 16), 10),
      via("borda-principal", classe("primary", "trunk", "motorway"), c.borda, largura(9, 1.6, 15, 9, 18, 24), 9),
      via("principal", classe("primary"), c.principal, largura(9, 0.8, 15, 6, 18, 19), 9),
      via("expressa", classe("trunk", "motorway"), c.expressa, largura(8, 0.8, 15, 7, 18, 21), 6),
      rotulo("nome-via", "transportation_name", classe("motorway", "trunk", "primary"), 11, c.textoFraco, 13, null,
        { "symbol-placement": "line", "symbol-spacing": 500 }),
      rotulo("bairro", "place", classe("suburb"), 11, c.textoFraco, 11, 15, { "text-transform": "uppercase", "text-letter-spacing": 0.08 }),
      rotulo("cidade", "place", classe("city", "town"), 14, c.texto, 5, 13),
    ],
  };
}
