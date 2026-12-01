import { TRPCError } from "@trpc/server";
import { and, eq, inArray } from "drizzle-orm";
import { acordos, cobrancas, condominios, devedores, userCondominios, users } from "../drizzle/schema";
import { getDb } from "./db";

export type TenantActor = {
  id: number;
  role: string;
  condominioId: number | null;
  escopoCondominios?: "selecionados" | "todos" | null;
};

export type VinculoCondominio = {
  condominioId: number;
  isActive: number;
};

function acessoNegado(mensagem: string): TRPCError {
  return new TRPCError({ code: "FORBIDDEN", message: mensagem });
}

/**
 * Confere um vínculo sem acessar o banco. Exportado para testes unitários e para
 * evitar que o cliente defina acesso apenas pelo condomínio principal histórico.
 */
export function validarVinculoMultiCondominio(
  condominioId: number,
  vinculos: VinculoCondominio[],
): boolean {
  return vinculos.some((vinculo) =>
    Number(vinculo.condominioId) === Number(condominioId) && vinculo.isActive === 1,
  );
}

/**
 * Resolve o condomínio do pedido a partir dos vínculos ativos já carregados.
 * Admin é o único papel que pode operar sem filtro condominial.
 */
export function resolveCondominioEfetivoComVinculos(
  actor: TenantActor,
  condominioIdsAtivos: number[],
  condominioSolicitado?: number | null,
): number | undefined {
  if (actor.role === "admin") return condominioSolicitado ?? undefined;

  const vinculosNormalizados = Array.from(new Set(condominioIdsAtivos.map(Number)));
  if (vinculosNormalizados.length === 0) {
    throw acessoNegado("Usuário sem vínculo ativo com condomínio.");
  }

  const condominioPadrao = actor.condominioId ?? vinculosNormalizados[0];
  const efetivo = condominioSolicitado ?? condominioPadrao;

  if (!vinculosNormalizados.includes(Number(efetivo))) {
    throw acessoNegado("Você não possui vínculo ativo com o condomínio solicitado.");
  }

  return Number(efetivo);
}

export type CarteiraCondominial = {
  actor: TenantActor;
  escopo: "selecionados" | "todos" | null;
  ids: number[];
};

/**
 * Fonte fresca do alcance. Projeções antigas/contexto do cliente não concedem acesso.
 * NULL preserva o contrato legado; global profissional nunca cria um ator admin.
 */
export async function getCarteiraCondominialAtual(actor: TenantActor): Promise<CarteiraCondominial> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });

  const [atual] = await db.select({
    id: users.id, role: users.role, condominioId: users.condominioId,
    isActive: users.isActive, isDeleted: users.isDeleted, escopoCondominios: users.escopoCondominios,
  }).from(users).where(eq(users.id, actor.id)).limit(1);
  if (!atual || atual.id !== actor.id || atual.isActive !== 1 || atual.isDeleted !== 0 || atual.role !== actor.role) {
    throw acessoNegado("Identidade ou perfil atualizado indisponível. Entre novamente.");
  }
  const escopo = atual.escopoCondominios ?? null;
  const elegivel = atual.role === "advogado" || atual.role === "colaborador" || atual.role === "cobrador";
  if (escopo !== null && !elegivel) throw acessoNegado("Escopo incompatível com o perfil.");
  if (escopo !== null && escopo !== "todos" && escopo !== "selecionados") {
    throw acessoNegado("Escopo de condomínios inválido.");
  }
  const identidade: TenantActor = {
    id: atual.id, role: atual.role, condominioId: atual.condominioId, escopoCondominios: escopo,
  };
  if (atual.role === "admin") return { actor: identidade, escopo: null, ids: [] };
  if (escopo === "todos") {
    const ativos = await db.select({ id: condominios.id }).from(condominios)
      .where(eq(condominios.statusCadastro, "ativo"));
    return { actor: identidade, escopo, ids: Array.from(new Set(ativos.map(item => Number(item.id)))).sort((a, b) => a - b) };
  }
  const vinculos = await db
    .select({ condominioId: userCondominios.condominioId })
    .from(userCondominios)
    .innerJoin(condominios, eq(userCondominios.condominioId, condominios.id))
    .where(and(
      eq(userCondominios.userId, actor.id),
      eq(userCondominios.isActive, 1),
      eq(condominios.statusCadastro, "ativo"),
    ));

  return { actor: identidade, escopo, ids: Array.from(new Set(vinculos.map(vinculo => Number(vinculo.condominioId)))) };
}

/** Lista a carteira autorizada, não uma sentinela de privilégios globais. */
export async function getCondominiosAtivosDoUsuario(actor: TenantActor): Promise<number[]> {
  return (await getCarteiraCondominialAtual(actor)).ids;
}

