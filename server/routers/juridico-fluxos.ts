import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { aplicarFluxo, excluirFluxo, listarFluxos, salvarFluxo } from "../juridico-fluxos";
import { garantirDemandaDoProcesso } from "../juridico-processo-tarefas";

const id = z.number().int().positive();
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD).");
const etapa = z.object({
  titulo: z.string().trim().min(1).max(255),
  descricao: z.string().max(5000).nullable().optional(),
  diasUteis: z.number().int().min(0).max(365),
  prioridade: z.enum(["baixa", "media", "alta"]).default("media"),
  exigeRevisao: z.union([z.boolean(), z.literal(0), z.literal(1)]).transform(v => (v === true || v === 1 ? 1 : 0)).default(0),
});

export const juridicoFluxosRouter = router({
  listar: protectedProcedure.input(z.object({ incluirInativos: z.boolean().default(false) }).optional())
    .query(({ ctx, input }) => listarFluxos(ctx.user, input?.incluirInativos ?? false)),
  salvar: protectedProcedure.input(z.object({
    id: id.optional(), nome: z.string().trim().min(1).max(160), descricao: z.string().max(5000).nullable().optional(),
    ativo: z.boolean().default(true), etapas: z.array(etapa).min(1).max(50),
  })).mutation(({ ctx, input }) => salvarFluxo(ctx.user, input)),
  excluir: protectedProcedure.input(z.object({ id })).mutation(({ ctx, input }) => excluirFluxo(ctx.user, input.id)),
  aplicar: protectedProcedure.input(z.object({ fluxoId: id, demandaId: id.optional(), processoId: id.optional(), inicio: dia }))
    .mutation(async ({ ctx, input }) => {
      const demandaId = input.demandaId ?? (input.processoId ? (await garantirDemandaDoProcesso(ctx.user, input.processoId)).demandaId : null);
      if (!demandaId) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe a demanda ou o processo." });
      return aplicarFluxo(ctx.user, { fluxoId: input.fluxoId, demandaId, inicio: input.inicio });
    }),
});
