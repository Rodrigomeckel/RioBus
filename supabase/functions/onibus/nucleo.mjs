// Lógica compartilhada entre a Edge Function (Supabase) e o servidor local (Node).
// Não importa nenhum pacote: o decodificador do GTFS-realtime é recebido de fora.

const num = (v) => (v == null ? null : typeof v.toNumber === "function" ? v.toNumber() : Number(v));

// Campos opcionais do protobuf: só valem se vieram no feed.
const opcional = (o, campo) => (Object.prototype.hasOwnProperty.call(o, campo) && Number.isFinite(o[campo]) ? o[campo] : null);

// route_id SPPO: "O0553AAA0A" = linha 553. O feed traz variantes (ex.: "O0553AAE0A")
// e algumas linhas que não estão no GTFS; nenhum ônibus deve ficar sem linha por isso.
export function acharLinha(rotas, routeId) {
  const exata = rotas.get(routeId);
  if (exata) return exata;
  const codigo = /^O(\d{4})/.exec(routeId || "");
  if (!codigo) return null;
  const principal = rotas.get(`O${codigo[1]}AAA0A`);
  if (principal) return principal;
  const numero = String(Number(codigo[1]));
  return { route_id: routeId, route_short_name: numero, route_long_name: `Linha ${numero}` };
}

