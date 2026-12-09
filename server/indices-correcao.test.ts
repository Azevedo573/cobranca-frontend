import { describe, expect, it, vi } from "vitest";
import {
  calcularCorrecaoPorIndice,
  calcularValorDevido,
  calcularValorDevidoComIndice,
  indiceAutomaticoDoCondominio,
  situacaoSerieIndice,
  type IndiceMensal,
} from "../shared/calculos";
import { buscarSerieSGS, converterDataSGS, normalizarRespostaSGS } from "./indices-bcb";

const serie: IndiceMensal[] = [
  { mesReferencia: "2026-01-01", valor: 1 },
  { mesReferencia: "2026-02-01", valor: 1 },
  { mesReferencia: "2026-03-01", valor: 1 },
];
const taxas = { taxaJurosMensal: 1, taxaMulta: 2, taxaHonorarios: 10, correcaoMonetaria: 0 };
const hoje = new Date(2026, 2, 20); // 20/03/2026

describe("correção monetária por índice", () => {
  it("acumula os fatores do mês do vencimento até o mês corrente", () => {
    const c = calcularCorrecaoPorIndice(1000, new Date(2026, 0, 10), serie, hoje);
    expect(c).toBeCloseTo(1000 * (1.01 ** 3 - 1), 6);
  });

  it("ignora meses fora do intervalo e débitos ainda não vencidos", () => {
    expect(calcularCorrecaoPorIndice(1000, new Date(2026, 1, 5), serie, hoje)).toBeCloseTo(1000 * (1.01 ** 2 - 1), 6);
    expect(calcularCorrecaoPorIndice(1000, new Date(2026, 3, 5), serie, hoje)).toBe(0);
  });

  it("série vazia resulta em correção zero e nunca negativa", () => {
    expect(calcularCorrecaoPorIndice(1000, new Date(2025, 0, 1), [], hoje)).toBe(0);
    expect(calcularCorrecaoPorIndice(1000, new Date(2026, 0, 1), [{ mesReferencia: "2026-01-01", valor: -5 }], hoje)).toBe(0);
  });

  it("só aplica índice com correção automática e índice válido", () => {
    expect(indiceAutomaticoDoCondominio({ indiceCorrecao: "IPCA", aplicarCorrecaoAuto: 1 })).toBe("IPCA");
    expect(indiceAutomaticoDoCondominio({ indiceCorrecao: "IPCA", aplicarCorrecaoAuto: 0 })).toBeNull();
    expect(indiceAutomaticoDoCondominio({ indiceCorrecao: "NENHUM", aplicarCorrecaoAuto: 1 })).toBeNull();
    expect(indiceAutomaticoDoCondominio(null)).toBeNull();
  });

  it("substitui o percentual fixo pelo índice e recalcula honorários sobre a base corrigida", () => {
    const venc = new Date(2026, 0, 10);
    const base = calcularValorDevido(1000, venc, taxas, 0);
    const r = calcularValorDevidoComIndice(1000, venc, taxas, 0, { indiceCorrecao: "IPCA", aplicarCorrecaoAuto: 1 }, { IPCA: serie }, hoje);
    const correcao = 1000 * (1.01 ** 3 - 1);
    expect(r.correcaoMonetaria).toBeCloseTo(correcao, 6);
    expect(r.honorarios).toBeCloseTo((1000 + base.juros + base.multa + correcao) * 0.1, 6);
    expect(r.valorTotal).toBeCloseTo(1000 + base.juros + base.multa + correcao + r.honorarios, 6);
  });

  it("sem correção automática mantém o cálculo legado", () => {
    const venc = new Date(2026, 0, 10);
    const r = calcularValorDevidoComIndice(1000, venc, { ...taxas, correcaoMonetaria: 0.5 }, 0, { indiceCorrecao: "IPCA", aplicarCorrecaoAuto: 0 }, { IPCA: serie });
    expect(r).toEqual(calcularValorDevido(1000, venc, { ...taxas, correcaoMonetaria: 0.5 }, 0));
  });

  it("classifica a série como vazia, desatualizada ou ok", () => {
    const dez = new Date(2026, 11, 9);
    expect(situacaoSerieIndice([], dez).situacao).toBe("vazia");
    expect(situacaoSerieIndice([{ mesReferencia: "2026-10-01", valor: 0.1 }], dez)).toEqual({ situacao: "ok", ultimoMes: "2026-10-01" });
    expect(situacaoSerieIndice([{ mesReferencia: "2026-08-01", valor: 0.1 }], dez).situacao).toBe("desatualizada");
  });
});

describe("leitura da API SGS do Banco Central", () => {
  it("converte datas e descarta linhas inválidas", () => {
    expect(converterDataSGS("01/10/2026")).toBe("2026-10-01");
    expect(converterDataSGS("2026-10-01")).toBeNull();
    expect(normalizarRespostaSGS([
      { data: "01/09/2026", valor: "0.82" },
      { data: "01/08/2026", valor: "-0.32" },
      { data: "xx", valor: "1" },
      { data: "01/07/2026", valor: "abc" },
    ])).toEqual([
      { mesReferencia: "2026-08-01", valor: -0.32 },
      { mesReferencia: "2026-09-01", valor: 0.82 },
    ]);
    expect(() => normalizarRespostaSGS({ erro: "x" })).toThrow();
  });

  it("consulta em janelas de até 5 anos e trata 404 como janela sem dados", async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(url);
      if (urls.length === 3) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => [{ data: `01/01/${2010 + (urls.length - 1) * 5}`, valor: "0.5" }] };
    });
    const r = await buscarSerieSGS("IPCA", new Date(2010, 0, 1), new Date(2026, 11, 9), fetchImpl);
    expect(urls).toHaveLength(4);
    expect(urls[0]).toContain("bcdata.sgs.433/");
    expect(urls[0]).toContain("dataInicial=01/01/2010&dataFinal=31/12/2014");
    expect(urls[1]).toContain("dataInicial=01/01/2015&dataFinal=31/12/2019");
    expect(urls[3]).toContain("dataFinal=09/12/2026");
    expect(r.map((p) => p.mesReferencia)).toEqual(["2010-01-01", "2015-01-01", "2025-01-01"]);
  });

  it("falha após 3 tentativas com erro", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    const p = buscarSerieSGS("IGP-M", new Date(2026, 0, 1), new Date(2026, 5, 1), fetchImpl);
    const verificacao = expect(p).rejects.toThrow(/IGP-M.*HTTP 500/);
    await vi.runAllTimersAsync();
    await verificacao;
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});
