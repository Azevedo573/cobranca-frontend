import { protectedProcedure, router } from "../_core/trpc";
import { adminProcedure } from "../middleware";
import { logAudit } from "../audit";
import { obterSeriesIndices, sincronizarIndicesBCB, statusIndices } from "../indices-bcb";

/**
 * Índices oficiais de correção monetária (dados públicos do Banco Central).
 * Leitura para qualquer usuário autenticado; sincronização só para admin.
 */
export const indicesRouter = router({
  /** Séries mensais por índice, usadas pelas telas no cálculo de correção. */
  series: protectedProcedure.query(async () => obterSeriesIndices()),

  /** Situação de cada índice (meses carregados, último mês, desatualizado). */
  status: protectedProcedure.query(async () => statusIndices()),

  /** Busca no Banco Central os meses ausentes e revisões recentes. */
  sincronizar: adminProcedure.mutation(async ({ ctx }) => {
    const resultados = await sincronizarIndicesBCB();
    await logAudit(ctx, {
      action: "update",
      entity: "configuracao",
      entityId: "indicesBCB",
      afterData: { resultados } as Record<string, unknown>,
      severity: resultados.some((r) => r.erro) ? "warning" : "info",
    });
    return { resultados, status: await statusIndices() };
  }),
});
