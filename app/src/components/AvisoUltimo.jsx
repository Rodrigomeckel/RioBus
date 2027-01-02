import { useEffect, useState } from "react";
import { useHorarios } from "./Horarios";
import { encerrados, normalizar } from "../map/ultimo";
import "./AvisoUltimo.css";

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
// O aviso só fala da linha que a pessoa está vendo agora; nada fica guardado.
export default function AvisoUltimo({ routeId, busca }) {
  const [numero, setNumero] = useState(null);
  const [fechado, setFechado] = useState(false);
  const [agora, setAgora] = useState(() => new Date());
  const dados = useHorarios(Boolean(routeId || busca));

  // Descobre a linha aberta ou pesquisada pelo número exato (espera a pessoa terminar de digitar).
  useEffect(() => {
    const achada = dados?.linhas[routeId]?.n ||
      (dados && busca && Object.values(dados.linhas).find((l) => normalizar(l.n) === normalizar(busca))?.n) || null;
    const t = setTimeout(() => {
      setNumero(achada);
      setAgora(new Date());
    }, routeId || !achada ? 0 : 1200);
    return () => clearTimeout(t);
  }, [dados, routeId, busca]);

  // Outra linha (ou pesquisa limpa): o aviso pode aparecer de novo.
  useEffect(() => { setFechado(false); }, [numero]);

  // Confere o relógio com o app aberto e quando ele volta do segundo plano.
  useEffect(() => {
    const ver = () => setAgora(new Date());
    const t = setInterval(ver, 30000);
    document.addEventListener("visibilitychange", ver);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", ver); };
  }, []);

  if (!dados || !numero || fechado) return null;
  const avisos = encerrados(dados, numero, agora);
  if (!avisos.length) return null;
  const fechar = () => setFechado(true);

  return (
    <div className="aviso-fundo" onClick={fechar}>
      <div className="aviso-caixa" role="alertdialog" aria-modal="true" aria-labelledby="aviso-titulo" onClick={(e) => e.stopPropagation()}>
        <div className="aviso-lua" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" /></svg>
        </div>
        <h2 id="aviso-titulo">O último ônibus já saiu</h2>
        <div className="aviso-lista">
          {avisos.map((x) => (
            <div className="aviso-item" key={x.de}>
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