/** Resolve o condomínio confiável que será usado pelo handler. */
export async function resolveCondominioEfetivo(
  actor: TenantActor,
  condominioSolicitado?: number | null,
): Promise<number | undefined> {
  const carteira = await getCarteiraCondominialAtual(actor);
  const identidade = carteira.escopo !== null && !carteira.ids.includes(Number(carteira.actor.condominioId))
    ? { ...carteira.actor, condominioId: null }
    : carteira.actor;
  return resolveCondominioEfetivoComVinculos(identidade, carteira.ids, condominioSolicitado);
}

/** Verifica que o ator pode operar no condomínio informado. */
export async function assertCondominioAccess(actor: TenantActor, condominioId: number): Promise<void> {
  await resolveCondominioEfetivo(actor, condominioId);
}

async function recursoFinanceiroAcessivel<T extends { condominioId: number }>(
  actor: TenantActor,
  query: Promise<T | undefined>,
  mensagem: string,
): Promise<T> {
  const recurso = await query;
  if (!recurso) throw new TRPCError({ code: "NOT_FOUND", message: mensagem });
  try {
    await assertCondominioAccess(actor, recurso.condominioId);
  } catch {
    throw new TRPCError({ code: "NOT_FOUND", message: mensagem });
  }
  return recurso;
}

export async function assertDevedorAcessivel(actor: TenantActor, devedorId: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  return recursoFinanceiroAcessivel(
    actor,
    db.select({ id: devedores.id, condominioId: devedores.condominioId }).from(devedores).where(eq(devedores.id, devedorId)).limit(1).then((rows) => rows[0]),
    "Devedor não encontrado",
  );
}

export async function assertCobrancaAcessivel(actor: TenantActor, cobrancaId: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  return recursoFinanceiroAcessivel(
    actor,
    db.select({ id: cobrancas.id, devedorId: cobrancas.devedorId, condominioId: cobrancas.condominioId }).from(cobrancas).where(eq(cobrancas.id, cobrancaId)).limit(1).then((rows) => rows[0]),
    "Cobrança não encontrada",
  );
}

export async function assertAcordoAcessivel(actor: TenantActor, acordoId: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  return recursoFinanceiroAcessivel(
    actor,
    db.select({ id: acordos.id, devedorId: acordos.devedorId, condominioId: acordos.condominioId }).from(acordos).where(eq(acordos.id, acordoId)).limit(1).then((rows) => rows[0]),
    "Acordo não encontrado",
  );
}

/**
 * Valida os condomínios antes de persistir vínculos. Condomínios inativos não
 * podem ser associados a usuários locais.
 */
export async function validarCondominiosAtivos(condominioIds: number[]): Promise<number[]> {
  const ids = Array.from(new Set(condominioIds.map(Number).filter((id) => Number.isInteger(id) && id > 0)));
  if (ids.length !== condominioIds.length) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Informe condomínios válidos e sem duplicidade." });
  }
  if (ids.length === 0) return [];

  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });

  const ativos = await db
    .select({ id: condominios.id })
    .from(condominios)
    .where(and(inArray(condominios.id, ids), eq(condominios.statusCadastro, "ativo")));

  if (ativos.length !== ids.length) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Um ou mais condomínios informados não existem ou estão inativos." });
  }

  return ids;
}

/**
 * Substitui a lista de vínculos ativos de um usuário sem apagar histórico físico.
 * O condomínio principal precisa constar na lista para preservar compatibilidade
 * dos fluxos que ainda usam users.condominioId.
 */
export async function substituirVinculosDeCondominio(
  userId: number,
  condominioIds: number[],
  condominioPrincipalId: number | null,
): Promise<void> {
  const ids = await validarCondominiosAtivos(condominioIds);
  if (condominioPrincipalId !== null && !ids.includes(Number(condominioPrincipalId))) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "O condomínio principal deve constar entre os vínculos autorizados." });
  }

  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });

  await db.transaction(async (tx) => {
    await tx.update(userCondominios)
      .set({ isActive: 0 })
      .where(eq(userCondominios.userId, userId));

    if (ids.length > 0) {
      await tx.insert(userCondominios)
        .values(ids.map((condominioId) => ({ userId, condominioId, isActive: 1 })))
        .onDuplicateKeyUpdate({ set: { isActive: 1 } });
    }
  });
}

export async function listarVinculosDeCondominio(userId: number) {
  const db = await getDb();
  if (!db) return [];

  return db
    .select({
      condominioId: userCondominios.condominioId,
      isActive: userCondominios.isActive,
      condominioNome: condominios.name,
      statusCadastro: condominios.statusCadastro,
    })
    .from(userCondominios)
    .innerJoin(condominios, eq(userCondominios.condominioId, condominios.id))
    .where(eq(userCondominios.userId, userId));
}
