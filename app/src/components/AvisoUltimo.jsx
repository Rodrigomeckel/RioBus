import { useEffect, useState } from "react";
import { useHorarios } from "./Horarios";
import { encerrados, normalizar } from "../map/ultimo";
import "./AvisoUltimo.css";

const CHAVE = "riobus-linhas"; // últimas linhas que a pessoa acompanhou, neste aparelho
const ler = () => {
  try { const v = JSON.parse(localStorage.getItem(CHAVE)); return Array.isArray(v) ? v.slice(0, 3) : []; } catch { return []; }
};
const hora = (m) => {
  const x = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};
const quando = (x) => {
  if (x.diasAte <= 0) return "hoje";
  if (x.diasAte === 1) return "amanhã";
  return new Date(Date.now() + x.diasAte * 86400000).toLocaleDateString("pt-BR", { weekday: "long" });
};

// routeId: linha aberta no painel; busca: texto pesquisado.
export default function AvisoUltimo({ routeId, busca }) {
  const [linhas, setLinhas] = useState(ler);
  const [fechados, setFechados] = useState(() => new Set());
  const [agora, setAgora] = useState(() => new Date());
  const dados = useHorarios(Boolean(linhas.length || routeId || busca));

  // Guarda a linha aberta ou pesquisada pelo número (espera a pessoa terminar de digitar).
  useEffect(() => {
    if (!dados) return;
    const t = setTimeout(() => {
      const numero = dados.linhas[routeId]?.n ||
        (busca && Object.values(dados.linhas).find((l) => normalizar(l.n) === normalizar(busca))?.n);
      if (!numero) return;
      setLinhas((atual) => {
        if (atual[0] === numero) return atual;
        const novas = [numero, ...atual.filter((n) => n !== numero)].slice(0, 3);
        try { localStorage.setItem(CHAVE, JSON.stringify(novas)); } catch { /* sem armazenamento */ }
        return novas;
      });
    }, routeId ? 0 : 1500);
    return () => clearTimeout(t);
  }, [dados, routeId, busca]);

  // Confere o relógio com o app aberto e quando ele volta do segundo plano.
  useEffect(() => {
    const ver = () => setAgora(new Date());
    const t = setInterval(ver, 30000);
    document.addEventListener("visibilitychange", ver);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", ver); };
  }, []);

  if (!dados) return null;
  const chave = (x) => `${x.numero}|${x.de}|${x.quandoSaiu}`;
  const avisos = linhas.flatMap((n) => encerrados(dados, n, agora)).filter((x) => !fechados.has(chave(x)));
  if (!avisos.length) return null;
  const fechar = () => setFechados((atual) => new Set([...atual, ...avisos.map(chave)]));

  return (
    <div className="aviso-fundo" onClick={fechar}>
      <div className="aviso-caixa" role="alertdialog" aria-modal="true" aria-labelledby="aviso-titulo" onClick={(e) => e.stopPropagation()}>
        <div className="aviso-lua" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" /></svg>
        </div>
        <h2 id="aviso-titulo">O último ônibus já saiu</h2>
        <div className="aviso-lista">
          {avisos.map((x) => (
            <div className="aviso-item" key={chave(x)}>
              <div className="aviso-linha"><b>{x.numero}</b><span>{x.nome}</span></div>
              <p className="aviso-de">Saindo de {x.de}</p>
              <div className="aviso-horas">
                <p><small>Última saída</small><strong>{hora(x.ultima)}</strong></p>
                <p><small>Volta {quando(x)}</small><strong>{hora(x.volta)}</strong></p>
              </div>
            </div>
          ))}
        </div>
        <p className="aviso-nota">Pelo horário programado da prefeitura. Pode haver atraso ou mudança.</p>
        <button className="aviso-ok" onClick={fechar} autoFocus>Entendi</button>
      </div>
    </div>
  );
}
