import { useEffect, useState } from "react";

const URL = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
const INTERVALO = 5000;
const LIMITE = 180000;

export function useVehicles() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState("");
  const [agora, setAgora] = useState(() => Date.now());

  useEffect(() => {
    let ativo = true, timer;
    async function buscar() {
      try {
        if (!URL || !KEY) throw new Error("Configure as variáveis do Supabase.");
        const r = await fetch(`${URL}/rest/v1/vehicle_snapshot?id=eq.1&select=payload,updated_at`, {
          headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
          signal: AbortSignal.timeout(10000),
          cache: "no-store",
        });
        if (!r.ok) throw new Error(`Supabase respondeu HTTP ${r.status}`);
        const rows = await r.json();
        if (!rows.length || !rows[0].payload) throw new Error("Aguardando a primeira coleta de ônibus.");
        if (ativo) { setDados({ ...rows[0].payload, recebidoEm: Date.now(), updatedAt: rows[0].updated_at }); setErro(""); }
      } catch (e) {
        if (ativo) setErro(e.message);
      }
      if (ativo) timer = setTimeout(buscar, INTERVALO);
    }
    buscar();
    const relogio = setInterval(() => setAgora(Date.now()), 5000);
    return () => { ativo = false; clearTimeout(timer); clearInterval(relogio); };
  }, []);

  const serverNow = dados ? dados.serverTime + Math.max(0, agora - dados.recebidoEm) : 0;
  const fontes = Object.entries(dados?.sources || {});
  const atrasadas = fontes.filter(([, s]) => !s.lastSuccess || serverNow - s.lastSuccess > LIMITE ||
    (s.feedTime && serverNow - s.feedTime * 1000 > LIMITE)).map(([nome]) => nome);
  const falhas = fontes.filter(([, s]) => !s.ok).map(([nome]) => nome);
  const ultima = Math.max(0, ...fontes.map(([, s]) => s.lastSuccess || 0));
  const vehicles = dados?.vehicles;
  const tempos = (vehicles || []).map((v) => v.last_update).filter(Boolean).sort((a, b) => a - b);
  const idade = tempos.length ? Math.max(0, Math.round(serverNow / 1000 - tempos[tempos.length >> 1])) : null;

  let status = "vivo";
  if (!vehicles?.length) status = erro ? "offline" : "carregando";
  else if (erro) status = "offline";
  else if (atrasadas.length === fontes.length) status = "atrasado";
  else if (atrasadas.length || falhas.length) status = "parcial";
  return { idade, vehicles, status, erro, ultima, problemas: [...new Set([...atrasadas, ...falhas])], serverNow };
}
