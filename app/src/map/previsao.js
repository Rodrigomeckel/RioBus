// Previsão de chegada num ponto. É uma estimativa: posição do GPS + tempos do cadastro oficial.
const KMH_PADRAO = 18;      // usado quando o cadastro não tem horários
const LONGE_DA_ROTA = 120;  // metros: além disso o ônibus não está neste traçado
const DIFERENCA_RUMO = 75;  // graus entre o rumo do ônibus e o da rua

// Coordenadas em metros (plano local, suficiente para a cidade).
const plano = ([lat, lon]) => [lon * 102470, lat * 110920];

export function medir(tracado) {
  const pts = tracado.map(plano), trechos = [];
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], dx = pts[i][0] - ax, dy = pts[i][1] - ay, len = Math.hypot(dx, dy);
    if (!len) continue;
    trechos.push({ ax, ay, dx, dy, len, s, rumo: (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360 });
    s += len;
  }
  return trechos;
}

function projetar(t, x, y) {
  const f = Math.max(0, Math.min(1, ((x - t.ax) * t.dx + (y - t.ay) * t.dy) / (t.len * t.len)));
  return { s: t.s + f * t.len, d: Math.hypot(x - t.ax - f * t.dx, y - t.ay - f * t.dy) };
}

// Posição de cada parada ao longo do traçado, sempre avançando (rotas que passam 2x na mesma rua).
export function situarParadas(trechos, coordenadas) {
  let inicio = 0;
  return coordenadas.map((c) => {
    const [x, y] = plano(c);
    let melhor = null, indice = inicio;
    for (let i = inicio; i < trechos.length; i++) {
      const p = projetar(trechos[i], x, y);
      if (!melhor || p.d < melhor.d) { melhor = p; indice = i; }
      else if (melhor.d < 40 && p.s - melhor.s > 500) break;
    }
    inicio = indice;
    return melhor?.s ?? 0;
  });
}

// Onde o ônibus está no traçado, só se estiver perto e indo no mesmo sentido.
function situarOnibus(trechos, v) {
  if (v.heading == null) return null;
  const [x, y] = plano([v.latitude, v.longitude]);
  let melhor = null;
  for (const t of trechos) {
    const dif = Math.abs(((v.heading - t.rumo + 540) % 360) - 180);
    if (dif > DIFERENCA_RUMO) continue;
    const p = projetar(t, x, y);
    if (p.d <= LONGE_DA_ROTA && (!melhor || p.d < melhor.d)) melhor = p;
  }
  return melhor?.s ?? null;
}

// Tempo do cadastro numa posição qualquer do traçado (interpolado entre as paradas).
function tempoEm(s, posicoes, tempos) {
  let i = posicoes.findIndex((p) => p >= s);
  if (i < 0) i = posicoes.length - 1;
  if (i === 0) i = 1;
  const a = posicoes[i - 1], b = posicoes[i], ta = tempos[i - 1], tb = tempos[i];
  if (ta == null || tb == null) return null;
  return ta + (tb - ta) * (b > a ? Math.max(0, Math.min(1, (s - a) / (b - a))) : 0);
}

// Próximos ônibus para a parada de índice "alvo". Devolve minutos e metros, do mais perto ao mais longe.
export function prever({ trechos, posicoes, tempos, alvo, onibus, agora }) {
  const lista = [];
  for (const v of onibus) {
    const s = situarOnibus(trechos, v);
    if (s == null || s > posicoes[alvo] + 30) continue; // sem sentido definido, outro sentido ou já passou
    const metros = Math.max(0, posicoes[alvo] - s);
    const antes = tempoEm(s, posicoes, tempos), chegada = tempos[alvo];
    const porCadastro = antes != null && chegada != null && chegada > antes;
    const total = porCadastro ? chegada - antes : metros / (KMH_PADRAO / 3.6);
    const idade = Math.max(0, agora / 1000 - v.last_update); // o ônibus andou desde o último sinal
    lista.push({ id: v.vehicle_id, metros, segundos: Math.max(0, total - idade) });
  }
  return lista.sort((a, b) => a.segundos - b.segundos);
}