export function normalizar(GTFS, buffer, fonte, { rotas, viagens, destinos }) {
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
    rota ||= acharLinha(rotas, routeId);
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

const RAIO = 6371000;
const rad = (g) => (g * Math.PI) / 180;

export function distancia(a, b) {
  const dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * RAIO * Math.asin(Math.sqrt(h));
}

// Azimute inicial de a para b, em graus, 0 = norte, sentido horário.
export function bearing(a, b) {
  const f1 = rad(a.latitude), f2 = rad(b.latitude), dl = rad(b.longitude - a.longitude);
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Menor diferença angular, de -180 a 180.
export const diferenca = (de, para) => ((para - de + 540) % 360) - 180;

const MIN_METROS = 20;      // abaixo disso é ruído de GPS
const MAX_MS = 36;          // ~130 km/h: acima disso é salto de GPS
const VALIDADE_S = 300;     // ancora mais velha que isso não serve para calcular rumo
const PARADO_S = 60;        // sem avançar por esse tempo = parado

/**
 * @param memoria Map<key, estado> mantido entre leituras
 * @param veiculos lista normalizada (pode trazer api_bearing / api_speed)
 */
export function orientar(memoria, veiculos) {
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
export function limpar(memoria, agora = Date.now() / 1000) {
  for (const [k, s] of memoria) if (agora - s.t > 3600) memoria.delete(k);
}


export const FONTES = ["SPPO", "BRT"];
const BASE = "https://dados.mobilidade.rio/gtfs/realtime";
export const URLS = {
  SPPO: `${BASE}/onibus/vehicle-positions`,
  BRT: `${BASE}/brt/vehicle-positions`,
};

// ---- API de GPS em JSON: completa os ônibus que faltam no GTFS-realtime ----
// "its" = API GPS 2.0 da SMTR, que junta vários fornecedores.
export const APIS = {
  its: { url: "https://its.mobilidade.rio/v1/geolocalizacao/veiculos", de: "datetime_inicio", ate: "datetime_fim" },
};
const JANELA_MS = 3 * 60000;   // período pedido às APIs
const IDADE_MAXIMA_S = 300;    // posição mais velha que isso sai do mapa
const MAX_PAGINAS = 10;
const TRES_HORAS = 3 * 3600000;

const numero = (v) => (v == null || v === "" ? NaN : Number(String(v).replace(",", ".")));

// Aceita ISO 8601 ou epoch. A Conecta escreve horário de Brasília com "Z" no fim.
export function instante(valor, agora, fonte) {
  if (valor == null || valor === "") return null;
  let ms = /^\d+$/.test(String(valor)) ? Number(valor) : Date.parse(valor);
  if (!Number.isFinite(ms)) return null;
  if (ms < 1e11) ms *= 1000;
  if (fonte === "conecta" && ms + TRES_HORAS <= agora + 60000) ms += TRES_HORAS;
  return Math.floor(ms / 1000);
}

// Número da linha -> rota do GTFS (a principal, "AAA0A", tem preferência).
function porNumero(rotas) {
  const mapa = new Map();
  for (const r of rotas.values()) {
    if (!mapa.has(r.route_short_name) || r.route_id.endsWith("AAA0A")) mapa.set(r.route_short_name, r);
  }
  return mapa;
}

export function normalizarAPI(linhas, fonte, indice, agora = Date.now(), modo = "SPPO") {
  const saida = [];
  for (const o of linhas) {
    const id = String(o?.id_veiculo ?? "").trim();
    const latitude = numero(o?.latitude), longitude = numero(o?.longitude);
    const last = instante(o?.datetime, agora, fonte);
    if (!id || !last) continue;
    if (!(latitude >= -23.5 && latitude <= -22.5 && longitude >= -44.5 && longitude <= -42.5)) continue;
    const idade = agora / 1000 - last;
    if (idade > IDADE_MAXIMA_S || idade < -120) continue;
    const brt = String(o.modo || "").toLowerCase() === "brt";
    if (brt !== (modo === "BRT")) continue;
    let servico = String(o.servico ?? "").trim().toUpperCase();
    if (brt) servico = servico.replace(/^0+(?=\d)/, ""); // no BRT, "010" é a linha 10
    const temLinha = /^[A-Z]{0,5}\d{1,4}[A-Z]?$/.test(servico) && !/^0+$/.test(servico);
    if (!temLinha) continue; // garagem ou sem serviço: não aparece em nenhuma linha
    const rota = indice.get(servico);
    const rumo = numero(o.direcao), vel = numero(o.velocidade);
    saida.push({
      api_bearing: rumo > 0 && rumo <= 360 ? rumo % 360 : null,
      api_speed: vel >= 0 ? vel / 3.6 : null,
      destino: null,
      key: `${modo}:${id}`, vehicle_id: id, source: modo, trip_id: o.trip_id || null,
      route_id: rota?.route_id || `N-${servico}`,
      route_number: rota?.route_short_name || servico,
      route_name: rota?.route_long_name || `Linha ${servico}`,
      matched_route: true, latitude, longitude, last_update: last,
    });
  }
  return saida;
}

// Um registro por ônibus. A linha vale a da primeira lista que a informa (o feed oficial
// vem primeiro, para a API não mudar o ônibus de linha); a posição é a mais nova.
const DA_LINHA = ["route_id", "route_number", "route_name", "matched_route", "trip_id", "destino"];

export function juntar(...listas) {
  const porId = new Map();
  for (const v of listas.flat()) {
    const a = porId.get(v.vehicle_id);
    if (!a) { porId.set(v.vehicle_id, v); continue; }
    const posicao = (v.last_update || 0) > (a.last_update || 0) ? v : a;
    const linha = a.matched_route || !v.matched_route ? a : v;
    porId.set(v.vehicle_id, { ...posicao, ...Object.fromEntries(DA_LINHA.map((c) => [c, linha[c]])) });
  }
  return [...porId.values()];
}

async function consultarAPI(api, timeout) {
  const agora = Date.now();
  const url = new URL(api.url);
  url.searchParams.set(api.de, new Date(agora - JANELA_MS).toISOString());
  url.searchParams.set(api.ate, new Date(agora).toISOString());
  const linhas = [], vistos = new Set();
  let paginas = 0, cursor = null, campos = null, amostra = null;
  do {
    if (cursor) url.searchParams.set("cursor", cursor);
    const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { Accept: "application/json", "User-Agent": "RioBus/1.0" } });
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const corpo = await r.json();
    const dados = Array.isArray(corpo) ? corpo : corpo?.data;
    if (!Array.isArray(dados)) throw new Error(`formato inesperado: ${JSON.stringify(corpo).slice(0, 200)}`);
    campos ||= Array.isArray(corpo) ? null : Object.keys(corpo);
    amostra ||= dados[0] || null;
    for (const d of dados) linhas.push(d);
    vistos.add(cursor);
    cursor = (!Array.isArray(corpo) && corpo.next_cursor) || null;
    paginas++;
  } while (cursor && !vistos.has(cursor) && paginas < MAX_PAGINAS);
  return { linhas, resumo: { ok: true, registros: linhas.length, paginas, sobrou: Boolean(cursor), campos, amostra } };
}

// gtfs.json -> mapas usados por normalizar().
export function prepararGTFS({ rotas, destinos, viagens }) {
  const r = new Map(Object.entries(rotas).map(([id, [num, nome]]) =>
    [id, { route_id: id, route_short_name: num, route_long_name: nome }]));
  const v = new Map(), d = new Map();
  for (const [trip, [routeId, i]] of Object.entries(viagens)) { v.set(trip, routeId); d.set(trip, destinos[i] || null); }
  return { rotas: r, viagens: v, destinos: d };
}

export const estadoVazio = () => ({
  versao: 0,
  memoria: [],
  fontes: Object.fromEntries(FONTES.map((f) => [f, { vehicles: [], ok: false, lastSuccess: null, feedTime: null, error: null }])),
});

// Resumo do que o mapa mostra (não depende da ordem das chaves, que o jsonb do banco altera).
const assinatura = (lista) => lista.map((v) =>
  [v.key, v.route_id, v.latitude, v.longitude, v.last_update, v.heading, v.moving, v.speed_kmh].join()).join(";");

// Consulta as fontes e devolve o novo estado. Uma fonte com falha mantém os últimos dados.
export async function atualizar(anterior, { GTFS, gtfs, urls = URLS, apis = APIS, timeout = 45000, timeoutApi = 20000 }) {
  const memoria = new Map(anterior.memoria);
  const indice = porNumero(gtfs.rotas);
  const fontes = {};
  let mudou = false;
  const respostas = Object.entries(apis).map(([nome, api]) => {
    const resposta = consultarAPI(api, timeoutApi);
    resposta.catch(() => {}); // o erro é tratado em cada fonte
    return [nome, resposta];
  });
  await Promise.all(FONTES.map(async (fonte) => {
    const antes = anterior.fontes[fonte];
    const diag = {};
    const tentar = async (nome, consulta) => {
      try {
        const { vehicles, diag: d } = await consulta();
        diag[nome] = d;
        return vehicles;
      } catch (e) {
        console.error(`[${fonte}/${nome}] ${e.message}`);
        diag[nome] = { ok: false, erro: e.message };
        return null;
      }
    };
    const consultas = [tentar("gtfs", async () => {
      const r = await fetch(urls[fonte], { signal: AbortSignal.timeout(timeout), headers: { "User-Agent": "RioBus/1.0" } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const dados = normalizar(GTFS, new Uint8Array(await r.arrayBuffer()), fonte, gtfs);
      if (!dados.vehicles.length) throw new Error("feed sem veículos válidos");
      return { vehicles: dados.vehicles, diag: { ok: true, validos: dados.vehicles.length, feedTime: dados.feedTime } };
    })];
    for (const [nome, resposta] of respostas) {
      consultas.push(tentar(nome, async () => {
        const { linhas, resumo } = await resposta;
        const vehicles = normalizarAPI(linhas, nome, indice, Date.now(), fonte);
        // diag: resumo para conferir o que cada fonte está entregando.
        return { vehicles, diag: { ...resumo, validos: vehicles.length } };
      }));
    }
    const listas = await Promise.all(consultas);
    const boas = listas.filter((l) => l?.length);
    if (!boas.length) {
      fontes[fonte] = { ...antes, ok: false, error: diag.gtfs.erro || "nenhuma fonte respondeu", diag };
      return;
    }
    // Mantém por alguns minutos quem sumiu de uma leitura para outra (respostas parciais).
    const limite = Date.now() / 1000 - IDADE_MAXIMA_S;
    const recentes = antes.vehicles.filter((v) => v.last_update >= limite)
      .map((v) => ({ ...v, api_bearing: null, api_speed: v.speed_kmh == null ? null : v.speed_kmh / 3.6 }));
    const vehicles = orientar(memoria, juntar(...boas, recentes));
    if (assinatura(vehicles) !== assinatura(antes.vehicles)) mudou = true;
    const feedTime = diag.gtfs.feedTime || null;
    fontes[fonte] = { vehicles, feedTime, ok: true, lastSuccess: Date.now(), error: null, diag };
  }));
  limpar(memoria);
  const ordenadas = Object.fromEntries(FONTES.map((f) => [f, fontes[f]])); // não depende de quem respondeu primeiro
  return { versao: mudou ? Math.max(anterior.versao + 1, Date.now()) : anterior.versao, memoria: [...memoria], fontes: ordenadas };
}

// Resposta compacta: nomes e destinos aparecem uma vez só; cada veículo é uma lista.
// A ordem dos campos é a mesma lida em app/src/hooks/useVehicles.js.
export function montarResposta(estado, versaoConhecida) {
  const sources = {};
  for (const [f, { vehicles, diag, ...s }] of Object.entries(estado.fontes)) sources[f] = { ...s, count: vehicles.length };
  const corpo = { serverTime: Date.now(), versao: estado.versao, sources };
  if (String(versaoConhecida) === String(estado.versao)) return corpo; // sem novidade, sem lista
  const linhas = {}, destinos = [], indice = new Map();
  corpo.vehicles = FONTES.flatMap((f) => estado.fontes[f].vehicles).map((v) => {
    if (v.matched_route) linhas[v.route_id] = [v.route_number, v.route_name];
    let d = null;
    if (v.destino) {
      if (!indice.has(v.destino)) indice.set(v.destino, destinos.push(v.destino) - 1);
      d = indice.get(v.destino);
    }
    const c = (n) => Math.round(n * 1e5) / 1e5;
    return [v.vehicle_id, v.source === "BRT" ? 1 : 0, v.route_id, d, c(v.latitude), c(v.longitude),
      v.last_update, v.heading, v.moving == null ? null : v.moving ? 1 : 0, v.speed_kmh];
  });
  return { ...corpo, linhas, destinos };
}
