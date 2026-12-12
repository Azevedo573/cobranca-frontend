/**
 * Portal do síndico: acessos de síndicos gerenciados a partir do cadastro do condomínio.
 *
 * Um síndico = um usuário individual (papel "sindico") identificado pelo e-mail, que pode
 * estar vinculado a vários condomínios. Dar acesso cria o usuário e envia convite, ou apenas
 * acrescenta o condomínio a quem já existe. Remover tira o vínculo; sem nenhum condomínio
 * restante, o acesso é desativado. Contas compartilhadas antigas ("login do condomínio")
 * continuam funcionando, mas não são mais criadas.
 */
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, isNull, gt, or } from "drizzle-orm";
import { condominios, passwordResetTokens, userCondominios, users } from "../drizzle/schema";
import { getDb } from "./db";
import {
  atualizarUsuarioComEscopo, auditarGestaoUsuario, criarUsuarioComEscopo, transacaoUsuarioAdmin,
} from "./user-escopo-management";
import { gerarLinkConvite, nomesCondominiosDoUsuario, senhaProvisoria, VALIDADE_CONVITE_HORAS } from "./chamados";
import { enviarEmailSistema } from "./email-service";
import { htmlConvite, layoutEmail } from "./chamados-avisos";
import { escaparHtml } from "./regua-motor";

async function banco() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  return db;
}

export const emailReal = (e: string | null | undefined): e is string => !!e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !/@condominio\.local$/i.test(e);

/** Nunca entrou: lastSignedIn nasce igual ao createdAt. */
export function nuncaEntrou(u: { lastSignedIn: Date | string | null; createdAt: Date | string }): boolean {
  if (!u.lastSignedIn) return true;
  return new Date(u.lastSignedIn).getTime() - new Date(u.createdAt).getTime() < 60_000;
}

export type SituacaoAcesso = "ativo" | "convite_pendente" | "convite_expirado" | "sem_convite" | "desativado";

export function situacaoAcesso(u: { isActive: number; lastSignedIn: Date | string | null; createdAt: Date | string },
  convite: { validoAte: Date | string | null; enviadoEm: Date | string | null } | null, agora = new Date()): SituacaoAcesso {
  if (u.isActive !== 1) return "desativado";
  if (!nuncaEntrou(u)) return "ativo";
  if (!convite?.enviadoEm) return "sem_convite";
  return convite.validoAte && new Date(convite.validoAte) > agora ? "convite_pendente" : "convite_expirado";
}

async function vinculosAtivos(userId: number): Promise<number[]> {
  const db = await banco();
  const rows = await db.select({ c: userCondominios.condominioId }).from(userCondominios)
    .where(and(eq(userCondominios.userId, userId), eq(userCondominios.isActive, 1)));
  return rows.map((r) => Number(r.c));
}

/** Síndicos (ativos ou não) ligados a um condomínio. */
export async function listarAcessosDoCondominio(condominioId: number) {
  const db = await banco();
  const vinc = await db.select({ userId: userCondominios.userId }).from(userCondominios)
    .where(and(eq(userCondominios.condominioId, condominioId), eq(userCondominios.isActive, 1)));
  const ids = Array.from(new Set(vinc.map((v) => Number(v.userId))));
  const conds = [eq(users.condominioId, condominioId)];
  if (ids.length) conds.push(inArray(users.id, ids));
  const us = await db.select({
    id: users.id, name: users.name, email: users.email, isActive: users.isActive, isPrimaryAdmin: users.isPrimaryAdmin,
    lastSignedIn: users.lastSignedIn, createdAt: users.createdAt,
  }).from(users).where(and(eq(users.role, "sindico"), eq(users.isDeleted, 0), or(...conds)));
  if (!us.length) return [];
  const todosIds = us.map((u) => u.id);
  const outros = await db.select({ userId: userCondominios.userId, nome: condominios.name, id: condominios.id })
    .from(userCondominios).innerJoin(condominios, eq(condominios.id, userCondominios.condominioId))
    .where(and(inArray(userCondominios.userId, todosIds), eq(userCondominios.isActive, 1)));
  const convites = await db.select({ userId: passwordResetTokens.userId, criado: passwordResetTokens.createdAt, expira: passwordResetTokens.expiresAt, usado: passwordResetTokens.usedAt })
    .from(passwordResetTokens)
    .where(and(inArray(passwordResetTokens.userId, todosIds), eq(passwordResetTokens.ipAddress, "convite")));
  const agora = new Date();
  return us.map((u) => {
    const meus = convites.filter((c) => c.userId === u.id).sort((a, b) => +new Date(b.criado) - +new Date(a.criado));
    const ultimo = meus[0] ?? null;
    const conviteInfo = ultimo ? { enviadoEm: ultimo.criado, validoAte: ultimo.usado ? null : ultimo.expira } : null;
    return {
      id: u.id, name: u.name, email: u.email, isPrimaryAdmin: u.isPrimaryAdmin === 1,
      emailValido: emailReal(u.email),
      situacao: situacaoAcesso(u, conviteInfo, agora),
      ultimoAcesso: nuncaEntrou(u) ? null : u.lastSignedIn,
      ultimoConvite: ultimo?.criado ?? null,
      outrosCondominios: outros.filter((o) => o.userId === u.id && Number(o.id) !== condominioId).map((o) => o.nome),
    };
  }).sort((a, b) => Number(b.situacao !== "desativado") - Number(a.situacao !== "desativado") || (a.name ?? "").localeCompare(b.name ?? ""));
}

