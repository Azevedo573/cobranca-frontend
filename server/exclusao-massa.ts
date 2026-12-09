/**
 * Exclusão em massa por condomínio: lista devedores e cobranças com o motivo de
 * bloqueio já calculado, e exclui devedores inteiros (com as cobranças deles).
 *
 * Um devedor só é excluído quando NENHUMA cobrança dele tem trava (paga, em
 * acordo, boleto registrado), não há acordo não cancelado, custas judiciais nem
 * demanda jurídica. Ao excluir: apaga cobranças e tentativas, cancela envios
 * pendentes (fila WhatsApp/régua) e apaga o devedor. E-mails, conversas e
 * atendimentos ficam como histórico.
 */

import { TRPCError } from "@trpc/server";
import { and, eq, inArray, ne } from "drizzle-orm";
import {
  acordoCobrancas,
  acordos,
  cobrancas,
  custasJudiciais,
  demandas,
  devedores,
  reguaDisparos,
  tentativasCobranca,
  whatsappFilaEnvio,
} from "../drizzle/schema";
import { getDb } from "./db";
import { motivoBloqueioExclusao } from "./exclusao-cobrancas";
import { assertCondominioAccess, assertDevedorAcessivel, type TenantActor } from "./tenant-guard";

export const MAX_DEVEDORES_LOTE = 200;

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

async function dbOuErro(): Promise<Db> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  return db;
}

/** Cobranças com acordo não cancelado vinculado (entre os ids informados). */
async function cobrancasComAcordo(db: Pick<Db, "select">, ids: number[]): Promise<Set<number>> {
  if (ids.length === 0) return new Set();
  const rows = await db
    .select({ cobrancaId: acordoCobrancas.cobrancaId })
    .from(acordoCobrancas)
    .innerJoin(acordos, eq(acordos.id, acordoCobrancas.acordoId))
    .where(and(inArray(acordoCobrancas.cobrancaId, ids), ne(acordos.status, "cancelado")));
  return new Set(rows.map((r) => r.cobrancaId));
}

export type MotivosDevedor = {
  acordosAtivos: number;
  custas: number;
  demandas: number;
  cobrancasBloqueadas: { id: number; motivo: string }[];
};

/** Motivo pelo qual o devedor não pode ser excluído, ou null. Função pura. */
export function motivoBloqueioDevedor(m: MotivosDevedor): string | null {
  if (m.acordosAtivos > 0) return "possui acordo não cancelado";
  if (m.cobrancasBloqueadas.length > 0) {
    return `${m.cobrancasBloqueadas.length} cobrança(s) com trava (${m.cobrancasBloqueadas[0].motivo})`;
  }
  if (m.custas > 0) return "possui custas judiciais lançadas";
  if (m.demandas > 0) return "possui demanda jurídica";
  return null;
}

/** Contagens por devedor usadas nas travas. */
async function coletarMotivos(db: Pick<Db, "select">, devedorIds: number[]): Promise<Map<number, MotivosDevedor>> {
  const mapa = new Map<number, MotivosDevedor>(
    devedorIds.map((id) => [id, { acordosAtivos: 0, custas: 0, demandas: 0, cobrancasBloqueadas: [] }]),
  );
  if (devedorIds.length === 0) return mapa;

  const acs = await db
    .select({ devedorId: acordos.devedorId })
    .from(acordos)
    .where(and(inArray(acordos.devedorId, devedorIds), ne(acordos.status, "cancelado")));
  for (const a of acs) mapa.get(a.devedorId)!.acordosAtivos++;

  const cs = await db.select({ devedorId: custasJudiciais.devedorId }).from(custasJudiciais).where(inArray(custasJudiciais.devedorId, devedorIds));
  for (const c of cs) mapa.get(c.devedorId)!.custas++;

  const ds = await db.select({ devedorId: demandas.devedorId }).from(demandas).where(inArray(demandas.devedorId, devedorIds));
  for (const d of ds) if (d.devedorId != null && mapa.has(d.devedorId)) mapa.get(d.devedorId)!.demandas++;

  const cobs = await db
    .select({
      id: cobrancas.id,
      devedorId: cobrancas.devedorId,
      status: cobrancas.status,
      btgCollectionId: cobrancas.btgCollectionId,
      btgStatus: cobrancas.btgStatus,
      statusRemessa: cobrancas.statusRemessa,
    })
    .from(cobrancas)
    .where(inArray(cobrancas.devedorId, devedorIds));
  const comAcordo = await cobrancasComAcordo(db, cobs.map((c) => c.id));
  for (const c of cobs) {
    const motivo = motivoBloqueioExclusao(c, comAcordo.has(c.id));
    if (motivo) mapa.get(c.devedorId)?.cobrancasBloqueadas.push({ id: c.id, motivo });
  }
  return mapa;
}

