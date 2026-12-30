// Rumo e movimento de cada veículo, a partir do deslocamento entre leituras.
// Fica no servidor para que quem abrir o app já receba a orientação pronta.
const RAIO = 6371000;
const rad = (g) => (g * Math.PI) / 180;

function distancia(a, b) {
  const dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * RAIO * Math.asin(Math.sqrt(h));
}

// Azimute inicial de a para b, em graus, 0 = norte, sentido horário.
function bearing(a, b) {
  const f1 = rad(a.latitude), f2 = rad(b.latitude), dl = rad(b.longitude - a.longitude);
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Menor diferença angular, de -180 a 180.
const diferenca = (de, para) => ((para - de + 540) % 360) - 180;

const MIN_METROS = 20;      // abaixo disso é ruído de GPS
const MAX_MS = 36;          // ~130 km/h: acima disso é salto de GPS
const VALIDADE_S = 300;     // ancora mais velha que isso não serve para calcular rumo
const PARADO_S = 60;        // sem avançar por esse tempo = parado

/**
 * @param memoria Map<key, estado> mantido entre leituras
 * @param veiculos lista normalizada (pode trazer api_bearing / api_speed)
 */
function orientar(memoria, veiculos) {
  return veiculos.map(({ api_bearing: apiRumo, api_speed: apiVel, ...v }) => {
    const t = v.last_update || Math.floor(Date.now() / 1000);
    const atual = { latitude: v.latitude, longitude: v.longitude, t };
    let s = memoria.get(v.key);

    if (!s) {
      // Primeira aparição: só há rumo se a API informar.
      s = { ancora: atual, t, rumo: apiRumo ?? null, origem: apiRumo != null ? "api" : null, moveu: null };
      memoria.set(v.key, s);
    } else if (t > s.t) { // leituras repetidas ou atrasadas são ignoradas
      s.t = t;
      const dt = t - s.ancora.t;
      const d = distancia(s.ancora, atual);
      if (dt > VALIDADE_S || d / Math.max(dt, 1) > MAX_MS) {
        s.ancora = atual; // recomeça sem inventar direção
        s.moveu = null;
      } else if (d >= MIN_METROS) {
        const novo = bearing(s.ancora, atual);
        const delta = s.rumo == null ? 0 : diferenca(s.rumo, novo);
        // Variação pequena é suavizada; curva ou retorno é aceito na hora.
        s.rumo = s.rumo == null || s.origem !== "movimento" || Math.abs(delta) > 25
          ? novo : (s.rumo + delta * 0.7 + 360) % 360;
        s.origem = "movimento";
        s.velocidade = (d / Math.max(dt, 1)) * 3.6;
        s.ancora = atual;
        s.moveu = t;
      } else if (dt >= PARADO_S) {
        s.moveu = 0; // parado: mantém o último rumo
        s.velocidade = 0;
      }
    }

    const movendo = s.moveu == null ? null : s.moveu > 0 && t - s.moveu < PARADO_S;
    const velocidade = apiVel != null ? apiVel * 3.6 : movendo ? s.velocidade : movendo === false ? 0 : null;
    return {
      ...v,
      heading: s.rumo == null ? null : Math.round(s.rumo) % 360,
      heading_source: s.origem,
      moving: movendo,
      speed_kmh: velocidade == null ? null : Math.round(velocidade),
    };
  });
}

// Esquece veículos que saíram do feed há muito tempo.
function limpar(memoria, agora = Date.now() / 1000) {
  for (const [k, s] of memoria) if (agora - s.t > 3600) memoria.delete(k);
}

module.exports = { orientar, limpar, bearing, distancia, diferenca };