async function nomeCondominio(condominioId: number): Promise<string> {
  const db = await banco();
  const [c] = await db.select({ name: condominios.name, status: condominios.statusCadastro }).from(condominios).where(eq(condominios.id, condominioId)).limit(1);
  if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Condomínio não encontrado." });
  if (c.status !== "ativo") throw new TRPCError({ code: "BAD_REQUEST", message: "Só é possível dar acesso a condomínios ativos." });
  return c.name;
}

export async function enviarConviteAcesso(userId: number, baseUrl: string) {
  const db = await banco();
  const [u] = await db.select({ id: users.id, name: users.name, email: users.email, role: users.role, isActive: users.isActive, isDeleted: users.isDeleted })
    .from(users).where(eq(users.id, userId)).limit(1);
  if (!u || u.isDeleted !== 0 || u.role !== "sindico") throw new TRPCError({ code: "NOT_FOUND", message: "Síndico não encontrado." });
  if (u.isActive !== 1) throw new TRPCError({ code: "BAD_REQUEST", message: "Acesso desativado. Dê acesso novamente pelo condomínio." });
  if (!emailReal(u.email)) throw new TRPCError({ code: "BAD_REQUEST", message: "Este acesso não tem e-mail real cadastrado." });
  const url = await gerarLinkConvite(u.id, baseUrl);
  return enviarEmailSistema({
    para: [u.email],
    assunto: "Seu acesso ao portal do condomínio — Gomes & Silva",
    corpoHtml: htmlConvite(u.name ?? "síndico(a)", await nomesCondominiosDoUsuario(u.id), url, VALIDADE_CONVITE_HORAS),
  });
}

async function avisarNovoCondominio(u: { name: string | null; email: string }, condominio: string, baseUrl: string) {
  const html = layoutEmail("Novo condomínio no seu acesso", `
<p>Olá, <strong>${escaparHtml(u.name ?? "")}</strong>!</p>
<p>O condomínio <strong>${escaparHtml(condominio)}</strong> foi incluído no seu acesso ao portal.
Entre com o seu e-mail e senha de sempre e escolha o condomínio na lista.</p>`, { texto: "Entrar no portal", url: `${baseUrl.replace(/\/+$/, "")}/login` });
  return enviarEmailSistema({ para: [u.email], assunto: `Acesso liberado: ${condominio} — Gomes & Silva`, corpoHtml: html });
}

export type ResultadoDarAcesso = {
  userId: number;
  acao: "criado" | "vinculado" | "reativado" | "ja_tinha";
  email: { sucesso: boolean; erro?: string; tipo: "convite" | "aviso" | "nenhum" };
};

/**
 * Dá acesso de síndico a um condomínio pelo e-mail.
 * - e-mail novo → cria o usuário (senha aleatória) e envia o convite para criar a senha;
 * - síndico existente → acrescenta o condomínio (reativa se estava desativado) e avisa;
 * - e-mail de alguém da equipe ou de conta compartilhada de outro condomínio → recusa.
 */
