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
