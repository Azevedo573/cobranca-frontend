import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ fluxo: null as any, etapas: [] as any[], criadas: [] as any[], gerencia: false, selects: 0 }));
vi.mock("./db", () => ({ getDb: async () => null }));
vi.mock("./db-prazos", () => ({ listarSuspensoes: async () => [] }));
vi.mock("./juridico-access", () => ({
  getJuridicoScope: async (actor: any) => ({ actor, admin: false, canManage: false, canCreate: false }),
  assertDemandaAccess: async (actor: any) => ({ scope: { actor, canManage: state.gerencia }, gerencia: state.gerencia, demanda: {} }),
}));
vi.mock("./juridico-tarefas", () => ({
  tarefasDb: async () => ({
    select: () => ({ from: () => ({ where: () => {
      const call = state.selects++;
      const rows = call === 0 ? [state.fluxo] : state.etapas;
      return Object.assign(Promise.resolve(rows), { limit: async () => rows, orderBy: async () => rows });
    } }) }),
  }),
  criarTarefa: async (_actor: any, input: any) => { state.criadas.push(input); return { id: state.criadas.length }; },
}));

import { aplicarFluxo, planoDoFluxo, salvarFluxo } from "./juridico-fluxos";

beforeEach(() => {
  state.selects = 0; state.criadas = []; state.gerencia = false;
  state.fluxo = { id: 1, nome: "Cobrança", ativo: 1 };
  state.etapas = [
    { id: 1, ordem: 0, titulo: "Conferir débito", descricao: null, diasUteis: 0, prioridade: "alta", exigeRevisao: 0 },
    { id: 2, ordem: 1, titulo: "Petição inicial", descricao: "Usar modelo", diasUteis: 5, prioridade: "alta", exigeRevisao: 1 },
  ];
});

describe("planoDoFluxo", () => {
  it("calcula as datas em dias úteis a partir do início", () => {
    expect(planoDoFluxo([{ diasUteis: 0 }, { diasUteis: 5 }], "2026-04-17")).toEqual(["2026-04-17", "2026-04-28"]);
  });
});

describe("aplicarFluxo", () => {
  const actor = { id: 10, role: "advogado" } as any;
  it("cria uma tarefa por etapa, com data e origem do fluxo", async () => {
    const r = await aplicarFluxo(actor, { fluxoId: 1, demandaId: 8, inicio: "2026-03-06" });
    expect(r.criadas).toBe(2);
    expect(state.criadas[0]).toMatchObject({ demandaId: 8, titulo: "Conferir débito", prazo: "2026-03-06T00:00:00.000Z" });
    expect(state.criadas[1].prazo).toBe("2026-03-13T00:00:00.000Z");
    expect(state.criadas[1].descricao).toContain("Fluxo: Cobrança (etapa 2 de 2)");
  });
  it("só aplica revisão obrigatória para quem gerencia a demanda", async () => {
    await aplicarFluxo(actor, { fluxoId: 1, demandaId: 8, inicio: "2026-03-06" });
    expect(state.criadas[1].exigeRevisao).toBe(0);
    state.selects = 0; state.criadas = []; state.gerencia = true;
    await aplicarFluxo(actor, { fluxoId: 1, demandaId: 8, inicio: "2026-03-06" });
    expect(state.criadas[1].exigeRevisao).toBe(1);
  });
  it("recusa fluxo inativo", async () => {
    state.fluxo = { ...state.fluxo, ativo: 0 };
    await expect(aplicarFluxo(actor, { fluxoId: 1, demandaId: 8, inicio: "2026-03-06" })).rejects.toThrow(/inativo/);
  });
});

describe("salvarFluxo", () => {
  it("bloqueia quem não é gestor nem admin", async () => {
    await expect(salvarFluxo({ id: 10, role: "advogado" } as any, { nome: "X", ativo: true,
      etapas: [{ titulo: "a", diasUteis: 0, prioridade: "media", exigeRevisao: 0 }] })).rejects.toThrow(/gestor/);
  });
});
