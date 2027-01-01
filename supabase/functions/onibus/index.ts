// Edge Function "onibus": consulta os feeds só quando alguém está usando o site.
// O último estado fica na tabela riobus_estado e é compartilhado por todos.
import GTFSRealtime from "npm:gtfs-realtime-bindings@3.0.0";
import dadosGTFS from "./gtfs.json" with { type: "json" };
import { atualizar, estadoVazio, montarResposta, prepararGTFS, URLS } from "./nucleo.mjs";

const VALIDADE = Number(Deno.env.get("VALIDADE_MS") || 10000); // idade máxima antes de consultar de novo
const ESPERA = 6000;   // quanto o pedido espera pela atualização antes de devolver o que já tem
const TRAVA = 60000;   // impede duas atualizações ao mesmo tempo
const VALIDADE_BOTAO = 3000;  // botão "atualizar": só reaproveita leitura quase instantânea
const ESPERA_BOTAO = 20000;   // e espera a consulta nova terminar
let emAndamento: Promise<void> | null = null;
const gtfs = prepararGTFS(dadosGTFS as never);
const urls = { SPPO: Deno.env.get("SPPO_URL") || URLS.SPPO, BRT: Deno.env.get("BRT_URL") || URLS.BRT };

const secretas = Deno.env.get("SUPABASE_SECRET_KEYS");
const chave: string = (secretas && JSON.parse(secretas).default) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const tabela = `${Deno.env.get("SUPABASE_URL")}/rest/v1/riobus_estado`;
const cabecalhos: Record<string, string> = { apikey: chave, "Content-Type": "application/json" };
if (!chave.startsWith("sb_")) cabecalhos.Authorization = `Bearer ${chave}`; // chave antiga (JWT)

async function banco(consulta: string, init: RequestInit = {}) {
  const r = await fetch(`${tabela}?id=eq.1&${consulta}`, { ...init, headers: { ...cabecalhos, ...init.headers } });
  if (!r.ok) throw new Error(`Banco respondeu HTTP ${r.status}: ${await r.text()}`);
  return r.status === 204 ? [] : await r.json();
}

// O estado vai comprimido para o banco (cerca de 1,4 MB viram menos de 300 KB).
const gzip = (texto: string) => new Blob([texto]).stream().pipeThrough(new CompressionStream("gzip"));

async function compactar(estado: unknown) {
  const bytes = new Uint8Array(await new Response(gzip(JSON.stringify(estado))).arrayBuffer());
  let binario = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { z: btoa(binario) };
}

async function descompactar(z: string) {
  const bytes = Uint8Array.from(atob(z), (c) => c.charCodeAt(0));
  return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
}

// Cópia em memória, para não baixar o estado do banco quando ele não mudou.
let copia: { marca: string; estado: ReturnType<typeof estadoVazio> } | null = null;

async function ler() {
  const [meta] = await banco("select=atualizado_em");
  if (!meta) throw new Error("Tabela riobus_estado vazia: rode o SQL de supabase/migrations");
  if (copia?.marca !== meta.atualizado_em) {
    const [linha] = await banco("select=estado,atualizado_em");
    copia = { marca: linha.atualizado_em, estado: linha.estado?.z ? await descompactar(linha.estado.z) : estadoVazio() };
  }
  return copia!;
}

async function renovar(atual: NonNullable<typeof copia>) {
  // Só quem conseguir a trava consulta os feeds.
  const ganhou = await banco(`bloqueado_ate=lt.${new Date().toISOString()}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ bloqueado_ate: new Date(Date.now() + TRAVA).toISOString() }),
  });
  if (!ganhou.length) return;
  try {
    const estado = await atualizar(atual.estado, { GTFS: GTFSRealtime, gtfs, urls });
    const marca = new Date().toISOString();
    const [linha] = await banco("select=atualizado_em", {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ estado: await compactar(estado), atualizado_em: marca, bloqueado_ate: "1970-01-01T00:00:00Z" }),
    });
    copia = { marca: linha.atualizado_em, estado };
  } catch (e) {
    await banco("", { method: "PATCH", body: JSON.stringify({ bloqueado_ate: "1970-01-01T00:00:00Z" }) });
    throw e;
  }
}

const CORS = {
  "Access-Control-Allow-Origin": Deno.env.get("CORS_ORIGIN") || "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "GET") return new Response("Método não permitido", { status: 405, headers: CORS });
  try {
    const parametros = new URL(req.url).searchParams;
    const forcar = parametros.get("agora") === "1";
    let atual = await ler();
    if (Date.now() - Date.parse(atual.marca) >= (forcar ? VALIDADE_BOTAO : VALIDADE)) {
      const marcaAntes = atual.marca, fim = Date.now() + (forcar ? ESPERA_BOTAO : ESPERA);
      const tarefa = emAndamento ||= renovar(atual).catch((e) => console.error(e.message)).finally(() => (emAndamento = null));
      // @ts-ignore: existe no Supabase; deixa a atualização terminar depois da resposta.
      globalThis.EdgeRuntime?.waitUntil(tarefa);
      let prazo;
      await Promise.race([tarefa, new Promise((r) => (prazo = setTimeout(r, fim - Date.now())))]);
      clearTimeout(prazo);
      atual = copia || atual;
      // Outra cópia da função já estava consultando: no botão, espera o resultado dela.
      while (forcar && atual.marca === marcaAntes && Date.now() < fim) {
        await new Promise((r) => setTimeout(r, 1000));
        atual = await ler();
      }
    }
    const corpo = JSON.stringify(montarResposta(atual.estado, parametros.get("v")));
    const headers: Record<string, string> = { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Accept-Encoding" };
    if (!/gzip/.test(req.headers.get("accept-encoding") || "")) return new Response(corpo, { headers });
    headers["Content-Encoding"] = "gzip";
    return new Response(gzip(corpo), { headers });
  } catch (e) {
    console.error((e as Error).message);
    return Response.json({ erro: (e as Error).message }, { status: 500, headers: CORS });
  }
});
