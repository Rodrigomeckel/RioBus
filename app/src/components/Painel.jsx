import { useRef, useState } from "react";
import { Search, X, ChevronLeft, ChevronRight, PanelLeftClose, PanelLeftOpen, BusFront, Clock } from "lucide-react";
import Marca from "./Marca";
import Horarios, { useHorarios } from "./Horarios";
import { useArraste } from "../hooks/useArraste";

const ROTULOS = { carregando: "Carregando", vivo: "Ao vivo", parcial: "Parcial", atrasado: "Desatualizado", offline: "Sem conexão" };
export const PICO = 176; // altura da folha recolhida no celular (px)

export const alturaDaFolha = (nivel) =>
  nivel === "pico" ? PICO : nivel === "meio" ? Math.round(window.innerHeight * 0.54) : window.innerHeight - 12;

const semAcento = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const movimento = (v) => (v.moving == null ? "Aguardando leitura" : v.moving ? "Em movimento" : "Parado");

export default function Painel({
  movel, oculto, nivel, setNivel, recolhido, setRecolhido, status, idade, aviso,
  busca, setBusca, onEnter, tipo, setTipo, contagem, linhas, linha, onLinha, onVoltar, onOnibus,
}) {
  const [arraste, setArraste] = useState(null);
  const folha = useRef(null);
  const [aberto, setAberto] = useState(null); // route_id com os horários abertos
  const termo = semAcento(busca.trim());
  const dados = useHorarios(Boolean(termo || linha));

  // Linhas do cadastro sem nenhum ônibus agora: aparecem na busca para consultar os horários.
  const comOnibus = new Set(linhas.map((l) => l.numero));
  const semOnibus = !termo || !dados ? [] : Object.entries(dados.linhas)
    .filter(([, l]) => !comOnibus.has(l.n) && semAcento(`${l.n} ${l.nome}`).includes(termo))
    .sort(([, a], [, b]) => (semAcento(a.n) !== termo) - (semAcento(b.n) !== termo) || a.n.localeCompare(b.n, "pt-BR", { numeric: true }))
    .slice(0, 12);
  const alternar = (id) => setAberto(aberto === id ? null : id);

  // Arrasta por qualquer parte. Na lista, só quando ela está no topo (senão é rolagem).
  useArraste(folha, {
    ativo: movel,
    aceita: (dy, alvo) => {
      const lista = alvo.closest(".rolagem");
      if (!lista) return true;
      return dy > 0 ? lista.scrollTop <= 0 : nivel !== "cheio";
    },
    aoMover: (dy, altura) => setArraste(Math.max(PICO, Math.min(alturaDaFolha("cheio"), altura - dy))),
    aoSoltar: (dy, v, altura) => {
      const niveis = ["pico", "meio", "cheio"], h = altura - dy;
      let destino = [...niveis].sort((a, b) => Math.abs(alturaDaFolha(a) - h) - Math.abs(alturaDaFolha(b) - h))[0];
      // Um puxão rápido leva ao próximo nível, mesmo que o dedo tenha andado pouco.
      if (v > 0.5) destino = [...niveis].reverse().find((n) => alturaDaFolha(n) < h - 1) || "pico";
      else if (v < -0.5) destino = niveis.find((n) => alturaDaFolha(n) > h + 1) || "cheio";
      setNivel(destino);
      setArraste(null);
    },
  });

  const indice = ["todos", "SPPO", "BRT"].indexOf(tipo);

  if (!movel && recolhido) {
    return (
      <button className="reabrir vidro" onClick={() => setRecolhido(false)} aria-label="Abrir painel">
        <Marca /> <span>RioBus</span> <PanelLeftOpen size={18} />
      </button>
    );
  }

  return (
    <aside ref={folha} className={`painel vidro ${oculto ? "oculto" : ""} ${arraste != null ? "arrastando" : ""}`}
      style={movel ? { height: arraste ?? alturaDaFolha(nivel) } : undefined}>
      <header className="cabecalho">
        {movel && (
          <button className="puxador" aria-label={nivel === "pico" ? "Abrir lista de linhas" : "Recolher lista"}
            onClick={() => setNivel(nivel === "pico" ? "meio" : "pico")}><i /></button>
        )}
        <div className="titulo">
          <Marca />
          <div>
            <h1>RioBus</h1>
            <div className={`status ${status}`} role="status">
              <i />
              <span>{ROTULOS[status]}{idade !== null && status !== "carregando" ? ` · posições há ${idade} s` : ""}</span>
            </div>
          </div>
          {!movel && (
            <button className="icone" aria-label="Recolher painel" title="Recolher painel" onClick={() => setRecolhido(true)}>
              <PanelLeftClose size={19} />
            </button>
          )}
        </div>
        <label className="busca">
          <Search size={17} />
          <input type="search" enterKeyHint="search" value={busca} placeholder="Linha, destino ou veículo" aria-label="Buscar linha, destino ou veículo"
            onChange={(e) => setBusca(e.target.value)} onFocus={() => movel && nivel === "pico" && setNivel("cheio")}
            onKeyDown={(e) => { if (e.key === "Enter") { e.currentTarget.blur(); onEnter(); } }} />
          {busca && <button aria-label="Limpar busca" onClick={() => setBusca("")}><X size={14} /></button>}
        </label>
      </header>

      <div className="segmentos" style={{ "--i": indice }}>
        <span className="pilula" />
        {[["todos", "Todos", contagem.total], ["SPPO", "Ônibus", contagem.sppo], ["BRT", "BRT", contagem.brt]].map(([valor, nome, n]) => (
          <button key={valor} aria-pressed={tipo === valor} onClick={() => setTipo(valor)}>
            {nome} <small>{n.toLocaleString("pt-BR")}</small>
          </button>
        ))}
      </div>

      {aviso && <p className="aviso" role="alert">{aviso}</p>}

      {linha ? (
        <div className="rolagem" key={linha.chave}>
          <button className="voltar" onClick={onVoltar}><ChevronLeft size={18} /> Voltar</button>
          <div className="destaque">
            <span className={`selo grande ${linha.source === "BRT" ? "brt" : ""}`}>{linha.numero}</span>
            <div>
              <strong>{linha.nome}</strong>
              <small>{linha.onibus.length} {linha.onibus.length === 1 ? "veículo" : "veículos"} no mapa</small>
            </div>
          </div>
          <button className="botao-horarios" aria-expanded={aberto === linha.onibus[0]?.route_id} onClick={() => alternar(linha.onibus[0]?.route_id)}>
            <Clock size={17} /> Horários da linha
          </button>
          {aberto === linha.onibus[0]?.route_id && <Horarios dados={dados} routeId={aberto} />}
          <ul className="grupo">
            {linha.onibus.map((v) => (
              <li key={v.key}>
                <button onClick={() => onOnibus(v)}>
                  <BusFront size={18} className="discreto" />
                  <span className="texto"><strong>{v.vehicle_id}</strong><small>{v.destino ? `Destino: ${v.destino}` : movimento(v)}</small></span>
                  <span className={`ponto ${v.moving ? "andando" : ""}`} title={movimento(v)} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="rolagem">
          {linhas.length ? (
            <ul className="grupo">
              {linhas.map((l) => (
                <li key={l.chave}>
                  <button onClick={() => onLinha(l)}>
                    <span className={`selo ${l.source === "BRT" ? "brt" : ""}`}>{l.numero}</span>
                    <span className="texto">
                      <strong>{l.nome}</strong>
                      <small>{l.onibus.length} {l.onibus.length === 1 ? "veículo" : "veículos"} no mapa</small>
                    </span>
                    <ChevronRight size={17} className="discreto" />
                  </button>
                </li>
              ))}
            </ul>
          ) : semOnibus.length ? null : (
            <p className="vazio">{status === "carregando" ? "Buscando os ônibus…" : busca ? "Nenhuma linha encontrada. Confira o número ou o destino." : "Pesquise uma linha, um destino ou um veículo para ver os ônibus no mapa."}</p>
          )}
          {semOnibus.length > 0 && (
            <>
              <p className="sem-onibus-titulo">Sem ônibus com sinal agora. Toque para ver os horários.</p>
              {semOnibus.map(([id, l]) => (
                <div key={id}>
                  <ul className="grupo">
                    <li>
                      <button aria-expanded={aberto === id} onClick={() => alternar(id)}>
                        <span className="selo">{l.n}</span>
                        <span className="texto"><strong>{l.nome}</strong><small>Ver horários</small></span>
                        <Clock size={17} className="discreto" />
                      </button>
                    </li>
                  </ul>
                  {aberto === id && <Horarios dados={dados} routeId={id} />}
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </aside>
  );
}
