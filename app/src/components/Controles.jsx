import { useState } from "react";
import { Sun, Moon, SlidersHorizontal, LocateFixed, Palette, Plus, Minus, Check, RefreshCw } from "lucide-react";

export default function Controles({ claro, setClaro, tipo, setTipo, verRotas, setVerRotas, onLocalizar, localizando, map, onAparencia, verPontos, setVerPontos, onAtualizar, atualizando }) {
  const [filtros, setFiltros] = useState(false);
  return (
    <nav className="controles" aria-label="Controles do mapa" onKeyDown={(e) => e.key === "Escape" && setFiltros(false)}>
      <div className="capsula vidro">
        <button aria-label={atualizando ? "Atualizando posições" : "Atualizar posições"} title="Atualizar agora" aria-busy={atualizando} className={atualizando ? "girando" : ""} onClick={onAtualizar}>
          <RefreshCw size={20} />
        </button>
      </div>
      <div className="capsula vidro">
        <button aria-label={claro ? "Usar tema escuro" : "Usar tema claro"} title="Alternar tema" onClick={() => setClaro(!claro)}>
          {claro ? <Moon size={20} /> : <Sun size={20} />}
        </button>
        <button aria-label="Aparência" title="Cores e temas" onClick={onAparencia}>
          <Palette size={20} />
        </button>
        <button aria-label="Filtros" title="Filtros" aria-expanded={filtros} className={filtros || tipo !== "todos" || !verRotas ? "ativo" : ""} onClick={() => setFiltros(!filtros)}>
          <SlidersHorizontal size={20} />
        </button>
        <button aria-label="Minha localização" title="Minha localização" className={localizando ? "pulsando" : ""} onClick={onLocalizar}>
          <LocateFixed size={20} />
        </button>
      </div>
      <div className="capsula vidro">
        <button aria-label="Aproximar" title="Aproximar" onClick={() => map?.zoomIn()}><Plus size={20} /></button>
        <button aria-label="Afastar" title="Afastar" onClick={() => map?.zoomOut()}><Minus size={20} /></button>
      </div>
      {filtros && (
        <>
          <div className="fundo-menu" onClick={() => setFiltros(false)} />
          <div className="menu vidro" role="menu">
            <p>Mostrar veículos</p>
            {[["todos", "Todos"], ["SPPO", "Ônibus"], ["BRT", "BRT"]].map(([v, n]) => (
              <button key={v} role="menuitemradio" aria-checked={tipo === v} onClick={() => setTipo(v)}>
                {n}{tipo === v && <Check size={17} />}
              </button>
            ))}
            <p>Mapa</p>
            <button role="menuitemcheckbox" aria-checked={verRotas} onClick={() => setVerRotas(!verRotas)}>
              Trajetos das linhas<span className={`chave ${verRotas ? "ligada" : ""}`} />
            </button>
            <button role="menuitemcheckbox" aria-checked={verPontos} onClick={() => setVerPontos(!verPontos)}>
              Pontos de ônibus<span className={`chave ${verPontos ? "ligada" : ""}`} />
            </button>
          </div>
        </>
      )}
    </nav>
  );
}
