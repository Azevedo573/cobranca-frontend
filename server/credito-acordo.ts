import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { acordoCobrancas, acordos, parcelasAcordo } from "../drizzle/schema";
import { calcularCreditoAnterior, type AcordoQuebradoCredito, type CreditoAnterior } from "../shared/credito-acordo";
import { honorariosDaParcela, honorariosLiquidosDoAcordo, honorariosTotaisDoAcordo } from "../shared/honorarios";
import type { getDb } from "./db";

type Leitor = Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select">;

/**
 * Crédito do valor já pago em acordos quebrados que incluíam estas dívidas.
 * Só leitura; a criação chama dentro da transação, depois de travar as dívidas.
 */
export async function carregarCreditoAnterior(db: Leitor, devedorId: number, cobrancaIds: number[]): Promise<CreditoAnterior> {
  const vazio: CreditoAnterior = { valor: 0, honorarios: 0, origens: [] };
  if (!cobrancaIds.length) return vazio;
  const ligados = await db.select({ acordoId: acordoCobrancas.acordoId }).from(acordoCobrancas)
    .where(inArray(acordoCobrancas.cobrancaId, cobrancaIds));
  const idsLigados = Array.from(new Set(ligados.map((l) => l.acordoId)));
  if (!idsLigados.length) return vazio;
  const quebrados = await db.select({
    id: acordos.id, installments: acordos.installments, createdAt: acordos.createdAt,
    creditoAnteriorHonorarios: acordos.creditoAnteriorHonorarios,
  }).from(acordos).where(and(inArray(acordos.id, idsLigados), eq(acordos.devedorId, devedorId), isNotNull(acordos.dataQuebra)));
  if (!quebrados.length) return vazio;
  const ids = quebrados.map((q) => q.id);
  const [vinculos, parcelas] = await Promise.all([
    db.select({ acordoId: acordoCobrancas.acordoId, cobrancaId: acordoCobrancas.cobrancaId, valorOriginal: acordoCobrancas.valorOriginal })
      .from(acordoCobrancas).where(inArray(acordoCobrancas.acordoId, ids)),
    db.select({ acordoId: parcelasAcordo.acordoId, amount: parcelasAcordo.amount, status: parcelasAcordo.status,
      snapshotHonorarios: parcelasAcordo.snapshotHonorarios, snapshotPrincipal: parcelasAcordo.snapshotPrincipal })
      .from(parcelasAcordo).where(inArray(parcelasAcordo.acordoId, ids)),
  ]);
  const dados: AcordoQuebradoCredito[] = quebrados.map((q) => {
    const ps = parcelas.filter((p) => p.acordoId === q.id);
    const vs = vinculos.filter((v) => v.acordoId === q.id);
    const pagas = ps.filter((p) => p.status === "pago");
    const comSnapshot = ps.find((p) => p.snapshotHonorarios !== null);
    // Mesma regra do painel executivo, já descontando o que este acordo herdou de crédito.
    const honorarios = honorariosLiquidosDoAcordo(honorariosTotaisDoAcordo({
      snapshotsHonorarios: ps.map((p) => p.snapshotHonorarios),
      snapshotPrincipal: comSnapshot?.snapshotPrincipal ?? null,
      installments: q.installments,
      principalVinculos: vs.reduce((s, v) => s + (v.valorOriginal ?? 0), 0),
      criadoEm: q.createdAt,
    }), q.creditoAnteriorHonorarios);
    const valorParcelas = ps.reduce((s, p) => s + p.amount, 0);
    return {
      acordoId: q.id,
      valorPago: pagas.reduce((s, p) => s + p.amount, 0),
      honorariosRecebidos: pagas.reduce((s, p) => s + (honorariosDaParcela(p.amount, { honorarios, valorParcelas }) ?? 0), 0),
      vinculos: vs.map((v) => ({ cobrancaId: v.cobrancaId, valorOriginal: v.valorOriginal ?? 0 })),
    };
  });
  return calcularCreditoAnterior(cobrancaIds, dados);
}
