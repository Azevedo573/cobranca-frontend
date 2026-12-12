import { z } from "zod";
import { router } from "../_core/trpc";
import { requirePermission } from "../rbac";
import { logAudit } from "../audit";
import * as svc from "../chamados";
import * as trabalho from "../chamados-tarefas";

const ver = requirePermission("cobrancas", "visualizar");
const criar = requirePermission("cobrancas", "criar");
const editar = requirePermission("cobrancas", "editar");

const ator = (u: any): svc.Ator => ({
  id: u.id, role: u.role, condominioId: u.condominioId ?? null, escopoCondominios: u.escopoCondominios ?? null,
  name: u.name ?? null, email: u.email ?? null,
});

/** Tarefas da equipe de cobrança (fila geral, minhas, sem responsável). */
export const tarefasCobrancaRouter = router({
  listar: ver
    .input(z.object({
      escopo: z.enum(["minhas", "sem_responsavel", "todas"]).optional(),
      status: z.enum(["abertas", "encerradas", "todas"]).optional(),
      condominioId: z.number().int().positive().optional(),
      chamadoId: z.number().int().positive().optional(),
      limit: z.number().int().min(1).max(500).optional(),
    }))
    .query(({ ctx, input }) => trabalho.listarTarefasCobranca(ator(ctx.user), input)),

  responsaveis: ver.query(({ ctx }) => {
    svc.exigirEscritorio(ator(ctx.user));
    return svc.responsaveisDisponiveis();
  }),

  devedores: ver
    .input(z.object({ condominioId: z.number().int().positive(), busca: z.string().max(80).default("") }))
    .query(({ ctx, input }) => trabalho.devedoresParaTarefa(ator(ctx.user), input.condominioId, input.busca)),

  criar: criar
    .input(z.object({
      condominioId: z.number().int().positive(),
      titulo: z.string().trim().min(3).max(255),
      descricao: z.string().max(5000).optional().nullable(),
      responsavelId: z.number().int().positive().nullable().optional(),
      devedorId: z.number().int().positive().nullable().optional(),
      prazo: z.string().datetime({ offset: true }).nullable().optional(),
      prioridade: z.enum(["normal", "urgente"]).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const r = await trabalho.criarTarefaCobranca(ator(ctx.user), input);
      await logAudit(ctx, { action: "create", entity: "cobranca", entityId: String(r.id), condominioId: r.condominioId,
        afterData: { evento: "tarefa_cobranca_criada", titulo: input.titulo, responsavelId: input.responsavelId ?? null } });
      return { id: r.id };
    }),

  atualizar: editar
    .input(z.object({
      id: z.number().int().positive(),
      status: z.enum(["pendente", "em_andamento", "concluida", "cancelada"]).optional(),
      responsavelId: z.number().int().positive().nullable().optional(),
      prazo: z.string().datetime({ offset: true }).nullable().optional(),
      conclusao: z.string().max(2000).nullable().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const r = await trabalho.atualizarTarefaCobranca(ator(ctx.user), input);
      if (r.alterado) {
        const { id: _id, ...mudancas } = input;
        await logAudit(ctx, { action: "update", entity: "cobranca", entityId: String(input.id), condominioId: r.tarefa.condominioId,
          beforeData: { status: r.tarefa.status, responsavelId: r.tarefa.responsavelId }, afterData: { evento: "tarefa_cobranca", ...mudancas } });
      }
      return { alterado: r.alterado };
    }),
});
