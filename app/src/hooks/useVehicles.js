import { useEffect, useRef, useState } from "react";

// URL da Edge Function. Vazio = servidor local (npm run server), pelo proxy do Vite.
const API = import.meta.env.VITE_API_URL || "/api/onibus";
const INTERVALO = 10000; // cada consulta conta nas cotas do Supabase
const LIMITE = 60000; // acima disso os dados são considerados desatualizados

// A API manda cada veículo como lista (ver montarResposta em nucleo.mjs).
function expandir({ vehicles, linhas, destinos }) {
  return vehicles.map(([id, brt, routeId, d, latitude, longitude, last_update, heading, moving, speed_kmh]) => {
    const source = brt ? "BRT" : "SPPO", linha = linhas[routeId];
    return {
      key: `${source}:${id}`, vehicle_id: id, source, route_id: routeId,
      route_number: linha?.[0] ?? null, route_name: linha?.[1] ?? null, matched_route: Boolean(linha),
      destino: d == null ? null : destinos[d], latitude, longitude, last_update, heading,
      moving: moving == null ? null : moving === 1, speed_kmh,
    };
  });
}

export function useVehicles() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [agora, setAgora] = useState(() => Date.now());
  const [atualizando, setAtualizando] = useState(false);
  const forcar = useRef(() => {});

  useEffect(() => {
    let ativo = true, timer, versao = "", pedido = null, manual = false;
    async function buscar() {
      if (document.hidden) { timer = setTimeout(buscar, 1000); return; } // aba escondida não consome
      const meu = (pedido = new AbortController()), botao = manual;
      const limite = setTimeout(() => meu.abort(new Error("O servidor demorou para responder")), botao ? 30000 : 10000);
      try {
        const r = await fetch(`${API}?v=${versao}${botao ? "&agora=1" : ""}`, { signal: meu.signal });
        if (!r.ok) throw new Error(`Servidor respondeu HTTP ${r.status}`);
        const json = await r.json();
        if (!json.sources || (!Array.isArray(json.vehicles) && String(json.versao) !== String(versao))) throw new Error("Resposta inválida do servidor");
        if (!ativo || meu !== pedido) return;
        versao = json.versao;
        const lista = json.vehicles && expandir(json);
        setDados((antes) => ({ ...json, vehicles: lista || antes.vehicles, recebidoEm: Date.now() }));
        setErro("");
      } catch (e) {
        if (ativo && meu === pedido) setErro(e.message);
      } finally {
        clearTimeout(limite);
      }
      if (!ativo || meu !== pedido) return; // um clique no botão substituiu este pedido
      if (botao) { manual = false; setAtualizando(false); }
      timer = setTimeout(buscar, INTERVALO);
    }
    forcar.current = () => {
      if (manual) return; // já está atualizando
      manual = true;
      setAtualizando(true);
      clearTimeout(timer);
      pedido?.abort();
      buscar();
    };
    buscar();
    const relogio = setInterval(() => setAgora(Date.now()), 5000);
    return () => { ativo = false; pedido?.abort(); clearTimeout(timer); clearInterval(relogio); };
  }, []);

  // Idades calculadas pelo relógio do servidor (imune a relógio local errado).
  const serverNow = dados ? dados.serverTime + Math.max(0, agora - dados.recebidoEm) : 0;
  const fontes = Object.entries(dados?.sources || {});
  const atrasadas = fontes
    .filter(([, s]) => !s.lastSuccess || serverNow - s.lastSuccess > LIMITE ||
      (s.feedTime && serverNow - s.feedTime * 1000 > LIMITE))
    .map(([nome]) => nome);
  const falhas = fontes.filter(([, s]) => !s.ok).map(([nome]) => nome);
  const ultima = Math.max(0, ...fontes.map(([, s]) => s.lastSuccess || 0));
  const vehicles = dados?.vehicles;

  // Idade típica (mediana) das posições, para comparar com outros apps.
  const tempos = (vehicles || []).map((v) => v.last_update).filter(Boolean).sort((a, b) => a - b);
  const idade = tempos.length ? Math.max(0, Math.round(serverNow / 1000 - tempos[tempos.length >> 1])) : null;

  let status = "vivo";
  if (!vehicles?.length) status = erro || fontes.some(([, s]) => s.error) ? "offline" : "carregando";
  else if (erro) status = "offline";
  else if (atrasadas.length === fontes.length) status = "atrasado";
  else if (atrasadas.length || falhas.length) status = "parcial";

  const atualizar = () => forcar.current();

  return { atualizar, atualizando, idade, vehicles, status, erro, ultima, problemas: [...new Set([...atrasadas, ...falhas])], serverNow };
}
