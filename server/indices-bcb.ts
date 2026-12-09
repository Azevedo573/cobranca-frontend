/**
 * Índices de correção monetária (IPCA, IGP-M, INPC, IGP-DI).
 *
 * - Sincroniza a tabela local indicesBCB com a API SGS do Banco Central.
 * - Lê as séries locais para o cálculo de correção (sem chamar a API no cálculo).
 *
 * A sincronização só insere meses ausentes e atualiza valores revisados; nunca
 * apaga registros. É idempotente e pode rodar quantas vezes for preciso.
 */

import { and, eq } from "drizzle-orm";
import { indicesbcb } from "../drizzle/schema";
import { getDb } from "./db";
import {
  INDICES_CORRECAO,
  situacaoSerieIndice,
  type IndiceCorrecao,
  type IndiceMensal,
  type SeriesIndices,
} from "../shared/calculos";

/** Códigos das séries mensais (variação %) no SGS do Banco Central. */
export const CODIGOS_SGS: Record<IndiceCorrecao, number> = {
  IPCA: 433,
  "IGP-M": 189,
  INPC: 188,
  "IGP-DI": 190,
};

/** Histórico carregado na primeira sincronização (tabela vazia). */
export const ANO_INICIAL_PADRAO = 2010;

type FetchLike = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

function dataBR(d: Date): string {
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

/** Converte "DD/MM/AAAA" em "AAAA-MM-01"; null se inválida. */
export function converterDataSGS(data: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(data ?? "").trim());
  if (!m) return null;
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12) return null;
  return `${m[3]}-${m[2]}-01`;
}

/** Valida e normaliza a resposta da API SGS. Linhas inválidas são descartadas. */
export function normalizarRespostaSGS(dados: unknown): IndiceMensal[] {
  if (!Array.isArray(dados)) throw new Error("Resposta inesperada da API do Banco Central");
  const porMes = new Map<string, number>();
  for (const item of dados) {
    const mes = converterDataSGS((item as { data?: string })?.data ?? "");
    const valor = Number(String((item as { valor?: string })?.valor ?? "").replace(",", "."));
    if (!mes || !Number.isFinite(valor) || Math.abs(valor) >= 100) continue;
    porMes.set(mes, valor);
  }
  return Array.from(porMes, ([mesReferencia, valor]) => ({ mesReferencia, valor })).sort((a, b) =>
    a.mesReferencia.localeCompare(b.mesReferencia),
  );
}

/**
 * Busca a série no SGS em janelas de até 5 anos (a API limita o intervalo por
 * consulta) e com até 3 tentativas por janela.
 */