export async function darAcesso(actorId: number, input: { condominioId: number; nome: string; email: string }, baseUrl: string): Promise<ResultadoDarAcesso> {
  const db = await banco();
  const condominio = await nomeCondominio(input.condominioId);
  const email = input.email.trim().toLowerCase();
  if (!emailReal(email)) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe um e-mail válido." });
  const [existente] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  if (!existente) {
    const result = await criarUsuarioComEscopo(db, actorId, {
      name: input.nome.trim(), email, password: senhaProvisoria(), role: "sindico",
      condominioIds: [input.condominioId], condominioId: input.condominioId,
    });
    const userId = Number((result as any)?.[0]?.insertId);
    if (!Number.isInteger(userId) || userId <= 0) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Falha ao criar o acesso." });
    const r = await enviarConviteAcesso(userId, baseUrl);
    return { userId, acao: "criado", email: { ...r, tipo: "convite" } };
  }

  if (existente.isDeleted === 1) {
    throw new TRPCError({ code: "CONFLICT", message: "Este e-mail pertence a um usuário excluído. Restaure-o em Usuários e Perfis ou use outro e-mail." });
  }
  if (existente.role !== "sindico") {
    throw new TRPCError({ code: "CONFLICT", message: "Este e-mail pertence a um usuário da equipe do escritório. Use outro e-mail para o síndico." });
  }
  if (existente.isPrimaryAdmin === 1 && existente.condominioId !== input.condominioId) {
    throw new TRPCError({ code: "CONFLICT", message: "Este e-mail é a conta compartilhada de outro condomínio. Use o e-mail pessoal do síndico." });
  }

  const atuais = await vinculosAtivos(existente.id);
  const jaVinculado = atuais.includes(input.condominioId) || (atuais.length === 0 && existente.condominioId === input.condominioId);
  const estavaAtivo = existente.isActive === 1;
  if (jaVinculado && estavaAtivo) {
    // Já tem acesso: se nunca entrou, reenvia o convite (caso típico de "não recebi").
    if (nuncaEntrou(existente)) {
      const r = await enviarConviteAcesso(existente.id, baseUrl);
      return { userId: existente.id, acao: "ja_tinha", email: { ...r, tipo: "convite" } };
    }
    return { userId: existente.id, acao: "ja_tinha", email: { sucesso: true, tipo: "nenhum" } };
  }

  if (existente.isPrimaryAdmin === 1) {
    // Conta compartilhada antiga do próprio condomínio, desativada: só reativa.
    await atualizarUsuarioComEscopo(db, actorId, { id: existente.id, isActive: 1 });
  } else {
    // Reativação começa só com este condomínio (vínculos antigos não voltam sozinhos).
    const ids = estavaAtivo ? Array.from(new Set([...atuais, input.condominioId])) : [input.condominioId];
    await atualizarUsuarioComEscopo(db, actorId, {
      id: existente.id, isActive: 1, condominioIds: ids,
      condominioId: estavaAtivo && existente.condominioId && ids.includes(existente.condominioId) ? existente.condominioId : input.condominioId,
    });
  }
  const acao = estavaAtivo ? "vinculado" : "reativado";
  if (nuncaEntrou(existente)) {
    const r = await enviarConviteAcesso(existente.id, baseUrl);
    return { userId: existente.id, acao, email: { ...r, tipo: "convite" } };
  }
  if (!emailReal(existente.email)) return { userId: existente.id, acao, email: { sucesso: true, tipo: "nenhum" } };
  const r = await avisarNovoCondominio({ name: existente.name, email: existente.email }, condominio, baseUrl);
  return { userId: existente.id, acao, email: { ...r, tipo: "aviso" } };
}

/**
 * Remove o acesso do síndico a um condomínio. Sem outro condomínio, o acesso é desativado
 * (o vínculo fica guardado para uma reativação futura). Conta compartilhada antiga é desativada.
 */
