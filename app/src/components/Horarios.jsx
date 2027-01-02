import { useEffect, useState } from "react";
import "./Horarios.css";

let promessa; // um download só para o app todo
export function useHorarios(precisa) {
  const [dados, setDados] = useState(null);
  useEffect(() => {
    if (!precisa || dados) return;
    let ativo = true;
    promessa ||= fetch(`${import.meta.env.BASE_URL}data/horarios.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .catch((e) => { promessa = null; throw e; });
    promessa.then((d) => ativo && setDados(d)).catch(() => {});
    return () => { ativo = false; };
  }, [precisa, dados]);
  return dados;
}

const DIAS = [["U", "Dia útil"], ["S", "Sábado"], ["D", "Dom./feriado"]];
const hora = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

function tipoDeHoje(feriados) {
  const d = new Date();
  const data = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return feriados.includes(data) || d.getDay() === 0 ? "D" : d.getDay() === 6 ? "S" : "U";
}

function Periodos({ p }) {
  if (!p) return <p className="h-vazio">Sem saídas programadas neste dia.</p>;
  if (p.length === 1 && p[0][1] === 1440) return <p className="h-grande">24 horas</p>;
  if (p.length === 1) {
    const [primeira, ultima] = p[0];
    if (ultima < primeira && primeira >= 18 * 60) return ( // começa à noite e vira a madrugada
      <>
        <p className="h-rotulo">Linha noturna · saídas a noite toda</p>
        <p className="h-grande">{hora(primeira)} às {hora(ultima)}</p>
        <p className="h-detalhe">A primeira sai às <b>{hora(primeira)}</b> e a última às <b>{hora(ultima)}</b> da madrugada</p>
      </>
    );
    return (
      <>
        <p className="h-rotulo">Última saída</p>
        <p className="h-grande">{hora(ultima)}</p>
        <p className="h-detalhe">Depois disso, só volta a sair às <b>{hora(primeira)}</b></p>
      </>
    );
  }
  return (
    <>
      <p className="h-rotulo">Saídas somente nestes períodos</p>
      {p.map(([a, b]) => <p className="h-periodo" key={a}>{a === b ? hora(a) : `${hora(a)} às ${hora(b)}`}</p>)}
    </>
  );
}

export default function Horarios({ dados, routeId }) {
  const [dia, setDia] = useState(null);
  const linha = dados?.linhas[routeId];
  if (!dados) return <p className="h-vazio">Carregando horários…</p>;
  if (!linha) return <p className="h-vazio">Não há horários cadastrados para esta linha.</p>;
  const hoje = tipoDeHoje(dados.feriados), escolhido = dia || hoje;
  return (
    <section className="horarios">
      <div className="h-dias">
        {DIAS.map(([v, nome]) => (
          <button key={v} aria-pressed={escolhido === v} onClick={() => setDia(v)}>{nome}{hoje === v ? " · hoje" : ""}</button>
        ))}
      </div>
      {linha.s.map((s) => (
        <div className="h-terminal" key={s.de}>
          <h3>Saindo de {s.de}</h3>
          <Periodos p={s.d[escolhido]} />
        </div>
      ))}
      <p className="h-nota">Horários programados no cadastro da prefeitura de 2026. Podem ter mudado.</p>
    </section>
  );
}
