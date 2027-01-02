// O último ônibus da noite já saiu do terminal? Tudo pelo horário programado (horarios.json).
const NOITE_DE = 19, NOITE_ATE = 6; // o aviso é de fim de noite: só das 19h às 6h
const DIA = 24 * 60;

const diaDe = (agora, n) => new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + n);
function tipo(data, feriados) {
  const ymd = `${data.getFullYear()}${String(data.getMonth() + 1).padStart(2, "0")}${String(data.getDate()).padStart(2, "0")}`;
  return feriados.includes(ymd) || data.getDay() === 0 ? "D" : data.getDay() === 6 ? "S" : "U";
}

export const normalizar = (s) => String(s).normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

// Devolve os terminais da linha `numero` em que não há mais saída nesta noite.
export function encerrados(dados, numero, agora) {
  if (agora.getHours() < NOITE_DE && agora.getHours() >= NOITE_ATE) return [];
  const terminais = new Map();
  let nome = "";
  for (const l of Object.values(dados.linhas)) {
    if (normalizar(l.n) !== normalizar(numero)) continue;
    nome ||= l.nome;
    for (const s of l.s) terminais.set(s.de, [...(terminais.get(s.de) || []), s.d]);
  }
  const t = agora.getHours() * 60 + agora.getMinutes(); // minutos desde a meia-noite de hoje
  const saida = [];
  for (const [de, quadros] of terminais) {
    const periodos = [];
    for (let n = -1; n <= 7; n++) {
      const dia = tipo(diaDe(agora, n), dados.feriados);
      for (const d of quadros) for (const [a, b] of d[dia] || []) periodos.push([n * DIA + a, n * DIA + (b < a ? b + DIA : b)]); // b < a: passa da meia-noite
    }
    if (periodos.some(([a, b]) => a <= t && t <= b)) continue; // ainda dentro do período de saídas
    const ultima = Math.max(...periodos.map((p) => p[1]).filter((b) => b < t));
    const volta = Math.min(...periodos.map((p) => p[0]).filter((a) => a > t));
    // Sem saída recente (linha que não rodou hoje) ou intervalo curto: não é "o último da noite".
    if (!Number.isFinite(ultima) || t - ultima > 12 * 60 || !Number.isFinite(volta) || volta - ultima <= 120) continue;
    const horaUltima = Math.floor((((ultima % DIA) + DIA) % DIA) / 60);
    if (horaUltima < NOITE_DE && horaUltima >= NOITE_ATE) continue;
    const quandoSaiu = diaDe(agora, 0).getTime() + ultima * 60000; // igual antes e depois da meia-noite
    saida.push({ numero, nome, de, ultima, volta, quandoSaiu, diasAte: Math.floor(volta / DIA) });
  }
  return saida;
}
