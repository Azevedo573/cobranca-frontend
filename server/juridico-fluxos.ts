/**
 * Fluxos de tarefas: modelos com a sequência de tarefas de uma rotina (ex.: ação de cobrança),
 * aplicados de uma vez a uma demanda ou processo. Cada tarefa recebe a data de início + N dias úteis.
 */
import { TRPCError } from "@trpc/server";
import { asc, eq, inArray } from "drizzle-orm";
import { fluxoTarefaEtapas, fluxosTarefas, type User } from "../drizzle/schema";
import { diaParaDate, somarUteis, type Suspensao } from "../shared/dias-uteis";
import { assertDemandaAccess, getJuridicoScope } from "./juridico-access";
import { criarTarefa, tarefasDb } from "./juridico-tarefas";

export type EtapaFluxoInput = {
  titulo: string; descricao?: string | null; diasUteis: number; prioridade: "baixa" | "media" | "alta"; exigeRevisao: number;
};

async function exigirGestaoFluxos(actor: User) {
  const scope = await getJuridicoScope(actor, "criar");
  if (!scope.admin && !(scope.canManage && scope.canCreate)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Somente administrador ou gestor de equipe edita fluxos de tarefas." });
  }
  return scope;
}

export async function listarFluxos(actor: User, incluirInativos = false) {
  await getJuridicoScope(actor, "visualizar");
  const db = await tarefasDb();
  const fluxos = await db.select().from(fluxosTarefas).orderBy(asc(fluxosTarefas.nome));
  const visiveis = incluirInativos ? fluxos : fluxos.filter(f => f.ativo === 1);
  const ids = visiveis.map(f => f.id);
  const etapas = ids.length ? await db.select().from(fluxoTarefaEtapas).where(inArray(fluxoTarefaEtapas.fluxoId, ids))
    .orderBy(asc(fluxoTarefaEtapas.fluxoId), asc(fluxoTarefaEtapas.ordem), asc(fluxoTarefaEtapas.id)) : [];
  return visiveis.map(f => ({ ...f, etapas: etapas.filter(e => e.fluxoId === f.id) }));
}

export async function salvarFluxo(actor: User, input: { id?: number; nome: string; descricao?: string | null; ativo: boolean; etapas: EtapaFluxoInput[] }) {
  const scope = await exigirGestaoFluxos(actor);
  if (!input.etapas.length) throw new TRPCError({ code: "BAD_REQUEST", message: "O fluxo precisa de pelo menos uma tarefa." });
  const db = await tarefasDb();
  return db.transaction(async tx => {
    let id = input.id;
    const dados = { nome: input.nome.trim(), descricao: input.descricao?.trim() || null, ativo: input.ativo ? 1 : 0 };
    if (id) {
      const [atual] = await tx.select({ id: fluxosTarefas.id }).from(fluxosTarefas).where(eq(fluxosTarefas.id, id)).limit(1).for("update");
      if (!atual) throw new TRPCError({ code: "NOT_FOUND", message: "Fluxo não encontrado." });
      await tx.update(fluxosTarefas).set(dados).where(eq(fluxosTarefas.id, id));
      await tx.delete(fluxoTarefaEtapas).where(eq(fluxoTarefaEtapas.fluxoId, id));
    } else {
      const [result] = await tx.insert(fluxosTarefas).values({ ...dados, criadoPorId: scope.actor.id });
      id = result.insertId;
    }
    await tx.insert(fluxoTarefaEtapas).values(input.etapas.map((e, ordem) => ({
      fluxoId: id!, ordem, titulo: e.titulo.trim(), descricao: e.descricao?.trim() || null,
      diasUteis: e.diasUteis, prioridade: e.prioridade, exigeRevisao: e.exigeRevisao ? 1 : 0,
    })));
    return { id: id! };
  });
}

export async function excluirFluxo(actor: User, id: number) {
  await exigirGestaoFluxos(actor);
  const db = await tarefasDb();
  await db.transaction(async tx => {
    await tx.delete(fluxoTarefaEtapas).where(eq(fluxoTarefaEtapas.fluxoId, id));
    await tx.delete(fluxosTarefas).where(eq(fluxosTarefas.id, id));
  });
  return { ok: true as const };
}

/** Datas que as tarefas do fluxo terão, a partir do dia de início. */
export function planoDoFluxo(etapas: Pick<EtapaFluxoInput, "diasUteis">[], inicio: string, suspensoes: Suspensao[] = []) {
  return etapas.map(e => somarUteis(inicio, e.diasUteis, suspensoes));
}

/**
 * Cria as tarefas do fluxo na demanda. Revisão obrigatória só é aplicada por quem gerencia a demanda
 * (mesma regra da criação manual); para os demais, as tarefas ficam com quem aplicou.
 */
export async function aplicarFluxo(actor: User, input: { fluxoId: number; demandaId: number; inicio: string }) {
  const access = await assertDemandaAccess(actor, input.demandaId, "criar");
  const gerencia = access.gerencia && access.scope.canManage;
  const db = await tarefasDb();
  const [fluxo] = await db.select().from(fluxosTarefas).where(eq(fluxosTarefas.id, input.fluxoId)).limit(1);
  if (!fluxo || fluxo.ativo !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "Fluxo não encontrado ou inativo." });
  const etapas = await db.select().from(fluxoTarefaEtapas).where(eq(fluxoTarefaEtapas.fluxoId, fluxo.id))
    .orderBy(asc(fluxoTarefaEtapas.ordem), asc(fluxoTarefaEtapas.id));
  const { listarSuspensoes } = await import("./db-prazos");
  const datas = planoDoFluxo(etapas, input.inicio, await listarSuspensoes());
  const criadas: number[] = [];
  for (let i = 0; i < etapas.length; i++) {
    const etapa = etapas[i];
    const { id } = await criarTarefa(actor, {
      demandaId: input.demandaId,
      titulo: etapa.titulo,
      descricao: [etapa.descricao, `Fluxo: ${fluxo.nome} (etapa ${i + 1} de ${etapas.length}).`].filter(Boolean).join("\n\n"),
      prioridade: etapa.prioridade,
      prazo: diaParaDate(datas[i]).toISOString(),
      exigeRevisao: gerencia ? etapa.exigeRevisao : 0,
    });
    criadas.push(id);
  }
  return { criadas: criadas.length, ids: criadas };
}
