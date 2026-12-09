/**
 * Exclusão de débitos (cobranças) com travas de integridade.
 *
 * Um débito NÃO pode ser excluído quando:
 *  - já foi pago ou está em acordo (status pago/acordo/em_acordo/acordo_atrasado);
 *  - está vinculado a um acordo que não foi cancelado (quebraria o acordo/histórico);
 *  - tem boleto registrado no banco (BTG ativo ou remessa CNAB gerada/enviada/com retorno).
 *
 * Nesses casos o motivo é devolvido para a tela, e nada é excluído.
 */

import { TRPCError } from "@trpc/server";
import { and, eq, inArray, ne } from "drizzle-orm";
import { acordoCobrancas, acordos, cobrancas } from "../drizzle/schema";
import { getDb } from "./db";
import { preflightCobrancaFinanceiro } from "./escopo-financeiro";
import { assertCobrancaAcessivel, type TenantActor } from "./tenant-guard";

export const MAX_EXCLUSAO_LOTE = 200;

const STATUS_BLOQUEADOS: Record<string, string> = {
  pago: "débito já pago",
  acordo: "débito incluído em acordo",
  em_acordo: "débito incluído em acordo",
  acordo_atrasado: "débito incluído em acordo",
};

const BTG_STATUS_INATIVOS = new Set(["CANCELED", "CANCELLED", "EXPIRED", "CANCELADO", "EXPIRADO"]);

export type CobrancaParaExclusao = {
  id: number;
  status: string;
  btgCollectionId?: string | null;
  btgStatus?: string | null;
  statusRemessa?: string | null;
};

/** Motivo pelo qual o débito não pode ser excluído, ou null se pode. */
export function motivoBloqueioExclusao(cobranca: CobrancaParaExclusao, temAcordoNaoCancelado: boolean): string | null {
  const porStatus = STATUS_BLOQUEADOS[cobranca.status];
  if (porStatus) return porStatus;
  if (temAcordoNaoCancelado) return "débito vinculado a acordo";
  if (cobranca.btgCollectionId && !BTG_STATUS_INATIVOS.has(String(cobranca.btgStatus ?? "").toUpperCase())) {
    return "boleto BTG emitido — cancele o boleto antes";
  }
  // retorno_recebido também: o retorno pode ser "entrada confirmada" (título vivo no banco).
  if (cobranca.statusRemessa === "remessa_gerada" || cobranca.statusRemessa === "enviado" || cobranca.statusRemessa === "retorno_recebido") {
    return "boleto em remessa CNAB — faça a baixa no banco antes";
  }
  return null;
}

export type ResultadoExclusao = {
  excluidos: number[];
  bloqueados: { id: number; motivo: string }[];
};

/**
 * Exclui os débitos permitidos e informa os bloqueados. Verifica acesso do
 * usuário a cada débito (tenancy) antes de qualquer exclusão.
 */
export async function excluirCobrancas(actor: TenantActor, idsEntrada: number[]): Promise<ResultadoExclusao> {
  const ids = Array.from(new Set(idsEntrada.filter((id) => Number.isInteger(id) && id > 0)));
  if (ids.length === 0) return { excluidos: [], bloqueados: [] };
  if (ids.length > MAX_EXCLUSAO_LOTE) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Selecione no máximo ${MAX_EXCLUSAO_LOTE} débitos por vez.` });
  }

  // Acesso: falha o lote inteiro se algum débito não pertencer à carteira do usuário.
  for (const id of ids) {
    await preflightCobrancaFinanceiro(actor, id);
    await assertCobrancaAcessivel(actor, id);
  }

  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });

  return db.transaction(async (tx) => {
    const linhas = await tx
      .select({
        id: cobrancas.id,
        status: cobrancas.status,
        btgCollectionId: cobrancas.btgCollectionId,
        btgStatus: cobrancas.btgStatus,
        statusRemessa: cobrancas.statusRemessa,
      })
      .from(cobrancas)
      .where(inArray(cobrancas.id, ids))
      .for("update");

    const vinculos = await tx
      .select({ cobrancaId: acordoCobrancas.cobrancaId })
      .from(acordoCobrancas)
      .innerJoin(acordos, eq(acordos.id, acordoCobrancas.acordoId))
      .where(and(inArray(acordoCobrancas.cobrancaId, ids), ne(acordos.status, "cancelado")));
    const comAcordo = new Set(vinculos.map((v) => v.cobrancaId));

    const encontrados = new Set(linhas.map((l) => l.id));
    const bloqueados: ResultadoExclusao["bloqueados"] = ids
      .filter((id) => !encontrados.has(id))
      .map((id) => ({ id, motivo: "débito não encontrado" }));
    const permitidos: number[] = [];
    for (const linha of linhas) {
      const motivo = motivoBloqueioExclusao(linha, comAcordo.has(linha.id));
      if (motivo) bloqueados.push({ id: linha.id, motivo });
      else permitidos.push(linha.id);
    }

    if (permitidos.length > 0) {
      await tx.delete(cobrancas).where(inArray(cobrancas.id, permitidos));
    }
    return { excluidos: permitidos, bloqueados };
  });
}

/**
 * Edição: valor, custas e vencimento seguem as mesmas travas da exclusão
 * (um boleto ou acordo já emitido ficaria divergente). Descrição, tipo e mês
 * de referência podem ser alterados sempre. Devolve o motivo do bloqueio ou null.
 */
export async function motivoBloqueioAlteracaoValores(
  actor: TenantActor,
  cobrancaId: number,
  alteracao: { amount?: number; custasJudiciais?: number; dueDate?: Date },
): Promise<string | null> {
  await assertCobrancaAcessivel(actor, cobrancaId);
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  const [atual] = await db
    .select({
      id: cobrancas.id,
      status: cobrancas.status,
      amount: cobrancas.amount,
      custasJudiciais: cobrancas.custasJudiciais,
      dueDate: cobrancas.dueDate,
      btgCollectionId: cobrancas.btgCollectionId,
      btgStatus: cobrancas.btgStatus,
      statusRemessa: cobrancas.statusRemessa,
    })
    .from(cobrancas)
    .where(eq(cobrancas.id, cobrancaId))
    .limit(1);
  if (!atual) throw new TRPCError({ code: "NOT_FOUND", message: "Cobrança não encontrada" });

  const dia = (d: Date | null | undefined) => (d ? new Date(d).toISOString().slice(0, 10) : null);
  const mudaValores =
    (alteracao.amount !== undefined && alteracao.amount !== atual.amount) ||
    (alteracao.custasJudiciais !== undefined && alteracao.custasJudiciais !== (atual.custasJudiciais ?? 0)) ||
    (alteracao.dueDate !== undefined && dia(alteracao.dueDate) !== dia(atual.dueDate));
  if (!mudaValores) return null;

  const vinculos = await db
    .select({ cobrancaId: acordoCobrancas.cobrancaId })
    .from(acordoCobrancas)
    .innerJoin(acordos, eq(acordos.id, acordoCobrancas.acordoId))
    .where(and(eq(acordoCobrancas.cobrancaId, cobrancaId), ne(acordos.status, "cancelado")))
    .limit(1);
  const motivo = motivoBloqueioExclusao(atual, vinculos.length > 0);
  return motivo ? motivo.replace(" — cancele o boleto antes", " — cancele o boleto antes de alterar").replace(" — faça a baixa no banco antes", " — faça a baixa no banco antes de alterar") : null;
}
