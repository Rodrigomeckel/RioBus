import { useRef, useState } from "react";
import { Search, X, ChevronLeft, ChevronRight, PanelLeftClose, PanelLeftOpen, BusFront } from "lucide-react";
import Marca from "./Marca";

const ROTULOS = { carregando: "Carregando", vivo: "Ao vivo", parcial: "Parcial", atrasado: "Desatualizado", offline: "Sem conexão" };
export const PICO = 176; // altura da folha recolhida no celular (px)

export const alturaDaFolha = (nivel) =>
  nivel === "pico" ? PICO : nivel === "meio" ? Math.round(window.innerHeight * 0.54) : window.innerHeight - 12;

const movimento = (v) => (v.moving == null ? "Aguardando leitura" : v.moving ? "Em movimento" : "Parado");

export default function Painel({
  movel, oculto, nivel, setNivel, recolhido, setRecolhido, status, idade, aviso,
  busca, setBusca, onEnter, tipo, setTipo, contagem, linhas, linha, onLinha, onVoltar, onOnibus,
}) {
  const [arraste, setArraste] = useState(null);
  const gesto = useRef(null);

  const iniciar = (e) => {
    if (!movel || e.target.closest("button, input")) return;
    gesto.current = { y: e.clientY, h: e.currentTarget.parentElement.offsetHeight };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const arrastar = (e) => {
    const g = gesto.current;
    if (g) setArraste(Math.max(PICO, Math.min(alturaDaFolha("cheio"), g.h + g.y - e.clientY)));
  };
  const soltar = () => {
    const g = gesto.current;
    gesto.current = null;
    if (!g) return;
    if (arraste != null) {
      const [melhor] = ["pico", "meio", "cheio"].sort((a, b) => Math.abs(alturaDaFolha(a) - arraste) - Math.abs(alturaDaFolha(b) - arraste));
      setNivel(melhor);
    }
    setArraste(null);
  };

  const indice = ["todos", "SPPO", "BRT"].indexOf(tipo);

  if (!movel && recolhido) {
    return (
      <button className="reabrir vidro" onClick={() => setRecolhido(false)} aria-label="Abrir painel">
        <Marca /> <span>RioBus</span> <PanelLeftOpen size={18} />
      </button>
    );
  }

  return (
    <aside className={`painel vidro ${oculto ? "oculto" : ""} ${arraste != null ? "arrastando" : ""}`}
      style={movel ? { height: arraste ?? alturaDaFolha(nivel) } : undefined}>
      <header className="cabecalho" onPointerDown={iniciar} onPointerMove={arrastar} onPointerUp={soltar} onPointerCancel={soltar}>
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
          ) : (
            <p className="vazio">{status === "carregando" ? "Buscando os ônibus…" : busca ? "Nenhuma linha encontrada. Confira o número ou o destino." : "Pesquise uma linha, um destino ou um veículo para ver os ônibus no mapa."}</p>
          )}
        </div>
      )}
    </aside>
  );
}
