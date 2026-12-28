import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import {
  calcularComposicaoAcordo,
  explicarDiferencaAcordo,
  reaisParaCentavos,
  textoComposicaoAcordo,
} from "../shared/composicao-acordo";
import { composicaoRegistrada, montarContextoBoletoAcordo } from "./boleto-acordo";
import { gerarBoletoPDF, type DadosBoleto } from "./boleto-pdf";
import { montarOrigemDividaAcordo } from "./origem-divida-acordo";

/** Boleto CNAB fictício com acordo de 1 parcela: base R$ 5.973,60 e total negociado R$ 5.973,50. */
function boletoFicticio(): DadosBoleto {
  const vencimento = new Date("2025-02-22T12:00:00Z");
  const snapshot = { snapshotPrincipal: 500000, snapshotCorrecao: 20960, snapshotMulta: 10000, snapshotJuros: 10000,
    snapshotHonorarios: 56400, snapshotValorAtualizado: 597360 };
  const origemDivida = montarOrigemDividaAcordo(
    [{ cobrancaId: 1, titulo: "Título fictício", valorOriginal: 500000, vencimento: new Date("2024-01-10T12:00:00Z") }],
    [snapshot]
  );
  return {
    nomeBeneficiario: "Beneficiário Sintético", cnpjBeneficiario: "00000000000000", enderecoBeneficiario: "Rua Sintética, 1",
    banco: "208", nomeBanco: "BTG", agencia: "0050", digitoAgencia: "", conta: "432260", digitoConta: "0", carteira: "1", convenio: "11051861158",
    nossoNumero: "1000000024", dataVencimento: vencimento, dataEmissao: new Date("2025-02-20T12:00:00Z"), valor: 597350,
    especieDocumento: "DD", aceite: "N", nomeSacado: "Pagador Sintético", cpfCnpjSacado: "00000000000", enderecoSacado: "Rua Sintética, 2",
    cidadeSacado: "Cidade Sintética", ufSacado: "SP", cepSacado: "00000-000", localPagamento: "Pagável em qualquer banco",
    instrucoes: ["Não receber após o vencimento"], seuNumero: "DOC-SINT-1",
    origemDivida,
  };
}

