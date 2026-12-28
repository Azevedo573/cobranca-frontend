import { describe, expect, it } from "vitest";
import { acordoVivo } from "../shared/acordo-vivo";
import { calcularComposicaoAcordo, textoComposicaoAcordo } from "../shared/composicao-acordo";
import { calcularCreditoAnterior } from "../shared/credito-acordo";
import { honorariosLiquidosDoAcordo } from "../shared/honorarios";

const q = (acordoId: number, valorPago: number, honorariosRecebidos: number, vinculos: Array<[number, number]>) => ({
  acordoId, valorPago, honorariosRecebidos, vinculos: vinculos.map(([cobrancaId, valorOriginal]) => ({ cobrancaId, valorOriginal })),
});

describe("crédito de acordo quebrado", () => {
  it("novo acordo com todas as dívidas recebe o valor pago inteiro", () => {
    const c = calcularCreditoAnterior([1, 2], [q(10, 31914, 2900, [[1, 50000], [2, 35000]])]);
    expect(c).toEqual({ valor: 31914, honorarios: 2900, origens: [{ acordoId: 10, valor: 31914, honorarios: 2900, parcial: false }] });
  });
  it("só parte das dívidas: proporcional ao valor original", () => {
    const c = calcularCreditoAnterior([2], [q(10, 30000, 3000, [[1, 75000], [2, 25000]])]);
    expect(c.valor).toBe(7500);
    expect(c.honorarios).toBe(750);
    expect(c.origens[0].parcial).toBe(true);
  });
  it("cadeia de quebras soma o que foi pago em todas", () => {
    const c = calcularCreditoAnterior([1], [q(10, 30000, 0, [[1, 85000]]), q(11, 20000, 0, [[1, 85000]]), q(12, 0, 0, [[1, 85000]])]);
    expect(c.valor).toBe(50000);
    expect(c.origens.map(o => o.acordoId)).toEqual([10, 11]);
  });
  it("acordo quebrado de outras dívidas não gera crédito", () => {
    expect(calcularCreditoAnterior([3], [q(10, 30000, 0, [[1, 85000]])]).valor).toBe(0);
  });
  it("sem valor original registrado, divide pelo número de dívidas", () => {
    expect(calcularCreditoAnterior([1], [q(10, 10001, 0, [[1, 0], [2, 0]])]).valor).toBe(5001);
  });
  it("vínculo duplicado não altera a proporção", () => {
    expect(calcularCreditoAnterior([1], [q(10, 10000, 0, [[1, 100], [1, 100], [2, 100]])]).valor).toBe(5000);
  });
});

describe("composição com crédito", () => {
  const base = { baseTitulosCentavos: 100000, descontoReais: 100, custasAvulsasReais: 50, outrasDespesasReais: 0, taxaCobrancaReais: 0 };
  it("total = base − desconto − crédito + acréscimos", () => {
    const c = calcularComposicaoAcordo({ ...base, creditoAnteriorCentavos: 31914 });
    expect(c.creditoAnterior).toBe(31914);
    expect(c.totalAntesDoParcelamento).toBe(100000 - 10000 - 31914 + 5000);
  });
  it("crédito maior que o total fica limitado (tela recusa)", () => {
    const c = calcularComposicaoAcordo({ ...base, creditoAnteriorCentavos: 999999 });
    expect(c.totalAntesDoParcelamento).toBe(0);
    expect(c.creditoAnterior).toBe(95000);
  });
  it("texto do boleto mostra o valor já pago e fecha sem ajuste", () => {
    const t = textoComposicaoAcordo({ baseTitulos: 100000, totalNegociado: 63086, composicao: {
      descontoValor: 10000, descontoPercentual: null, custasAvulsasValor: 5000, outrasDespesasValor: 0, taxaCobrancaValor: 0, creditoAnteriorValor: 31914 } });
    expect(t).toBe("Composição: Base dos títulos R$ 1.000,00 - desconto concedido R$ 100,00 - valor já pago em acordo anterior R$ 319,14 + custas, despesas e taxa R$ 50,00 = total negociado R$ 630,86.");
  });
});

describe("acordo quebrado é histórico", () => {
  it.each([
    ["ativo", null, true],
    ["inadimplente", null, true],
    ["inadimplente", new Date(), false],
    ["cancelado", new Date(), false],
    ["pago", null, false],
  ] as const)("%s com quebra %s → vivo %s", (status, dataQuebra, vivo) => {
    expect(acordoVivo({ status, dataQuebra })).toBe(vivo);
  });
  it("honorários do novo acordo descontam os já recebidos", () => {
    expect(honorariosLiquidosDoAcordo(10000, 2900)).toBe(7100);
    expect(honorariosLiquidosDoAcordo(10000, null)).toBe(10000);
    expect(honorariosLiquidosDoAcordo(1000, 2900)).toBe(0);
    expect(honorariosLiquidosDoAcordo(null, 2900)).toBeNull();
  });
});
