import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { gerarLinkAgenda, revogarLinkAgenda, statusLinkAgenda } from "../agenda-ics";

const exigirJuridico = (role: string) => {
  if (!["admin", "advogado", "colaborador"].includes(role)) throw new TRPCError({ code: "FORBIDDEN", message: "Acesso exclusivo da equipe jurídica." });
};

/** Link pessoal para assinar a agenda jurídica no Outlook / Microsoft 365. */
export const agendaJuridicaRouter = router({
  status: protectedProcedure.query(({ ctx }) => { exigirJuridico(ctx.user.role); return statusLinkAgenda(ctx.user.id); }),
  gerarLink: protectedProcedure.mutation(async ({ ctx }) => {
    exigirJuridico(ctx.user.role);
    const token = await gerarLinkAgenda(ctx.user.id);
    const proto = String(ctx.req.headers["x-forwarded-proto"] ?? ctx.req.protocol).split(",")[0].trim();
    const origem = `${proto}://${ctx.req.get("host")}`;
    return { url: `${origem}/api/agenda/${token}.ics` };
  }),
  revogar: protectedProcedure.mutation(({ ctx }) => { exigirJuridico(ctx.user.role); return revogarLinkAgenda(ctx.user.id); }),
});