/** Devedores do condomínio com contagens e motivo de bloqueio (para a tela). */
export async function listarDevedoresParaExclusao(actor: TenantActor, condominioId: number) {
  await assertCondominioAccess(actor, condominioId);
  const db = await dbOuErro();
  const lista = await db
    .select({
      id: devedores.id,
      name: devedores.name,
      cpfCnpj: devedores.cpfCnpj,
      unitNumber: devedores.unitNumber,
      bloco: devedores.bloco,
      status: devedores.status,
    })
    .from(devedores)
    .where(eq(devedores.condominioId, condominioId))
    .orderBy(devedores.bloco, devedores.unitNumber);
  const ids = lista.map((d) => d.id);
  const motivos = await coletarMotivos(db, ids);
  const cobs = ids.length
    ? await db.select({ devedorId: cobrancas.devedorId, amount: cobrancas.amount }).from(cobrancas).where(inArray(cobrancas.devedorId, ids))
    : [];
  const totais = new Map<number, { qtd: number; valor: number }>();
  for (const c of cobs) {
    const t = totais.get(c.devedorId) ?? { qtd: 0, valor: 0 };
    t.qtd++;
    t.valor += c.amount;
    totais.set(c.devedorId, t);
  }
  return lista.map((d) => ({
    ...d,
    qtdCobrancas: totais.get(d.id)?.qtd ?? 0,
    valorOriginalCentavos: totais.get(d.id)?.valor ?? 0,
    motivoBloqueio: motivoBloqueioDevedor(motivos.get(d.id)!),
  }));
}

/** Cobranças do condomínio com devedor e motivo de bloqueio (para a tela). */
export async function listarCobrancasParaExclusao(actor: TenantActor, condominioId: number) {
  await assertCondominioAccess(actor, condominioId);
  const db = await dbOuErro();
  const lista = await db
    .select({
      id: cobrancas.id,
      devedorId: cobrancas.devedorId,
      devedorNome: devedores.name,
      unitNumber: devedores.unitNumber,
      bloco: devedores.bloco,
      description: cobrancas.description,
      tipoCobranca: cobrancas.tipoCobranca,
      monthReference: cobrancas.monthReference,
      amount: cobrancas.amount,
      dueDate: cobrancas.dueDate,
      status: cobrancas.status,
      btgCollectionId: cobrancas.btgCollectionId,
      btgStatus: cobrancas.btgStatus,
      statusRemessa: cobrancas.statusRemessa,
    })
    .from(cobrancas)
    .innerJoin(devedores, eq(devedores.id, cobrancas.devedorId))
    .where(eq(cobrancas.condominioId, condominioId))
    .orderBy(devedores.bloco, devedores.unitNumber, cobrancas.dueDate);
  const comAcordo = await cobrancasComAcordo(db, lista.map((c) => c.id));
  return lista.map(({ btgCollectionId, btgStatus, statusRemessa, ...c }) => ({
    ...c,
    motivoBloqueio: motivoBloqueioExclusao({ ...c, btgCollectionId, btgStatus, statusRemessa }, comAcordo.has(c.id)),
  }));
}

export type ResultadoExclusaoDevedores = {
  excluidos: number[];
  cobrancasExcluidas: number;
  bloqueados: { id: number; motivo: string }[];
};

/** Exclui devedores sem travas, com as cobranças e tentativas deles. */
export async function excluirDevedores(actor: TenantActor, idsEntrada: number[]): Promise<ResultadoExclusaoDevedores> {
  const ids = Array.from(new Set(idsEntrada.filter((id) => Number.isInteger(id) && id > 0)));
  if (ids.length === 0) return { excluidos: [], cobrancasExcluidas: 0, bloqueados: [] };
  if (ids.length > MAX_DEVEDORES_LOTE) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Selecione no máximo ${MAX_DEVEDORES_LOTE} devedores por vez.` });
  }
  // Acesso: falha o lote inteiro se algum devedor estiver fora da carteira.
  for (const id of ids) await assertDevedorAcessivel(actor, id);

  const db = await dbOuErro();
  return db.transaction(async (tx) => {
    const existentes = await tx.select({ id: devedores.id }).from(devedores).where(inArray(devedores.id, ids)).for("update");
    const encontrados = new Set(existentes.map((d) => d.id));
    const motivos = await coletarMotivos(tx, Array.from(encontrados));

    const bloqueados: ResultadoExclusaoDevedores["bloqueados"] = ids
      .filter((id) => !encontrados.has(id))
      .map((id) => ({ id, motivo: "devedor não encontrado" }));
    const permitidos: number[] = [];
    for (const id of Array.from(encontrados)) {
      const motivo = motivoBloqueioDevedor(motivos.get(id)!);
      if (motivo) bloqueados.push({ id, motivo });
      else permitidos.push(id);
    }
    if (permitidos.length === 0) return { excluidos: [], cobrancasExcluidas: 0, bloqueados };

    const cobs = await tx.select({ id: cobrancas.id }).from(cobrancas).where(inArray(cobrancas.devedorId, permitidos));
    if (cobs.length) await tx.delete(cobrancas).where(inArray(cobrancas.devedorId, permitidos));
    await tx.delete(tentativasCobranca).where(inArray(tentativasCobranca.devedorId, permitidos));
    await tx
      .update(whatsappFilaEnvio)
      .set({ status: "cancelado" })
      .where(and(inArray(whatsappFilaEnvio.devedorId, permitidos), eq(whatsappFilaEnvio.status, "aguardando")));
    await tx
      .update(reguaDisparos)
      .set({ status: "ignorado" })
      .where(and(inArray(reguaDisparos.devedorId, permitidos), eq(reguaDisparos.status, "pendente")));
    await tx.delete(devedores).where(inArray(devedores.id, permitidos));
    return { excluidos: permitidos, cobrancasExcluidas: cobs.length, bloqueados };
  });
}
