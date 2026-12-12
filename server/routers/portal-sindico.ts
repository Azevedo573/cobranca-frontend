import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, adminProcedure } from "../_core/trpc";
import { logAudit } from "../audit";
import { urlBaseDoPedido } from "../chamados-avisos";
import * as portal from "../portal-sindico";

/** Acessos de síndicos, gerenciados pelo cadastro do condomínio (somente admin). */
export const portalSindicoRouter = router({
  acessos: adminProcedure
    .input(z.object({ condominioId: z.number().int().positive() }))
    .query(({ input }) => portal.listarAcessosDoCondominio(input.condominioId)),

  todos: adminProcedure.query(() => portal.listarTodosSindicos()),

  darAcesso: adminProcedure
    .input(z.object({
      condominioId: z.number().int().positive(),
      nome: z.string().trim().min(2, "Informe o nome").max(255),
      email: z.string().trim().email("E-mail inválido").max(320),
    }))
    .mutation(async ({ ctx, input }) => {
      const r = await portal.darAcesso(ctx.user.id, input, urlBaseDoPedido(ctx.req as any));
      await logAudit(ctx, {
        action: r.acao === "criado" ? "create" : "update", entity: "user", entityId: String(r.userId), condominioId: input.condominioId,
        afterData: { evento: "acesso_portal_sindico", acao: r.acao, email: r.email.tipo, enviado: r.email.sucesso },
      });
      return r;
    }),

  removerAcesso: adminProcedure
    .input(z.object({ condominioId: z.number().int().positive(), userId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const r = await portal.removerAcesso(ctx.user.id, input);
      await logAudit(ctx, {
        action: "update", entity: "user", entityId: String(input.userId), condominioId: input.condominioId, severity: "warning",
        afterData: { evento: "acesso_portal_removido", desativado: r.desativado },
      });
      return r;
    }),

  reenviarConvite: adminProcedure
    .input(z.object({ userId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const r = await portal.enviarConviteAcesso(input.userId, urlBaseDoPedido(ctx.req as any));
      await logAudit(ctx, { action: "password_reset_request", entity: "user", entityId: String(input.userId), afterData: { convite: r.sucesso } });
      if (!r.sucesso) {
        console.warn(`[PortalSindico] Convite não enviado ao usuário ${input.userId}:`, r.erro);
        const curto = String(r.erro ?? "erro").split(/ Trace ID:| - Timestamp:|\n/)[0].slice(0, 90);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `Não foi possível enviar o convite (${curto}). Confira a Configuração de E-mail.` });
      }
      return { ok: true };
    }),
});
