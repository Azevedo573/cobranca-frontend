import { describe, expect, it } from "vitest";
import { honorariosDaParcela, somarHonorarios } from "@shared/honorarios";

describe("honorários por parcela (regra proporcional)", () => {
  it("aplica a proporção da dívida ao valor pago, inclusive com desconto", () => {
    // Dívida R$ 1.000 + honorários R$ 100 = R$ 1.100; acordo de R$ 990 em 3x R$ 330.
    const p = { amount: 33000, snapshotHonorarios: 10000, snapshotValorAtualizado: 110000 };
    expect(honorariosDaParcela(p)).toBe(3000);
    expect(somarHonorarios([p, p, p])).toEqual({ honorarios: 9000, valor: 99000, semComposicao: 0 });
  });

  it("funciona com snapshot antigo rateado por parcela", () => {
    expect(honorariosDaParcela({ amount: 36667, snapshotHonorarios: 3333, snapshotValorAtualizado: 36667 })).toBe(3333);
  });

  it("parcela sem composição não inventa honorários", () => {
    for (const p of [
      { amount: 1000, snapshotHonorarios: null, snapshotValorAtualizado: 1000 },
      { amount: 1000, snapshotHonorarios: 100, snapshotValorAtualizado: 0 },
      { amount: 1000, snapshotHonorarios: 2000, snapshotValorAtualizado: 1000 },
      { amount: null, snapshotHonorarios: 100, snapshotValorAtualizado: 1000 },
    ]) {
      expect(honorariosDaParcela(p)).toBeNull();
    }
    expect(somarHonorarios([
      { amount: 1000, snapshotHonorarios: null, snapshotValorAtualizado: null },
      { amount: 1100, snapshotHonorarios: 100, snapshotValorAtualizado: 1100 },
    ])).toEqual({ honorarios: 100, valor: 2100, semComposicao: 1 });
  });

  it("honorários zero quando a dívida não tinha honorários", () => {
    expect(honorariosDaParcela({ amount: 5000, snapshotHonorarios: 0, snapshotValorAtualizado: 5000 })).toBe(0);
  });
});
