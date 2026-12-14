import { describe, expect, it } from "vitest";
import { honorariosDaParcela, honorariosTotaisDoAcordo, somarHonorarios, type AcordoHonorarios } from "@shared/honorarios";

const base = { snapshotPrincipal: 100000, installments: 3, principalVinculos: 100000, criadoEm: new Date("2026-12-01T12:00:00Z") };

describe("honorários do acordo (sem desconto)", () => {
  it("snapshot integral: o mesmo valor repetido em todas as parcelas é o honorário do acordo", () => {
    expect(honorariosTotaisDoAcordo({ ...base, snapshotsHonorarios: [10000, 10000, 10000] })).toBe(10000);
  });

  it("snapshot antigo rateado (valor / parcelas) volta ao honorário integral", () => {
    const antigo = { snapshotsHonorarios: [3333, 3333, 3333], snapshotPrincipal: 33333, installments: 3, principalVinculos: 100000, criadoEm: new Date("2026-09-01T12:00:00Z") };
    expect(honorariosTotaisDoAcordo(antigo)).toBe(9999);
    // Sem vínculos de origem, decide pela data de criação.
    expect(honorariosTotaisDoAcordo({ ...antigo, principalVinculos: 0 })).toBe(9999);
    expect(honorariosTotaisDoAcordo({ ...antigo, principalVinculos: 0, criadoEm: new Date("2026-11-15T12:00:00Z") })).toBe(3333);
  });

  it("entrada antiga também recebia a fração; a entrada não conta no divisor", () => {
    // Entrada + 2 parcelas, honorário 10000 dividido por 2 → 5000 em cada uma das 3.
    expect(honorariosTotaisDoAcordo({ snapshotsHonorarios: [5000, 5000, 5000], snapshotPrincipal: 50000, installments: 2, principalVinculos: 100000, criadoEm: base.criadoEm })).toBe(10000);
  });

  it("sem snapshot, não há composição", () => {
    expect(honorariosTotaisDoAcordo({ ...base, snapshotsHonorarios: [null, null] })).toBeNull();
  });
});

describe("honorários por parcela", () => {
  // Dívida: R$ 1.000 + juros/correção R$ 200 + honorários R$ 100. Desconto de R$ 150
  // só sobre juros/correção → acordo de R$ 1.150 em 2x de R$ 575.
  const acordo: AcordoHonorarios = { honorarios: 10000, valorParcelas: 115000 };

  it("distribui o honorário integral na proporção do valor da parcela", () => {
    expect(honorariosDaParcela(57500, acordo)).toBe(5000);
    expect(honorariosDaParcela(57500, { honorarios: 10000, valorParcelas: 115000 }) ?? 0).toBe(5000);
  });

  it("parcelas diferentes (entrada maior) recebem a parte proporcional e somam o integral", () => {
    const a: AcordoHonorarios = { honorarios: 10000, valorParcelas: 100000 };
    expect(honorariosDaParcela(40000, a)! + honorariosDaParcela(30000, a)! + honorariosDaParcela(30000, a)!).toBe(10000);
  });

  it("soma só parcelas com composição e conta as demais à parte", () => {
    const acordos = new Map<number, AcordoHonorarios>([[1, acordo], [2, { honorarios: null, valorParcelas: 50000 }]]);
    expect(somarHonorarios([{ acordoId: 1, amount: 57500 }, { acordoId: 2, amount: 50000 }, { acordoId: 3, amount: 1000 }], acordos))
      .toEqual({ honorarios: 5000, valor: 108500, semComposicao: 2 });
  });
});