describe("reaisParaCentavos", () => {
  it("arredonda uma vez, sem ruído de ponto flutuante", () => {
    expect(reaisParaCentavos(0.1)).toBe(10);
    expect(reaisParaCentavos(0.1 + 0.2)).toBe(30);
    expect(reaisParaCentavos(1.005)).toBe(101);
    expect(reaisParaCentavos(59.735)).toBe(5974);
  });
  it("valor inválido ou negativo vira zero", () => {
    expect(reaisParaCentavos(Number.NaN)).toBe(0);
    expect(reaisParaCentavos(-5)).toBe(0);
    expect(reaisParaCentavos(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("calcularComposicaoAcordo", () => {
  it("o caso do boleto: base 5.973,60 com desconto de R$ 0,10 fecha em 5.973,50", () => {
    const c = calcularComposicaoAcordo({
      baseTitulosCentavos: 597360, descontoReais: 0.1, custasAvulsasReais: 0, outrasDespesasReais: 0, taxaCobrancaReais: 0,
    });
    expect(c).toEqual({ baseTitulos: 597360, desconto: 10, custasAvulsas: 0, outrasDespesas: 0, taxaCobranca: 0, creditoAnterior: 0, totalAntesDoParcelamento: 597350 });
  });

  it("o total é sempre a soma exata das partes gravadas (percentuais com frações de centavo)", () => {
    let semente = 7;
    const aleatorio = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 2000; i++) {
      const base = Math.floor(aleatorio() * 5_000_000);
      const c = calcularComposicaoAcordo({
        baseTitulosCentavos: base,
        descontoReais: (aleatorio() * 7.5 / 100) * (base / 100) + Math.floor(aleatorio() * 300) / 100,
        custasAvulsasReais: Math.floor(aleatorio() * 90000) / 100,
        outrasDespesasReais: (aleatorio() * 3 / 100) * (base / 100),
        taxaCobrancaReais: (aleatorio() * 10 / 100) * (base / 100),
      });
      for (const v of Object.values(c)) expect(Number.isSafeInteger(v) && v >= 0).toBe(true);
      expect(c.desconto).toBeLessThanOrEqual(c.baseTitulos);
      expect(c.totalAntesDoParcelamento).toBe(c.baseTitulos - c.desconto + c.custasAvulsas + c.outrasDespesas + c.taxaCobranca);
    }
  });

  it("desconto maior que a base é limitado à base (os títulos não ficam negativos)", () => {
    const c = calcularComposicaoAcordo({
      baseTitulosCentavos: 10000, descontoReais: 250, custasAvulsasReais: 12.34, outrasDespesasReais: 0, taxaCobrancaReais: 0,
    });
    expect(c.desconto).toBe(10000);
    expect(c.totalAntesDoParcelamento).toBe(1234);
  });

  it("campos vazios ou inválidos na tela não viram NaN no total", () => {
    const c = calcularComposicaoAcordo({
      baseTitulosCentavos: 10000, descontoReais: Number.NaN, custasAvulsasReais: Number.NaN, outrasDespesasReais: -3, taxaCobrancaReais: Number.NaN,
    });
    expect(c.totalAntesDoParcelamento).toBe(10000);
  });
});

describe("explicação da diferença entre base e total negociado", () => {
  it("acordo antigo (sem registro): mostra só a diferença, sem afirmar que foi desconto", () => {
    expect(textoComposicaoAcordo({ baseTitulos: 597360, totalNegociado: 597350, composicao: null }))
      .toBe("Diferença entre a base dos títulos e o total negociado: -R$ 0,10 (desconto ou acréscimos não discriminados neste acordo).");
    expect(textoComposicaoAcordo({ baseTitulos: 597360, totalNegociado: 597360, composicao: null })).toBeNull();
    expect(textoComposicaoAcordo({ baseTitulos: null, totalNegociado: 597350, composicao: null })).toBeNull();
  });

  it("acordo novo com desconto registrado", () => {
    const composicao = { descontoValor: 10, descontoPercentual: null, custasAvulsasValor: 0, outrasDespesasValor: 0, taxaCobrancaValor: 0 };
    expect(textoComposicaoAcordo({ baseTitulos: 597360, totalNegociado: 597350, composicao }))
      .toBe("Composição: Base dos títulos R$ 5.973,60 - desconto concedido R$ 0,10 = total negociado R$ 5.973,50.");
    expect(explicarDiferencaAcordo({ baseTitulos: 597360, totalNegociado: 597350, composicao }).ajusteParcelamento).toBe(0);
  });

  it("separa acréscimos e o arredondamento/juros do parcelamento", () => {
    const composicao = { descontoValor: 5000, descontoPercentual: "5.0000", custasAvulsasValor: 12000, outrasDespesasValor: 0, taxaCobrancaValor: 300 };
    // 100.000 - 5.000 + 12.300 = 107.300; parcelado em 3x com juros fechou 110.001
    expect(textoComposicaoAcordo({ baseTitulos: 100000, totalNegociado: 110001, composicao }))
      .toBe("Composição: Base dos títulos R$ 1.000,00 - desconto concedido R$ 50,00 + custas, despesas e taxa R$ 123,00 + juros/arredondamento do parcelamento R$ 27,01 = total negociado R$ 1.100,01.");
  });

  it("registro sem desconto nem diferença não gera texto", () => {
    const composicao = { descontoValor: 0, descontoPercentual: null, custasAvulsasValor: 0, outrasDespesasValor: 0, taxaCobrancaValor: 0 };
    expect(textoComposicaoAcordo({ baseTitulos: 100000, totalNegociado: 100000, composicao })).toBeNull();
  });

  it("composicaoRegistrada ignora acordos antigos (desconto NULL) e valores corrompidos", () => {
    expect(composicaoRegistrada({ descontoValor: null })).toBeNull();
    expect(composicaoRegistrada(null)).toBeNull();
    expect(composicaoRegistrada({ descontoValor: -1 })).toBeNull();
    expect(composicaoRegistrada({ descontoValor: 10, custasAvulsasValor: null, outrasDespesasValor: 2.5, taxaCobrancaValor: 3 }))
      .toEqual({ descontoValor: 10, descontoPercentual: null, custasAvulsasValor: 0, outrasDespesasValor: 0, taxaCobrancaValor: 3, creditoAnteriorValor: 0 });
  });
});

describe("boleto em PDF com a composição", () => {
  const textoPdf = async (composicao: Parameters<typeof montarContextoBoletoAcordo>[0]["composicao"]) => {
    const dados = boletoFicticio();
    const contextoAcordo = montarContextoBoletoAcordo({
      acordoId: 1, valorOrigem: 597360, totalNegociado: 597350, parcelaAtualId: 1,
      parcelas: [{ id: 1, installmentNumber: 1, amount: 597350, dueDate: dados.dataVencimento, status: "pendente" }],
      composicao,
    });
    const pdf = await gerarBoletoPDF({ ...dados, contextoAcordo });
    return execFileSync("pdftotext", ["-layout", "-", "-"], { input: pdf }).toString("utf8").replace(/\s+/g, " ");
  };

  it("acordo antigo continua com 'Descontos: não discriminados' e mostra a diferença", async () => {
    const texto = await textoPdf(null);
    expect(texto).toContain("Base dos títulos na formalização: R$ 5.973,60");
    expect(texto).toContain("Descontos: não discriminados no histórico.");
    expect(texto).toContain("Diferença entre a base dos títulos e o total negociado: -R$ 0,10");
  });

  it("acordo com desconto registrado mostra o desconto concedido", async () => {
    const texto = await textoPdf({ descontoValor: 10, descontoPercentual: null, custasAvulsasValor: 0, outrasDespesasValor: 0, taxaCobrancaValor: 0 });
    expect(texto).toContain("Desconto concedido: R$ 0,10");
    expect(texto).toContain("Composição: Base dos títulos R$ 5.973,60 - desconto concedido R$ 0,10 = total negociado R$ 5.973,50.");
    expect(texto).not.toContain("Diferença entre a base");
    expect(texto).not.toContain("Descontos: não discriminados no histórico.");
  });
});
