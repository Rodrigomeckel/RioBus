const GTFS = require("gtfs-realtime-bindings");
const num = (v) => (v == null ? null : typeof v.toNumber === "function" ? v.toNumber() : Number(v));

// Campos opcionais do protobuf: só valem se vieram no feed.
const opcional = (o, campo) => (Object.prototype.hasOwnProperty.call(o, campo) && Number.isFinite(o[campo]) ? o[campo] : null);

function normalizar(buffer, fonte, { rotas, viagens, destinos }) {
  const feed = GTFS.transit_realtime.FeedMessage.decode(buffer);
  const porId = new Map();
  for (const ent of feed.entity) {
    const v = ent.vehicle;
    if (!v?.position) continue;
    const latitude = Number(v.position.latitude), longitude = Number(v.position.longitude);
    // Mesma área válida que o mapa já usava.
    if (!(latitude >= -23.5 && latitude <= -22.5 && longitude >= -44.5 && longitude <= -42.5)) continue;
    const id = v.vehicle?.id || ent.id;
    if (!id) continue;
    const trip = v.trip?.tripId || null;
    let routeId = v.trip?.routeId || null;
    let rota = rotas.get(routeId);
    if (!rota && viagens.has(trip)) { routeId = viagens.get(trip); rota = rotas.get(routeId); }
    const last = num(v.timestamp) || null;
    const antigo = porId.get(id);
    if (antigo && (antigo.last_update || 0) >= (last || 0)) continue;
    // Muitos feeds mandam 0 fixo quando não sabem o rumo; por isso 0 é descartado.
    const b = opcional(v.position, "bearing");
    porId.set(id, {
      api_bearing: b > 0 && b <= 360 ? b % 360 : null,
      api_speed: opcional(v.position, "speed"),
      destino: destinos?.get(trip) || null,
      key: `${fonte}:${id}`, vehicle_id: id, source: fonte, trip_id: trip,
      route_id: rota?.route_id || routeId,
      route_number: rota?.route_short_name || null,
      route_name: rota?.route_long_name || null,
      matched_route: Boolean(rota), latitude, longitude, last_update: last,
    });
  }
  return { vehicles: [...porId.values()], feedTime: num(feed.header?.timestamp) || null };
}
module.exports = { normalizar };
