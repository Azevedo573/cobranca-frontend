import { describe, expect, it } from "vitest";
import { agregarCarteira, faixaDaCobranca } from "../shared/carteira";

const AGORA = new Date("2026-12-13T15:00:00Z").getTime();
const diasAtras = (n: number) => new Date(AGORA - n * 86_400_000);

describe("faixaDaCobranca", () => {
  it("separa por dias de atraso, igual à coluna Atraso", () => {
    expect(faixaDaCobranca({ status: "pendente", dueDate: diasAtras(-5) }, AGORA)).toBe("a_vencer");
    expect(faixaDaCobranca({ status: "pendente", dueDate: diasAtras(0) }, AGORA)).toBe("a_vencer");
    expect(faixaDaCobranca({ status: "em_cobranca", dueDate: diasAtras(1) }, AGORA)).toBe("ate_30");
    expect(faixaDaCobranca({ status: "em_cobranca", dueDate: diasAtras(30) }, AGORA)).toBe("ate_30");
    expect(faixaDaCobranca({ status: "em_negociacao", dueDate: diasAtras(31) }, AGORA)).toBe("ate_90");
    expect(faixaDaCobranca({ status: "acordo_atrasado", dueDate: diasAtras(120) }, AGORA)).toBe("ate_180");
    expect(faixaDaCobranca({ status: "pendente", dueDate: diasAtras(181) }, AGORA)).toBe("mais_180");
  });

  it("jurídico vai para a própria faixa, mesmo sem vencimento", () => {
    expect(faixaDaCobranca({ status: "judicial", dueDate: diasAtras(400) }, AGORA)).toBe("juridico");
    expect(faixaDaCobranca({ status: "judicial", dueDate: null }, AGORA)).toBe("juridico");
  });

  it("deixa de fora pagas, canceladas, suspensas e cobertas por acordo em dia", () => {
    for (const status of ["pago", "cancelado", "suspenso", "acordo", "em_acordo"]) {
      expect(faixaDaCobranca({ status, dueDate: diasAtras(60) }, AGORA)).toBeNull();
    }
  });
});

describe("agregarCarteira", () => {
  it("soma valores, conta unidades distintas e ordena condomínios por valor", () => {
    const r = agregarCarteira(
      [
        { devedorId: 1, condominioId: 10, amount: 10_000, status: "pendente", dueDate: diasAtras(40) },
        { devedorId: 1, condominioId: 10, amount: 5_000, status: "pendente", dueDate: diasAtras(70) },
        { devedorId: 2, condominioId: 20, amount: 30_000, status: "em_cobranca", dueDate: diasAtras(45) },
        { devedorId: 3, condominioId: 20, amount: 8_000, status: "judicial", dueDate: diasAtras(500) },
        { devedorId: 4, condominioId: 20, amount: 99_999, status: "pago", dueDate: diasAtras(45) },
        { devedorId: 5, condominioId: 30, amount: 2_000, status: "pendente", dueDate: null },
      ],
      new Map([[10, "Ed. Mirante"], [20, "Res. Vila Nova"]]),
      AGORA,
    );
    expect(r.total).toBe(53_000);
    expect(r.unidades).toBe(3);
    expect(r.condominios).toBe(2);
    expect(r.semVencimento).toEqual({ valor: 2_000, cobrancas: 1 });

    const ate90 = r.faixas.find((f) => f.id === "ate_90")!;
    expect(ate90).toMatchObject({ valor: 45_000, cobrancas: 3, unidades: 2 });
    expect(ate90.condominios.map((c) => c.nome)).toEqual(["Res. Vila Nova", "Ed. Mirante"]);
    expect(ate90.condominios[1]).toMatchObject({ valor: 15_000, unidades: 1 });

    expect(r.faixas.find((f) => f.id === "juridico")).toMatchObject({ valor: 8_000, unidades: 1 });
    expect(r.faixas.map((f) => f.id)).toEqual(["a_vencer", "ate_30", "ate_90", "ate_180", "mais_180", "juridico"]);
  });
});
