import { describe, expect, it } from "vitest";
import { baseDoDesconto, descontoPedido, dividaAjuizada, problemaDoDesconto, STATUS_COBRANCA_ACORDAVEL } from "../shared/desconto-acordo";
import { validarNovoAcordo, valorOriginalDoAcordo, type NovoAcordoInput } from "./criar-acordo";

// Títulos: principal 850,00 · juros 3,68 · multa 17,00 · correção 2,00 · honorários 87,27 → total 959,95
const partes = { principal: 85000, juros: 368, multa: 1700, correcao: 200 };
const snapshot = { snapshotPrincipal: 85000, snapshotJuros: 368, snapshotMulta: 1700, snapshotCorrecao: 200, snapshotHonorarios: 8727, snapshotValorAtualizado: 95995 };

function acordo(desconto: number, extra: Partial<NovoAcordoInput["composicao"]> = {}): NovoAcordoInput {
  const total = 95995 - desconto;
  return {
    cobrancaIds: [1], devedorId: 1, condominioId: 16, totalAmount: total, agreedAmount: total, installments: 1,
    firstPaymentDate: new Date("2027-02-10T12:00:00Z"), paymentFrequency: "mensal",
    parcelas: [{ installmentNumber: 1, amount: total, dueDate: new Date("2027-02-10T12:00:00Z"), ...snapshot }],
    composicao: { descontoValor: desconto, custasAvulsasValor: 0, outrasDespesasValor: 0, taxaCobrancaValor: 0, ...extra },
  };
}

describe("desconto do acordo: só juros, multa e correção", () => {
  it("base sem assembleia exclui valor original e honorários", () => {
    expect(baseDoDesconto(partes, false)).toBe(2268);
    expect(baseDoDesconto(partes, true)).toBe(87268);
  });
  it("percentual incide sobre a base, mais o valor em R$", () => {
    expect(descontoPedido(2268, 50, 0)).toBe(1134);
    expect(descontoPedido(2268, 10, 500)).toBe(727);
    expect(descontoPedido(2268, Number.NaN, -3)).toBe(0);
  });
  it("aponta desconto acima do permitido", () => {
    expect(problemaDoDesconto(2268, partes, false)).toBeNull();
    expect(problemaDoDesconto(2269, partes, false)).toMatch(/assembleia/);
    expect(problemaDoDesconto(87268, partes, true)).toBeNull();
    expect(problemaDoDesconto(87269, partes, true)).toMatch(/Honorários não têm desconto/);
  });
});

describe("validação no servidor", () => {
  it("aceita desconto até juros + multa + correção", () => {
    expect(() => validarNovoAcordo(acordo(2268))).not.toThrow();
  });
  it("recusa desconto que alcança o valor original ou os honorários sem assembleia", () => {
    expect(() => validarNovoAcordo(acordo(5000))).toThrow(/assembleia/);
  });
  it("com assembleia (data + ata) aceita desconto no valor original", () => {
    const a = acordo(30000, { descontoAssembleia: { data: new Date("2026-12-01T12:00:00Z"), ataUrl: "https://storage/ata.pdf" } });
    expect(() => validarNovoAcordo(a)).not.toThrow();
  });
  it("assembleia sem ata, sem data válida ou com data futura é recusada", () => {
    expect(() => validarNovoAcordo(acordo(30000, { descontoAssembleia: { data: new Date("2026-12-01"), ataUrl: "" } }))).toThrow(/ata/);
    expect(() => validarNovoAcordo(acordo(30000, { descontoAssembleia: { data: new Date("x"), ataUrl: "u" } }))).toThrow(/data/);
    expect(() => validarNovoAcordo(acordo(30000, { descontoAssembleia: { data: new Date(Date.now() + 5 * 86400_000), ataUrl: "u" } }))).toThrow(/futura/);
  });
  it("desconto sem a composição dos títulos é recusado", () => {
    const a = acordo(1000);
    a.parcelas = a.parcelas.map(({ snapshotJuros, ...p }) => p);
    expect(() => validarNovoAcordo(a)).toThrow(/composição dos títulos/);
  });
  it("sem desconto não exige composição dos títulos", () => {
    const a = acordo(0);
    a.parcelas = a.parcelas.map(({ snapshotJuros, snapshotMulta, snapshotCorrecao, ...p }) => p);
    expect(() => validarNovoAcordo(a)).not.toThrow();
  });
});

describe("valor original do acordo", () => {
  it("é o total atualizado sem desconto, vindo do snapshot", () => {
    const a = acordo(2000);
    expect(a.totalAmount).toBe(93995);
    expect(valorOriginalDoAcordo(a)).toBe(95995);
  });
  it("sem snapshot mantém o informado", () => {
    const a = acordo(0);
    a.parcelas = a.parcelas.map(({ snapshotValorAtualizado, ...p }) => p);
    expect(valorOriginalDoAcordo(a)).toBe(95995);
  });
});

describe("dívidas que entram em acordo e etiqueta Judicial", () => {
  it("aceita pendente, em cobrança, em negociação, suspenso e judicial", () => {
    expect([...STATUS_COBRANCA_ACORDAVEL].sort()).toEqual(["em_cobranca", "em_negociacao", "judicial", "pendente", "suspenso"]);
  });
  it("etiqueta segue o status judicial ou a marca de ajuizada", () => {
    expect(dividaAjuizada({ status: "judicial" })).toBe(true);
    expect(dividaAjuizada({ status: "em_acordo", ajuizada: 1 })).toBe(true);
    expect(dividaAjuizada({ status: "em_acordo", ajuizada: false })).toBe(false);
  });
});
