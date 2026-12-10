/**
 * Vínculos de tarefas com processos e prazos jurídicos.
 *
 * - Cada processo ganha (sob demanda) uma demanda de acompanhamento, que é onde as tarefas
 *   do processo vivem. Assim todo o controle de acesso, equipe e revisão das tarefas continua o mesmo.
 * - Um prazo pode gerar uma tarefa de preparo com data interna antes do prazo fatal. Quando o
 *   prazo muda de data, é cancelado ou excluído, as tarefas de preparo abertas acompanham.
 */
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import { demandas, processosJudiciais, tarefasDemanda, timelineDemanda, type User } from "../drizzle/schema";
import { casoDentroDaCarteira, getJuridicoScope } from "./juridico-access";
import { dataInternaUtil, diaParaDate, paraDia, type Suspensao } from "../shared/dias-uteis";
import { criarTarefa, nomeUsuario, notificar, registrarEvento, tarefasDb } from "./juridico-tarefas";

const STATUS_FECHADOS = ["concluida", "cancelada"] as const;

/** Data interna da tarefa de preparo: `antecedenciaDias` dias úteis antes do prazo fatal. */
export function dataTarefaPreparo(dataLimite: Date, antecedenciaDias: number, suspensoes: Suspensao[] = []): Date {
  return diaParaDate(dataInternaUtil(paraDia(dataLimite), Math.max(0, antecedenciaDias), suspensoes));
}

async function suspensoesAtuais(): Promise<Suspensao[]> {
  const { listarSuspensoes } = await import("./db-prazos");
  return listarSuspensoes();
}

export function assuntoAcompanhamento(numeroCNJ: string): string {
  return `Acompanhamento processual — ${numeroCNJ}`.slice(0, 255);
}

/**
 * Devolve a demanda de acompanhamento do processo, criando-a na primeira vez.
 * Só a equipe jurídica (admin, advogado, colaborador) com permissão de criar demandas pode criá-la.
 */
export async function garantirDemandaDoProcesso(actor: User, processoId: number): Promise<{ demandaId: number; criada: boolean }> {
  const db = await tarefasDb();
  const naoEncontrado = () => new TRPCError({ code: "NOT_FOUND", message: "Processo não encontrado." });
  const [processo] = await db.select().from(processosJudiciais).where(eq(processosJudiciais.id, processoId)).limit(1);
  if (!processo) throw naoEncontrado();
  const leitura = await getJuridicoScope(actor, "visualizar");
  if (!casoDentroDaCarteira(leitura, processo.condominioId)) throw naoEncontrado();
  if (processo.demandaId) {
    const [demanda] = await db.select({ id: demandas.id }).from(demandas).where(eq(demandas.id, processo.demandaId)).limit(1);
    if (demanda) return { demandaId: demanda.id, criada: false };
  }

  const scope = await getJuridicoScope(actor, "criar");
  if (!scope.admin && !["advogado", "colaborador"].includes(scope.actor.role)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Somente a equipe jurídica pode ativar tarefas no processo." });
  }
  if (!casoDentroDaCarteira(scope, processo.condominioId)) throw naoEncontrado();
  const { getColunaEntrada } = await import("./db-demandas");
  const coluna = await getColunaEntrada();
  if (!coluna) throw new TRPCError({ code: "BAD_REQUEST", message: "Coluna de entrada das demandas não configurada." });

  return db.transaction(async tx => {
    const [atual] = await tx.select().from(processosJudiciais).where(eq(processosJudiciais.id, processoId)).limit(1).for("update");
    if (!atual) throw naoEncontrado();
    if (atual.demandaId) {
      const [existente] = await tx.select({ id: demandas.id }).from(demandas).where(eq(demandas.id, atual.demandaId)).limit(1);
      if (existente) return { demandaId: existente.id, criada: false };
    }
    const [maior] = await tx.select({ maxId: sql<number>`COALESCE(MAX(${demandas.id}), 0)` }).from(demandas);
    const numero = `#${String(Number(maior?.maxId ?? 0) + 1).padStart(4, "0")}`;
    const [result] = await tx.insert(demandas).values({
      numero,
      condominioId: atual.condominioId ?? null,
      colunaId: coluna.id,
      canal: "processo_interno",
      assunto: assuntoAcompanhamento(atual.numeroCNJ),
      descricao: [`Tarefas do processo ${atual.numeroCNJ}.`, atual.classe ? `Classe: ${atual.classe}.` : null,
        atual.vara ? `Vara: ${atual.vara}.` : null].filter(Boolean).join(" "),
      tipo: "acompanhamento",
      prioridade: "media",
      responsavelId: scope.actor.id,
      responsavelNome: nomeUsuario(actor),
      criadoPorId: scope.actor.id,
    });
    const demandaId = result.insertId;
    await tx.insert(timelineDemanda).values({ demandaId, tipo: "criacao",
      descricao: `Demanda ${numero} criada para as tarefas do processo ${atual.numeroCNJ}`, usuarioId: scope.actor.id });
    await tx.update(processosJudiciais).set({ demandaId }).where(eq(processosJudiciais.id, processoId));
    return { demandaId, criada: true };
  });
}

