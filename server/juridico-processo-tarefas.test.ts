import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";

const state = vi.hoisted(() => ({
  abertas: [] as any[],
  updates: [] as { set: any }[],
  eventos: [] as { tarefaId: number; tipo: string; descricao: string }[],
  notificacoes: [] as { tarefaId: number; ids: number[]; tipo: string }[],
  criadas: [] as { input: any; vinculo: any }[],
}));

vi.mock("./db", () => ({ getDb: async () => null }));
vi.mock("./db-prazos", () => ({ listarSuspensoes: async () => [] }));
vi.mock("./juridico-access", () => ({
  casoDentroDaCarteira: () => true,
  getJuridicoScope: async (actor: any) => ({ actor, admin: true, condominioIds: [] }),
}));
vi.mock("./juridico-tarefas", () => {
  const tx = {
    select: () => ({ from: () => ({ where: () => ({ for: async () => state.abertas.map(t => ({ ...t })) }) }) }),
    update: () => ({ set: (set: any) => ({ where: async () => { state.updates.push({ set }); return [{ affectedRows: 1 }]; } }) }),
  };
  return {
    tarefasDb: async () => ({ transaction: async (run: any) => run(tx) }),
    registrarEvento: async (_tx: any, _actor: any, tarefaId: number, tipo: string, descricao: string) => {
      state.eventos.push({ tarefaId, tipo, descricao });
    },
    notificar: async (_tx: any, tarefaId: number, ids: number[], tipo: string) => { state.notificacoes.push({ tarefaId, ids, tipo }); },
    criarTarefa: async (_actor: any, input: any, vinculo: any) => { state.criadas.push({ input, vinculo }); return { id: 99 }; },
    nomeUsuario: (u: any) => u.name ?? "Usuário",
  };
});

import { assuntoAcompanhamento, criarTarefaPreparo, dataTarefaPreparo, sincronizarTarefasDoPrazo } from "./juridico-processo-tarefas";

const fatal = new Date("2027-03-15T00:00:00.000Z");
const tarefa = (extra: Partial<any> = {}) => ({ id: 1, versao: 3, status: "pendente", responsavelId: 10,
  antecedenciaDias: 2, prazo: new Date("2027-03-13T00:00:00.000Z"), prazoFatalEm: fatal, ...extra });

beforeEach(() => {
  state.abertas = []; state.updates = []; state.eventos = []; state.notificacoes = []; state.criadas = [];
});

describe("dataTarefaPreparo", () => {
  it("volta a antecedência em dias úteis a partir do prazo fatal", () => {
    // 15/03/2027 é segunda-feira: dois dias úteis antes é quinta, 11/03.
    expect(dataTarefaPreparo(fatal, 2).toISOString()).toBe("2027-03-11T00:00:00.000Z");
    expect(dataTarefaPreparo(fatal, 0).toISOString()).toBe(fatal.toISOString());
  });
  it("não aceita antecedência negativa", () => {
    expect(dataTarefaPreparo(fatal, -5).toISOString()).toBe(fatal.toISOString());
  });
});

describe("assuntoAcompanhamento", () => {
  it("identifica o processo e respeita o limite da coluna", () => {
    expect(assuntoAcompanhamento("0001234-56.2026.8.19.0001")).toBe("Acompanhamento processual — 0001234-56.2026.8.19.0001");
    expect(assuntoAcompanhamento("9".repeat(400))).toHaveLength(255);
  });
});

describe("sincronizarTarefasDoPrazo", () => {
  it("move a data interna junto com o novo prazo fatal e avisa o responsável", async () => {
    state.abertas = [tarefa()];
    const novo = new Date("2027-03-22T00:00:00.000Z");
    const result = await sincronizarTarefasDoPrazo({ id: 20 }, 5, { tipo: "data", dataLimite: novo });
    expect(result.alteradas).toBe(1);
    expect(state.updates[0].set.prazo.toISOString()).toBe("2027-03-18T00:00:00.000Z");
    expect(state.updates[0].set.prazoFatalEm).toBe(novo);
    expect(state.updates[0].set.versao).toBe(4);
    expect(state.eventos[0]).toMatchObject({ tarefaId: 1, tipo: "prazo_sincronizado" });
    expect(state.notificacoes).toEqual([{ tarefaId: 1, ids: [10], tipo: "prazo_alterado" }]);
  });

  it("não mexe na tarefa quando a data do prazo não mudou", async () => {
    state.abertas = [tarefa()];
    const result = await sincronizarTarefasDoPrazo({ id: 20 }, 5, { tipo: "data", dataLimite: new Date(fatal) });
    expect(result.alteradas).toBe(0);
    expect(state.updates).toHaveLength(0);
  });

  it("cancela as tarefas de preparo quando o prazo é cancelado, sem notificar quem cancelou", async () => {
    state.abertas = [tarefa({ responsavelId: 20 })];
    await sincronizarTarefasDoPrazo({ id: 20 }, 5, { tipo: "cancelado" });
    expect(state.updates[0].set.status).toBe("cancelada");
    expect(state.eventos[0].descricao).toMatch(/cancelado/);
    expect(state.notificacoes).toHaveLength(0);
  });
});

describe("criarTarefaPreparo", () => {
  const actor = { id: 20, role: "admin", name: "Gestor" } as any;
  it("cria a tarefa na demanda do prazo com data interna e vínculo ao prazo fatal", async () => {
    const result = await criarTarefaPreparo(actor, { id: 5, titulo: "Contestação", dataLimite: fatal, processoId: null, demandaId: 8 },
      { antecedenciaDias: 3 });
    expect(result).toEqual({ id: 99 });
    expect(state.criadas[0].input).toMatchObject({ demandaId: 8, titulo: "Preparar: Contestação", prioridade: "alta",
      prazo: "2027-03-10T00:00:00.000Z", exigeRevisao: 0 });
    expect(state.criadas[0].input.responsavelId).toBeUndefined();
    expect(state.criadas[0].vinculo).toEqual({ prazoId: 5, prazoFatalEm: fatal, antecedenciaDias: 3 });
  });

  it("exige processo ou demanda para saber onde a tarefa fica", async () => {
    await expect(criarTarefaPreparo(actor, { id: 5, titulo: "X", dataLimite: fatal, processoId: null, demandaId: null },
      { antecedenciaDias: 2 })).rejects.toBeInstanceOf(TRPCError);
  });
});
