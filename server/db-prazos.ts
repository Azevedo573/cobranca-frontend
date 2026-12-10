import { getDb } from "./db";
import type { Suspensao } from "../shared/dias-uteis";
import { eq, and, desc, asc, lte, inArray } from "drizzle-orm";
import {
  prazosJuridicos,
  suspensoesPrazo,
  PrazoJuridico,
  InsertPrazoJuridico,
} from "../drizzle/schema";

// ─── Urgência ─────────────────────────────────────────────────────────────────

export type UrgenciaPrazo = "atrasado" | "hoje" | "7dias" | "15dias" | "30dias" | "futuro";

export function calcularUrgencia(dataLimite: Date): UrgenciaPrazo {
  const agora = new Date();
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const limite = new Date(dataLimite.getFullYear(), dataLimite.getMonth(), dataLimite.getDate());
  const diffMs = limite.getTime() - hoje.getTime();
  const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDias < 0) return "atrasado";
  if (diffDias === 0) return "hoje";
  if (diffDias <= 7) return "7dias";
  if (diffDias <= 15) return "15dias";
  if (diffDias <= 30) return "30dias";
  return "futuro";
}

// ─── CRUD ─────────────────────────────────────────────────────────────────────

export interface FiltrosPrazo {
  condominioId?: number;
  /** Somente servidor: [] não concede acesso global. */
  condominioIds?: number[];
  processoId?: number;
  demandaId?: number;
  responsavelId?: number;
  status?: string;
  urgencia?: UrgenciaPrazo;
}

export async function getPrazos(filtros: FiltrosPrazo = {}): Promise<PrazoJuridico[]> {
  if (filtros.condominioIds?.length === 0) return [];
  const db = await getDb();
  if (!db) return [];

  const conditions = [];

  if (filtros.condominioIds) {
    conditions.push(inArray(prazosJuridicos.condominioId, filtros.condominioIds));
  }
  if (filtros.condominioId) {
    conditions.push(eq(prazosJuridicos.condominioId, filtros.condominioId));
  }
  if (filtros.processoId) {
    conditions.push(eq(prazosJuridicos.processoId, filtros.processoId));
  }
  if (filtros.demandaId) {
    conditions.push(eq(prazosJuridicos.demandaId, filtros.demandaId));
  }
  if (filtros.responsavelId) {
    conditions.push(eq(prazosJuridicos.responsavelId, filtros.responsavelId));
  }
  if (filtros.status) {
    conditions.push(eq(prazosJuridicos.status, filtros.status as PrazoJuridico["status"]));
  }

  const rows: PrazoJuridico[] = await (conditions.length > 0
    ? db.select().from(prazosJuridicos).where(and(...conditions))
    : db.select().from(prazosJuridicos))
    .orderBy(asc(prazosJuridicos.dataLimite));

  if (filtros.urgencia) {
    return rows.filter((p: PrazoJuridico) => calcularUrgencia(p.dataLimite) === filtros.urgencia);
  }

  return rows;
}

export async function getPrazoById(id: number): Promise<PrazoJuridico | null> {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(prazosJuridicos)
    .where(eq(prazosJuridicos.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function createPrazo(data: InsertPrazoJuridico): Promise<PrazoJuridico | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.insert(prazosJuridicos).values(data);
  const id = (result as any)[0]?.insertId as number;
  return getPrazoById(id);
}

export async function updatePrazo(id: number, data: Partial<InsertPrazoJuridico>): Promise<PrazoJuridico | null> {
  const db = await getDb();
  if (!db) return null;
  await db.update(prazosJuridicos).set(data).where(eq(prazosJuridicos.id, id));
  return getPrazoById(id);
}

export async function concluirPrazo(id: number): Promise<PrazoJuridico | null> {
  const db = await getDb();
  if (!db) return null;
  await db.update(prazosJuridicos)
    .set({ status: "concluido", concluidoEm: new Date() })
    .where(eq(prazosJuridicos.id, id));
  return getPrazoById(id);
}

export async function deletePrazo(id: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  await db.delete(prazosJuridicos).where(eq(prazosJuridicos.id, id));
  return true;
}

// ─── Resumo e dashboard ───────────────────────────────────────────────────────

export async function getResumoPrazos(condominioId?: number, carteira?: { condominioIds: number[] }) {
  const pendentes = await getPrazos(
    { ...(condominioId ? { condominioId } : {}), ...carteira, status: "pendente" }
  );

  let atrasados = 0;
  let vencemHoje = 0;
  let vencemEm7Dias = 0;
  let vencemEm15Dias = 0;
  let vencemEm30Dias = 0;

  for (const p of pendentes) {
    const urgencia = calcularUrgencia(p.dataLimite);
    if (urgencia === "atrasado") atrasados++;
    else if (urgencia === "hoje") vencemHoje++;
    else if (urgencia === "7dias") vencemEm7Dias++;
    else if (urgencia === "15dias") vencemEm15Dias++;
    else if (urgencia === "30dias") vencemEm30Dias++;
  }

  return {
    total: pendentes.length,
    atrasados,
    vencemHoje,
    vencemEm7Dias,
    vencemEm15Dias,
    vencemEm30Dias,
    urgentes: atrasados + vencemHoje,
  };
}

export async function atualizarStatusPrazosAtrasados(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const agora = new Date();
  await db.update(prazosJuridicos)
    .set({ status: "atrasado" })
    .where(
      and(
        eq(prazosJuridicos.status, "pendente"),
        lte(prazosJuridicos.dataLimite, agora),
      )
    );
}

// ─── Calendário forense: suspensões cadastradas ──────────────────────────────


export async function listarSuspensoes(): Promise<(Suspensao & { id: number })[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db.select().from(suspensoesPrazo).orderBy(desc(suspensoesPrazo.inicio));
  return rows.map(r => ({ id: r.id, inicio: r.inicio, fim: r.fim, descricao: r.descricao }));
}

export async function criarSuspensao(data: { inicio: string; fim: string; descricao: string; criadoPorId: number }) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  const [result] = await db.insert(suspensoesPrazo).values(data);
  return { id: (result as any).insertId as number };
}

export async function removerSuspensao(id: number) {
  const db = await getDb();
  if (!db) throw new Error("DB unavailable");
  await db.delete(suspensoesPrazo).where(eq(suspensoesPrazo.id, id));
  return { ok: true as const };
}
