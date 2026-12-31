import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TrpcContext } from "./context";

/** Erros inesperados de banco/rede não devem levar SQL, parâmetros ou endereços internos ao navegador. */
const ERRO_INTERNO_TECNICO = /Failed query|\bER_[A-Z_]+|\bE(CONNREFUSED|CONNRESET|TIMEDOUT|NOTFOUND|AI_AGAIN)\b|getaddrinfo|socket hang up/i;
export const MENSAGEM_ERRO_INTERNO = "Não foi possível concluir a operação. Tente de novo; se o erro continuar, avise o suporte.";

export function mascararErroInterno<T extends { message: string }>(shape: T, code: string): T {
  if (code !== "INTERNAL_SERVER_ERROR" || !ERRO_INTERNO_TECNICO.test(shape.message)) return shape;
  return { ...shape, message: MENSAGEM_ERRO_INTERNO };
}

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    // O detalhe continua no log do servidor (onError do adaptador); a tela recebe a orientação.
    return mascararErroInterno(shape, error.code);
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== 'admin') {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);
