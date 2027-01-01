import { useRef } from "react";
import { X, RotateCcw, Check, Pipette } from "lucide-react";
import { usePuxarParaFechar } from "../hooks/useArraste";
import { CORES, MAPAS, PADRAO, eClaro, temaDoMapa } from "../map/aparencia";
import "./Aparencia.css";

function Cores({ titulo, valor, original, amostra, onMudar }) {
  const propria = valor && !CORES.includes(valor) && valor !== original;
  return (
    <div className="linha-cor">
      <h3>{titulo}</h3>
      <div className="amostras">
        {original !== undefined && (
          <button className={`amostra ${original ? "" : "original"}`} style={original || amostra ? { background: original || amostra } : undefined}
            aria-label="Cor original" aria-pressed={valor === original} onClick={() => onMudar(original)}>
            {valor === original && <Check size={15} />}
          </button>
        )}
        {CORES.filter((c) => c !== original).map((c) => (
          <button key={c} className="amostra" style={{ background: c }} aria-label={`Cor ${c}`} aria-pressed={valor === c} onClick={() => onMudar(c)}>
            {valor === c && <Check size={15} />}
          </button>
        ))}
        <label className={`amostra livre ${propria ? "marcada" : ""}`} style={propria ? { background: valor } : undefined} title="Escolher outra cor">
          <Pipette size={14} />
          <input type="color" value={valor || "#ffffff"} aria-label={`${titulo}: outra cor`} onChange={(e) => onMudar(e.target.value)} />
        </label>
      </div>
    </div>
  );
}

export default function Aparencia({ valor, onMudar, onFechar }) {
  const folha = useRef(null);
  usePuxarParaFechar(folha, true, onFechar);
  const mudar = (parte) => onMudar({ ...valor, ...parte });
  const tema = temaDoMapa(valor);

  return (
    <section ref={folha} className="aparencia vidro" aria-label="Aparência">
      <div className="alca" />
      <header>
        <h2>Aparência</h2>
        <button className="icone" aria-label="Restaurar padrão" title="Restaurar padrão" onClick={() => onMudar({ ...PADRAO })}><RotateCcw size={17} /></button>
        <button className="icone" aria-label="Fechar" onClick={onFechar}><X size={18} /></button>
      </header>
      <div className="corpo">
        <h3>Tema do mapa</h3>
        <div className="temas">
          {Object.entries(MAPAS).map(([id, nome]) => {
            const c = temaDoMapa({ mapa: id });
            const marcado = valor.mapa === id && !valor.fundo && !valor.agua && !valor.ruas;
            return (
              <button key={id} aria-pressed={marcado} onClick={() => mudar({ mapa: id, fundo: null, agua: null, ruas: null })}>
                <svg viewBox="0 0 60 44" aria-hidden="true" style={{ background: c.fundo }}>
                  <path d="M38 0c-4 14 8 24 22 22V0Z" fill={c.agua} />
                  <path d="M-2 30 62 20M18-2l8 48" stroke={eClaro(c.fundo) ? "#c9c9cf" : c.expressa} strokeWidth="4" fill="none" />
                </svg>
                <span>{nome}</span>
              </button>
            );
          })}
        </div>
        <div className="proprias">
          {[["fundo", "Fundo", tema.fundo], ["agua", "Água", tema.agua], ["ruas", "Ruas", tema.expressa]].map(([k, nome, cor]) => (
            <label key={k}>
              <input type="color" value={cor} onChange={(e) => mudar({ [k]: e.target.value })} />
              <span>{nome}</span>
            </label>
          ))}
        </div>

        <Cores titulo="Cor dos ônibus" valor={valor.onibus} original={null} amostra="#1f74e8" onMudar={(c) => mudar({ onibus: c })} />
        <Cores titulo="Cor do BRT" valor={valor.brt} original={null} amostra="#f4730c" onMudar={(c) => mudar({ brt: c })} />
        <Cores titulo="Linha dos ônibus" valor={valor.linha} original={PADRAO.linha} onMudar={(c) => mudar({ linha: c })} />
        <Cores titulo="Linha do BRT" valor={valor.linhaBrt} original={PADRAO.linhaBrt} onMudar={(c) => mudar({ linhaBrt: c })} />

        <h3>Espessura da linha</h3>
        <div className="opcoes">
          {[[0.7, "Fina"], [1, "Média"], [1.6, "Grossa"]].map(([n, nome]) => (
            <button key={nome} aria-pressed={valor.espessura === n} onClick={() => mudar({ espessura: n })}>{nome}</button>
          ))}
        </div>

        <Cores titulo="Cor dos botões e destaques" valor={valor.destaque} original={PADRAO.destaque} onMudar={(c) => mudar({ destaque: c })} />
      </div>
    </section>
  );
}
