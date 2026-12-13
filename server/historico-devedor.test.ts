import { describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ getDb: async () => null }));

import { montarHistoricoDevedor, type FontesHistorico } from "./historico-devedor";

const d = (s: string) => new Date(`${s}T12:00:00Z`);
const vazio: FontesHistorico = {
  tentativas: [], conversas: [], atendimentos: [], acordos: [], parcelasPagas: [],
  cobrancasPagas: [], demandas: [], processos: [], movimentacoes: [], prazos: [],
};

describe("montarHistoricoDevedor", () => {
  it("junta cobrança, acordo, pagamento e jurídico do mais recente ao mais antigo", () => {
    const eventos = montarHistoricoDevedor({
      ...vazio,
      tentativas: [{ id: 1, attemptDate: d("2026-11-03"), contactType: "telefone", result: "sem_resposta", notes: "Caixa postal", usuario: "Rafael", cobrancaId: 7 }],
      acordos: [{ id: 5, status: "inadimplente", agreedAmount: 1_141_992, installments: 12, createdAt: d("2026-03-10"), updatedAt: d("2026-08-15"), dataQuebra: d("2026-08-15"), motivoQuebra: "Parcela 4 sem pagamento" }],
      parcelasPagas: [{ id: 9, acordoId: 5, installmentNumber: 3, amount: 95_166, paymentDate: d("2026-06-12") }],
      processos: [{ id: 2, numeroCNJ: "0812345-67.2026.8.19.0001", vara: "3ª Vara Cível", dataAjuizamento: d("2026-09-20"), createdAt: d("2026-09-21") }],
      movimentacoes: [{ id: 3, processoId: 2, data: d("2026-12-11"), tipo: "despacho", descricao: "Intime-se o executado." }],
      prazos: [{ id: 4, processoId: 2, titulo: "Contestação aos embargos", dataLimite: d("2026-12-15"), status: "pendente", concluidoEm: null, createdAt: d("2026-12-11"), responsavelNome: "Dra. Helena" }],
    });

    expect(eventos.map((e) => e.grupo)).toEqual(["juridico", "juridico", "cobranca", "juridico", "acordo", "pagamento", "acordo"]);

    const ligacao = eventos.find((e) => e.id === "tentativa-1")!;
    expect(ligacao).toMatchObject({ titulo: "Ligação", contexto: "Rafael, sem resposta", link: "/processos/7" });

    const quebra = eventos.find((e) => e.id === "acordo-quebra-5")!;
    expect(quebra).toMatchObject({ titulo: "Acordo #5 quebrado", descricao: "Parcela 4 sem pagamento", link: "/acordos/5" });

    const prazo = eventos.find((e) => e.id === "prazo-4")!;
    expect(prazo.titulo).toBe("Prazo lançado: Contestação aos embargos");
    expect(prazo.descricao).toBe("Vence em 15/12/2026");
  });

  it("mostra prazo cumprido na data de conclusão e esconde prazo cancelado", () => {
    const eventos = montarHistoricoDevedor({
      ...vazio,
      prazos: [
        { id: 1, processoId: null, titulo: "Juntar planilha", dataLimite: d("2026-10-10"), status: "concluido", concluidoEm: d("2026-10-08"), createdAt: d("2026-10-01"), responsavelNome: null },
        { id: 2, processoId: null, titulo: "Recurso", dataLimite: d("2026-10-20"), status: "cancelado", concluidoEm: null, createdAt: d("2026-10-02"), responsavelNome: null },
      ],
    });
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ titulo: "Prazo cumprido: Juntar planilha", data: d("2026-10-08") });
  });

  it("promessa de pagamento ganha título próprio e acordo quitado aparece uma vez", () => {
    const eventos = montarHistoricoDevedor({
      ...vazio,
      tentativas: [{ id: 2, attemptDate: d("2026-12-01"), contactType: "whatsapp", result: "promessa_pagamento", notes: null, usuario: null, cobrancaId: null }],
      acordos: [{ id: 8, status: "pago", agreedAmount: 324_000, installments: 6, createdAt: d("2024-06-01"), updatedAt: d("2024-12-01"), dataQuebra: null, motivoQuebra: null }],
    });
    expect(eventos.find((e) => e.id === "tentativa-2")).toMatchObject({ titulo: "Promessa de pagamento", contexto: null, link: null });
    expect(eventos.filter((e) => e.id.startsWith("acordo-quitado"))).toHaveLength(1);
  });
});