export type PrazoParaTarefa = { id: number; titulo: string; dataLimite: Date; processoId: number | null; demandaId: number | null };

/** Cria a tarefa de preparo de um prazo. A atribuição segue as regras de `criarTarefa`. */
export async function criarTarefaPreparo(actor: User, prazo: PrazoParaTarefa,
  opcoes: { antecedenciaDias: number; titulo?: string; descricao?: string }) {
  const demandaId = prazo.demandaId ?? (prazo.processoId ? (await garantirDemandaDoProcesso(actor, prazo.processoId)).demandaId : null);
  if (!demandaId) throw new TRPCError({ code: "BAD_REQUEST", message: "Vincule o prazo a um processo ou demanda para gerar a tarefa." });
  const data = dataTarefaPreparo(prazo.dataLimite, opcoes.antecedenciaDias, await suspensoesAtuais());
  return criarTarefa(actor, {
    demandaId,
    titulo: (opcoes.titulo?.trim() || `Preparar: ${prazo.titulo}`).slice(0, 255),
    descricao: opcoes.descricao ?? `Tarefa de preparo do prazo fatal de ${prazo.dataLimite.toLocaleDateString("pt-BR", { timeZone: "UTC" })}.`,
    prioridade: "alta",
    prazo: data.toISOString(),
    exigeRevisao: 0,
  }, { prazoId: prazo.id, prazoFatalEm: prazo.dataLimite, antecedenciaDias: opcoes.antecedenciaDias });
}

/**
 * Faz as tarefas de preparo abertas acompanharem o prazo: nova data, cancelamento ou exclusão.
 * É uma ação do sistema disparada por quem alterou o prazo; fica registrada no histórico da tarefa.
 */
export async function sincronizarTarefasDoPrazo(actor: Pick<User, "id">, prazoId: number,
  mudanca: { tipo: "data"; dataLimite: Date } | { tipo: "cancelado" | "excluido" }) {
  const db = await tarefasDb();
  const suspensoes = mudanca.tipo === "data" ? await suspensoesAtuais() : [];
  return db.transaction(async tx => {
    const abertas = await tx.select().from(tarefasDemanda)
      .where(and(eq(tarefasDemanda.prazoId, prazoId), notInArray(tarefasDemanda.status, [...STATUS_FECHADOS]))).for("update");
    let alteradas = 0;
    for (const tarefa of abertas) {
      let patch: Partial<typeof tarefasDemanda.$inferInsert>;
      let descricao: string;
      let tipoEvento: string;
      if (mudanca.tipo === "data") {
        if (tarefa.prazoFatalEm && tarefa.prazoFatalEm.getTime() === mudanca.dataLimite.getTime()) continue;
        const novoPrazo = dataTarefaPreparo(mudanca.dataLimite, tarefa.antecedenciaDias ?? 0, suspensoes);
        patch = { prazo: novoPrazo, prazoFatalEm: mudanca.dataLimite };
        tipoEvento = "prazo_sincronizado";
        descricao = `O prazo fatal mudou para ${mudanca.dataLimite.toLocaleDateString("pt-BR", { timeZone: "UTC" })}; a data da tarefa foi ajustada.`;
      } else {
        patch = { status: "cancelada" };
        tipoEvento = "cancelar";
        descricao = mudanca.tipo === "cancelado" ? "Prazo fatal cancelado; tarefa de preparo cancelada." : "Prazo fatal excluído; tarefa de preparo cancelada.";
      }
      const depois = { ...patch, versao: tarefa.versao + 1, updatedAt: new Date() };
      const [result] = await tx.update(tarefasDemanda).set(depois)
        .where(and(eq(tarefasDemanda.id, tarefa.id), eq(tarefasDemanda.versao, tarefa.versao)));
      if (result.affectedRows !== 1) continue;
      await registrarEvento(tx, actor, tarefa.id, tipoEvento, descricao, tarefa, { ...tarefa, ...depois });
      if (tarefa.responsavelId != null && tarefa.responsavelId !== actor.id) {
        await notificar(tx, tarefa.id, [tarefa.responsavelId], mudanca.tipo === "data" ? "prazo_alterado" : "prazo_cancelado");
      }
      alteradas++;
    }
    return { alteradas };
  });
}

/** Quantas tarefas de preparo (não canceladas) cada prazo tem. Não expõe o conteúdo das tarefas. */
export async function contarTarefasPreparo(prazoIds: number[]): Promise<Map<number, number>> {
  const mapa = new Map<number, number>();
  if (!prazoIds.length) return mapa;
  const db = await tarefasDb();
  const rows = await db.select({ prazoId: tarefasDemanda.prazoId, total: sql<number>`count(*)` }).from(tarefasDemanda)
    .where(and(inArray(tarefasDemanda.prazoId, prazoIds), ne(tarefasDemanda.status, "cancelada")))
    .groupBy(tarefasDemanda.prazoId);
  for (const row of rows) if (row.prazoId != null) mapa.set(row.prazoId, Number(row.total));
  return mapa;
}