export async function buscarSerieSGS(
  indice: IndiceCorrecao,
  desde: Date,
  ate: Date,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): Promise<IndiceMensal[]> {
  const codigo = CODIGOS_SGS[indice];
  const resultado: IndiceMensal[] = [];
  let inicio = new Date(desde.getFullYear(), desde.getMonth(), 1);
  while (inicio <= ate) {
    const fimJanela = new Date(Math.min(new Date(inicio.getFullYear() + 5, inicio.getMonth(), 0).getTime(), ate.getTime()));
    const url =
      `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados?formato=json` +
      `&dataInicial=${dataBR(inicio)}&dataFinal=${dataBR(fimJanela)}`;
    let ultimoErro: unknown = null;
    let dados: IndiceMensal[] | null = null;
    for (let tentativa = 1; tentativa <= 3 && dados === null; tentativa++) {
      try {
        const resposta = await fetchImpl(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
        // 404 = janela sem dados publicados (ex.: meses futuros).
        if (resposta.status === 404) dados = [];
        else if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
        else dados = normalizarRespostaSGS(await resposta.json());
      } catch (erro) {
        ultimoErro = erro;
        if (tentativa < 3) await new Promise((r) => setTimeout(r, 1500 * tentativa));
      }
    }
    if (dados === null) {
      throw new Error(`Falha ao consultar ${indice} no Banco Central: ${(ultimoErro as Error)?.message ?? ultimoErro}`);
    }
    resultado.push(...dados);
    inicio = new Date(fimJanela.getFullYear(), fimJanela.getMonth() + 1, 1);
  }
  return resultado;
}

export type ResultadoSincronizacaoIndice = {
  indice: IndiceCorrecao;
  inseridos: number;
  atualizados: number;
  ultimoMes: string | null;
  erro?: string;
};

/**
 * Sincroniza os índices com o Banco Central. Com a tabela vazia, carrega desde
 * ANO_INICIAL_PADRAO; depois, revisa os últimos 12 meses (o IGP-M e outros
 * podem ser revisados) e acrescenta os meses novos.
 */
export async function sincronizarIndicesBCB(opcoes: {
  indices?: IndiceCorrecao[];
  anoInicial?: number;
  hoje?: Date;
  fetchImpl?: FetchLike;
} = {}): Promise<ResultadoSincronizacaoIndice[]> {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível");
  const hoje = opcoes.hoje ?? new Date();
  const resultados: ResultadoSincronizacaoIndice[] = [];

  for (const indice of opcoes.indices ?? INDICES_CORRECAO) {
    try {
      const existentes = await db
        .select({ mesReferencia: indicesbcb.mesReferencia, valor: indicesbcb.valor })
        .from(indicesbcb)
        .where(eq(indicesbcb.indice, indice));
      const atuais = new Map(existentes.map((r) => [r.mesReferencia, Number(r.valor)]));
      const ultimoLocal = existentes.reduce<string | null>((max, r) => (!max || r.mesReferencia > max ? r.mesReferencia : max), null);

      let desde: Date;
      if (!ultimoLocal || opcoes.anoInicial) {
        desde = new Date(opcoes.anoInicial ?? ANO_INICIAL_PADRAO, 0, 1);
      } else {
        const [a, m] = ultimoLocal.split("-").map(Number);
        desde = new Date(a, m - 1 - 12, 1);
      }

      const serie = await buscarSerieSGS(indice, desde, hoje, opcoes.fetchImpl);
      let inseridos = 0;
      let atualizados = 0;
      for (const ponto of serie) {
        const atual = atuais.get(ponto.mesReferencia);
        if (atual === undefined) {
          await db.insert(indicesbcb).values({ indice, mesReferencia: ponto.mesReferencia, valor: ponto.valor.toFixed(4) });
          atuais.set(ponto.mesReferencia, ponto.valor);
          inseridos++;
        } else if (Math.abs(atual - ponto.valor) > 0.00005) {
          await db
            .update(indicesbcb)
            .set({ valor: ponto.valor.toFixed(4) })
            .where(and(eq(indicesbcb.indice, indice), eq(indicesbcb.mesReferencia, ponto.mesReferencia)));
          atualizados++;
        }
      }
      const ultimoMes = Array.from(atuais.keys()).reduce<string | null>((max, m) => (!max || m > max ? m : max), null);
      resultados.push({ indice, inseridos, atualizados, ultimoMes });
    } catch (erro) {
      resultados.push({ indice, inseridos: 0, atualizados: 0, ultimoMes: null, erro: (erro as Error)?.message ?? String(erro) });
    }
  }
  invalidarCacheSeriesIndices();
  return resultados;
}

/** Lê as séries locais de todos os índices (poucas centenas de linhas). */
export async function carregarSeriesIndices(): Promise<SeriesIndices> {
  const db = await getDb();
  if (!db) return {};
  const linhas = await db
    .select({ indice: indicesbcb.indice, mesReferencia: indicesbcb.mesReferencia, valor: indicesbcb.valor })
    .from(indicesbcb)
    .orderBy(indicesbcb.mesReferencia);
  const series: SeriesIndices = {};
  for (const l of linhas) {
    const indice = l.indice as IndiceCorrecao;
    (series[indice] ??= []).push({ mesReferencia: l.mesReferencia, valor: Number(l.valor) });
  }
  return series;
}

// Cache curto para cálculos em lote (listas, relatórios). Invalidado após sincronizar.
let cacheSeries: { valor: SeriesIndices; ts: number } | null = null;
const CACHE_SERIES_MS = 60_000;

/** Séries com cache de 60 s; use em consumidores que calculam muitas cobranças. */
export async function obterSeriesIndices(): Promise<SeriesIndices> {
  if (!cacheSeries || Date.now() - cacheSeries.ts > CACHE_SERIES_MS) {
    cacheSeries = { valor: await carregarSeriesIndices(), ts: Date.now() };
  }
  return cacheSeries.valor;
}

export function invalidarCacheSeriesIndices() {
  cacheSeries = null;
}

/** Resumo por índice para a tela administrativa e os avisos. */
export async function statusIndices(hoje: Date = new Date()) {
  const series = await carregarSeriesIndices();
  return INDICES_CORRECAO.map((indice) => {
    const serie = series[indice] ?? [];
    const { situacao, ultimoMes } = situacaoSerieIndice(serie, hoje);
    return {
      indice,
      meses: serie.length,
      primeiroMes: serie[0]?.mesReferencia ?? null,
      ultimoMes,
      situacao,
    };
  });
}
