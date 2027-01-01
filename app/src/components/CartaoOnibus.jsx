import { useEffect, useRef, useState } from "react";
import { usePuxarParaFechar } from "../hooks/useArraste";
import { X, Navigation, Route } from "lucide-react";

const CARDEAIS = ["Norte", "Nordeste", "Leste", "Sudeste", "Sul", "Sudoeste", "Oeste", "Noroeste"];

function haQuanto(seg) {
  if (seg < 60) return `há ${seg} s`;
  if (seg < 3600) return `há ${Math.floor(seg / 60)} min`;
  return `há ${Math.floor(seg / 3600)} h`;
}

export default function CartaoOnibus({ v, serverNow, noFeed, linhaAberta, onFechar, onLinha }) {
  const folha = useRef(null);
  usePuxarParaFechar(folha, window.matchMedia("(max-width: 700px)").matches, onFechar);
  // Relógio de 1 s ancorado no horário do servidor.
  const [relogio, setRelogio] = useState({ base: serverNow, desde: serverNow, passou: 0 });
  if (relogio.base !== serverNow) setRelogio({ ...relogio, base: serverNow, passou: 0 });
  useEffect(() => {
    const t = setInterval(() => setRelogio((r) => ({ ...r, passou: r.passou + 1000 })), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const esc = (e) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onFechar]);

  const idade = v.last_update ? Math.max(0, Math.round((serverNow + relogio.passou) / 1000 - v.last_update)) : null;
  const estado = v.moving == null ? ["", "Aguardando leitura"] : v.moving ? ["andando", "Em movimento"] : ["parado", "Parado"];
  const brt = v.source === "BRT";

  return (
    <section ref={folha} className="cartao vidro" aria-label={`Ônibus ${v.vehicle_id}`} key={v.key}>
      <div className="alca" />
      <header>
        <span className={`selo grande ${brt ? "brt" : ""}`}>{v.route_number || "?"}</span>
        <div>
          <h2>{v.route_name || "Linha não identificada"}</h2>
          <small>{brt ? "BRT" : "Ônibus municipal"} · {v.vehicle_id}</small>
        </div>
        <button className="icone" aria-label="Fechar" onClick={onFechar}><X size={18} /></button>
      </header>

      <div className="destino">
        <Navigation size={18} />
        <div><small>Destino</small><strong>{v.destino || "Não informado pela API"}</strong></div>
      </div>

      <dl>
        <div><dt>Situação</dt><dd><span className={`ponto ${estado[0]}`} />{estado[1]}</dd></div>
        <div><dt>Última posição</dt><dd>{idade == null ? "Sem horário" : haQuanto(idade)}</dd></div>
        <div><dt>Sentido</dt><dd>{v.heading == null ? "Ainda não definido" : <>
          <span className="seta" style={{ transform: `rotate(${v.heading}deg)` }}>↑</span>{CARDEAIS[Math.round(v.heading / 45) % 8]}</>}</dd></div>
        <div><dt>Velocidade aprox.</dt><dd>{v.speed_kmh == null ? "—" : `${v.speed_kmh} km/h`}</dd></div>
      </dl>

      {noFeed && <p className="aviso">Este veículo saiu do envio mais recente. Mostrando a última posição conhecida.</p>}
      {v.route_number && !linhaAberta && (
        <button className="principal" onClick={onLinha}><Route size={18} /> Ver a linha {v.route_number}</button>
      )}
    </section>
  );
}