export async function removerAcesso(actorId: number, input: { condominioId: number; userId: number }) {
  const db = await banco();
  const [u] = await db.select().from(users).where(eq(users.id, input.userId)).limit(1);
  if (!u || u.isDeleted !== 0 || u.role !== "sindico") throw new TRPCError({ code: "NOT_FOUND", message: "Síndico não encontrado." });
  const atuais = await vinculosAtivos(u.id);
  if (!atuais.includes(input.condominioId) && u.condominioId !== input.condominioId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Este síndico não tem acesso a este condomínio." });
  }
  const restantes = atuais.filter((c) => c !== input.condominioId);

  if (u.isPrimaryAdmin === 1 || restantes.length === 0) {
    // Desativa (e tira a marca de conta compartilhada, que bloquearia a desativação).
    await transacaoUsuarioAdmin(db, actorId, async (tx) => {
      await tx.update(users).set({ isActive: 0, isPrimaryAdmin: 0 }).where(eq(users.id, u.id));
      await auditarGestaoUsuario(tx, actorId, u.id, "update",
        { isActive: u.isActive, isPrimaryAdmin: u.isPrimaryAdmin, condominioIds: atuais },
        { isActive: 0, isPrimaryAdmin: 0, condominioIds: atuais, motivo: "acesso removido pelo cadastro do condomínio" });
    });
    // Convites pendentes deixam de valer.
    await db.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, u.id), isNull(passwordResetTokens.usedAt), gt(passwordResetTokens.expiresAt, new Date())));
    return { desativado: true };
  }
  await atualizarUsuarioComEscopo(db, actorId, {
    id: u.id, condominioIds: restantes,
    condominioId: u.condominioId && restantes.includes(u.condominioId) ? u.condominioId : restantes[0],
  });
  return { desativado: false };
}

/** Visão geral (Central de Chamados): todos os síndicos com seus condomínios. */
export async function listarTodosSindicos() {
  const db = await banco();
  const us = await db.select({
    id: users.id, name: users.name, email: users.email, isActive: users.isActive, isPrimaryAdmin: users.isPrimaryAdmin,
    condominioId: users.condominioId, lastSignedIn: users.lastSignedIn, createdAt: users.createdAt,
  }).from(users).where(and(eq(users.role, "sindico"), eq(users.isDeleted, 0)));
  if (!us.length) return [];
  const ids = us.map((u) => u.id);
  const vinc = await db.select({ userId: userCondominios.userId, id: condominios.id, nome: condominios.name })
    .from(userCondominios).innerJoin(condominios, eq(condominios.id, userCondominios.condominioId))
    .where(and(inArray(userCondominios.userId, ids), eq(userCondominios.isActive, 1)));
  const convites = await db.select({ userId: passwordResetTokens.userId, criado: passwordResetTokens.createdAt, expira: passwordResetTokens.expiresAt, usado: passwordResetTokens.usedAt })
    .from(passwordResetTokens).where(and(inArray(passwordResetTokens.userId, ids), eq(passwordResetTokens.ipAddress, "convite")));
  const nomesPrincipais = await db.select({ id: condominios.id, nome: condominios.name }).from(condominios)
    .where(inArray(condominios.id, us.map((u) => u.condominioId ?? 0)));
  return us.map((u) => {
    const meus = convites.filter((c) => c.userId === u.id).sort((a, b) => +new Date(b.criado) - +new Date(a.criado));
    const ultimo = meus[0];
    let lista = vinc.filter((v) => v.userId === u.id).map((v) => ({ id: Number(v.id), nome: v.nome }));
    if (!lista.length && u.condominioId) lista = nomesPrincipais.filter((c) => c.id === u.condominioId).map((c) => ({ id: Number(c.id), nome: c.nome }));
    return {
      id: u.id, name: u.name, email: u.email, isPrimaryAdmin: u.isPrimaryAdmin === 1, emailValido: emailReal(u.email),
      situacao: situacaoAcesso(u, ultimo ? { enviadoEm: ultimo.criado, validoAte: ultimo.usado ? null : ultimo.expira } : null),
      ultimoAcesso: nuncaEntrou(u) ? null : u.lastSignedIn,
      ultimoConvite: ultimo?.criado ?? null,
      condominios: lista,
    };
  }).sort((a, b) => Number(b.situacao !== "desativado") - Number(a.situacao !== "desativado") || (a.name ?? "").localeCompare(b.name ?? ""));
}
