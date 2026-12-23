import { COOKIE_NAME } from "../shared/const";
import { DOCUMENTO_CONDOMINIO_MAX_BASE64 } from "../shared/documentos-condominio";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { adminProcedure, condominioAccessProcedure, escritorioProcedure } from "./middleware";
import { requirePermission } from "./rbac";
import { assertCobrancaAcessivel } from "./tenant-guard";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import { logAudit, auditLoginSuccess, auditLoginFailed, auditLogout } from "./audit";
import { atendimentoRouter } from "./routers/atendimento";
import { atendimentoCobrancaRouter } from "./routers/atendimento-cobranca";
import { chamadosRouter } from "./routers/chamados";
import { portalSindicoRouter } from "./routers/portal-sindico";
import { tarefasCobrancaRouter } from "./routers/tarefas-cobranca";
import { fluxosRouter } from "./routers/fluxos";
import { btgRouter } from "./routers/btg";
import { btgV2Router } from "./routers/btg-v2";
import { btgCanaisRouter } from "./routers/btg-canais";
import { btgDiagnosticosRouter } from "./routers/btg-diagnosticos";
import { btgRecuperacaoRouter } from "./routers/btg-recuperacao";
import { btgBoletosRouter } from "./routers/btg-boletos";
import { btgCancelamentoRouter } from "./routers/btg-cancelamento";
import { processosRouter, prazosRouter } from "./routers/processos";
import { mniRouter } from "./routers/mni";
import { juridicoCondominiosRouter } from "./routers/juridico-condominios";
import { tarefasDemandaRouter } from "./routers/tarefas-demanda";
import { juridicoEquipesRouter } from "./routers/juridico-equipes";
import { juridicoFluxosRouter } from "./routers/juridico-fluxos";
import { agendaJuridicaRouter } from "./routers/agenda";
import { getJuridicoScope, assertDemandaAccess, assertResponsavelElegivel, demandaScopeCondition } from "./juridico-access";
import { doerjMonitoramentosRouter } from "./routers/doerj-monitoramentos";
import { pjePublicacoesRouter } from "./routers/pje-publicacoes";
import { tjrjRouter } from "./routers/tjrj";
import { operacionalRouter } from "./routers/operacional";
import { indicesRouter } from "./routers/indices";
import { listHeartbeatJobs } from "./_core/heartbeat";
import { parse as parseCookieHeader } from "cookie";
import { canAttemptLogin, getRequestIp, recordLoginAttempt } from "./login-rate-limit";
// Helpers locais: identidade e permissões sempre obtidas pelos guards frescos.
type DemandaScope = Awaited<ReturnType<typeof getJuridicoScope>>;

export function redigirContextoDemanda<T extends Record<string, any>>(demanda: T, acessoCompleto: boolean, gerencia: boolean) {
  return {
    ...demanda,
    ...(!acessoCompleto ? {
      devedorId: null, cobrancaId: null, valorDivida: null, nomeDevedor: null,
      cpfDevedor: null, unidadeDevedor: null, qtdCobrancas: null,
    } : {}),
    acessoCompleto, gerencia,
  };
}

export function assertDemandaTenant(scope: DemandaScope, condominioId?: number | null) {
  if (!scope.admin && (!condominioId || !scope.condominioIds.includes(condominioId))) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Condomínio fora do escopo jurídico" });
  }
}

/** Atribui (ou remove) o perfil de permissões de um usuário e invalida o cache de permissões dele. */
async function atribuirPerfilUsuario(userId: number, profileId: number | null, atorId: number) {
  const { assignProfileToUser } = await import("./db-profiles");
  const { invalidatePermCache } = await import("./rbac");
  await assignProfileToUser(userId, profileId, atorId);
  invalidatePermCache(userId);
}

const dataFiltro = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const filtrosEmailsGestao = {
  de: dataFiltro.optional(), ate: dataFiltro.optional(),
  status: z.enum(["enviado", "erro", "pendente"]).optional(),
  origem: z.enum(["regua", "manual", "teste", "reenvio"]).optional(),
  condominioId: z.number().int().positive().optional(), reguaId: z.number().int().positive().optional(),
  busca: z.string().trim().max(200).optional(),
};

function demandaTargetUser(scope: DemandaScope, targetUserId?: number) {
  if (targetUserId && targetUserId !== scope.actor.id && !scope.admin) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Preferências pessoais não podem ser alteradas por outro usuário" });
  }
  return targetUserId ?? scope.actor.id;
}

export async function validarAtribuicaoDemanda(actor: Parameters<typeof getJuridicoScope>[0], scope: DemandaScope,
  atual: { equipeId?: number | null; condominioId?: number | null; responsavelId?: number | null } | null,
  proposta: { equipeId?: number | null; condominioId?: number | null; responsavelId?: number | null }, acao: "criar" | "editar" = "editar") {
  const equipeId = proposta.equipeId !== undefined ? proposta.equipeId : atual?.equipeId ?? null;
  const condominioId = proposta.condominioId !== undefined ? proposta.condominioId : atual?.condominioId ?? null;
  const responsavelId = proposta.responsavelId !== undefined ? proposta.responsavelId : atual?.responsavelId ?? null;
  assertDemandaTenant(scope, condominioId);
  const mudaEquipe = proposta.equipeId !== undefined && equipeId !== (atual?.equipeId ?? null);
  const mudaResponsavel = proposta.responsavelId !== undefined && responsavelId !== (atual?.responsavelId ?? null);
  if (!scope.admin && (mudaEquipe || (mudaResponsavel && (responsavelId !== scope.actor.id || (atual?.responsavelId != null && atual.responsavelId !== scope.actor.id))))) {
    if (!scope.canManage || !(acao === "criar" ? scope.canCreate : scope.canEdit) || !equipeId || !scope.gestorEquipeIds.includes(equipeId) ||
        (atual?.equipeId != null && !scope.gestorEquipeIds.includes(atual.equipeId))) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Reatribuição exige gestão explícita da equipe atual e de destino" });
    }
  }
  if (equipeId != null && (mudaEquipe || !atual)) {
    const { assertEquipeDemandaAtiva } = await import("./db-demandas");
    await assertEquipeDemandaAtiva(equipeId);
    if (!scope.admin && (!scope.canManage || !(acao === "criar" ? scope.canCreate : scope.canEdit) || !scope.gestorEquipeIds.includes(equipeId))) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Somente administrador ou gestor da equipe pode atribuir a equipe ao caso" });
    }
  }
  if (responsavelId != null && (proposta.responsavelId !== undefined || mudaEquipe || proposta.condominioId !== undefined)) {
    const responsavel = await assertResponsavelElegivel(actor, { ...(atual ?? {}), equipeId, condominioId } as any, responsavelId);
    return { responsavelId, responsavelNome: responsavel.name ?? null };
  }
  if (proposta.responsavelId === null) return { responsavelId: null, responsavelNome: null };
  // Nome livre legado jamais é alterado por input do cliente.
  return {};
}

/**
 * Condomínio usado pelas telas do portal do síndico.
 * Admin escolhe livremente; demais perfis só acessam condomínios da própria
 * carteira (síndico profissional pode ter vários), validados no servidor.
 */
async function condominioDoPortal(user: import("./tenant-guard").TenantActor, solicitado?: number): Promise<number> {
  if (user.role === "admin") return solicitado ?? user.condominioId ?? 0;
  const { resolveCondominioEfetivo } = await import("./tenant-guard");
  return (await resolveCondominioEfetivo(user, solicitado)) ?? 0;
}

export const appRouter = router({

  system: systemRouter,
  atendimento: atendimentoRouter,
  atendimentoCobranca: atendimentoCobrancaRouter,
  chamados: chamadosRouter,
  // Números de pendências ao lado das telas no menu lateral
  menu: router({
    contadores: protectedProcedure.query(async ({ ctx }) => {
      const { getContadoresMenu } = await import("./menu-contadores");
      return getContadoresMenu(ctx.user);
    }),
  }),
  portalSindico: portalSindicoRouter,
  tarefasCobranca: tarefasCobrancaRouter,
  fluxos: fluxosRouter,
  btg: btgRouter,
  btgV2: btgV2Router,
  btgCanais: btgCanaisRouter,
  btgDiagnosticos: btgDiagnosticosRouter,
  btgRecuperacao: btgRecuperacaoRouter,
  btgBoletos: btgBoletosRouter,
  btgCancelamento: btgCancelamentoRouter,
  processos: processosRouter,
  prazos: prazosRouter,
  mni: mniRouter,
  juridicoCondominios: juridicoCondominiosRouter,
  juridicoEquipes: juridicoEquipesRouter,
  juridicoFluxos: juridicoFluxosRouter,
  agendaJuridica: agendaJuridicaRouter,
  operacional: operacionalRouter,
  indices: indicesRouter,
  auth: router({
    me: publicProcedure.query(opts => {
      if (!opts.ctx.user) return null;
      // Nunca retornar o hash da senha para o cliente
      const { passwordHash: _omit, ...safeUser } = opts.ctx.user;
      return safeUser;
    }),
    logout: publicProcedure.mutation(async ({ ctx }) => {
      await auditLogout(ctx);
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
    // Login único (admin, síndico e colaboradores): o perfil é detectado pelo usuário.
    login: publicProcedure
      .input(z.object({
        identificador: z.string(),
        password: z.string(),
      }))
      .mutation(async ({ input, ctx }) => {
        const ip = getRequestIp(ctx.req.headers as Record<string, string | string[] | undefined>, ctx.req.socket?.remoteAddress);
        const rate = await canAttemptLogin("unificado", ip, input.identificador);
        if (!rate.allowed) {
          await auditLoginFailed(ctx, input.identificador, "Rate limit de login acionado");
          throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Muitas tentativas. Aguarde alguns minutos antes de tentar novamente." });
        }
        const { authenticateUnificado } = await import("./auth-unificado");
        const result = await authenticateUnificado(input.identificador, input.password);
        await recordLoginAttempt("unificado", ip, input.identificador, result.success);

        if (result.success && result.token) {
          const cookieOptions = getSessionCookieOptions(ctx.req);
          ctx.res.cookie(COOKIE_NAME, result.token, {
            ...cookieOptions,
            maxAge: 7 * 24 * 60 * 60 * 1000,
          });
          await auditLoginSuccess(ctx, {
            condominioId: result.condominioId ?? undefined,
            condominioNome: result.condominioNome,
          });
        } else {
          await auditLoginFailed(ctx, input.identificador, result.motivo || "Credenciais inválidas");
        }

        // Nunca devolve o token nem o motivo real ao navegador.
        return { success: result.success, message: result.message };
      }),
    loginCustom: publicProcedure
      .input(z.object({
        username: z.string(),
        password: z.string(),
      }))
      .mutation(async ({ input, ctx }) => {
        const ip = getRequestIp(ctx.req.headers as Record<string, string | string[] | undefined>, ctx.req.socket?.remoteAddress);
        const rate = await canAttemptLogin("condominio", ip, input.username);
        if (!rate.allowed) {
          await auditLoginFailed(ctx, input.username, "Rate limit de login acionado");
          throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Muitas tentativas. Aguarde alguns minutos antes de tentar novamente." });
        }
        const { authenticateCondominio } = await import("./auth-custom");
        const result = await authenticateCondominio(input.username, input.password);
        await recordLoginAttempt("condominio", ip, input.username, result.success);
        
        if (result.success && result.token) {
          const cookieOptions = getSessionCookieOptions(ctx.req);
          ctx.res.cookie(COOKIE_NAME, result.token, {
            ...cookieOptions,
            maxAge: 7 * 24 * 60 * 60 * 1000,
          });
          await auditLoginSuccess(ctx, { condominioId: result.user?.condominioId, condominioNome: result.user?.condominioName });
        } else {
          await auditLoginFailed(ctx, input.username, result.error || "Credenciais inválidas");
        }
        
        return result;
      }),
    loginColaborador: publicProcedure
      .input(z.object({
        username: z.string(),
        password: z.string(),
      }))
      .mutation(async ({ input, ctx }) => {
        const ip = getRequestIp(ctx.req.headers as Record<string, string | string[] | undefined>, ctx.req.socket?.remoteAddress);
        const rate = await canAttemptLogin("colaborador", ip, input.username);
        if (!rate.allowed) {
          await auditLoginFailed(ctx, input.username, "Rate limit de login acionado");
          throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Muitas tentativas. Aguarde alguns minutos antes de tentar novamente." });
        }
        const { authenticateColaborador } = await import("./auth-colaborador");
        const result = await authenticateColaborador(input.username, input.password);
        await recordLoginAttempt("colaborador", ip, input.username, result.success);
        
        if (result.success && result.token) {
          const cookieOptions = getSessionCookieOptions(ctx.req);
          ctx.res.cookie(COOKIE_NAME, result.token, {
            ...cookieOptions,
            maxAge: 7 * 24 * 60 * 60 * 1000,
          });
          await auditLoginSuccess(ctx, { condominioId: result.user?.condominioId ?? undefined });
        } else {
          await auditLoginFailed(ctx, input.username, result.message || "Credenciais inválidas");
        }
        
        return result;
      }),
    loginAdmin: publicProcedure
      .input(z.object({
        email: z.string(),
        password: z.string(),
      }))
      .mutation(async ({ input, ctx }) => {
        const ip = getRequestIp(ctx.req.headers as Record<string, string | string[] | undefined>, ctx.req.socket?.remoteAddress);
        const rate = await canAttemptLogin("admin", ip, input.email);
        if (!rate.allowed) {
          await auditLoginFailed(ctx, input.email, "Rate limit de login acionado");
          throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Muitas tentativas. Aguarde alguns minutos antes de tentar novamente." });
        }
        const { authenticateAdmin } = await import("./auth-admin");
        const result = await authenticateAdmin(input.email, input.password);
        await recordLoginAttempt("admin", ip, input.email, result.success);
        
        if (result.success && result.token) {
          const cookieOptions = getSessionCookieOptions(ctx.req);
          ctx.res.cookie(COOKIE_NAME, result.token, {
            ...cookieOptions,
            maxAge: 7 * 24 * 60 * 60 * 1000,
          });
          await auditLoginSuccess(ctx);
        } else {
          await auditLoginFailed(ctx, input.email, result.message || "Credenciais inválidas");
        }
        
        return result;
      }),

    // ── Recuperação de Senha ──────────────────────────────────────────────
    requestPasswordReset: publicProcedure
      .input(z.object({
        identifier: z.string().min(1), // e-mail ou username
      }))
      .mutation(async ({ input, ctx }) => {
        const crypto = await import("crypto");
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível" });
        const { users, passwordResetTokens } = await import("../drizzle/schema");
        const { eq, and, gt } = await import("drizzle-orm");

        // Rate limit: máx 3 solicitações por hora por IP
        const ip = (ctx.req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim()
          || ctx.req.socket?.remoteAddress
          || "unknown";
        const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
        const recentRequests = await db
          .select({ id: passwordResetTokens.id })
          .from(passwordResetTokens)
          .where(and(
            eq(passwordResetTokens.ipAddress, ip),
            gt(passwordResetTokens.createdAt, oneHourAgo)
          ));
        if (recentRequests.length >= 3) {
          // Retornar sucesso genérico para não revelar rate limit
          return { success: true };
        }

        // Buscar usuário por e-mail ou username
        const identifier = input.identifier.trim().toLowerCase();
        const allUsers = await db.select().from(users);
        const user = allUsers.find(u =>
          (u.email?.toLowerCase() === identifier) ||
          (u.openId?.toLowerCase() === identifier)
        );

        // Sempre retornar sucesso genérico (evitar enumeração)
        if (!user || !user.email) {
          return { success: true };
        }

        // Invalidar tokens anteriores do usuário
        await db.delete(passwordResetTokens).where(
          and(
            eq(passwordResetTokens.userId, user.id),
            // só invalida os não usados
          )
        );

        // Gerar token criptograficamente seguro
        const rawToken = crypto.randomBytes(32).toString("hex"); // 64 chars hex
        const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutos

        await db.insert(passwordResetTokens).values({
          userId: user.id,
          tokenHash,
          expiresAt,
          ipAddress: ip,
        });

        // Enviar e-mail
        const { sendPasswordResetEmail } = await import("./email-password-reset");
        await sendPasswordResetEmail({
          to: user.email,
          name: user.name || user.openId || "Usuário",
          token: rawToken,
          ip,
        });

        return { success: true };
      }),

    resetPassword: publicProcedure
      .input(z.object({
        token: z.string().min(1),
        newPassword: z.string()
          .min(8, "Mínimo 8 caracteres")
          .regex(/[A-Z]/, "Deve conter letra maiúscula")
          .regex(/[0-9]/, "Deve conter número")
          .regex(/[^A-Za-z0-9]/, "Deve conter caractere especial"),
      }))
      .mutation(async ({ input }) => {
        const crypto = await import("crypto");
        const bcrypt = await import("bcryptjs");
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível" });
        const { users, passwordResetTokens } = await import("../drizzle/schema");
        const { eq, and, isNull, gt } = await import("drizzle-orm");

        const tokenHash = crypto.createHash("sha256").update(input.token).digest("hex");
        const now = new Date();

        // Buscar token válido
        const [resetToken] = await db
          .select()
          .from(passwordResetTokens)
          .where(and(
            eq(passwordResetTokens.tokenHash, tokenHash),
            isNull(passwordResetTokens.usedAt),
            gt(passwordResetTokens.expiresAt, now)
          ))
          .limit(1);

        if (!resetToken) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "TOKEN_INVALID", // código para o frontend distinguir o erro
          });
        }

        // Verificar se o token já expirou (extra safety)
        if (resetToken.expiresAt < now) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "TOKEN_EXPIRED" });
        }

        // Hash da nova senha
        const passwordHash = await bcrypt.hash(input.newPassword, 12);

        // Atualizar senha do usuário
        await db.update(users)
          .set({ passwordHash, updatedAt: now })
          .where(eq(users.id, resetToken.userId));

        // Marcar token como usado
        await db.update(passwordResetTokens)
          .set({ usedAt: now })
          .where(eq(passwordResetTokens.id, resetToken.id));

        return { success: true };
      }),

    validateResetToken: publicProcedure
      .input(z.object({ token: z.string() }))
      .query(async ({ input }) => {
        const crypto = await import("crypto");
        const db = await getDb();
        if (!db) return { valid: false, reason: "TOKEN_INVALID" as const };
        const { passwordResetTokens } = await import("../drizzle/schema");
        const { eq, and, isNull, gt } = await import("drizzle-orm");

        const tokenHash = crypto.createHash("sha256").update(input.token).digest("hex");
        const now = new Date();

        const [resetToken] = await db
          .select({ id: passwordResetTokens.id, expiresAt: passwordResetTokens.expiresAt, usedAt: passwordResetTokens.usedAt })
          .from(passwordResetTokens)
          .where(eq(passwordResetTokens.tokenHash, tokenHash))
          .limit(1);

        if (!resetToken) return { valid: false, reason: "TOKEN_INVALID" as const };
        if (resetToken.usedAt) return { valid: false, reason: "TOKEN_USED" as const };
        if (resetToken.expiresAt < now) return { valid: false, reason: "TOKEN_EXPIRED" as const };

        return { valid: true, reason: null };
      }),
  }),

  // Condominios (admin + advogado/colaborador para seleção em formulários)
  condominios: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      const { getAllCondominios } = await import("./db-condominios");
      const { getCondominiosAtivosDoUsuario } = await import("./tenant-guard");
      const permitidos = await getCondominiosAtivosDoUsuario(ctx.user);
      const todos = await getAllCondominios();
      // Admin vê todos. Demais roles só recebem condomínios ativos com vínculo.
      if (ctx.user.role === "admin") return todos;
      return (todos as any[]).filter((c: any) =>
        c.statusCadastro === "ativo" && permitidos.includes(Number(c.id)),
      );
    }),
    getById: adminProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
      const { getCondominioById } = await import("./db-condominios");
      return await getCondominioById(input.id);
    }),
    // Retorna os módulos ativos do condomínio do usuário logado (ou de um id específico para admin)
    getModulosAtivos: protectedProcedure.input(z.object({ condominioId: z.number().optional() })).query(async ({ input, ctx }) => {
      const { getCondominioById } = await import("./db-condominios");
      const { resolveCondominioEfetivo } = await import("./tenant-guard");
      const id = await resolveCondominioEfetivo(ctx.user, input.condominioId);
      if (!id) return ["cobranca"]; // admin sem condomínio vê tudo
      const condominio = await getCondominioById(id);
      if (!condominio) return ["cobranca"];
      try {
        const mods = JSON.parse((condominio as any).modulosAtivos || '["cobranca"]');
        return Array.isArray(mods) ? mods as string[] : ["cobranca"];
      } catch {
        return ["cobranca"];
      }
    }),
    create: adminProcedure.input(z.object({
      tipo: z.enum(["condominio", "empresa"]).default("condominio"),
      name: z.string(),
      cnpj: z.string().optional(),
      address: z.string().optional(),
      addressNumber: z.string().optional(),
      addressComplement: z.string().optional(),
      neighborhood: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      zipCode: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      managerName: z.string().optional(),
      managerEmail: z.string().optional(),
      username: z.string().optional(),
      password: z.string().optional(),
      taxaJurosMensal: z.string().optional(),
      taxaMulta: z.string().optional(),
      taxaHonorarios: z.string().optional(),
      descontoMaximo: z.string().optional(),
      billingIssuer: z.enum(["emissao_propria", "administradora", "outro"]).default("administradora"),
      customBillingIssuer: z.string().max(255).optional(),
      modulosAtivos: z.string().optional(), // JSON array: '["cobranca","juridico"]'
      indiceCorrecao: z.enum(["NENHUM", "IPCA", "IGP-M", "INPC", "IGP-DI"]).default("IPCA"),
      aplicarCorrecaoAuto: z.number().default(1),
      maxParcelas: z.number().int().min(1).max(60).default(12),
      cancelamentoAutoAtivo: z.number().int().min(0).max(1).default(0),
      cancelamentoPrazoDias: z.number().int().min(1).max(90).default(20),
      modoBoleto: z.enum(["cnab240", "api_btg"]).default("cnab240"),
      // Campos jurídicos
      juridicoAdvogadoResponsavel: z.string().max(255).optional(),
      juridicoAdvogadoOAB: z.string().max(30).optional(),
      juridicoVaraCompetente: z.string().max(255).optional(),
      juridicoForoComarca: z.string().max(255).optional(),
      juridicoTribunalEstado: z.string().max(100).optional(),
      juridicoConvencaoUrl: z.string().max(500).optional(),
      juridicoRegimentoUrl: z.string().max(500).optional(),
      juridicoObservacoes: z.string().optional(),
    })).mutation(async ({ input, ctx }) => {
      // Validação: customBillingIssuer obrigatório quando billingIssuer = 'outro'
      if (input.billingIssuer === "outro" && !input.customBillingIssuer?.trim()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o nome do emissor personalizado." });
      }
      const { createCondominio } = await import("./db-condominios");
      // Garantir defaults de correção monetária para novos condomínios
      const payload = {
        ...input,
        indiceCorrecao: input.indiceCorrecao ?? "IPCA",
        aplicarCorrecaoAuto: input.aplicarCorrecaoAuto ?? 1,
        maxParcelas: input.maxParcelas ?? 12,
        cancelamentoAutoAtivo: input.cancelamentoAutoAtivo ?? 0,
        cancelamentoPrazoDias: input.cancelamentoPrazoDias ?? 20,
        modoBoleto: input.modoBoleto ?? "cnab240",
      };
      const result = await createCondominio(payload);
      const id = Number((result as any)?.[0]?.insertId) || null;
      await logAudit(ctx, { action: "create", entity: "condominio", entityId: id ? String(id) : undefined, entityLabel: input.name, afterData: { name: input.name, cnpj: input.cnpj }, severity: "info" });
      return { id };
    }),
    update: adminProcedure.input(z.object({
      id: z.number(),
      tipo: z.enum(["condominio", "empresa"]).optional(),
      name: z.string().optional(),
      cnpj: z.string().optional(),
      taxaJurosMensal: z.string().optional(),
      taxaMulta: z.string().optional(),
      taxaHonorarios: z.string().optional(),
      descontoMaximo: z.string().optional(),
      address: z.string().optional(),
      addressNumber: z.string().optional(),
      addressComplement: z.string().optional(),
      neighborhood: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      zipCode: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      managerName: z.string().optional(),
      managerEmail: z.string().optional(),
      username: z.string().optional(),
      password: z.string().optional(),
      billingIssuer: z.enum(["emissao_propria", "administradora", "outro"]).optional(),
      customBillingIssuer: z.string().max(255).optional().nullable(),
      modulosAtivos: z.string().optional(), // JSON array: '["cobranca","juridico"]'
      indiceCorrecao: z.enum(["NENHUM", "IPCA", "IGP-M", "INPC", "IGP-DI"]).optional(),
      aplicarCorrecaoAuto: z.number().optional(),
      maxParcelas: z.number().int().min(1).max(60).optional(),
      cancelamentoAutoAtivo: z.number().int().min(0).max(1).optional(),
      cancelamentoPrazoDias: z.number().int().min(1).max(90).optional(),
      alertaParcela1Ativo: z.number().int().min(0).max(1).optional(),
      alertaParcela1Dias: z.number().int().min(1).max(365).optional(),
      alertaParcela2Ativo: z.number().int().min(0).max(1).optional(),
      alertaParcela2Dias: z.number().int().min(1).max(365).optional(),
      alertaParcela3Ativo: z.number().int().min(0).max(1).optional(),
      alertaParcela3Dias: z.number().int().min(1).max(365).optional(),
      modoBoleto: z.enum(["cnab240", "api_btg"]).optional(),
      // Campos jurídicos
      juridicoAdvogadoResponsavel: z.string().max(255).optional().nullable(),
      juridicoAdvogadoOAB: z.string().max(30).optional().nullable(),
      juridicoVaraCompetente: z.string().max(255).optional().nullable(),
      juridicoForoComarca: z.string().max(255).optional().nullable(),
      juridicoTribunalEstado: z.string().max(100).optional().nullable(),
      juridicoConvencaoUrl: z.string().max(500).optional().nullable(),
      juridicoRegimentoUrl: z.string().max(500).optional().nullable(),
      juridicoObservacoes: z.string().optional().nullable(),
      // Campos de arquivamento
      statusCadastro: z.enum(["ativo", "inativo", "arquivado"]).optional(),
      dataRescisao: z.string().max(10).optional().nullable(),
      motivoSaida: z.string().optional().nullable(),
      situacaoJuridica: z.enum(["sem_processos", "processos_ativos", "processos_encerrados"]).optional().nullable(),
      observacoesSaida: z.string().optional().nullable(),
    })).mutation(async ({ input, ctx }) => {
      // Validação: customBillingIssuer obrigatório quando billingIssuer = 'outro'
      if (input.billingIssuer === "outro" && !input.customBillingIssuer?.trim()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o nome do emissor personalizado." });
      }
      const { id, ...data } = input;
      const { updateCondominio } = await import("./db-condominios");
      const result = await updateCondominio(id, data);
      await logAudit(ctx, { action: "update", entity: "condominio", entityId: String(id), entityLabel: input.name, afterData: data as Record<string, unknown>, severity: "info" });
      return result;
    }),
    arquivar: adminProcedure.input(z.object({
      id: z.number(),
      statusCadastro: z.enum(["ativo", "inativo", "arquivado"]),
      dataRescisao: z.string().max(10).optional().nullable(),
      motivoSaida: z.string().optional().nullable(),
      situacaoJuridica: z.enum(["sem_processos", "processos_ativos", "processos_encerrados"]).optional().nullable(),
      observacoesSaida: z.string().optional().nullable(),
    })).mutation(async ({ input, ctx }) => {
      const { id, ...data } = input;
      const { updateCondominio } = await import("./db-condominios");
      await updateCondominio(id, data);
      await logAudit(ctx, { action: "update", entity: "condominio", entityId: String(id), afterData: data as Record<string, unknown>, severity: "warning" });
      return { success: true };
    }),
    delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input, ctx }) => {
      const { deleteCondominio } = await import("./db-condominios");
      await deleteCondominio(input.id);
      await logAudit(ctx, { action: "delete", entity: "condominio", entityId: String(input.id), severity: "warning" });
      return { success: true };
    }),

    // Importacao de condomínios via planilha Excel
    importarPlanilha: adminProcedure.input(z.object({
      fileBase64: z.string(),
      fileName: z.string(),
      // Se true, apenas valida sem inserir (etapa de preview)
      apenasValidar: z.boolean().default(false),
      // Como tratar CNPJs duplicados: "pular" (ignora) ou "atualizar" (sobrescreve)
      modoConflito: z.enum(["pular", "atualizar"]).default("pular"),
    })).mutation(async ({ input, ctx }) => {
      const XLSX = await import("xlsx");
      const { createCondominio, updateCondominio, getAllCondominios } = await import("./db-condominios");
      const { getDb } = await import("./db");
      const { historicoImportacoes } = await import("../drizzle/schema");

      // Decodificar base64
      const buffer = Buffer.from(input.fileBase64, "base64");
      const workbook = XLSX.read(buffer, { type: "buffer" });
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      const rows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(sheet, { defval: "" });

      // Buscar todos os CNPJs existentes para detecção de duplicatas
      const todosCondominios = await getAllCondominios();
      const cnpjExistente = new Map<string, number>(); // cnpj -> id
      for (const c of todosCondominios) {
        if (c.cnpj) cnpjExistente.set(c.cnpj.replace(/\D/g, ""), c.id);
      }

      const resultados: Array<{
        linha: number;
        nome: string;
        status: "ok" | "erro" | "aviso" | "atualizado" | "pulado";
        mensagem: string;
        duplicado?: boolean;
        idExistente?: number;
        dados?: Record<string, unknown>;
      }> = [];

      let totalCriados = 0;
      let totalAtualizados = 0;
      let totalPulados = 0;

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const linha = i + 2;

        const nome = String(row["Nome"] || row["nome"] || row["NOME"] || "").trim();
        if (!nome) {
          resultados.push({ linha, nome: "(vazio)", status: "erro", mensagem: "Campo 'Nome' é obrigatório" });
          continue;
        }

        const cnpj = String(row["CNPJ"] || row["cnpj"] || "").trim();
        const cnpjLimpo = cnpj.replace(/\D/g, "");
        const address = String(row["Endereço"] || row["Endereco"] || row["endereco"] || "").trim();
        const city = String(row["Cidade"] || row["cidade"] || "").trim();
        const state = String(row["Estado"] || row["UF"] || row["uf"] || "").trim().toUpperCase().slice(0, 2);
        const zipCode = String(row["CEP"] || row["cep"] || "").trim();
        const phone = String(row["Telefone"] || row["telefone"] || "").trim();
        const email = String(row["Email"] || row["email"] || "").trim();
        const managerName = String(row["Síndico"] || row["Sindico"] || row["sindico"] || row["Gestor"] || "").trim();
        const managerEmail = String(row["Email Síndico"] || row["Email Sindico"] || row["email_sindico"] || "").trim();
        const taxaJurosMensal = String(row["Juros Mensal (%)"] || row["juros_mensal"] || "1.00").trim();
        const taxaMulta = String(row["Multa (%)"] || row["multa"] || "2.00").trim();
        const taxaHonorarios = String(row["Honorários (%)"] || row["honorarios"] || "10.00").trim();

        const dados = { nome, cnpj, address, city, state, zipCode, phone, email, managerName, managerEmail, taxaJurosMensal, taxaMulta, taxaHonorarios };

        // Verificar duplicata por CNPJ
        const idDuplicado = cnpjLimpo ? cnpjExistente.get(cnpjLimpo) : undefined;
        const isDuplicado = !!idDuplicado;

        if (input.apenasValidar) {
          if (isDuplicado) {
            resultados.push({
              linha, nome, status: "aviso",
              mensagem: `CNPJ já cadastrado (ID #${idDuplicado}) — será ${input.modoConflito === "atualizar" ? "atualizado" : "pulado"}`,
              duplicado: true, idExistente: idDuplicado, dados,
            });
          } else {
            resultados.push({ linha, nome, status: "ok", mensagem: "Válido — será criado", dados });
          }
          continue;
        }

        const payload = {
          name: nome,
          cnpj: cnpj || undefined,
          address: address || undefined,
          city: city || undefined,
          state: state || undefined,
          zipCode: zipCode || undefined,
          phone: phone || undefined,
          email: email || undefined,
          managerName: managerName || undefined,
          managerEmail: managerEmail || undefined,
          taxaJurosMensal: taxaJurosMensal || undefined,
          taxaMulta: taxaMulta || undefined,
          taxaHonorarios: taxaHonorarios || undefined,
        };

        try {
          if (isDuplicado) {
            if (input.modoConflito === "atualizar") {
              await updateCondominio(idDuplicado!, payload);
              totalAtualizados++;
              resultados.push({ linha, nome, status: "atualizado", mensagem: `Atualizado (ID #${idDuplicado})`, duplicado: true, idExistente: idDuplicado });
            } else {
              totalPulados++;
              resultados.push({ linha, nome, status: "pulado", mensagem: `Pulado — CNPJ já existe (ID #${idDuplicado})`, duplicado: true, idExistente: idDuplicado });
            }
          } else {
            await createCondominio(payload);
            totalCriados++;
            resultados.push({ linha, nome, status: "ok", mensagem: "Criado com sucesso" });
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          resultados.push({ linha, nome, status: "erro", mensagem: `Erro: ${msg}` });
        }
      }

      // Registrar no histórico de importações
      if (!input.apenasValidar) {
        const db = await getDb();
        const totalErros = resultados.filter((r) => r.status === "erro").length;
        await db!.insert(historicoImportacoes).values({
          condominioId: null,
          usuarioId: ctx.user.id,
          tipo: "devedores" as const,
          nomeArquivo: input.fileName,
          totalRegistros: rows.length,
          registrosSucesso: totalCriados + totalAtualizados,
          registrosErro: totalErros,
          status: totalErros === 0 ? "concluido" : totalCriados + totalAtualizados === 0 ? "erro" : "concluido",
          detalhesErros: JSON.stringify(resultados.filter((r) => r.status === "erro").slice(0, 50)),
        });
      }

      return {
        total: rows.length,
        criados: totalCriados,
        atualizados: totalAtualizados,
        pulados: totalPulados,
        erros: resultados.filter((r) => r.status === "erro").length,
        resultados,
      };
    }),

    // Upload de documento jurídico do condomínio (Convenção / Regimento)
    uploadDocumento: adminProcedure.input(z.object({
      condominioId: z.number().int().positive(),
      tipo: z.enum(["convencao", "regimento"]),
      fileBase64: z.string().min(1).max(DOCUMENTO_CONDOMINIO_MAX_BASE64),
      fileName: z.string().min(1).max(255),
      mimeType: z.string().max(100),
      urlAtual: z.string().max(500).nullable().optional(),
    })).mutation(async ({ input, ctx }) => {
      const { storagePut } = await import("./storage");
      const { getCondominioById, updateCondominio } = await import("./db-condominios");
      const { decodificarDocumentoCondominio } = await import("./condominio-documentos-upload");
      const { campoDocumentoCondominio, trocarUrlDocumentoCondominio } = await import("./condominio-documentos-persistencia");
      const buffer = decodificarDocumentoCondominio(input);
      const condominio = await getCondominioById(input.condominioId);
      if (!condominio) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Condomínio não encontrado." });
      }
      const field = campoDocumentoCondominio(input.tipo);
      const urlAnterior = condominio[field] || null;
      if (input.urlAtual !== undefined && urlAnterior !== input.urlAtual) {
        throw new TRPCError({ code: "CONFLICT", message: "O documento foi alterado em outra sessão. Atualize a página antes de tentar novamente." });
      }
      const suffix = Math.random().toString(36).slice(2, 10);
      const fileKey = `condominios/${input.condominioId}/docs/${input.tipo}-${suffix}.pdf`;
      const { url } = await storagePut(fileKey, buffer, "application/pdf");
      // Compatibilidade com clientes anteriores; a nova tela informa a URL esperada.
      if (input.urlAtual === undefined) await updateCondominio(input.condominioId, { [field]: url });
      else await trocarUrlDocumentoCondominio(input.condominioId, input.tipo, input.urlAtual, url);
      await logAudit(ctx, { action: "update", entity: "condominio", entityId: String(input.condominioId),
        condominioId: input.condominioId, severity: "info",
        beforeData: { [field]: urlAnterior }, afterData: { [field]: url },
        metadata: { tipoDocumento: input.tipo, tamanhoBytes: buffer.length,
          operacaoDocumento: urlAnterior ? "substituir" : "enviar", arquivoFisicoPreservado: true } });
      return { url, fileName: input.fileName };
    }),

    removerDocumento: adminProcedure.input(z.object({
      condominioId: z.number().int().positive(),
      tipo: z.enum(["convencao", "regimento"]),
      urlAtual: z.string().min(1).max(500),
      confirmado: z.literal(true),
    })).mutation(async ({ input, ctx }) => {
      const { getCondominioById } = await import("./db-condominios");
      const { campoDocumentoCondominio, trocarUrlDocumentoCondominio } = await import("./condominio-documentos-persistencia");
      if (!await getCondominioById(input.condominioId)) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Condomínio não encontrado." });
      }
      const field = campoDocumentoCondominio(input.tipo);
      const resultado = await trocarUrlDocumentoCondominio(input.condominioId, input.tipo, input.urlAtual, null);
      await logAudit(ctx, { action: "update", entity: "condominio", entityId: String(input.condominioId),
        condominioId: input.condominioId, severity: "warning",
        beforeData: { [field]: resultado.urlAnterior }, afterData: { [field]: null },
        metadata: { tipoDocumento: input.tipo, operacaoDocumento: "excluir", arquivoFisicoPreservado: true } });
      return { success: true, tipo: input.tipo, url: null };
    }),
  }),
  // Devedores
  devedores: router({
    list: requirePermission("devedores", "visualizar").input(z.object({ condominioId: z.number() })).query(async ({ input, ctx }) => {
      const condominioId = await (await import("./tenant-guard")).resolveCondominioEfetivo(ctx.user, input.condominioId);
      if (!condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o condomínio." });
      const { getDevedoresByCondominio } = await import("./db-devedores");
      return await getDevedoresByCondominio(condominioId);
    }),
    getById: requirePermission("devedores", "visualizar").input(z.object({ id: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./tenant-guard")).assertDevedorAcessivel(ctx.user, input.id);
      const { getDevedorById } = await import("./db-devedores");
      return await getDevedorById(input.id);
    }),
    visao360: requirePermission("devedores", "visualizar").input(z.object({ id: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./tenant-guard")).assertDevedorAcessivel(ctx.user, input.id);
      const { getVisao360Devedor } = await import("./db-devedores");
      return await getVisao360Devedor(input.id);
    }),
    // Linha do tempo única: contatos, acordos, pagamentos e jurídico do devedor.
    historico: requirePermission("devedores", "visualizar").input(z.object({ id: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./tenant-guard")).assertDevedorAcessivel(ctx.user, input.id);
      const { getHistoricoDevedor } = await import("./historico-devedor");
      return await getHistoricoDevedor(input.id);
    }),
    create: requirePermission("devedores", "criar").input(z.object({
      condominioId: z.number(),
      name: z.string(),
      unitNumber: z.string(),
      bloco: z.string().optional(),
      statusUnidade: z.enum(["padrao", "ajuizado"]).optional(),
      cpfCnpj: z.string().optional(),
      email: z.string().optional(),
      email2: z.string().optional(),
      phone: z.string().optional(),
      phone2: z.string().optional(),
      totalDue: z.number().default(0),
      // Endereço (necessário para boleto BTG)
      address: z.string().optional(),
      addressNumber: z.string().optional(),
      addressComplement: z.string().optional(),
      neighborhood: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      zipCode: z.string().optional(),
    })).mutation(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightCondominioFinanceiro(ctx.user, input.condominioId);
      const { createDevedor } = await import("./db-devedores");
      const { statusUnidade, ...devedorData } = input;
      const result = await createDevedor(devedorData);
      const devedorId = Number((result as any).insertId || 0);
      // Se ajuizado, criar demanda de cobrança judicial automaticamente
      if (statusUnidade === "ajuizado" && devedorId) {
        try {
          const { createDemanda, getColunaEntrada } = await import("./db-demandas");
          const colunaEntrada = await getColunaEntrada();
          if (colunaEntrada) {
            await createDemanda({
              condominioId: input.condominioId,
              colunaId: colunaEntrada.id,
              assunto: `Cobrança Judicial — ${input.name || `Unidade ${input.unitNumber}`}`,
              descricao: `Demanda criada via cadastro de devedor. Unidade: ${input.bloco ? input.bloco + ' ' : ''}${input.unitNumber}.`,
              tipo: "cobranca_judicial",
              canal: "manual",
              prioridade: "alta",
              devedorId,
              criadoPorId: ctx.user.id,
              prazo: null,
            });
          }
        } catch (_e) { /* não bloquear cadastro */ }
      }
      await logAudit(ctx, { action: "create", entity: "devedor", entityLabel: input.name, condominioId: input.condominioId, afterData: { name: input.name, cpfCnpj: input.cpfCnpj, unitNumber: input.unitNumber }, severity: "info" });
      return result;
    }),
    update: requirePermission("devedores", "editar").input(z.object({
      id: z.number(),
      name: z.string().optional(),
      unitNumber: z.string().optional(),
      bloco: z.string().optional(),
      statusUnidade: z.enum(["padrao", "ajuizado"]).optional(),
      cpfCnpj: z.string().optional(),
      email: z.string().optional(),
      email2: z.string().optional(),
      phone: z.string().optional(),
      phone2: z.string().optional(),
      totalDue: z.number().optional(),
      status: z.enum(["ativo", "pago", "acordo"]).optional(),
      // Endereço (necessário para boleto BTG)
      address: z.string().optional(),
      addressNumber: z.string().optional(),
      addressComplement: z.string().optional(),
      neighborhood: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      zipCode: z.string().optional(),
    })).mutation(async ({ input, ctx }) => {
      const { id, statusUnidade, ...data } = input;
      await (await import("./tenant-guard")).assertDevedorAcessivel(ctx.user, id);
      const { updateDevedor, getDevedorById } = await import("./db-devedores");
      const result = await updateDevedor(id, data);
      // Sincronizar demanda judicial conforme statusUnidade
      if (statusUnidade !== undefined) {
        try {
          const devedorAtual = await getDevedorById(id);
          const { createDemanda, getColunaEntrada } = await import("./db-demandas");
          const { getDb } = await import("./db");
          const db = await getDb();
          if (!db) throw new Error("DB not available");
          const { demandas } = await import("../drizzle/schema");
          const { eq, and } = await import("drizzle-orm");
          // Verificar se já existe demanda judicial para este devedor
          const demandasExistentes = await db.select().from(demandas)
            .where(and(eq(demandas.devedorId, id), eq(demandas.tipo, "cobranca_judicial")));
          if (statusUnidade === "ajuizado" && demandasExistentes.length === 0) {
            // Criar demanda judicial
            const colunaEntrada = await getColunaEntrada();
            if (colunaEntrada && devedorAtual) {
              await createDemanda({
                condominioId: devedorAtual.condominioId,
                colunaId: colunaEntrada.id,
                assunto: `Cobrança Judicial — ${devedorAtual.name || `Unidade ${devedorAtual.unitNumber}`}`,
                descricao: `Demanda criada via edição de devedor. Unidade: ${devedorAtual.bloco ? devedorAtual.bloco + ' ' : ''}${devedorAtual.unitNumber}.`,
                tipo: "cobranca_judicial",
                canal: "manual",
                prioridade: "alta",
                devedorId: id,
                criadoPorId: ctx.user.id,
                prazo: null,
              });
            }
          } else if (statusUnidade === "padrao" && demandasExistentes.length > 0) {
            // Remover demandas judiciais ao voltar para padrão
            await db.delete(demandas)
              .where(and(eq(demandas.devedorId, id), eq(demandas.tipo, "cobranca_judicial")));
          }
        } catch (_e) { /* não bloquear atualização */ }
      }
      await logAudit(ctx, { action: "update", entity: "devedor", entityId: String(id), afterData: data as Record<string, unknown>, severity: "info" });
      return result;
    }),
    // Exclui o devedor junto com as cobranças dele, se nada tiver trava
    // (antes apagava só o cadastro e deixava cobranças/acordos órfãos).
    delete: requirePermission("devedores", "excluir").input(z.object({ id: z.number() })).mutation(async ({ input, ctx }) => {
      const { excluirDevedores } = await import("./exclusao-massa");
      const resultado = await excluirDevedores(ctx.user, [input.id]);
      if (resultado.bloqueados.length > 0) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Não é possível excluir o devedor: ${resultado.bloqueados[0].motivo}.` });
      }
      await logAudit(ctx, { action: "delete", entity: "devedor", entityId: String(input.id), afterData: { cobrancasExcluidas: resultado.cobrancasExcluidas }, severity: "warning" });
      return { success: true };
    }),
    // Exclusão em massa (tela por condomínio).
    listarParaExclusao: requirePermission("devedores", "excluir").input(z.object({ condominioId: z.number().int().positive() })).query(async ({ input, ctx }) => {
      const { listarDevedoresParaExclusao } = await import("./exclusao-massa");
      return listarDevedoresParaExclusao(ctx.user, input.condominioId);
    }),
    excluirVarios: requirePermission("devedores", "excluir").input(z.object({
      ids: z.array(z.number().int().positive()).min(1).max(200),
    })).mutation(async ({ input, ctx }) => {
      const { excluirDevedores } = await import("./exclusao-massa");
      const resultado = await excluirDevedores(ctx.user, input.ids);
      for (const id of resultado.excluidos) {
        await logAudit(ctx, { action: "delete", entity: "devedor", entityId: String(id), severity: "warning" });
      }
      return resultado;
    }),

    listarTodos: adminProcedure
      .input(z.object({
        condominioId: z.number().optional(),
        busca: z.string().optional(),
        status: z.enum(["ativo", "pago", "acordo"]).optional(),
        pagina: z.number().min(1).default(1),
        porPagina: z.number().min(10).max(30).default(10),
      }))
      .query(async ({ input }) => {
        const db = await (await import("./db")).getDb();
        if (!db) return { itens: [], total: 0 };
        const { devedores, condominios } = await import("../drizzle/schema");
        const { eq, and, like, or, count, desc } = await import("drizzle-orm");

        const conditions: any[] = [];
        if (input.condominioId) conditions.push(eq(devedores.condominioId, input.condominioId));
        if (input.status) conditions.push(eq(devedores.status, input.status));
        if (input.busca && input.busca.trim().length >= 2) {
          const termo = `%${input.busca.trim()}%`;
          conditions.push(
            or(
              like(devedores.name, termo),
              like(devedores.cpfCnpj, termo),
              like(devedores.unitNumber, termo),
              like(devedores.email, termo),
            )
          );
        }

        const where = conditions.length > 0 ? and(...conditions) : undefined;
        const offset = (input.pagina - 1) * input.porPagina;

        const [totalResult, itens] = await Promise.all([
          db.select({ total: count() }).from(devedores).where(where),
          db.select({
            id: devedores.id,
            name: devedores.name,
            unitNumber: devedores.unitNumber,
            bloco: devedores.bloco,
            cpfCnpj: devedores.cpfCnpj,
            email: devedores.email,
            phone: devedores.phone,
            status: devedores.status,
            totalDue: devedores.totalDue,
            condominioId: devedores.condominioId,
            condominioNome: condominios.name,
          })
          .from(devedores)
          .leftJoin(condominios, eq(devedores.condominioId, condominios.id))
          .where(where)
          .orderBy(desc(devedores.id))
          .limit(input.porPagina)
          .offset(offset),
        ]);

        return { itens, total: totalResult[0]?.total ?? 0 };
      }),
  }),

  // Cobranças
  cobrancas: router({
    list: requirePermission("cobrancas", "visualizar").input(z.object({ condominioId: z.number() })).query(async ({ input, ctx }) => {
      const rolesComSeletorCondominio = ["admin", "advogado"];
      const filtroCarteira = await (await import("./escopo-explicito")).prepararFiltroCarteira(ctx.user, input.condominioId);
      const condominioId = filtroCarteira ? input.condominioId : rolesComSeletorCondominio.includes(ctx.user.role) ? input.condominioId : ctx.user.condominioId!;
      const { getCobrancasByCondominio } = await import("./db-cobrancas");
      return await getCobrancasByCondominio(condominioId);
    }),
    getByDevedor: requirePermission("cobrancas", "visualizar").input(z.object({ devedorId: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightDevedorFinanceiro(ctx.user, input.devedorId);
      const { getCobrancasByDevedor } = await import("./db-cobrancas");
      return await getCobrancasByDevedor(input.devedorId);
    }),
    getComCalculos: requirePermission("cobrancas", "visualizar").input(z.object({ devedorId: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightDevedorFinanceiro(ctx.user, input.devedorId);
      const { getCobrancasComCalculos } = await import("./db-cobrancas");
      return await getCobrancasComCalculos(input.devedorId);
    }),
    /**
     * Retorna cobranças normais (excluindo em_acordo) + parcelas de acordos ativos.
     * É a query principal usada na tela de Cobranças do devedor.
     */
    getComAcordos: requirePermission("cobrancas", "visualizar").input(z.object({ devedorId: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightDevedorFinanceiro(ctx.user, input.devedorId);
      const { getCobrancasComCalculos, getParcelasAcordoAtivasByDevedor } = await import("./db-cobrancas");
      const [cobrancasComCalc, parcelasAcordoAtivas] = await Promise.all([
        getCobrancasComCalculos(input.devedorId),
        getParcelasAcordoAtivasByDevedor(input.devedorId),
      ]);
      return {
        cobrancas: cobrancasComCalc,
        parcelasAcordo: parcelasAcordoAtivas,
        temAcordoAtivo: parcelasAcordoAtivas.length > 0,
      };
    }),
    /**
     * Retorna cobranças em acordo (para histórico/auditoria)
     */
    getEmAcordo: requirePermission("cobrancas", "visualizar").input(z.object({ devedorId: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightDevedorFinanceiro(ctx.user, input.devedorId);
      const { getCobrancasEmAcordoByDevedor } = await import("./db-cobrancas");
      return await getCobrancasEmAcordoByDevedor(input.devedorId);
    }),
    getById: requirePermission("cobrancas", "visualizar").input(z.object({ id: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightCobrancaFinanceiro(ctx.user, input.id);
      const { getCobrancaById } = await import("./db-cobrancas");
      return await getCobrancaById(input.id);
    }),
    create: requirePermission("cobrancas", "criar").input(z.object({
      devedorId: z.number(),
      condominioId: z.number(),
      tipoCobranca: z.enum(["condominio", "salao_jogos", "churrasqueira", "cota_extra", "multa", "outros"]).optional(),
      description: z.string().optional(),
      amount: z.number(),
      custasJudiciais: z.number().optional(),
      dueDate: z.date().optional(),
      monthReference: z.string().optional(),
    })).mutation(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightDevedorFinanceiro(ctx.user, input.devedorId, input.condominioId);
      const { createCobranca } = await import("./db-cobrancas");
      const result = await createCobranca(input);
      await logAudit(ctx, { action: "create", entity: "cobranca", condominioId: input.condominioId, afterData: { devedorId: input.devedorId, amount: input.amount, tipoCobranca: input.tipoCobranca }, severity: "info" });
      return result;
    }),
    update: requirePermission("cobrancas", "editar").input(z.object({
      id: z.number(),
      tipoCobranca: z.enum(["condominio", "salao_jogos", "churrasqueira", "cota_extra", "multa", "outros"]).optional(),
      description: z.string().optional(),
      amount: z.number().int().nonnegative().optional(),
      custasJudiciais: z.number().int().nonnegative().optional(),
      dueDate: z.date().optional(),
      monthReference: z.string().max(20).optional(),
      status: z.enum(["pendente", "em_cobranca", "pago", "acordo"]).optional(),
    })).mutation(async ({ input, ctx }) => {
      const { id, ...data } = input;
      await (await import("./escopo-financeiro")).preflightCobrancaFinanceiro(ctx.user, id);
      // Valor, custas e vencimento não mudam em débito pago, em acordo ou com boleto registrado.
      const { motivoBloqueioAlteracaoValores } = await import("./exclusao-cobrancas");
      const motivo = await motivoBloqueioAlteracaoValores(ctx.user, id, data);
      if (motivo) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Não é possível alterar valor, custas ou vencimento: ${motivo}.` });
      const { updateCobranca } = await import("./db-cobrancas");
      const result = await updateCobranca(id, data);
      await logAudit(ctx, { action: "update", entity: "cobranca", entityId: String(id), afterData: data as Record<string, unknown>, severity: "info" });
      return result;
    }),
    delete: requirePermission("cobrancas", "excluir").input(z.object({ id: z.number() })).mutation(async ({ input, ctx }) => {
      const { excluirCobrancas } = await import("./exclusao-cobrancas");
      const resultado = await excluirCobrancas(ctx.user, [input.id]);
      if (resultado.bloqueados.length > 0) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Não é possível excluir: ${resultado.bloqueados[0].motivo}.` });
      }
      await logAudit(ctx, { action: "delete", entity: "cobranca", entityId: String(input.id), severity: "warning" });
      return { success: true };
    }),
    listarParaExclusao: requirePermission("cobrancas", "excluir").input(z.object({ condominioId: z.number().int().positive() })).query(async ({ input, ctx }) => {
      const { listarCobrancasParaExclusao } = await import("./exclusao-massa");
      return listarCobrancasParaExclusao(ctx.user, input.condominioId);
    }),
    // Exclui vários débitos; os que têm trava (pago, acordo, boleto registrado) são devolvidos com o motivo.
    excluirVarias: requirePermission("cobrancas", "excluir").input(z.object({
      ids: z.array(z.number().int().positive()).min(1).max(200),
    })).mutation(async ({ input, ctx }) => {
      const { excluirCobrancas } = await import("./exclusao-cobrancas");
      const resultado = await excluirCobrancas(ctx.user, input.ids);
      for (const id of resultado.excluidos) {
        await logAudit(ctx, { action: "delete", entity: "cobranca", entityId: String(id), severity: "warning" });
      }
      return resultado;
    }),
    importarPlanilha: condominioAccessProcedure.input(z.object({
      devedorId: z.number(),
      condominioId: z.number(),
      fileBase64: z.string(),
    })).mutation(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightDevedorFinanceiro(ctx.user, input.devedorId, input.condominioId);
      const { importarCobrancasPlanilha } = await import("./db-cobrancas");
      return await importarCobrancasPlanilha(input.devedorId, input.condominioId, input.fileBase64);
    }),

    // Gerar PDF do boleto para uma cobrança específica
    gerarBoletoPDF: protectedProcedure
      .input(z.object({ cobrancaId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        await assertCobrancaAcessivel(ctx.user, input.cobrancaId);
        const { getCobrancaById, getCobrancasComCalculos } = await import("./db-cobrancas");
        const { getDevedorById } = await import("./db-devedores");
        const { getConfiguracaoBoleto } = await import("./db-configuracao-boleto");
        const { getCondominioById } = await import("./db-condominios");
        const { gerarBoletoPDF, calcularCodigoBarras, calcularLinhaDigitavel, formatarLinhaDigitavel } = await import("./boleto-pdf");
        const { gerarPixCopiaCola } = await import("./pix-emv");
        const { storagePut } = await import("./storage");

        const cobranca = await getCobrancaById(input.cobrancaId);
        if (!cobranca) throw new TRPCError({ code: "NOT_FOUND", message: "Cobrança não encontrada" });
        if (["acordo", "em_acordo", "acordo_atrasado"].includes(cobranca.status)) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Esta dívida integra um acordo. Use os documentos das parcelas e sua emissão bancária." });
        }
        if (!cobranca.nossoNumero) throw new TRPCError({ code: "BAD_REQUEST", message: "Cobrança sem nosso número — envie a remessa CNAB primeiro" });

        const devedor = await getDevedorById(cobranca.devedorId);
        if (!devedor) throw new TRPCError({ code: "NOT_FOUND", message: "Devedor não encontrado" });

        const config = await getConfiguracaoBoleto(cobranca.condominioId);
        if (!config) throw new TRPCError({ code: "NOT_FOUND", message: "Configuração de boleto não encontrada" });

        const condominio = await getCondominioById(cobranca.condominioId);
        if (!condominio) throw new TRPCError({ code: "NOT_FOUND", message: "Condomínio não encontrado" });

        // Buscar todas as cobranças do devedor com valores calculados para a tabela de composição
        const todasCobrancas = await getCobrancasComCalculos(cobranca.devedorId);
        const itensCobranca = todasCobrancas.map((c) => ({
          titulo: c.tipoCobranca
            ? c.tipoCobranca.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())
            : (c.description || "Condomínio"),
          vencimento: c.dueDate ? new Date(c.dueDate) : new Date(),
          valorOriginal: c.amount,
          correcao: Math.round((c.breakdown.correcaoMonetaria || 0) * 100),
          multa: Math.round((c.breakdown.multa || 0) * 100),
          juros: Math.round((c.breakdown.juros || 0) * 100),
          honorarios: Math.round((c.breakdown.honorarios || 0) * 100),
          desconto: 0,
          total: Math.round((c.breakdown.valorTotal || 0) * 100),
        }));

        // Valor do boleto = soma dos totais atualizados de todos os itens (inclui juros, multa, correção, honorários)
        // Deve ser igual ao valor enviado na remessa CNAB
        const valorTotalComposicao = itensCobranca.reduce((sum, item) => sum + item.total, 0);
        const valorBoleto = valorTotalComposicao > 0 ? valorTotalComposicao : cobranca.amount;

        const dataVencimento = cobranca.dueDate ? new Date(cobranca.dueDate) : new Date();
        const dataEmissao = new Date();

        const instrucoes: string[] = [];
        if (config.instrucoesCaixa) {
          const taxa = parseFloat(config.taxaJurosDia || "0") * 30;
          const multa = parseFloat(config.taxaMulta || "0");
          instrucoes.push(
            config.instrucoesCaixa
              .replace(/#MULTA#/g, `${multa.toFixed(2)}%`)
              .replace(/#JUROS#/g, `${taxa.toFixed(4)}% ao dia`)
          );
        }
        instrucoes.push("Não receber após 30 dias do vencimento.");

        const nomeSacado = devedor.name ||
          `${devedor.bloco ? `Bloco ${devedor.bloco} — ` : ""}Unidade ${devedor.unitNumber}`;

        // Pix copia e cola: prioridade para o Bolepix retornado pelo banco (campo pixCopiaCola)
        // Fallback: gerar a partir da chave estática configurada (se habilitarPix e chavePix preenchidos)
        let pixCopiaCola: string | undefined = cobranca.pixCopiaCola || undefined;
        if (!pixCopiaCola && config.habilitarPix && config.chavePix) {
          pixCopiaCola = gerarPixCopiaCola({
            chavePix: config.chavePix,
            nomeBeneficiario: config.nomeBeneficiario || condominio.name,
            cidade: condominio.city || "SAO PAULO",
            valor: cobranca.amount,
            txid: cobranca.nossoNumero || undefined,
            descricao: `Cobranca ${cobranca.nossoNumero}`,
          }) || undefined;
        }

        const dados = {
          nomeBeneficiario: config.nomeBeneficiario || condominio.name,
          cnpjBeneficiario: config.cnpjBeneficiario || condominio.cnpj || "",
          enderecoBeneficiario: config.enderecoBeneficiario || condominio.address || "",
          banco: config.banco,
          nomeBanco: config.nomeBanco,
          agencia: config.agencia,
          digitoAgencia: config.digitoAgencia,
          conta: config.conta,
          digitoConta: config.digitoConta,
          carteira: config.carteira,
          convenio: config.convenio,
          nossoNumero: cobranca.nossoNumero,
          dataVencimento,
          dataEmissao,
          valor: valorBoleto,
          especieDocumento: config.especieDocumento,
          aceite: config.aceite,
          nomeSacado,
          cpfCnpjSacado: devedor.cpfCnpj || "",
          enderecoSacado: condominio.address || "",
          cidadeSacado: condominio.city || "",
          ufSacado: condominio.state || "",
          cepSacado: condominio.zipCode || "",
          localPagamento: config.localPagamento,
          instrucoes,
          seuNumero: cobranca.nossoNumero,
          pixCopiaCola,
          credorTitulo: condominio.name,
          itensCobranca,
        };

        const pdfBuffer = await gerarBoletoPDF(dados);

        // Salvar no S3
        const fileKey = `boletos/${cobranca.condominioId}/${cobranca.nossoNumero}-${Date.now()}.pdf`;
        const { url } = await storagePut(fileKey, pdfBuffer, "application/pdf");

        // Calcular linha digitável para retornar ao frontend
        const codigoBarras = calcularCodigoBarras(dados);
        const linhaDigitavel = formatarLinhaDigitavel(calcularLinhaDigitavel(codigoBarras));

        return {
          url,
          linhaDigitavel,
          codigoBarras,
          pixCopiaCola,
          nossoNumero: cobranca.nossoNumero,
          valor: cobranca.amount,
          vencimento: dataVencimento.toISOString(),
        };
      }),
  }),

  // Tentativas de Cobrança
  tentativas: router({
    list: requirePermission("tentativas", "visualizar").input(z.object({ condominioId: z.number() })).query(async ({ input, ctx }) => {
      const condominioId = ["admin","advogado"].includes(ctx.user.role) ? input.condominioId : ctx.user.condominioId!;
      const { getTentativasByCondominio } = await import("./db-tentativas");
      return await getTentativasByCondominio(condominioId);
    }),
    listAll: adminProcedure.query(async () => {
      const { getAllTentativas } = await import("./db-acordos");
      return await getAllTentativas();
    }),

    listAllFiltrada: adminProcedure
      .input(z.object({
        dataInicio: z.date().optional(),
        dataFim: z.date().optional(),
        colaboradorId: z.number().optional(), // userId do colaborador
        condominioId: z.number().optional(),
        limite: z.number().min(1).max(500).default(50),
      }))
      .query(async ({ input }) => {
        const db = await (await import("./db")).getDb();
        if (!db) return [];
        const { tentativasCobranca, users } = await import("../drizzle/schema");
        const { eq, and, gte, lte, desc } = await import("drizzle-orm");

        const conditions: any[] = [];
        if (input.dataInicio) conditions.push(gte(tentativasCobranca.attemptDate, input.dataInicio));
        if (input.dataFim) {
          // Incluir o dia inteiro da data final
          const fimDia = new Date(input.dataFim);
          fimDia.setHours(23, 59, 59, 999);
          conditions.push(lte(tentativasCobranca.attemptDate, fimDia));
        }
        if (input.colaboradorId) conditions.push(eq(tentativasCobranca.userId, input.colaboradorId));
        if (input.condominioId) conditions.push(eq(tentativasCobranca.condominioId, input.condominioId));

        return db
          .select({
            id: tentativasCobranca.id,
            cobrancaId: tentativasCobranca.cobrancaId,
            devedorId: tentativasCobranca.devedorId,
            condominioId: tentativasCobranca.condominioId,
            userId: tentativasCobranca.userId,
            contactType: tentativasCobranca.contactType,
            notes: tentativasCobranca.notes,
            result: tentativasCobranca.result,
            attemptDate: tentativasCobranca.attemptDate,
            nextAttemptDate: tentativasCobranca.nextAttemptDate,
            createdAt: tentativasCobranca.createdAt,
            userName: users.name,
            userEmail: users.email,
          })
          .from(tentativasCobranca)
          .leftJoin(users, eq(tentativasCobranca.userId, users.id))
          .where(conditions.length > 0 ? and(...conditions) : undefined)
          .orderBy(desc(tentativasCobranca.attemptDate))
          .limit(input.limite);
      }),

    listarColaboradores: adminProcedure.query(async () => {
      const db = await (await import("./db")).getDb();
      if (!db) return [];
      const { users } = await import("../drizzle/schema");
      const { ne } = await import("drizzle-orm");
      return db.select({ id: users.id, name: users.name, email: users.email, role: users.role })
        .from(users)
        .where(ne(users.role, "admin" as any));
    }),
    getByDevedor: requirePermission("tentativas", "visualizar").input(z.object({ devedorId: z.number() })).query(async ({ input }) => {
      const { getTentativasByDevedor } = await import("./db-tentativas");
      return await getTentativasByDevedor(input.devedorId);
    }),
    create: requirePermission("tentativas", "criar").input(z.object({
      cobrancaId: z.number(),
      devedorId: z.number(),
      condominioId: z.number(),
      contactType: z.enum(["telefone", "email", "pessoal", "whatsapp"]),
      notes: z.string().optional(),
      result: z.enum(["sem_resposta", "promessa_pagamento", "recusa", "outro", "deseja_acordo"]).optional(),
      nextAttemptDate: z.date().optional(),
    })).mutation(async ({ input, ctx }) => {
      const { createTentativa } = await import("./db-tentativas");
      return await createTentativa({ ...input, userId: ctx.user.id });
    }),
    getEstatisticas: requirePermission("tentativas", "visualizar").input(z.object({ condominioId: z.number() })).query(async ({ input, ctx }) => {
      const condominioId = ["admin","advogado"].includes(ctx.user.role) ? input.condominioId : ctx.user.condominioId!;
      const { getEstatisticasTentativas } = await import("./db-tentativas");
      return await getEstatisticasTentativas(condominioId);
    }),
  }),

  // Acordos
  acordos: router({
    list: requirePermission("acordos", "visualizar").input(z.object({ condominioId: z.number() })).query(async ({ input, ctx }) => {
      const condominioId = await (await import("./tenant-guard")).resolveCondominioEfetivo(ctx.user, input.condominioId);
      if (!condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o condomínio." });
      const { getAcordosByCondominio } = await import("./db-acordos");
      return await getAcordosByCondominio(condominioId);
    }),
    getById: requirePermission("acordos", "visualizar").input(z.object({ id: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./tenant-guard")).assertAcordoAcessivel(ctx.user, input.id);
      const { getAcordoById } = await import("./db-acordos");
      return await getAcordoById(input.id);
    }),
    getByCobranca: requirePermission("acordos", "visualizar").input(z.object({ cobrancaId: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightAcordosDaCobrancaFinanceiro(ctx.user, input.cobrancaId);
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) return null;
      const { acordos, acordoCobrancas } = await import("../drizzle/schema");
      const { eq, and } = await import("drizzle-orm");
      const result = await db.select({
        id: acordos.id,
        devedorId: acordos.devedorId,
        condominioId: acordos.condominioId,
        valorPago: acordos.valorPago,
        totalAmount: acordos.totalAmount,
        agreedAmount: acordos.agreedAmount,
        installments: acordos.installments,
        firstPaymentDate: acordos.firstPaymentDate,
        paymentFrequency: acordos.paymentFrequency,
        status: acordos.status,
        notes: acordos.notes,
        createdAt: acordos.createdAt,
        updatedAt: acordos.updatedAt,
      }).from(acordos)
        .innerJoin(acordoCobrancas, eq(acordos.id, acordoCobrancas.acordoId))
        .where(
          and(
            eq(acordoCobrancas.cobrancaId, input.cobrancaId),
            eq(acordos.status, "ativo")
          )
        ).limit(1);
      return result[0] || null;
    }),
    // Buscar acordos ativos com parcelas restantes para consolidação
    getAtivosComParcelas: requirePermission("acordos", "visualizar").input(z.object({ devedorId: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightDevedorFinanceiro(ctx.user, input.devedorId);
      const { getAcordosAtivosComParcelas } = await import("./db-acordos");
      return await getAcordosAtivosComParcelas(input.devedorId);
    }),
    // Buscar histórico de consolidações de um acordo
    getHistorico: requirePermission("acordos", "visualizar").input(z.object({ acordoId: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightHistoricoAcordoFinanceiro(ctx.user, input.acordoId);
      const { getHistoricoConsolidacoes } = await import("./db-acordos");
      return await getHistoricoConsolidacoes(input.acordoId);
    }),
    // Buscar todos os acordos de um devedor
    listByDevedor: requirePermission("acordos", "visualizar").input(z.object({ devedorId: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightDevedorFinanceiro(ctx.user, input.devedorId);
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) return [];
      const { acordos } = await import("../drizzle/schema");
      const { eq, desc } = await import("drizzle-orm");
      const lista = await db.select().from(acordos).where(eq(acordos.devedorId, input.devedorId)).orderBy(desc(acordos.createdAt));
      if (lista.length === 0) return [];
      // Situação de cada parcela, para desenhar o acordo em blocos e contar as pagas.
      const { parcelasAcordo } = await import("../drizzle/schema");
      const { inArray, asc } = await import("drizzle-orm");
      const parcelas = await db
        .select({ acordoId: parcelasAcordo.acordoId, numero: parcelasAcordo.installmentNumber, status: parcelasAcordo.status, dueDate: parcelasAcordo.dueDate, amount: parcelasAcordo.amount })
        .from(parcelasAcordo)
        .where(inArray(parcelasAcordo.acordoId, lista.map((a) => a.id)))
        .orderBy(asc(parcelasAcordo.installmentNumber));
      return lista.map((a) => {
        const doAcordo = parcelas.filter((p) => p.acordoId === a.id);
        return { ...a, parcelasResumo: doAcordo, parcelasPagas: doAcordo.filter((p) => p.status === "pago").length };
      });
    }),
    create: requirePermission("acordos", "criar").input(z.object({
      cobrancaIds: z.array(z.number()),
      devedorId: z.number(),
      condominioId: z.number(),
      acordoOrigemId: z.number().optional(), // ID do acordo anterior (para consolidação)
      totalAmount: z.number(),
      agreedAmount: z.number(),
      installments: z.number(),
      firstPaymentDate: z.date(),
      paymentFrequency: z.enum(["mensal", "semanal", "quinzenal"]).default("mensal"),
      notes: z.string().optional(),
      parcelas: z.array(z.object({
        installmentNumber: z.number(),
        amount: z.number(),
        dueDate: z.date(),
        // Snapshot de breakdown (valores em centavos) — capturado no momento do acordo
        snapshotPrincipal: z.number().optional(),
        snapshotJuros: z.number().optional(),
        snapshotMulta: z.number().optional(),
        snapshotCorrecao: z.number().optional(),
        snapshotHonorarios: z.number().optional(),
        snapshotValorAtualizado: z.number().optional(),
        snapshotDescricao: z.string().optional(),
      })),
      // Composição da formalização (centavos): desconto concedido e acréscimos somados à base dos títulos.
      composicao: z.object({
        descontoValor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
        descontoPercentual: z.number().min(0).max(100).nullable().optional(),
        custasAvulsasValor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
        outrasDespesasValor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
        taxaCobrancaValor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
      }).optional(),
    })).mutation(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightCriacaoAcordoFinanceiro(ctx.user, input);
      if (input.composicao) {
        const base = input.parcelas.find((p) => p.snapshotValorAtualizado != null)?.snapshotValorAtualizado;
        if (base != null && input.composicao.descontoValor > base) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "O desconto não pode ser maior que a base dos títulos." });
        }
      }
      const { createAcordo, createParcelas, createAcordoCobrancas, getAcordosAtivosComParcelas, updateAcordo } = await import("./db-acordos");
      
      // Verificar se há acordos ativos e cancelar (se for consolidação)
      // Usa acordoOrigemId como flag confiável de consolidação (não depende do texto das notes)
      const acordosAtivos = await getAcordosAtivosComParcelas(input.devedorId);
      if (acordosAtivos.length > 0 && input.acordoOrigemId) {
        // Cancelar todos os acordos ativos do devedor
        for (const acordo of acordosAtivos) {
          await updateAcordo(acordo.id, { status: 'cancelado' });
          console.log(`[DEBUG] Acordo #${acordo.id} cancelado por consolidação`);
        }
      }
      
      const acordoResult = await createAcordo({
        devedorId: input.devedorId,
        condominioId: input.condominioId,
        acordoOrigemId: input.acordoOrigemId,
        totalAmount: input.totalAmount,
        agreedAmount: input.agreedAmount,
        installments: input.installments,
        firstPaymentDate: input.firstPaymentDate,
        paymentFrequency: input.paymentFrequency,
        notes: input.notes,
        ...(input.composicao ? {
          descontoValor: input.composicao.descontoValor,
          descontoPercentual: input.composicao.descontoPercentual != null && input.composicao.descontoPercentual > 0
            ? input.composicao.descontoPercentual.toFixed(4) : null,
          custasAvulsasValor: input.composicao.custasAvulsasValor,
          outrasDespesasValor: input.composicao.outrasDespesasValor,
          taxaCobrancaValor: input.composicao.taxaCobrancaValor,
        } : {}),
      });
      console.log('[DEBUG] Resultado do createAcordo:', JSON.stringify(acordoResult, null, 2));
      // Drizzle retorna um array com o resultado, acessar o primeiro elemento
      const insertResult = Array.isArray(acordoResult) ? acordoResult[0] : acordoResult;
      const acordoId = Number(insertResult?.insertId || 0);
      console.log('[DEBUG] acordoId extraído:', acordoId);
      
      if (acordoId === 0) {
        throw new Error('Falha ao obter ID do acordo criado');
      }
      
      // Tentar gerar nossos números automáticos via configuração BTG
      let nossoNumeroBase: number | null = null;
      try {
        const { getConfiguracaoBoleto, incrementarSequencialArquivo } = await import("./db-configuracao-boleto");
        const configBoleto = await getConfiguracaoBoleto(input.condominioId);
        if (configBoleto) {
          const seq = await incrementarSequencialArquivo(input.condominioId, input.parcelas.length);
          nossoNumeroBase = seq.nossoNumeroInicio;
        }
      } catch (e) {
        // Configuração BTG não disponível — parcelas ficam sem nossoNumero por enquanto
        console.log('[ACORDO] Configuração BTG não encontrada, parcelas sem nossoNumero');
      }

      // Criar todas as parcelas com nossoNumero (se disponível) e snapshot de breakdown
      const parcelasData = input.parcelas.map((p, idx) => ({
        acordoId,
        installmentNumber: p.installmentNumber,
        amount: p.amount,
        dueDate: p.dueDate,
        status: 'pendente' as const,
        nossoNumero: nossoNumeroBase !== null
          ? String(nossoNumeroBase + idx).padStart(10, '0')
          : undefined,
        nossoNumeroOrigem: nossoNumeroBase !== null ? 'reserva_local' as const : null,
        canalBancario: null,
        statusRemessa: 'nao_enviado' as const,
        // Snapshot de breakdown capturado no momento do acordo
        snapshotPrincipal: p.snapshotPrincipal ?? null,
        snapshotJuros: p.snapshotJuros ?? null,
        snapshotMulta: p.snapshotMulta ?? null,
        snapshotCorrecao: p.snapshotCorrecao ?? null,
        snapshotHonorarios: p.snapshotHonorarios ?? null,
        snapshotValorAtualizado: p.snapshotValorAtualizado ?? null,
        snapshotDescricao: p.snapshotDescricao ?? null,
      }));
      
      console.log('[DEBUG] Criando', parcelasData.length, 'parcelas para acordo', acordoId);
      await createParcelas(parcelasData);
      console.log('[DEBUG] Parcelas criadas com sucesso', nossoNumeroBase ? `(nossoNumero: ${nossoNumeroBase}..${nossoNumeroBase + input.parcelas.length - 1})` : '(sem nossoNumero)');
      
      // Criar relacionamentos entre acordo e cobranças
      await createAcordoCobrancas(acordoId, input.cobrancaIds);
      
      // Atualizar status de todas as cobranças para 'em_acordo'
      const { updateCobranca } = await import("./db-cobrancas");
      for (const cobrancaId of input.cobrancaIds) {
        await updateCobranca(cobrancaId, { status: "em_acordo" });
      }

      // Vincular custas judiciais livres do devedor a este acordo
      // (evita cobrança duplicada em novo acordo enquanto este estiver ativo)
      try {
        const { vincularCustasAoAcordo } = await import("./db-custas");
        await vincularCustasAoAcordo(input.devedorId, acordoId);
      } catch (e) {
        console.warn('[ACORDO] Não foi possível vincular custas ao acordo:', e);
      }
      
      await logAudit(ctx, { action: "create", entity: "acordo", entityId: String(acordoId), condominioId: input.condominioId, afterData: { devedorId: input.devedorId, totalAmount: input.totalAmount, agreedAmount: input.agreedAmount, installments: input.installments, ...(input.composicao ? { composicao: input.composicao } : {}) }, severity: "info" });
      return { success: true, acordoId };
    }),
    getParcelas: requirePermission("acordos", "visualizar").input(z.object({ acordoId: z.number() })).query(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightAcordoFinanceiro(ctx.user, input.acordoId);
      const { getParcelasByAcordo } = await import("./db-acordos");
      return await getParcelasByAcordo(input.acordoId);
    }),
    /**
     * Documento exclusivamente informativo. Não cria cobrança, não altera parcelas
     * e não contém dados bancários de boleto, Pix ou linha digitável.
     */
    gerarPlanoCompletoPDF: requirePermission("acordos", "exportar")
      .input(z.object({ acordoId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const { assertAcordoAcessivel } = await import("./tenant-guard");
        await assertAcordoAcessivel(ctx.user, input.acordoId);

        const { getAcordoById, getParcelasByAcordo } = await import("./db-acordos");
        const { getDevedorById } = await import("./db-devedores");
        const { getCondominioById } = await import("./db-condominios");
        const { gerarPlanoCompletoAcordoPDF, resumirPlanoBoletoAcordo } = await import("./plano-acordo-pdf");
        const { carregarOrigemDividaAcordo } = await import("./origem-divida-acordo");
        const { storagePut } = await import("./storage");

        const acordo = await getAcordoById(input.acordoId);
        if (!acordo) throw new TRPCError({ code: "NOT_FOUND", message: "Acordo não encontrado" });

        const [devedor, condominio, parcelas, origemDivida] = await Promise.all([
          getDevedorById(acordo.devedorId),
          getCondominioById(acordo.condominioId),
          getParcelasByAcordo(acordo.id),
          carregarOrigemDividaAcordo(acordo.id),
        ]);
        if (!devedor || !condominio) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Dados vinculados ao acordo não encontrados" });
        }
        if (parcelas.length === 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "O acordo não possui parcelas para compor o plano" });
        }

        const parcelasPlano = parcelas.map((parcela) => ({
          id: parcela.id,
          installmentNumber: parcela.installmentNumber,
          amount: parcela.amount,
          dueDate: parcela.dueDate,
          status: parcela.status,
          paymentDate: parcela.paymentDate,
        }));
        const resumo = resumirPlanoBoletoAcordo(parcelasPlano);
        const pdf = await gerarPlanoCompletoAcordoPDF({
          acordo: {
            id: acordo.id,
            totalAmount: acordo.totalAmount,
            agreedAmount: acordo.agreedAmount,
            installments: acordo.installments,
            paymentFrequency: acordo.paymentFrequency,
            status: acordo.status,
            valorPago: acordo.valorPago,
            notes: acordo.notes,
            createdAt: acordo.createdAt,
            descontoValor: acordo.descontoValor,
            descontoPercentual: acordo.descontoPercentual,
            custasAvulsasValor: acordo.custasAvulsasValor,
            outrasDespesasValor: acordo.outrasDespesasValor,
            taxaCobrancaValor: acordo.taxaCobrancaValor,
          },
          condominio: { name: condominio.name, cnpj: condominio.cnpj },
          devedor: {
            name: devedor.name,
            unitNumber: devedor.unitNumber,
            bloco: devedor.bloco,
            cpfCnpj: devedor.cpfCnpj,
          },
          parcelas: parcelasPlano,
          origemDivida,
        });

        const timestamp = Date.now();
        const fileName = `demonstrativo-completo-acordo-${acordo.id}-${timestamp}.pdf`;
        const { url } = await storagePut(`planos-acordo/${fileName}`, pdf, "application/pdf");

        await logAudit(ctx, {
          action: "export",
          entity: "acordo",
          entityId: String(acordo.id),
          entityLabel: `Demonstrativo completo do Acordo #${acordo.id}`,
          condominioId: acordo.condominioId,
          metadata: {
            documento: "demonstrativo_completo_informativo",
            quantidadeDividas: origemDivida.quantidade,
            quantidadeParcelas: parcelasPlano.length,
            valorPlano: resumo.totalPlano,
          },
          severity: "info",
        });

        return {
          acordoId: acordo.id,
          url,
          fileName,
          mimeType: "application/pdf" as const,
          quantidadeParcelas: parcelasPlano.length,
          quantidadeDividas: origemDivida.quantidade,
          valorPlano: resumo.totalPlano,
          valorPago: resumo.valorPago,
          saldo: resumo.saldoEmAberto,
        };
      }),
    updateParcela: requirePermission("acordos", "editar").input(z.object({
      id: z.number(),
      paymentDate: z.date().optional(),
      status: z.enum(["pendente", "pago", "atrasado"]).optional(),
    })).mutation(async ({ input, ctx }) => {
      const { hasPermission } = await import("./rbac");
      const { getCurrentAuthorizationUser } = await import("./_core/auth-helper");
      const { assertCondominioAccess } = await import("./tenant-guard");
      const acao = input.status === "pago" ? "aprovar" : "editar";
      if (!await hasPermission(ctx.user.id, ctx.user.role, "acordos", acao)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Sem permissão para aprovar recebimento em acordos." });
      }
      await (await import("./escopo-financeiro")).preflightParcelaFinanceiro(ctx.user, input.id, input.status === "pago");
      const { bloquearContextoRecebimentoAcordo, aplicarRecebimentoAcordo } = await import("./recebimento-acordo");
      const db = await getDb();
      if (!db) throw new Error("Database connection failed");
      await db.transaction(async tx => {
        const contexto = await bloquearContextoRecebimentoAcordo(tx, input.id);
        const { parcela, acordo, devedor, origens } = contexto;
        if (!parcela) throw new Error("Parcela não encontrada");
        const actor = await getCurrentAuthorizationUser(ctx.user);
        if (!actor || !await hasPermission(actor.id, actor.role, "acordos", acao)) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Permissão de acordo revogada." });
        }
        if (!acordo || parcela.acordoId !== acordo.id || !devedor || devedor.id !== acordo.devedorId || devedor.condominioId !== acordo.condominioId ||
          origens.some(({ vinculo, cobranca }) => vinculo.acordoId !== acordo.id || vinculo.cobrancaId !== cobranca.id || cobranca.devedorId !== acordo.devedorId || cobranca.condominioId !== acordo.condominioId)) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Relação financeira inválida." });
        }
        await assertCondominioAccess(actor, acordo.condominioId);
        // Mesmo status=pago não autoriza sobrescrever data histórica nem regredir.
        if (parcela.status === "pago") throw new Error("Parcela já foi paga anteriormente");
        if (input.status === "pago") {
          const resultado = await aplicarRecebimentoAcordo(tx, contexto, {
            valorPagoCentavos: parcela.amount,
            dataPagamento: input.paymentDate ?? new Date(),
            condominioId: acordo.condominioId,
            canal: "manual",
            ator: { userId: actor.id, userRole: actor.role },
          });
          if (!resultado.aplicado || resultado.codigo) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Recebimento de parcela recusado para o contexto atual." });
          }
          return;
        }
        if (input.paymentDate !== undefined) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Data de pagamento exige recebimento manual auditado." });
        }
        if (!["pendente", "atrasado"].includes(parcela.status) || !["ativo", "inadimplente"].includes(acordo.status)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Parcela ou acordo não elegível para atualização." });
        }
        if (input.status === undefined || input.status === parcela.status) return;
        const { parcelasAcordo } = await import("../drizzle/schema");
        const { and, eq } = await import("drizzle-orm");
        const result = await tx.update(parcelasAcordo).set({ status: input.status }).where(and(
          eq(parcelasAcordo.id, parcela.id), eq(parcelasAcordo.acordoId, acordo.id), eq(parcelasAcordo.status, parcela.status),
        ));
        if (result[0]?.affectedRows !== 1) throw new Error("PARCELA_UPDATE_FAILED");
      });
      // Preserva o retorno void do update genérico existente.
    }),
    darBaixaParcela: requirePermission("acordos", "aprovar").input(z.object({
      parcelaId: z.number(),
      dataPagamento: z.date().optional(),
    })).mutation(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightParcelaFinanceiro(ctx.user, input.parcelaId, true);
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) throw new Error("Database connection failed");
      const { bloquearContextoRecebimentoAcordo, aplicarRecebimentoAcordo } = await import("./recebimento-acordo");
      const { getCurrentAuthorizationUser } = await import("./_core/auth-helper");
      const { hasPermission } = await import("./rbac");
      const { assertCondominioAccess } = await import("./tenant-guard");
      return await db.transaction(async tx => {
        const contexto = await bloquearContextoRecebimentoAcordo(tx, input.parcelaId);
        const { parcela, acordo, devedor, origens } = contexto;
        if (!parcela) throw new Error("Parcela não encontrada");
        const actor = await getCurrentAuthorizationUser(ctx.user);
        if (!actor || !await hasPermission(actor.id, actor.role, "acordos", "aprovar")) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Permissão de recebimento revogada." });
        }
        if (!acordo || parcela.acordoId !== acordo.id || !devedor || devedor.id !== acordo.devedorId || devedor.condominioId !== acordo.condominioId ||
          origens.some(({ vinculo, cobranca }) => vinculo.acordoId !== acordo.id || vinculo.cobrancaId !== cobranca.id || cobranca.devedorId !== acordo.devedorId || cobranca.condominioId !== acordo.condominioId)) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Relação financeira inválida." });
        }
        await assertCondominioAccess(actor, acordo.condominioId);
        // Contrato manual: duplicata é recusa, não success idempotente bancário.
        if (parcela.status === "pago") throw new Error("Parcela já foi paga anteriormente");
        const resultado = await aplicarRecebimentoAcordo(tx, contexto, {
          valorPagoCentavos: parcela.amount,
          dataPagamento: input.dataPagamento ?? new Date(),
          condominioId: acordo.condominioId,
          canal: "manual",
          ator: { userId: actor.id, userRole: actor.role },
        });
        if (!resultado.aplicado || resultado.codigo) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Recebimento de parcela recusado para o contexto atual." });
        }
        return {
          success: true,
          valorPagoTotal: resultado.valorPagoTotal,
          statusAcordo: resultado.statusAcordo,
          cobrancasQuitadas: resultado.cobrancasQuitadas,
        };
      });
    }),
    verificarAtrasos: adminProcedure.mutation(async () => {
      const { verificarParcelasAtrasadas } = await import("./verificar-atrasos");
      return await verificarParcelasAtrasadas();
    }),

    // Gerar PDF do boleto para uma parcela de acordo
    gerarBoletoPDFParcela: protectedProcedure
      .input(z.object({ parcelaId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        await (await import("./escopo-financeiro")).preflightParcelaFinanceiro(ctx.user, input.parcelaId);
        const { getDb } = await import("./db");
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });

        const { parcelasAcordo, acordos } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const { getDevedorById } = await import("./db-devedores");
        const { getConfiguracaoBoleto } = await import("./db-configuracao-boleto");
        const { getCondominioById } = await import("./db-condominios");
        const { carregarOrigemDividaAcordo } = await import("./origem-divida-acordo");
        const { gerarBoletoPDF, calcularCodigoBarras, calcularLinhaDigitavel, formatarLinhaDigitavel } = await import("./boleto-pdf");
        const { gerarPixCopiaCola } = await import("./pix-emv");
        const { storagePut } = await import("./storage");

        // Buscar parcela com dados do acordo
        const rows = await db
          .select()
          .from(parcelasAcordo)
          .innerJoin(acordos, eq(parcelasAcordo.acordoId, acordos.id))
          .where(eq(parcelasAcordo.id, input.parcelaId))
          .limit(1);

        if (!rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "Parcela não encontrada" });
        const parcela = rows[0].parcelasAcordo;
        const acordo = rows[0].acordos;
        const { assertAcordoAcessivel } = await import("./tenant-guard");
        await assertAcordoAcessivel(ctx.user, acordo.id);

        if (!parcela.nossoNumero) throw new TRPCError({ code: "BAD_REQUEST", message: "Parcela sem nosso número — envie a remessa CNAB primeiro" });

        const devedor = await getDevedorById(acordo.devedorId);
        if (!devedor) throw new TRPCError({ code: "NOT_FOUND", message: "Devedor não encontrado" });

        const config = await getConfiguracaoBoleto(acordo.condominioId);
        if (!config) throw new TRPCError({ code: "NOT_FOUND", message: "Configuração de boleto não encontrada" });

        const condominio = await getCondominioById(acordo.condominioId);
        if (!condominio) throw new TRPCError({ code: "NOT_FOUND", message: "Condomínio não encontrado" });

        const planoParcelas = await db.select().from(parcelasAcordo)
          .where(eq(parcelasAcordo.acordoId, acordo.id));
        const { montarContextoBoletoAcordo } = await import("./boleto-acordo");

        const dataVencimento = parcela.dueDate ? new Date(parcela.dueDate) : new Date();
        const dataEmissao = new Date();

        const instrucoes: string[] = [];
        if (config.instrucoesCaixa) {
          const taxa = parseFloat(config.taxaJurosDia || "0") * 30;
          const multa = parseFloat(config.taxaMulta || "0");
          instrucoes.push(
            config.instrucoesCaixa
              .replace(/#MULTA#/g, `${multa.toFixed(2)}%`)
              .replace(/#JUROS#/g, `${taxa.toFixed(4)}% ao dia`)
          );
        }
        instrucoes.push("Não receber após 30 dias do vencimento.");

        const nomeSacado = devedor.name ||
          `${devedor.bloco ? `Bloco ${devedor.bloco} — ` : ""}Unidade ${devedor.unitNumber}`;

        // Pix copia e cola: prioridade para o Bolepix retornado pelo banco (campo pixCopiaCola)
        // Fallback: gerar a partir da chave estática configurada (se habilitarPix e chavePix preenchidos)
        let pixCopiaCola: string | undefined = parcela.pixCopiaCola || undefined;
        if (!pixCopiaCola && config.habilitarPix && config.chavePix) {
          pixCopiaCola = gerarPixCopiaCola({
            chavePix: config.chavePix,
            nomeBeneficiario: config.nomeBeneficiario || condominio.name,
            cidade: condominio.city || "SAO PAULO",
            valor: parcela.amount, // já em centavos no banco (int)
            txid: parcela.nossoNumero || undefined,
            descricao: `Parcela ${parcela.nossoNumero}`,
          }) || undefined;
        }

        const origemDivida = await carregarOrigemDividaAcordo(acordo.id);
        const contextoAcordo = montarContextoBoletoAcordo({
          acordoId: acordo.id,
          valorOrigem: origemDivida.totalFechamento ?? origemDivida.principal ?? 0,
          totalNegociado: acordo.agreedAmount,
          composicao: acordo,
          parcelaAtualId: parcela.id,
          parcelas: planoParcelas.map((item) => ({
            id: item.id,
            installmentNumber: item.installmentNumber,
            amount: item.amount,
            dueDate: new Date(item.dueDate),
            status: item.status,
          })),
        });

        const dados = {
          nomeBeneficiario: config.nomeBeneficiario || condominio.name,
          cnpjBeneficiario: config.cnpjBeneficiario || condominio.cnpj || "",
          enderecoBeneficiario: config.enderecoBeneficiario || condominio.address || "",
          banco: config.banco,
          nomeBanco: config.nomeBanco,
          agencia: config.agencia,
          digitoAgencia: config.digitoAgencia,
          conta: config.conta,
          digitoConta: config.digitoConta,
          carteira: config.carteira,
          convenio: config.convenio,
          nossoNumero: parcela.nossoNumero,
          dataVencimento,
          dataEmissao,
          valor: parcela.amount, // já em centavos no banco (int)
          especieDocumento: config.especieDocumento,
          aceite: config.aceite,
          nomeSacado,
          cpfCnpjSacado: devedor.cpfCnpj || "",
          enderecoSacado: condominio.address || "",
          cidadeSacado: condominio.city || "",
          ufSacado: condominio.state || "",
          cepSacado: condominio.zipCode || "",
          localPagamento: config.localPagamento,
          instrucoes,
          seuNumero: parcela.nossoNumero,
          pixCopiaCola,
          credorTitulo: condominio.name,
          origemDivida,
          contextoAcordo,
        };

        const { validarReapresentacaoBoletoCnab } = await import("./btg-canais-cnab");
        await validarReapresentacaoBoletoCnab(ctx, [parcela.id], acordo.condominioId);
        const pdfBuffer = await gerarBoletoPDF(dados);

        const fileKey = `boletos/${acordo.condominioId}/${parcela.nossoNumero}-${Date.now()}.pdf`;
        const { url } = await storagePut(fileKey, pdfBuffer, "application/pdf");

        const codigoBarras = calcularCodigoBarras(dados);
        const linhaDigitavel = formatarLinhaDigitavel(calcularLinhaDigitavel(codigoBarras));

        return {
          url,
          linhaDigitavel,
          codigoBarras,
          pixCopiaCola,
          nossoNumero: parcela.nossoNumero,
          valor: parcela.amount, // já em centavos no banco (int)
          vencimento: dataVencimento.toISOString(),
        };
      }),
    // Gerar boletos em lote para todas as parcelas de um acordo
    gerarBoletosLoteAcordo: requirePermission("acordos", "criar").input(z.object({
      acordoId: z.number(),
    })).mutation(async ({ input, ctx }) => {
      const { assertAcordoAcessivel } = await import("./tenant-guard");
      await assertAcordoAcessivel(ctx.user, input.acordoId);
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });

      const { parcelasAcordo, acordos } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");
      const { getDevedorById } = await import("./db-devedores");
      const { getConfiguracaoBoleto } = await import("./db-configuracao-boleto");
      const { getCondominioById } = await import("./db-condominios");
      const { carregarOrigemDividaAcordo } = await import("./origem-divida-acordo");
      const { gerarBoletoPDF, calcularCodigoBarras, calcularLinhaDigitavel, formatarLinhaDigitavel } = await import("./boleto-pdf");
      const { gerarPixCopiaCola } = await import("./pix-emv");
      const { storagePut } = await import("./storage");
      const { montarContextoBoletoAcordo } = await import("./boleto-acordo");

      // Buscar acordo
      const acordoRows = await db.select().from(acordos).where(eq(acordos.id, input.acordoId)).limit(1);
      if (!acordoRows.length) throw new TRPCError({ code: "NOT_FOUND", message: "Acordo não encontrado" });
      const acordo = acordoRows[0];

      // Buscar todas as parcelas pendentes com nossoNumero
      const parcelas = await db.select().from(parcelasAcordo)
        .where(eq(parcelasAcordo.acordoId, input.acordoId));

      const parcelasComNossoNumero = parcelas.filter(p => !!p.nossoNumero && p.status !== "pago");
      const parcelasSemNossoNumero = parcelas.filter(p => !p.nossoNumero && p.status !== "pago");

      if (parcelasComNossoNumero.length === 0) {
        return {
          success: false,
          boletos: [],
          semNossoNumero: parcelasSemNossoNumero.length,
          mensagem: "Nenhuma parcela possui Nosso Número. Envie a remessa CNAB primeiro para gerar os boletos.",
        };
      }

      const devedor = await getDevedorById(acordo.devedorId);
      if (!devedor) throw new TRPCError({ code: "NOT_FOUND", message: "Devedor não encontrado" });

      const config = await getConfiguracaoBoleto(acordo.condominioId);
      if (!config) throw new TRPCError({ code: "NOT_FOUND", message: "Configuração de boleto não encontrada" });

      const condominio = await getCondominioById(acordo.condominioId);
      if (!condominio) throw new TRPCError({ code: "NOT_FOUND", message: "Condomínio não encontrado" });

      const nomeSacado = devedor.name ||
        `${devedor.bloco ? `Bloco ${devedor.bloco} — ` : ""}Unidade ${devedor.unitNumber}`;

      // Mesma fonte documental da exportação e do boleto individual, sem recálculo.
      const origemDivida = await carregarOrigemDividaAcordo(acordo.id);
      const valorOrigemLote = origemDivida.totalFechamento ?? origemDivida.principal ?? 0;

      const boletos: Array<{ parcelaId: number; numeroParcela: number; url: string; linhaDigitavel: string; valor: number; vencimento: string }> = [];

      const { validarReapresentacaoBoletoCnab } = await import("./btg-canais-cnab");
      await validarReapresentacaoBoletoCnab(ctx, parcelasComNossoNumero.map(p => p.id), acordo.condominioId);
      for (const parcela of parcelasComNossoNumero) {
        const dataVencimento = parcela.dueDate ? new Date(parcela.dueDate) : new Date();
        const dataEmissao = new Date();

        const instrucoes: string[] = [];
        if (config.instrucoesCaixa) {
          const taxa = parseFloat(config.taxaJurosDia || "0") * 30;
          const multa = parseFloat(config.taxaMulta || "0");
          instrucoes.push(
            config.instrucoesCaixa
              .replace(/#MULTA#/g, `${multa.toFixed(2)}%`)
              .replace(/#JUROS#/g, `${taxa.toFixed(4)}% ao dia`)
          );
        }
        instrucoes.push("Não receber após 30 dias do vencimento.");

        let pixCopiaCola: string | undefined = parcela.pixCopiaCola || undefined;
        if (!pixCopiaCola && config.habilitarPix && config.chavePix) {
          pixCopiaCola = gerarPixCopiaCola({
            chavePix: config.chavePix,
            nomeBeneficiario: config.nomeBeneficiario || condominio.name,
            cidade: condominio.city || "SAO PAULO",
            valor: parcela.amount,
            txid: parcela.nossoNumero || undefined,
            descricao: `Parcela ${parcela.nossoNumero}`,
          }) || undefined;
        }

        const contextoAcordo = montarContextoBoletoAcordo({
          acordoId: acordo.id,
          valorOrigem: valorOrigemLote,
          totalNegociado: acordo.agreedAmount,
          composicao: acordo,
          parcelaAtualId: parcela.id,
          parcelas: parcelas.map((item) => ({
            id: item.id,
            installmentNumber: item.installmentNumber,
            amount: item.amount,
            dueDate: new Date(item.dueDate),
            status: item.status,
          })),
        });

        const dados = {
          nomeBeneficiario: config.nomeBeneficiario || condominio.name,
          cnpjBeneficiario: config.cnpjBeneficiario || condominio.cnpj || "",
          enderecoBeneficiario: config.enderecoBeneficiario || condominio.address || "",
          banco: config.banco,
          nomeBanco: config.nomeBanco,
          agencia: config.agencia,
          digitoAgencia: config.digitoAgencia,
          conta: config.conta,
          digitoConta: config.digitoConta,
          carteira: config.carteira,
          convenio: config.convenio,
          nossoNumero: parcela.nossoNumero!,
          dataVencimento,
          dataEmissao,
          valor: parcela.amount,
          especieDocumento: config.especieDocumento,
          aceite: config.aceite,
          nomeSacado,
          cpfCnpjSacado: devedor.cpfCnpj || "",
          enderecoSacado: condominio.address || "",
          cidadeSacado: condominio.city || "",
          ufSacado: condominio.state || "",
          cepSacado: condominio.zipCode || "",
          localPagamento: config.localPagamento,
          instrucoes,
          seuNumero: parcela.nossoNumero!,
          pixCopiaCola,
          credorTitulo: condominio.name,
          origemDivida,
          contextoAcordo,
        };

        const pdfBuffer = await gerarBoletoPDF(dados);
        const fileKey = `boletos/${acordo.condominioId}/${parcela.nossoNumero}-lote-${Date.now()}.pdf`;
        const { url } = await storagePut(fileKey, pdfBuffer, "application/pdf");
        const codigoBarras = calcularCodigoBarras(dados);
        const linhaDigitavel = formatarLinhaDigitavel(calcularLinhaDigitavel(codigoBarras));

        boletos.push({
          parcelaId: parcela.id,
          numeroParcela: parcela.installmentNumber,
          url,
          linhaDigitavel,
          valor: parcela.amount,
          vencimento: dataVencimento.toISOString(),
        });
      }

      return {
        success: true,
        boletos,
        semNossoNumero: parcelasSemNossoNumero.length,
        mensagem: `${boletos.length} boleto(s) gerado(s) com sucesso.${
          parcelasSemNossoNumero.length > 0
            ? ` ${parcelasSemNossoNumero.length} parcela(s) sem Nosso Número foram ignoradas.`
            : ""
        }`,
      };
    }),

    quebrarAcordo: requirePermission("acordos", "aprovar").input(z.object({
      acordoId: z.number(),
      motivo: z.string().optional(),
    })).mutation(async ({ input, ctx }) => {
      await (await import("./escopo-financeiro")).preflightAcordoFinanceiro(ctx.user, input.acordoId, true);
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });

      const { acordos, acordoCobrancas, parcelasAcordo, cobrancas } = await import("../drizzle/schema");
      const { eq, and, inArray } = await import("drizzle-orm");

      // 1. Buscar o acordo
      const acordoRows = await db.select().from(acordos).where(eq(acordos.id, input.acordoId)).limit(1);
      if (!acordoRows.length) throw new TRPCError({ code: "NOT_FOUND", message: "Acordo não encontrado" });
      const acordo = acordoRows[0];

      if (acordo.status === "pago") throw new TRPCError({ code: "BAD_REQUEST", message: "Não é possível quebrar um acordo já quitado" });

      // 2. Buscar parcelas do acordo
      const parcelas = await db.select().from(parcelasAcordo).where(eq(parcelasAcordo.acordoId, input.acordoId));
      const parcelasPagas = parcelas.filter(p => p.status === "pago");
      const parcelasPendentes = parcelas.filter(p => p.status !== "pago");

      // 3. Calcular valor total já pago nas parcelas
      const valorJaPago = parcelasPagas.reduce((acc, p) => acc + p.amount, 0);

      // 4. Buscar cobranças originais vinculadas ao acordo
      const vinculadas = await db.select().from(acordoCobrancas).where(eq(acordoCobrancas.acordoId, input.acordoId));
      const cobrancaIds = vinculadas.map(v => v.cobrancaId);

      if (cobrancaIds.length > 0) {
        const cobsOriginais = await db.select().from(cobrancas).where(inArray(cobrancas.id, cobrancaIds));
        const totalOriginal = cobsOriginais.reduce((acc, c) => acc + c.amount, 0);

        if (parcelasPagas.length === 0) {
          // CASO 1: Nenhuma parcela paga → dívidas voltam para em_cobranca
          for (const cid of cobrancaIds) {
            await db.update(cobrancas)
              .set({ status: "em_cobranca" })
              .where(eq(cobrancas.id, cid));
          }
        } else {
          // CASO 2: Parcialmente pago → dívidas voltam com abatimento do valor já pago
          // Distribuir o abatimento proporcionalmente entre as cobranças originais
          const fatorAbatimento = valorJaPago / totalOriginal;
          for (const cob of cobsOriginais) {
            const abatimento = Math.round(cob.amount * fatorAbatimento);
            const novoValor = Math.max(0, cob.amount - abatimento);
            await db.update(cobrancas)
              .set({
                status: "em_cobranca",
                amount: novoValor,
                description: `${cob.description || ''} [Acordo #${input.acordoId} quebrado — abatimento R$ ${(abatimento / 100).toFixed(2)}]`.trim(),
              })
              .where(eq(cobrancas.id, cob.id));
          }
        }
      }

      // 5. Cancelar parcelas pendentes
      if (parcelasPendentes.length > 0) {
        const pendentesIds = parcelasPendentes.map(p => p.id);
        await db.update(parcelasAcordo)
          .set({ status: "cancelado" })
          .where(inArray(parcelasAcordo.id, pendentesIds));
      }

      // 6. Atualizar status do acordo
      const novoStatus = parcelasPagas.length === 0 ? "cancelado" : "inadimplente";
      await db.update(acordos)
        .set({
          status: novoStatus,
          motivoQuebra: input.motivo || (parcelasPagas.length === 0 ? "Nenhuma parcela paga" : "Parcialmente pago"),
          dataQuebra: new Date(),
          valorPagoAcordo: valorJaPago,
        })
        .where(eq(acordos.id, input.acordoId));

      // 7. Liberar custas judiciais vinculadas a este acordo
      // (ficam disponíveis para inclusão em novo acordo)
      try {
        const { liberarCustasDoAcordo } = await import("./db-custas");
        await liberarCustasDoAcordo(input.acordoId);
      } catch (e) {
        console.warn('[QUEBRA ACORDO] Não foi possível liberar custas do acordo:', e);
      }

      return {
        success: true,
        caso: parcelasPagas.length === 0 ? 1 : 2,
        novoStatus,
        parcelasPagas: parcelasPagas.length,
        parcelasCanceladas: parcelasPendentes.length,
        valorJaPago,
        cobrancasReativadas: cobrancaIds.length,
        mensagem: parcelasPagas.length === 0
          ? `Acordo cancelado. ${cobrancaIds.length} cobrança(s) original(is) reativada(s) em cobrança.`
          : `Acordo marcado como inadimplente. ${cobrancaIds.length} cobrança(s) original(is) reativada(s) com abatimento de R$ ${(valorJaPago / 100).toFixed(2)} já pago.`,
      };
    }),

    getVencimentosProximos: condominioAccessProcedure.input(z.object({
      condominioId: z.number().optional(),
      dias: z.number().default(7), // próximos 7, 15 ou 30 dias
    })).query(async ({ input, ctx }) => {
      const filtroCarteira = await (await import("./escopo-explicito")).prepararFiltroCarteira(ctx.user, input.condominioId);
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) return [];
      
      const { parcelasAcordo, acordos, devedores } = await import("../drizzle/schema");
      const { eq, and, gte, lte, sql, inArray } = await import("drizzle-orm");
      
      // Calcular data limite (hoje + X dias)
      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);
      const dataLimite = new Date(hoje);
      dataLimite.setDate(dataLimite.getDate() + input.dias);
      
      // Filtrar por condomínio baseado no papel do usuário
      const condominioId = ctx.user.role === "admin" 
        ? input.condominioId 
        : ctx.user.condominioId;
      
      const conditions = [
        eq(parcelasAcordo.status, "pendente"),
        gte(parcelasAcordo.dueDate, hoje),
        lte(parcelasAcordo.dueDate, dataLimite),
      ];
      
      if (filtroCarteira) {
        conditions.push(inArray(acordos.condominioId, filtroCarteira.condominioIds));
      } else if (condominioId) {
        conditions.push(eq(acordos.condominioId, condominioId));
      }
      
      const parcelas = await db.select({
        parcelaId: parcelasAcordo.id,
        acordoId: acordos.id,
        devedorId: devedores.id,
        devedorNome: devedores.name,
        devedorUnidade: devedores.unitNumber,
        devedorBloco: devedores.bloco,
        parcelaNumero: parcelasAcordo.installmentNumber,
        parcelaValor: parcelasAcordo.amount,
        dataVencimento: parcelasAcordo.dueDate,
        condominioId: acordos.condominioId,
      })
      .from(parcelasAcordo)
      .innerJoin(acordos, eq(parcelasAcordo.acordoId, acordos.id))
      .innerJoin(devedores, eq(acordos.devedorId, devedores.id))
      .where(and(...conditions))
      .orderBy(parcelasAcordo.dueDate);
      
      return parcelas;
    }),
    getParcelasVencidas: condominioAccessProcedure.input(z.object({
      condominioId: z.number().optional(),
    })).query(async ({ input, ctx }) => {
      const filtroCarteira = await (await import("./escopo-explicito")).prepararFiltroCarteira(ctx.user, input.condominioId);
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) return [];
      
      const { parcelasAcordo, acordos, devedores } = await import("../drizzle/schema");
      const { eq, and, lt, inArray } = await import("drizzle-orm");
      
      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);
      
      const condominioId = ctx.user.role === "admin" 
        ? input.condominioId 
        : ctx.user.condominioId;
      
      const conditions = [
        eq(parcelasAcordo.status, "pendente"),
        lt(parcelasAcordo.dueDate, hoje),
      ];
      
      if (filtroCarteira) {
        conditions.push(inArray(acordos.condominioId, filtroCarteira.condominioIds));
      } else if (condominioId) {
        conditions.push(eq(acordos.condominioId, condominioId));
      }
      
      const parcelas = await db.select({
        parcelaId: parcelasAcordo.id,
        acordoId: acordos.id,
        devedorId: devedores.id,
        devedorNome: devedores.name,
        devedorUnidade: devedores.unitNumber,
        devedorBloco: devedores.bloco,
        parcelaNumero: parcelasAcordo.installmentNumber,
        parcelaValor: parcelasAcordo.amount,
        dataVencimento: parcelasAcordo.dueDate,
        condominioId: acordos.condominioId,
      })
      .from(parcelasAcordo)
      .innerJoin(acordos, eq(parcelasAcordo.acordoId, acordos.id))
      .innerJoin(devedores, eq(acordos.devedorId, devedores.id))
      .where(and(...conditions))
      .orderBy(parcelasAcordo.dueDate);
      
      return parcelas;
    }),

    // Gerar relatório PDF do acordo para envio à administradora
    gerarRelatorioAdministradora: protectedProcedure
      .input(z.object({ acordoId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        await (await import("./escopo-financeiro")).preflightAcordoFinanceiro(ctx.user, input.acordoId);
        const { getDb } = await import("./db");
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });

        const { acordos, parcelasAcordo, devedores, condominios } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const { storagePut } = await import("./storage");

        // Buscar acordo com devedor e condomínio
        const acordoRows = await db
          .select({
            acordo: acordos,
            devedor: devedores,
            condominio: condominios,
          })
          .from(acordos)
          .innerJoin(devedores, eq(acordos.devedorId, devedores.id))
          .innerJoin(condominios, eq(acordos.condominioId, condominios.id))
          .where(eq(acordos.id, input.acordoId))
          .limit(1);

        if (!acordoRows.length) throw new TRPCError({ code: "NOT_FOUND", message: "Acordo não encontrado" });
        const { acordo, devedor, condominio } = acordoRows[0];

        // Verificar se o emissor é administradora ou outro (não emissão própria)
        const issuer = condominio.billingIssuer ?? "administradora";
        if (issuer === "emissao_propria") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Este condomínio usa emissão própria — gere o boleto diretamente." });
        }

        const nomeEmissor = issuer === "outro" && condominio.customBillingIssuer
          ? condominio.customBillingIssuer
          : "Administradora";

        // Buscar parcelas do acordo
        const parcelas = await db
          .select()
          .from(parcelasAcordo)
          .where(eq(parcelasAcordo.acordoId, input.acordoId))
          .orderBy(parcelasAcordo.installmentNumber);

        // Gerar PDF simples com dados do acordo
        const PDFDocument = (await import("pdfkit")).default;
        const chunks: Buffer[] = [];
        const doc = new PDFDocument({ margin: 50, size: "A4" });
        doc.on("data", (chunk: Buffer) => chunks.push(chunk));

        await new Promise<void>((resolve, reject) => {
          doc.on("end", resolve);
          doc.on("error", reject);

          const fmt = (v: number) =>
            new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v / 100);
          const fmtDate = (d: Date | null | undefined) =>
            d ? new Date(d).toLocaleDateString("pt-BR") : "—";

          // Cabeçalho
          doc.fontSize(18).font("Helvetica-Bold").text("Relatório de Acordo de Cobrança", { align: "center" });
          doc.fontSize(11).font("Helvetica").text(`Emissor: ${nomeEmissor}`, { align: "center" });
          doc.moveDown(0.5);
          doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
          doc.moveDown(0.5);

          // Dados do condomínio
          doc.fontSize(12).font("Helvetica-Bold").text("Condomínio");
          doc.fontSize(10).font("Helvetica")
            .text(`Nome: ${condominio.name}`)
            .text(`CNPJ: ${condominio.cnpj || "—"}`)
            .text(`Endereço: ${condominio.address || "—"}`);
          doc.moveDown(0.5);

          // Dados do devedor
          doc.fontSize(12).font("Helvetica-Bold").text("Devedor / Unidade");
          doc.fontSize(10).font("Helvetica")
            .text(`Nome: ${devedor.name || `Unidade ${devedor.unitNumber}`}`)
            .text(`CPF/CNPJ: ${devedor.cpfCnpj || "—"}`)
            .text(`Unidade: ${devedor.bloco ? `Bloco ${devedor.bloco} — ` : ""}${devedor.unitNumber}`)
            .text(`E-mail: ${devedor.email || "—"}`)
            .text(`Telefone: ${devedor.phone || "—"}`);
          doc.moveDown(0.5);

          // Dados do acordo
          doc.fontSize(12).font("Helvetica-Bold").text("Dados do Acordo");
          doc.fontSize(10).font("Helvetica")
            .text(`Acordo Nº: ${acordo.id}`)
            .text(`Data de criação: ${fmtDate(acordo.createdAt)}`)
            .text(`Valor total original: ${fmt(Number(acordo.totalAmount))}`)
            .text(`Valor acordado: ${fmt(Number(acordo.agreedAmount))}`)
            .text(`Número de parcelas: ${acordo.installments}`)
            .text(`Frequência: ${acordo.paymentFrequency}`)
            .text(`Status: ${acordo.status}`);
          if (acordo.notes) doc.text(`Observações: ${acordo.notes}`);
          doc.moveDown(0.5);

          // Tabela de parcelas
          doc.fontSize(12).font("Helvetica-Bold").text("Parcelas");
          doc.moveDown(0.3);

          // Cabeçalho da tabela
          const colX = [50, 120, 230, 340, 450];
          doc.fontSize(9).font("Helvetica-Bold");
          doc.text("Parc.", colX[0], doc.y, { continued: false });
          const headerY = doc.y - 12;
          doc.text("Parc.", colX[0], headerY);
          doc.text("Vencimento", colX[1], headerY);
          doc.text("Valor", colX[2], headerY);
          doc.text("Status", colX[3], headerY);
          doc.text("Pago em", colX[4], headerY);
          doc.moveDown(0.3);
          doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
          doc.moveDown(0.2);

          doc.fontSize(9).font("Helvetica");
          for (const p of parcelas) {
            const rowY = doc.y;
            doc.text(String(p.installmentNumber), colX[0], rowY);
            doc.text(fmtDate(p.dueDate), colX[1], rowY);
            doc.text(fmt(Number(p.amount)), colX[2], rowY);
            doc.text(p.status, colX[3], rowY);
            doc.text(p.paymentDate ? fmtDate(p.paymentDate) : "—", colX[4], rowY);
            doc.moveDown(0.6);
          }

          doc.moveDown(0.5);
          doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke();
          doc.moveDown(0.5);

          // Rodapé
          doc.fontSize(9).font("Helvetica").fillColor("gray")
            .text(`Gerado em: ${new Date().toLocaleString("pt-BR")} — Sistema de Gestão de Cobranças`, { align: "center" });

          doc.end();
        });

        const pdfBuffer = Buffer.concat(chunks);
        const fileKey = `relatorios-acordo/acordo-${input.acordoId}-${Date.now()}.pdf`;
        const { url } = await storagePut(fileKey, pdfBuffer, "application/pdf");

        return { url, nomeEmissor };
      }),
  }),

  // Usuários (apenas admin)
  users: router({
    list: adminProcedure.input(z.object({ includeDeleted: z.boolean().default(false) }).optional()).query(async ({ input }) => {
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) return [];
      const { users } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");
      return await db.select({ id: users.id, name: users.name, email: users.email, role: users.role, escopoCondominios: users.escopoCondominios, condominioId: users.condominioId, isPrimaryAdmin: users.isPrimaryAdmin, isActive: users.isActive, isDeleted: users.isDeleted, profileId: users.profileId, createdAt: users.createdAt, updatedAt: users.updatedAt, lastSignedIn: users.lastSignedIn }).from(users).where(input?.includeDeleted ? undefined : eq(users.isDeleted, 0));
    }),
    getById: adminProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) return null;
      const { users } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");
      const result = await db.select({ id: users.id, name: users.name, email: users.email, role: users.role, escopoCondominios: users.escopoCondominios, condominioId: users.condominioId, isPrimaryAdmin: users.isPrimaryAdmin, isActive: users.isActive, isDeleted: users.isDeleted, profileId: users.profileId, createdAt: users.createdAt, updatedAt: users.updatedAt, lastSignedIn: users.lastSignedIn }).from(users).where(eq(users.id, input.id)).limit(1);
      return result[0] || null;
    }),
    getVinculosCondominios: adminProcedure.input(z.object({ userId: z.number().int().positive() })).query(async ({ input }) => {
      const { listarVinculosDeCondominio } = await import("./tenant-guard");
      return listarVinculosDeCondominio(input.userId);
    }),
    // Listar usuários de um condomínio específico
    listByCondominio: adminProcedure
      .input(z.object({ condominioId: z.number(), includeDeleted: z.boolean().default(false) }))
      .query(async ({ input }) => {
        const { getDb } = await import("./db");
        const db = await getDb();
        if (!db) return [];
        const { listarUsuariosPorCondominio } = await import("./user-escopo-management");
        return listarUsuariosPorCondominio(db, input.condominioId, input.includeDeleted);
      }),

    // Definir administrador principal do condomínio
    definirAdminPrincipal: adminProcedure
      .input(z.object({ userId: z.number(), condominioId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
        const { definirAdminPrincipalComEscopo } = await import("./user-escopo-management");
        return definirAdminPrincipalComEscopo(db, ctx.user.id, input.userId, input.condominioId);
      }),

    create: adminProcedure.input(z.object({
      name: z.string().trim().min(2).max(255),
      email: z.string().trim().email().max(320),
      password: z.string().min(10).max(128),
      role: z.enum(["admin", "sindico", "cobrador", "colaborador", "advogado"]),
      escopoCondominios: z.enum(["selecionados", "todos"]).optional(),
      condominioId: z.number().int().positive().nullable().optional(),
      condominioIds: z.array(z.number().int().positive()).optional(),
      isActive: z.number().int().min(0).max(1).optional(),
      // Perfil de permissões (tabela profiles) — atribuído junto com o cadastro
      profileId: z.number().int().positive().nullable().optional(),
    })).mutation(async ({ input, ctx }) => {
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const { criarUsuarioComEscopo } = await import("./user-escopo-management");
      const { profileId, ...dados } = input;
      const result = await criarUsuarioComEscopo(db, ctx.user.id, dados);
      const novoId = Number((result as any)?.[0]?.insertId);
      if (profileId != null && Number.isInteger(novoId) && novoId > 0) {
        await atribuirPerfilUsuario(novoId, profileId, ctx.user.id);
      }
      return result;
    }),
    update: adminProcedure.input(z.object({
      id: z.number(),
      name: z.string().trim().min(2).max(255).optional(),
      email: z.string().trim().email().max(320).optional(),
      password: z.string().min(10).max(128).optional(),
      role: z.enum(["admin", "sindico", "cobrador", "colaborador", "advogado"]).optional(),
      escopoCondominios: z.enum(["selecionados", "todos"]).optional(),
      condominioId: z.number().int().positive().nullable().optional(),
      condominioIds: z.array(z.number().int().positive()).optional(),
      isActive: z.number().int().min(0).max(1).optional(),
      // Enviado somente quando o perfil de permissões muda (null = remover perfil)
      profileId: z.number().int().positive().nullable().optional(),
    })).mutation(async ({ input, ctx }) => {
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const { atualizarUsuarioComEscopo } = await import("./user-escopo-management");
      const { profileId, ...dados } = input;
      const result = await atualizarUsuarioComEscopo(db, ctx.user.id, dados);
      if (profileId !== undefined) await atribuirPerfilUsuario(input.id, profileId, ctx.user.id);
      return result;
    }),
    delete: adminProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input, ctx }) => {
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const { excluirUsuarioComEscopo } = await import("./user-escopo-management");
      return excluirUsuarioComEscopo(db, ctx.user.id, input.id);
    }),
    restore: adminProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input, ctx }) => {
      const { getDb } = await import("./db");
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const { restaurarUsuarioComEscopo } = await import("./user-escopo-management");
      return restaurarUsuarioComEscopo(db, ctx.user.id, input.id);
    }),
  }),

  // Relatórios (apenas admin)
  relatorios: router({
    produtividade: adminProcedure.input(z.object({
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
      condominioId: z.number().optional(),
    })).query(async ({ input }) => {
      const { getProdutividadeColaboradores } = await import("./db-relatorios");
      const dataInicio = input.dataInicio ? new Date(input.dataInicio) : undefined;
      const dataFim = input.dataFim ? new Date(input.dataFim) : undefined;
      return await getProdutividadeColaboradores(dataInicio, dataFim, input.condominioId);
    }),
    distribuicao: adminProcedure.input(z.object({
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
    })).query(async ({ input }) => {
      const { getDistribuicaoPorCondominio } = await import("./db-relatorios");
      const dataInicio = input.dataInicio ? new Date(input.dataInicio) : undefined;
      const dataFim = input.dataFim ? new Date(input.dataFim) : undefined;
      return await getDistribuicaoPorCondominio(dataInicio, dataFim);
    }),
    cobranca: protectedProcedure.input(z.object({
      condominioId: z.number().int().positive().optional(),
      devedorId: z.number().int().positive().optional(),
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
      resultadoContato: z.array(z.enum(["sem_resposta", "promessa_pagamento", "deseja_acordo", "recusa", "outro"])).optional(),
      tipoContato: z.array(z.enum(["telefone", "email", "pessoal", "whatsapp", "sistema"])).optional(),
      responsavelId: z.number().int().positive().optional(),
    })).query(async ({ input, ctx }) => {
      const { getRelatorioCobranca, prepararFiltroRelatorio } = await import("./db-relatorios-extra");
      const carteira = await prepararFiltroRelatorio(ctx.user, input);
      return carteira ? getRelatorioCobranca(input, carteira) : getRelatorioCobranca(input);
    }),
    inadimplencia: protectedProcedure.input(z.object({
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
      condominioId: z.number().int().positive().optional(),
      devedorId: z.number().int().positive().optional(),
      atualizadoAte: z.string().optional(), // data base para cálculo de encargos
      tiposCobranca: z.array(z.string()).optional(), // filtro por tipo
      categoria: z.enum(["todos", "padrao", "ajuizada"]).optional(),
      honorariosPerc: z.number().min(0).max(100).optional(), // % adicional de honorários
      custasJudiciais: z.number().min(0).optional(), // R$ em centavos
      outrasDespesas: z.number().min(0).optional(), // R$ em centavos
    })).query(async ({ input, ctx }) => {
      const { getRelatorioInadimplenciaCompleto, prepararFiltroRelatorio } = await import("./db-relatorios-extra");
      const carteira = await prepararFiltroRelatorio(ctx.user, input);
      return carteira ? getRelatorioInadimplenciaCompleto(input, carteira) : getRelatorioInadimplenciaCompleto(input);
    }),
    acordosPeriodo: protectedProcedure.input(z.object({
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
      condominioId: z.number().int().positive().optional(),
    })).query(async ({ input, ctx }) => {
      const { getRelatorioAcordos, prepararFiltroRelatorio } = await import("./db-relatorios-extra");
      const carteira = await prepararFiltroRelatorio(ctx.user, input);
      return carteira ? getRelatorioAcordos(input, undefined, carteira) : getRelatorioAcordos(input);
    }),
    extrato: protectedProcedure.input(z.object({
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
      condominioId: z.number().int().positive().optional(),
      devedorId: z.number().int().positive().optional(),
    })).query(async ({ input, ctx }) => {
      const { getRelatorioExtrato, prepararFiltroRelatorio } = await import("./db-relatorios-extra");
      const carteira = await prepararFiltroRelatorio(ctx.user, input);
      return carteira ? getRelatorioExtrato(input, undefined, carteira) : getRelatorioExtrato(input);
    }),
    recuperacao: protectedProcedure.input(z.object({
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
      condominioId: z.number().int().positive().optional(),
    })).query(async ({ input, ctx }) => {
      const { getRelatorioRecuperacao, prepararFiltroRelatorio } = await import("./db-relatorios-extra");
      const carteira = await prepararFiltroRelatorio(ctx.user, input);
      return carteira ? getRelatorioRecuperacao(input, undefined, carteira) : getRelatorioRecuperacao(input);
    }),
    acordosDetalhado: protectedProcedure.input(z.object({
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
      condominioId: z.number().int().positive().optional(),
    })).query(async ({ input, ctx }) => {
      const { getRelatorioAcordosDetalhado, prepararFiltroRelatorio } = await import("./db-relatorios-extra");
      const carteira = await prepararFiltroRelatorio(ctx.user, input);
      return carteira ? getRelatorioAcordosDetalhado(input, carteira) : getRelatorioAcordosDetalhado(input);
    }),

    gerarPDFAcordos: protectedProcedure.input(z.object({
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
      condominioId: z.number().int().positive().optional(),
    })).mutation(async ({ input, ctx }) => {
      const { getRelatorioAcordosDetalhado, prepararFiltroRelatorio } = await import("./db-relatorios-extra");
      const carteira = await prepararFiltroRelatorio(ctx.user, input);
      const { gerarRelatorioAcordosPDF } = await import("./relatorio-acordos-pdf");
      const { storagePut } = await import("./storage");
      const { getDb } = await import("./db");
      const { condominios } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");

      const data = carteira ? await getRelatorioAcordosDetalhado(input, carteira) : await getRelatorioAcordosDetalhado(input);

      // Montar label do condomínio
      let nomeCondominio = carteira ? "Condomínios ativos autorizados" : "Todos os condomínios";
      if (input.condominioId) {
        const db = await getDb();
        if (db) {
          const [cond] = await db.select({ name: condominios.name }).from(condominios).where(eq(condominios.id, input.condominioId)).limit(1);
          if (cond) nomeCondominio = cond.name;
        }
      }

      const periodoLabel = (() => {
        const ini = input.dataInicio ? new Date(input.dataInicio).toLocaleDateString("pt-BR") : "—";
        const fim = input.dataFim ? new Date(input.dataFim).toLocaleDateString("pt-BR") : "—";
        return input.dataInicio || input.dataFim ? `${ini} a ${fim}` : "Todo o período";
      })();

      const pdfBuffer = await gerarRelatorioAcordosPDF({
        nomeCondominio,
        periodoLabel,
        acordos: data.acordos as any,
      });

      const fileKey = `relatorios/acordos-${Date.now()}.pdf`;
      const { url } = await storagePut(fileKey, pdfBuffer, "application/pdf");
      return { url };
    }),

    gerarPDFExtrato: protectedProcedure.input(z.object({
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
      condominioId: z.number().int().positive().optional(),
    })).mutation(async ({ input, ctx }) => {
      const { getRelatorioExtrato, prepararFiltroRelatorio } = await import("./db-relatorios-extra");
      const carteira = await prepararFiltroRelatorio(ctx.user, input);
      const { gerarRelatorioExtratoPDF } = await import("./relatorio-extrato-pdf");
      const { storagePut } = await import("./storage");
      const { getDb } = await import("./db");
      const { condominios } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");

      const data = carteira ? await getRelatorioExtrato(input, undefined, carteira) : await getRelatorioExtrato(input);

      let nomeCondominio = carteira ? "Condomínios ativos autorizados" : "Todos os condomínios";
      if (input.condominioId) {
        const db = await getDb();
        if (db) {
          const [cond] = await db.select({ name: condominios.name }).from(condominios).where(eq(condominios.id, input.condominioId)).limit(1);
          if (cond) nomeCondominio = cond.name;
        }
      }

      const periodoLabel = (() => {
        const ini = input.dataInicio ? new Date(input.dataInicio).toLocaleDateString("pt-BR") : "—";
        const fim = input.dataFim ? new Date(input.dataFim).toLocaleDateString("pt-BR") : "—";
        return input.dataInicio || input.dataFim ? `${ini} a ${fim}` : "Todo o período";
      })();

      const pdfBuffer = await gerarRelatorioExtratoPDF({
        nomeCondominio,
        periodoLabel,
        rows: data.rows as any,
        totais: data.totais,
      });

      const fileKey = `relatorios/extrato-${Date.now()}.pdf`;
      const { url } = await storagePut(fileKey, pdfBuffer, "application/pdf");
      return { url };
    }),

    gerarPDFRecuperacao: protectedProcedure.input(z.object({
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
      condominioId: z.number().int().positive().optional(),
    })).mutation(async ({ input, ctx }) => {
      const { getRelatorioRecuperacao, prepararFiltroRelatorio } = await import("./db-relatorios-extra");
      const carteira = await prepararFiltroRelatorio(ctx.user, input);
      const { gerarRelatorioRecuperacaoPDF } = await import("./relatorio-recuperacao-pdf");
      const { storagePut } = await import("./storage");
      const { getDb } = await import("./db");
      const { condominios } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");

      const data = carteira ? await getRelatorioRecuperacao(input, undefined, carteira) : await getRelatorioRecuperacao(input);

      let nomeCondominio = carteira ? "Condomínios ativos autorizados" : "Todos os condomínios";
      if (input.condominioId) {
        const db = await getDb();
        if (db) {
          const [cond] = await db.select({ name: condominios.name }).from(condominios).where(eq(condominios.id, input.condominioId)).limit(1);
          if (cond) nomeCondominio = cond.name;
        }
      }

      const periodoLabel = (() => {
        const ini = input.dataInicio ? new Date(input.dataInicio).toLocaleDateString("pt-BR") : "—";
        const fim = input.dataFim ? new Date(input.dataFim).toLocaleDateString("pt-BR") : "—";
        return input.dataInicio || input.dataFim ? `${ini} a ${fim}` : "Todo o período";
      })();

      const pdfBuffer = await gerarRelatorioRecuperacaoPDF({
        nomeCondominio,
        periodoLabel,
        rows: data.rows as any,
        totais: data.totais,
      });

      const fileKey = `relatorios/recuperacao-${Date.now()}.pdf`;
      const { url } = await storagePut(fileKey, pdfBuffer, "application/pdf");
      return { url };
    }),

    // ─── Relatório de Cobrança (Produtividade detalhada) ─────────────────────
    listarUnidades: protectedProcedure.input(z.object({
      condominioId: z.number().int().positive().optional(),
    })).query(async ({ input, ctx }) => {
      const { getUnidadesByCondominio } = await import("./db-relatorios");
      const { prepararFiltroRelatorio } = await import("./db-relatorios-extra");
      const carteira = await prepararFiltroRelatorio(ctx.user, input);
      return carteira ? getUnidadesByCondominio(input.condominioId, carteira) : getUnidadesByCondominio(input.condominioId);
    }),

    relatorioCobranca: adminProcedure.input(z.object({
      condominioId: z.number().int().positive().optional(),
      unitNumber: z.string().optional(),
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
      results: z.array(z.string()).optional(),
      contactTypes: z.array(z.string()).optional(),
      userId: z.number().int().positive().optional(),
      isSistema: z.boolean().optional(),
    })).query(async ({ input }) => {
      const { getRelatorioCobranca } = await import("./db-relatorios");
      return await getRelatorioCobranca({
        condominioId: input.condominioId,
        unitNumber: input.unitNumber,
        dataInicio: input.dataInicio ? new Date(input.dataInicio) : undefined,
        dataFim: input.dataFim ? new Date(input.dataFim) : undefined,
        results: input.results,
        contactTypes: input.contactTypes,
        userId: input.userId,
        isSistema: input.isSistema,
      });
    }),

    gerarPDFCobranca: adminProcedure.input(z.object({
      condominioId: z.number().int().positive().optional(),
      unitNumber: z.string().optional(),
      dataInicio: z.string().optional(),
      dataFim: z.string().optional(),
      results: z.array(z.string()).optional(),
      contactTypes: z.array(z.string()).optional(),
      userId: z.number().int().positive().optional(),
      isSistema: z.boolean().optional(),
    })).mutation(async ({ input }) => {
      const { getRelatorioCobranca } = await import("./db-relatorios");
      const { gerarRelatorioCobrancaPDF } = await import("./relatorio-cobranca-pdf");
      const { storagePut } = await import("./storage");
      const { getDb } = await import("./db");
      const { condominios } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");

      const data = await getRelatorioCobranca({
        condominioId: input.condominioId,
        unitNumber: input.unitNumber,
        dataInicio: input.dataInicio ? new Date(input.dataInicio) : undefined,
        dataFim: input.dataFim ? new Date(input.dataFim) : undefined,
        results: input.results,
        contactTypes: input.contactTypes,
        userId: input.userId,
        isSistema: input.isSistema,
      });

      let nomeCondominio = "Todos os condomínios";
      if (input.condominioId) {
        const db = await getDb();
        if (db) {
          const [cond] = await db.select({ name: condominios.name }).from(condominios).where(eq(condominios.id, input.condominioId)).limit(1);
          if (cond) nomeCondominio = cond.name;
        }
      }

      const periodoLabel = (() => {
        const ini = input.dataInicio ? new Date(input.dataInicio).toLocaleDateString("pt-BR") : "—";
        const fim = input.dataFim ? new Date(input.dataFim).toLocaleDateString("pt-BR") : "—";
        return input.dataInicio || input.dataFim ? `${ini} a ${fim}` : "Todo o período";
      })();

      const pdfBuffer = await gerarRelatorioCobrancaPDF({
        nomeCondominio,
        periodoLabel,
        rows: data.rows,
        totais: data.totais,
      });

      const fileKey = `relatorios/cobranca-${Date.now()}.pdf`;
      const { url } = await storagePut(fileKey, pdfBuffer, "application/pdf");
      return { url };
    }),
  }),
  scoring: router({
    atualizarScore: protectedProcedure.input(z.object({
      devedorId: z.number(),
    })).mutation(async ({ input, ctx }) => {
      if (ctx.user.role === "sindico") {
        await (await import("./tenant-guard")).assertDevedorAcessivel(ctx.user, input.devedorId);
      }
      const { atualizarScoreDevedor } = await import("./db-scoring");
      return await atualizarScoreDevedor(input.devedorId);
    }),
    atualizarTodos: adminProcedure.mutation(async () => {
      const { atualizarScoreTodosDevedores } = await import("./db-scoring");
      return await atualizarScoreTodosDevedores();
    }),
    listarPorPrioridade: protectedProcedure.input(z.object({
      condominioId: z.number().optional(),
    })).query(async ({ input, ctx }) => {
      const { buscarDevedoresPorPrioridade } = await import("./db-scoring");
      // Síndico só vê os condomínios com vínculo ativo, mesmo no escopo legado.
      const { prepararFiltroRelatorio } = await import("./db-relatorios-extra");
      const carteira = await prepararFiltroRelatorio(ctx.user, { condominioId: input.condominioId });
      return await buscarDevedoresPorPrioridade(input.condominioId, carteira?.condominioIds);
    }),
  }),
  
  // Importação de devedores via Excel
  importacao: router({
    downloadTemplate: adminProcedure.mutation(async () => {
      const { gerarTemplateExcel } = await import("./excel-import");
      const buffer = gerarTemplateExcel();
      return { 
        success: true, 
        base64: buffer.toString("base64"),
        filename: "template_devedores.xlsx"
      };
    }),
    
    processarPlanilha: adminProcedure.input(z.object({
      base64: z.string(),
      condominioId: z.number(),
    })).mutation(async ({ input }) => {
      const { processarPlanilha } = await import("./excel-import");
      const buffer = Buffer.from(input.base64, "base64");
      const resultado = processarPlanilha(buffer);
      return resultado;
    }),
    
    importarDevedores: adminProcedure.input(z.object({
      condominioId: z.number(),
      dados: z.array(z.object({
        nomeCompleto: z.string().optional(),
        cpfCnpj: z.string().optional(),
        email: z.string().optional(),
        telefone: z.string().optional(),
        unidade: z.string(),
        bloco: z.string().optional(),
        statusUnidade: z.enum(["padrao", "ajuizado"]).optional(),
        // Endereço (opcional — herdado do condomínio se não informado)
        zipCode: z.string().optional(),
        address: z.string().optional(),
        addressNumber: z.string().optional(),
        addressComplement: z.string().optional(),
        neighborhood: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        tipoCobranca: z.string().optional(),
        descricaoCobranca: z.string().optional(),
        mesReferencia: z.string().optional(),
        dataVencimento: z.string(),
        valorOriginal: z.number(),
      })),
    })).mutation(async ({ input, ctx }) => {
      const { createDevedor } = await import("./db-devedores");
      const { createCobranca } = await import("./db-cobrancas");
      const { converterData } = await import("./excel-import");
      const { createDemanda, getColunaEntrada } = await import("./db-demandas");
      const { getCondominioById } = await import("./db-condominios");
      
      const resultados = {
        devedoresCriados: 0,
        devedoresAtualizados: 0,
        cobrancasCriadas: 0,
        cobrancasIgnoradas: 0,
        erros: [] as string[],
        avisos: [] as string[],
      };
      
      const { getDevedorByCpfCnpj, getDevedorById, getDevedorByBlocoUnidade } = await import("./db-devedores");

      // Buscar dados do condomínio para herdar endereço quando não informado na planilha
      const condominioData = await getCondominioById(input.condominioId);

      for (const dado of input.dados) {
        try {
          // 1º: tentar encontrar por CPF/CNPJ
          let devedor = null;
          if (dado.cpfCnpj) {
            devedor = await getDevedorByCpfCnpj(dado.cpfCnpj, input.condominioId);
          }

          // 2º: se não encontrou por CPF/CNPJ, tentar por Bloco + Unidade
          if (!devedor && dado.unidade) {
            devedor = await getDevedorByBlocoUnidade(dado.unidade, dado.bloco, input.condominioId);
          }
          
          if (!devedor) {
            // Criar novo devedor
            // Endereço: usar da planilha se informado, caso contrário herdar do condomínio
            const enderecoFinal = {
              address: dado.address || (condominioData as any)?.address || undefined,
              addressNumber: dado.addressNumber || (condominioData as any)?.addressNumber || undefined,
              addressComplement: dado.addressComplement || (condominioData as any)?.addressComplement || undefined,
              neighborhood: dado.neighborhood || (condominioData as any)?.neighborhood || undefined,
              city: dado.city || condominioData?.city || undefined,
              state: dado.state || condominioData?.state || undefined,
              zipCode: dado.zipCode || condominioData?.zipCode || undefined,
            };
            const devedorResult = await createDevedor({
              condominioId: input.condominioId,
              name: dado.nomeCompleto || null,
              cpfCnpj: dado.cpfCnpj || null,
              email: dado.email,
              email2: (dado as any).email2,
              phone: dado.telefone,
              phone2: (dado as any).telefone2,
              unitNumber: dado.unidade,
              bloco: dado.bloco,
              ...enderecoFinal,
            });
            const devedorId = Number((devedorResult as any).insertId || 0);
            devedor = await getDevedorById(devedorId);
            resultados.devedoresCriados++;
          } else {
            resultados.devedoresAtualizados++;
          }
          
          // Criar cobrança
          if (devedor) {
            const dataVencimento = converterData(dado.dataVencimento);
            // Mapear tipo de cobrança do texto para o enum do banco
            const tipoMap: Record<string, string> = {
              "cota condominial": "condominio",
              "condomínio": "condominio",
              "condominio": "condominio",
              "fundo de reserva": "cota_extra",
              "taxa extra": "cota_extra",
              "cota extra": "cota_extra",
              "multa": "multa",
              "acordo": "outros",
              "judicial": "outros",
              "salão de jogos": "salao_jogos",
              "salao jogos": "salao_jogos",
              "churrasqueira": "churrasqueira",
              "outros": "outros",
            };
            const tipoNormalizado = dado.tipoCobranca
              ? tipoMap[dado.tipoCobranca.toLowerCase().trim()] || "outros"
              : "condominio"; // padrão: cota condominial
            
            const { encontrarCobrancaEquivalenteImportacao } = await import("./db-cobrancas");
            const valorEmCentavos = Math.round(dado.valorOriginal * 100);
            const existente = await encontrarCobrancaEquivalenteImportacao({
              condominioId: input.condominioId,
              devedorId: devedor.id,
              tipoCobranca: tipoNormalizado as any,
              dueDate: dataVencimento,
              amount: valorEmCentavos,
            });

            if (existente) {
              resultados.cobrancasIgnoradas++;
              resultados.avisos.push(`Cobrança ignorada para unidade ${dado.bloco ? `${dado.bloco} ` : ""}${dado.unidade}: já existe título equivalente #${existente.id}`);
            } else {
              await createCobranca({
                condominioId: input.condominioId,
                devedorId: devedor.id,
                tipoCobranca: tipoNormalizado as any,
                description: dado.descricaoCobranca,
                monthReference: dado.mesReferencia,
                dueDate: dataVencimento,
                amount: valorEmCentavos,
                status: "pendente",
              });
              resultados.cobrancasCriadas++;
            }
          }

          // Se status da unidade for ajuizado, criar demanda de cobrança judicial
          if (dado.statusUnidade === "ajuizado" && devedor) {
            try {
              const colunaEntrada = await getColunaEntrada();
              if (colunaEntrada) {
                await createDemanda({
                  condominioId: input.condominioId,
                  colunaId: colunaEntrada.id,
                  assunto: `Cobrança Judicial — ${dado.nomeCompleto || `Unidade ${dado.unidade}`}`,
                  descricao: `Demanda criada automaticamente via importação de planilha. Unidade: ${dado.bloco ? dado.bloco + ' ' : ''}${dado.unidade}.`,
                  tipo: "cobranca_judicial",
                  canal: "manual",
                  prioridade: "alta",
                  devedorId: devedor.id,
                  criadoPorId: ctx.user.id,
                  prazo: null,
                });
              }
            } catch (_e) {
              // Não bloquear importação se a demanda falhar
            }
          }
        } catch (error: any) {
          resultados.erros.push(`Erro ao processar ${dado.nomeCompleto}: ${error.message}`);
        }
      }
      
      return resultados;
    }),
  }),
  
  // Exportação de relatórios para Excel
  exportacao: router({
    devedores: protectedProcedure.input(z.object({
      condominioId: z.number().optional(),
    })).mutation(async ({ ctx, input }) => {
      const { exportDevedores } = await import("./excel-export");
      const { getDevedoresByCondominio } = await import("./db-devedores");
      const { prepararCondominioExportacao } = await import("./db-relatorios-extra");
      const condominioId = await prepararCondominioExportacao(ctx.user, input.condominioId);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      
      const { condominios } = await import("../drizzle/schema");
      
      if (!condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Condomínio não especificado" });
      
      const devedores = await getDevedoresByCondominio(condominioId);
      const allCondominios = await db.select().from(condominios);
      
      const buffer = await exportDevedores(devedores, allCondominios);
      return {
        success: true,
        base64: buffer.toString("base64"),
        filename: `devedores_${new Date().toISOString().split('T')[0]}.xlsx`
      };
    }),
    
    cobrancas: protectedProcedure.input(z.object({
      condominioId: z.number().optional(),
    })).mutation(async ({ ctx, input }) => {
      const { exportCobrancas } = await import("./excel-export");
      const { getCobrancasByCondominio } = await import("./db-cobrancas");
      const { getDevedoresByCondominio } = await import("./db-devedores");
      const { prepararCondominioExportacao } = await import("./db-relatorios-extra");
      const condominioId = await prepararCondominioExportacao(ctx.user, input.condominioId);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      
      const { condominios } = await import("../drizzle/schema");
      
      if (!condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Condomínio não especificado" });
      
      const cobrancas = await getCobrancasByCondominio(condominioId);
      const devedores = await getDevedoresByCondominio(condominioId);
      const allCondominios = await db.select().from(condominios);
      const { obterSeriesIndices } = await import("./indices-bcb");
      const { indiceAutomaticoDoCondominio } = await import("../shared/calculos");
      // Índices só são lidos quando o condomínio exportado usa correção automática.
      const condominioExportado = allCondominios.find((c) => c.id === condominioId);
      const series = indiceAutomaticoDoCondominio(condominioExportado) ? await obterSeriesIndices() : {};
      
      const buffer = await exportCobrancas(cobrancas, devedores, allCondominios, series);
      return {
        success: true,
        base64: buffer.toString("base64"),
        filename: `cobrancas_${new Date().toISOString().split('T')[0]}.xlsx`
      };
    }),
    
    acordos: protectedProcedure.input(z.object({
      condominioId: z.number().optional(),
    })).mutation(async ({ ctx, input }) => {
      const { exportAcordos } = await import("./excel-export");
      const { getAcordosByCondominio } = await import("./db-acordos");
      const { getDevedoresByCondominio } = await import("./db-devedores");
      const { prepararCondominioExportacao } = await import("./db-relatorios-extra");
      const condominioId = await prepararCondominioExportacao(ctx.user, input.condominioId);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      
      const { condominios } = await import("../drizzle/schema");
      
      if (!condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Condomínio não especificado" });
      
      const acordos = await getAcordosByCondominio(condominioId);
      const devedores = await getDevedoresByCondominio(condominioId);
      const allCondominios = await db.select().from(condominios);
      
      const buffer = await exportAcordos(acordos, devedores, allCondominios);
      return {
        success: true,
        base64: buffer.toString("base64"),
        filename: `acordos_${new Date().toISOString().split('T')[0]}.xlsx`
      };
    }),
    
    tentativas: protectedProcedure.input(z.object({
      condominioId: z.number().optional(),
    })).mutation(async ({ ctx, input }) => {
      const { exportTentativas } = await import("./excel-export");
      const { getTentativasByCondominio } = await import("./db-tentativas");
      const { getDevedorById } = await import("./db-devedores");
      const { prepararCondominioExportacao } = await import("./db-relatorios-extra");
      const condominioId = await prepararCondominioExportacao(ctx.user, input.condominioId);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      
      const { users } = await import("../drizzle/schema");
      
      if (!condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Condomínio não especificado" });
      
      const tentativas = await getTentativasByCondominio(condominioId);
      const usuarios = await db.select().from(users);
      
      // Buscar devedores das tentativas
      const devedoresMap = new Map();
      for (const tentativa of tentativas) {
        if (!devedoresMap.has(tentativa.devedorId)) {
          const devedor = await getDevedorById(tentativa.devedorId);
          if (devedor) devedoresMap.set(tentativa.devedorId, devedor);
        }
      }
      const devedores = Array.from(devedoresMap.values());
      
      const buffer = await exportTentativas(tentativas, devedores, usuarios);
      return {
        success: true,
        base64: buffer.toString("base64"),
        filename: `tentativas_${new Date().toISOString().split('T')[0]}.xlsx`
      };
    }),
    
    vencimentos: protectedProcedure.input(z.object({
      dias: z.number(),
      condominioId: z.number().optional(),
    })).mutation(async ({ ctx, input }) => {
      const { exportVencimentos } = await import("./excel-export");
      const { prepararFiltroRelatorio } = await import("./db-relatorios-extra");
      const carteira = await prepararFiltroRelatorio(ctx.user, input);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      
      const { parcelasAcordo, acordos, devedores, condominios } = await import("../drizzle/schema");
      const { eq, and, gte, lte, inArray } = await import("drizzle-orm");
      
      const hoje = new Date();
      const dataLimite = new Date();
      dataLimite.setDate(hoje.getDate() + input.dias);
      
      const condominioId = ["admin","advogado"].includes(ctx.user.role) ? input.condominioId : ctx.user.condominioId;
      
      const conditions = [
        eq(parcelasAcordo.status, "pendente"),
        gte(parcelasAcordo.dueDate, hoje),
        lte(parcelasAcordo.dueDate, dataLimite),
      ];
      
      if (carteira) {
        conditions.push(inArray(devedores.condominioId, carteira.condominioIds));
        conditions.push(inArray(acordos.condominioId, carteira.condominioIds));
      } else if (condominioId) {
        conditions.push(eq(devedores.condominioId, condominioId));
      }
      
      const parcelas = await db.select({
        id: parcelasAcordo.id,
        numeroParcela: parcelasAcordo.installmentNumber,
        valorParcela: parcelasAcordo.amount,
        dataVencimento: parcelasAcordo.dueDate,
        status: parcelasAcordo.status,
        acordoId: acordos.id,
        devedorNome: devedores.name,
        devedorTelefone: devedores.phone,
        condominioNome: condominios.name,
      })
      .from(parcelasAcordo)
      .innerJoin(acordos, eq(parcelasAcordo.acordoId, acordos.id))
      .innerJoin(devedores, eq(acordos.devedorId, devedores.id))
      .innerJoin(condominios, eq(devedores.condominioId, condominios.id))
      .where(and(...conditions))
      .orderBy(parcelasAcordo.dueDate);
      
      const buffer = await exportVencimentos(parcelas, input.dias);
      return {
        success: true,
        base64: buffer.toString("base64"),
        filename: `vencimentos_${input.dias}dias_${new Date().toISOString().split('T')[0]}.xlsx`
      };
    }),
  }),

  // ===== REGUA DE COBRANCA =====
  regua: router({
    list: protectedProcedure
      .input(z.object({}))
      .query(async () => {
        const { listReguasGlobal } = await import("./db-reguas");
        return listReguasGlobal();
      }),

    listByCondominio: protectedProcedure
      .input(z.object({ condominioId: z.number() }))
      .query(async ({ input }) => {
        const { listReguasByCondominio } = await import("./db-reguas");
        return listReguasByCondominio(input.condominioId);
      }),

    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const { getReguaById } = await import("./db-reguas");
        return getReguaById(input.id);
      }),

    create: adminProcedure
      .input(z.object({
        condominioId: z.number().optional().nullable(),
        nome: z.string().min(1),
        descricao: z.string().optional(),
        tipoCobranca: z.enum(["todos", "condominio", "salao_jogos", "churrasqueira", "cota_extra", "multa", "outros"]).optional(),
        ativa: z.number().optional(),
        // Abrangência
        abrangenciaCondominio: z.enum(["todos", "selecionados"]).optional(),
        condominiosSelecionados: z.string().optional().nullable(), // JSON
        abrangenciaCategoria: z.enum(["todos", "padrao", "ajuizada"]).optional(),
        // Finalidades, critérios e regras (JSON strings)
        finalidades: z.string().optional().nullable(),
        criterios: z.string().optional().nullable(),
        regrasBloqueio: z.string().optional().nullable(),
        prioridade: z.number().optional(),
        intervaloMinimoContatos: z.number().optional(),
      }))
      .mutation(async ({ input }) => {
        const { createRegua } = await import("./db-reguas");
        const id = await createRegua(input);
        return { id };
      }),

    update: adminProcedure
      .input(z.object({
        id: z.number(),
        nome: z.string().min(1).optional(),
        descricao: z.string().optional(),
        tipoCobranca: z.enum(["todos", "condominio", "salao_jogos", "churrasqueira", "cota_extra", "multa", "outros"]).optional(),
        ativa: z.number().optional(),
        // Abrangência
        abrangenciaCondominio: z.enum(["todos", "selecionados"]).optional(),
        condominiosSelecionados: z.string().optional().nullable(),
        abrangenciaCategoria: z.enum(["todos", "padrao", "ajuizada"]).optional(),
        // Finalidades, critérios e regras (JSON strings)
        finalidades: z.string().optional().nullable(),
        criterios: z.string().optional().nullable(),
        regrasBloqueio: z.string().optional().nullable(),
        prioridade: z.number().optional(),
        intervaloMinimoContatos: z.number().optional(),
      }))
      .mutation(async ({ input }) => {
        const { updateRegua } = await import("./db-reguas");
        const { id, ...data } = input;
        await updateRegua(id, data);
        return { success: true };
      }),

    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        const { deleteRegua } = await import("./db-reguas");
        await deleteRegua(input.id);
        return { success: true };
      }),

    createPosicao: adminProcedure
      .input(z.object({
        reguaId: z.number(),
        diasInadimplencia: z.number(),
        tipoAcao: z.enum(["whatsapp", "email", "sms", "carta", "ligacao", "notificacao_interna"]),
        titulo: z.string().min(1),
        template: z.string().optional(),
        ordem: z.number().optional(),
        ativa: z.number().optional(),
        loopAtivo: z.number().optional(),
        loopAlvoPosicaoId: z.number().nullable().optional(),
        loopIntervaloDias: z.number().optional(),
        loopMaxRepeticoes: z.number().optional(),
      }))
      .mutation(async ({ input }) => {
        const { createPosicao } = await import("./db-reguas");
        const id = await createPosicao(input);
        return { id };
      }),

    updatePosicao: adminProcedure
      .input(z.object({
        id: z.number(),
        diasInadimplencia: z.number().optional(),
        tipoAcao: z.enum(["whatsapp", "email", "sms", "carta", "ligacao", "notificacao_interna"]).optional(),
        titulo: z.string().min(1).optional(),
        template: z.string().optional(),
        ordem: z.number().optional(),
        ativa: z.number().optional(),
        loopAtivo: z.number().optional(),
        loopAlvoPosicaoId: z.number().nullable().optional(),
        loopIntervaloDias: z.number().optional(),
        loopMaxRepeticoes: z.number().optional(),
      }))
      .mutation(async ({ input }) => {
        const { updatePosicao } = await import("./db-reguas");
        const { id, ...data } = input;
        await updatePosicao(id, data);
        return { success: true };
      }),

    deletePosicao: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        const { deletePosicao } = await import("./db-reguas");
        await deletePosicao(input.id);
        return { success: true };
      }),

    // Cria as réguas padrão ligadas ao boleto (lembrete D-10/D-5/D-3/D0 e atraso D+1/D+5/D+15/D+30).
    // Idempotente; as réguas nascem desativadas.
    criarPadrao: adminProcedure
      .input(z.object({}).optional())
      .mutation(async ({ ctx }) => {
        const { criarReguasPadrao } = await import("./db-reguas");
        const resultado = await criarReguasPadrao();
        if (resultado.criadas.length) {
          await logAudit(ctx, { action: "create", entity: "regua", entityId: resultado.criadas.map(r => r.id).join(","),
            afterData: { reguasPadrao: resultado.criadas.map(r => r.nome), ativas: false }, severity: "info" });
        }
        return resultado;
      }),

    // Execução manual: roda em segundo plano (o envio de e-mails é cadenciado e pode levar minutos).
    // O resultado aparece no histórico de disparos da régua.
    executar: adminProcedure
      .input(z.object({ reguaId: z.number(), condominioId: z.number().optional().nullable() }))
      .mutation(async ({ input, ctx }) => {
        const { executarReguaEmSegundoPlano } = await import("./job-regua");
        const iniciado = executarReguaEmSegundoPlano(input.reguaId, input.condominioId ?? null);
        if (!iniciado) throw new TRPCError({ code: "CONFLICT", message: "Esta régua já está em execução. Aguarde e acompanhe pelo histórico." });
        await logAudit(ctx, { action: "bulk_action", entity: "regua", entityId: String(input.reguaId), afterData: { execucaoManual: true }, severity: "warning" });
        return { iniciado: true };
      }),

    // Prévia: calcula quem receberia cada etapa agora, sem enviar nem gravar nada.
    simular: adminProcedure
      .input(z.object({ reguaId: z.number(), condominioId: z.number().optional().nullable() }))
      .mutation(async ({ input }) => {
        const { executarRegua } = await import("./db-reguas");
        return executarRegua(input.reguaId, { simular: true, condominioId: input.condominioId ?? null });
      }),

    // Envia a etapa (e-mail) com dados fictícios para um endereço de teste.
    enviarTesteEmail: adminProcedure
      .input(z.object({ posicaoId: z.number().int().positive(), email: z.string().trim().email().max(320) }))
      .mutation(async ({ input, ctx }) => {
        const { enviarTesteEmailEtapa } = await import("./db-reguas");
        const resultado = await enviarTesteEmailEtapa(input.posicaoId, input.email, ctx.user.id);
        if (!resultado.sucesso) throw new TRPCError({ code: "BAD_REQUEST", message: resultado.erro ?? "Falha ao enviar e-mail de teste" });
        return { ok: true };
      }),

    getDisparos: protectedProcedure
      .input(z.object({ reguaId: z.number(), limit: z.number().optional() }))
      .query(async ({ input }) => {
        const { getDisparosByRegua } = await import("./db-reguas");
        return getDisparosByRegua(input.reguaId, input.limit);
      }),

    getDisparosByCondominio: protectedProcedure
      .input(z.object({ condominioId: z.number(), limit: z.number().optional() }))
      .query(async ({ input }) => {
        const { getDisparosByCondominio } = await import("./db-reguas");
        return getDisparosByCondominio(input.condominioId, input.limit);
      }),
  }),

  // ===== IMPORTACOES =====
  importacoes: router({
    list: protectedProcedure
      .input(z.object({ condominioId: z.number().optional() }))
      .query(async ({ input, ctx }) => {
        const { listarHistoricoImportacoes } = await import("./db-importacoes");
        const condId = ["admin","advogado"].includes(ctx.user.role) ? input.condominioId : ctx.user.condominioId ?? undefined;
        return listarHistoricoImportacoes(condId);
      }),

    baixaEmLote: adminProcedure
      .input(z.object({
        condominioId: z.number(),
        csvConteudo: z.string(),
        nomeArquivo: z.string(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { parsearCSVBaixaLote, executarBaixaEmLote, criarHistoricoImportacao, atualizarHistoricoImportacao } = await import("./db-importacoes");
        const itens = parsearCSVBaixaLote(input.csvConteudo);
        const [hist] = await criarHistoricoImportacao({
          condominioId: input.condominioId,
          usuarioId: ctx.user.id,
          tipo: "baixa_lote",
          nomeArquivo: input.nomeArquivo,
          totalRegistros: itens.length,
          status: "processando",
        }) as any;
        const resultado = await executarBaixaEmLote(itens, input.condominioId, ctx.user.id);
        await atualizarHistoricoImportacao(hist?.insertId ?? 0, {
          status: resultado.erros === itens.length && itens.length > 0 ? "erro" : "concluido",
          registrosSucesso: resultado.sucesso,
          registrosErro: resultado.erros,
          detalhesErros: JSON.stringify(resultado.detalhes.filter(d => d.status === "erro")),
        });
        return resultado;
      }),

    alterarStatusEmLote: condominioAccessProcedure
      .input(z.object({
        condominioId: z.number(),
        cobrancaIds: z.array(z.number()).min(1).max(500),
        novoStatus: z.enum(["pendente", "em_cobranca", "pago", "acordo", "em_acordo", "acordo_atrasado", "em_negociacao", "suspenso", "judicial", "cancelado"]),
      }))
      .mutation(async ({ input, ctx }) => {
        const { alterarStatusEmLote } = await import("./db-importacoes");
        const condId = ["admin","advogado"].includes(ctx.user.role) ? input.condominioId : ctx.user.condominioId!;
        return alterarStatusEmLote(input.cobrancaIds, input.novoStatus as any, condId);
      }),
  }),

  // ===== CNAB 240 =====
  cnab: router({
    // ---- Configuração Global CNAB (dados bancários do portador — nível sistema) ----
    getCnabConfigGlobal: adminProcedure
      .query(async () => {
        const { getCnabConfigGlobal } = await import("./db-cnab-config-global");
        return await getCnabConfigGlobal();
      }),

    salvarCnabConfigGlobal: adminProcedure
      .input(z.object({
        banco: z.string().default("208"),
        nomeBanco: z.string().default("BTG PACTUAL"),
        agencia: z.string(),
        digitoAgencia: z.string().default("0"),
        conta: z.string(),
        digitoConta: z.string().default("0"),
        convenio: z.string().default(""),
        ativo: z.number().default(1),
        minimosDiasAntesVencimento: z.number().default(0),
        usarMinimoDias: z.number().default(0),
        enviarParcelasApenasPrimeiraPaga: z.number().default(0),
        enviarParcelasApenasAnteriorPaga: z.number().default(1),
        carteira: z.string().default("1"),
        especieDocumento: z.string().default("DD"),
        aceite: z.string().default("N"),
        localPagamento: z.string().default("PAGAVEL EM QUALQUER BANCO ATE O VENCIMENTO"),
        instrucoesCaixa: z.string().default("APOS VENCIMENTO COBRAR MULTA DE #MULTA# e MORA DIARIA DE #JUROS#"),
        taxaJurosDia: z.string().default("0.03330"),
        taxaMulta: z.string().default("2.00"),
        padraoNomeArquivo: z.string().default("REMESSA_ddmmyyyy.rem"),
        layoutArquivo: z.string().default("CNAB240"),
        enviarInstrucoesProtesto: z.number().default(0),
        habilitarBoleto: z.number().default(1),
        habilitarPix: z.number().default(1),
      }))
      .mutation(async ({ input }) => {
        const { upsertCnabConfigGlobal } = await import("./db-cnab-config-global");
        return await upsertCnabConfigGlobal(input);
      }),

    // ---- Configuração de Boleto por condomínio (beneficiário: nome, CNPJ, endereço, PIX) ----
    getConfiguracaoBoleto: protectedProcedure
      .input(z.object({ condominioId: z.number() }))
      .query(async ({ input, ctx }) => {
        const condId = await (await import("./escopo-documentos-consumidores")).resolverCondominioDocumento(ctx.user, input.condominioId, true);
        const { getConfiguracaoBoleto } = await import("./db-configuracao-boleto");
        return await getConfiguracaoBoleto(condId);
      }),

    salvarConfiguracaoBoleto: protectedProcedure
      .input(z.object({
        condominioId: z.number(),
        // Portador
        banco: z.string().default("208"),
        nomeBanco: z.string().default("BTG PACTUAL"),
        agencia: z.string(),
        digitoAgencia: z.string().default("0"),
        conta: z.string(),
        digitoConta: z.string().default("0"),
        convenio: z.string().default(""),
        ativo: z.number().default(1),
        contaRepasse: z.number().default(0),
        // Configuração de remessa
        minimosDiasAntesVencimento: z.number().default(0),
        usarMinimoDias: z.number().default(0),
        enviarParcelasApenasPrimeiraPaga: z.number().default(0),
        enviarParcelasApenasAnteriorPaga: z.number().default(1),
        // Dados do boleto
        carteira: z.string().default("1"),
        especieDocumento: z.string().default("DD"),
        aceite: z.string().default("N"),
        nomeBeneficiario: z.string().optional(),
        cnpjBeneficiario: z.string().optional(),
        enderecoBeneficiario: z.string().optional(),
        localPagamento: z.string().default("PAGAVEL EM QUALQUER BANCO ATE O VENCIMENTO"),
        instrucoesCaixa: z.string().default("APOS VENCIMENTO COBRAR MULTA DE #MULTA# e MORA DIARIA DE #JUROS#"),
        taxaJurosDia: z.string().default("0.03330"),
        taxaMulta: z.string().default("2.00"),
        // Configuração do arquivo
        padraoNomeArquivo: z.string().default("BTG_ddmmyyyy.txt"),
        layoutArquivo: z.string().default("CNAB240"),
        enviarInstrucoesProtesto: z.number().default(0),
        // Forma de pagamento
        habilitarBoleto: z.number().default(1),
        habilitarPix: z.number().default(1),
        chavePix: z.string().optional(),
        tipoChavePix: z.enum(["CPF", "CNPJ", "EMAIL", "TELEFONE", "ALEATORIA"]).optional(),
        taxaCobrancaValor: z.string().default("3.50"),
        taxaCobrancaPercentual: z.string().default("0.00"),
        despesaValor: z.string().default("0.00"),
        despesaPercentual: z.string().default("0.00"),
      }))
      .mutation(async ({ input, ctx }) => {
        const condId = await (await import("./escopo-documentos-consumidores")).resolverCondominioDocumento(ctx.user, input.condominioId, true);
        const { upsertConfiguracaoBoleto } = await import("./db-configuracao-boleto");
        const { condominioId: _cid, ...data } = input;
        return await upsertConfiguracaoBoleto(condId, data);
      }),

    // Marcar cobranças como enviadas ao banco após envio da remessa
    marcarComoEnviado: protectedProcedure
      .input(z.object({
        cobrancaIds: z.array(z.number()).min(1),
        remessaId: z.number().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        await (await import("./escopo-documentos-consumidores")).validarEnvioDocumentos(ctx.user, input.cobrancaIds, input.remessaId);
        const db = await import("./db").then(m => m.getDb());
        if (!db) throw new Error("Database not available");
        const { inArray } = await import("drizzle-orm");
        const { cobrancas } = await import("../drizzle/schema");
        await db.update(cobrancas)
          .set({
            statusRemessa: "enviado",
            ...(input.remessaId ? { remessaId: input.remessaId } : {}),
          })
          .where(inArray(cobrancas.id, input.cobrancaIds));
        return { updated: input.cobrancaIds.length };
      }),

    // Upload de PDF de boleto vinculado a uma cobrança
    uploadBoleto: protectedProcedure
      .input(z.object({
        cobrancaId: z.number(),
        condominioId: z.number(),
        nomeArquivo: z.string(),
        conteudoBase64: z.string(), // arquivo em base64
        tamanhoBytes: z.number().optional(),
        mimeType: z.string().default("application/pdf"),
      }))
      .mutation(async ({ input, ctx }) => {
        await (await import("./escopo-documentos-consumidores")).validarCobrancaDocumento(ctx.user, input.cobrancaId, input.condominioId);
        const { storagePut } = await import("./storage");
        const { boletosUpload } = await import("../drizzle/schema");
        const db = await import("./db").then(m => m.getDb());
        if (!db) throw new Error("Database not available");
        // Converter base64 para Buffer
        const buffer = Buffer.from(input.conteudoBase64, "base64");
        const suffix = Date.now() + "-" + Math.random().toString(36).slice(2, 8);
        const fileKey = `boletos/${input.condominioId}/${input.cobrancaId}/${suffix}-${input.nomeArquivo}`;
        const { url } = await storagePut(fileKey, buffer, input.mimeType);
        const [result] = await db.insert(boletosUpload).values({
          cobrancaId: input.cobrancaId,
          condominioId: input.condominioId,
          nomeArquivo: input.nomeArquivo,
          urlS3: url,
          fileKey,
          tamanhoBytes: input.tamanhoBytes ?? buffer.length,
          mimeType: input.mimeType,
          uploadedBy: ctx.user.id,
          uploadedByName: ctx.user.name ?? ctx.user.email,
        });
        return { id: (result as any).insertId, url, fileKey };
      }),

    // Listar boletos de uma cobrança
    listarBoletos: protectedProcedure
      .input(z.object({ cobrancaId: z.number() }))
      .query(async ({ input, ctx }) => {
        const cobrancaAutorizada = await (await import("./escopo-documentos-consumidores")).validarCobrancaDocumento(ctx.user, input.cobrancaId);
        const db = await import("./db").then(m => m.getDb());
        if (!db) return [];
        const { eq, desc, and } = await import("drizzle-orm");
        const { boletosUpload } = await import("../drizzle/schema");
        return db.select().from(boletosUpload)
          .where(and(eq(boletosUpload.cobrancaId, input.cobrancaId), cobrancaAutorizada ? eq(boletosUpload.condominioId, cobrancaAutorizada.condominioId) : undefined))
          .orderBy(desc(boletosUpload.createdAt));
      }),

    // Listar todos os boletos de um devedor (join com cobranças)
    listarBoletosPorDevedor: protectedProcedure
      .input(z.object({ devedorId: z.number() }))
      .query(async ({ input, ctx }) => {
        const devedorAutorizado = await (await import("./escopo-documentos-consumidores")).validarDevedorDocumento(ctx.user, input.devedorId);
        const db = await import("./db").then(m => m.getDb());
        if (!db) return [];
        const { eq, desc, and } = await import("drizzle-orm");
        const { boletosUpload, cobrancas } = await import("../drizzle/schema");
        // Buscar cobranças do devedor
        const cobsDoDevedor = await db.select({
          id: cobrancas.id,
          description: cobrancas.description,
          amount: cobrancas.amount,
          dueDate: cobrancas.dueDate,
          status: cobrancas.status,
          monthReference: cobrancas.monthReference,
          tipoCobranca: cobrancas.tipoCobranca,
        }).from(cobrancas)
          .where(and(eq(cobrancas.devedorId, input.devedorId), devedorAutorizado ? eq(cobrancas.condominioId, devedorAutorizado.condominioId) : undefined));
        if (cobsDoDevedor.length === 0) return [];
        const cobrancaIds = cobsDoDevedor.map(c => c.id);
        // Buscar boletos dessas cobranças
        const { inArray } = await import("drizzle-orm");
        const boletos = await db.select().from(boletosUpload)
          .where(and(inArray(boletosUpload.cobrancaId, cobrancaIds), devedorAutorizado ? eq(boletosUpload.condominioId, devedorAutorizado.condominioId) : undefined))
          .orderBy(desc(boletosUpload.createdAt));
        // Enriquecer com dados da cobrança
        const cobsMap = new Map(cobsDoDevedor.map(c => [c.id, c]));
        return boletos.map(b => ({
          ...b,
          cobranca: cobsMap.get(b.cobrancaId) ?? null,
        }));
      }),

    // Deletar boleto
    deletarBoleto: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        await (await import("./escopo-documentos-consumidores")).validarBoletoDocumento(ctx.user, input.id);
        const db = await import("./db").then(m => m.getDb());
        if (!db) throw new Error("Database not available");
        const { eq } = await import("drizzle-orm");
        const { boletosUpload } = await import("../drizzle/schema");
        await db.delete(boletosUpload).where(eq(boletosUpload.id, input.id));
        return { deleted: true };
      }),

    listarRemessas: protectedProcedure
      .input(z.object({ condominioId: z.number() }))
      .query(async ({ input, ctx }) => {
        const { listarRemessasCNAB } = await import("./db-cnab");
        const condId = await (await import("./escopo-documentos-consumidores")).resolverCondominioDocumento(ctx.user, input.condominioId);
        return listarRemessasCNAB(condId);
      }),

    listarRetornos: protectedProcedure
      .input(z.object({ condominioId: z.number() }))
      .query(async ({ input, ctx }) => {
        const { listarRetornosCNAB } = await import("./db-cnab");
        const condId = await (await import("./escopo-documentos-consumidores")).resolverCondominioDocumento(ctx.user, input.condominioId);
        return listarRetornosCNAB(condId);
      }),

    gerarRemessa: protectedProcedure
      .input(z.object({
        condominioId: z.number(),
        cobrancaIds: z.array(z.number()).min(1).max(1000),
        // dadosBanco agora e opcional: se omitido, usa a configuracao salva do condominio
        dadosBanco: z.object({
          codigoBanco: z.string().default("208"),
          agencia: z.string(),
          digitoAgencia: z.string(),
          conta: z.string(),
          digitoConta: z.string(),
          convenio: z.string(),
          cedente: z.string(),
          cnpjCedente: z.string(),
        }).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const db = await import("./db").then(m => m.getDb());
        if (!db) throw new Error("Database not available");
        const { eq, and, inArray } = await import("drizzle-orm");
        const { cobrancas, devedores, condominios } = await import("../drizzle/schema");
        const condId = await (await import("./escopo-documentos-consumidores")).resolverCondominioDocumento(ctx.user, input.condominioId, true);
        await (await import("./escopo-documentos-consumidores")).validarEnvioDocumentos(ctx.user, input.cobrancaIds, undefined, condId);

        // Buscar configuracao global CNAB (dados bancarios do portador)
        const { getCnabConfigGlobal, cnabGlobalParaDadosBanco, gerarNomeArquivoRemessaGlobal, incrementarSequencialGlobal } = await import("./db-cnab-config-global");
        const configGlobal = await getCnabConfigGlobal();

        // Buscar configuracao por condominio (dados do beneficiario: nome, CNPJ, PIX)
        const { getConfiguracaoBoleto } = await import("./db-configuracao-boleto");
        const configBoleto = await getConfiguracaoBoleto(condId);

        // Buscar nome do condominio para fallback
        const [cond] = await db.select().from(condominios).where(eq(condominios.id, condId)).limit(1);
        const nomeCondominio = cond?.name || "CONDOMINIO";

        // Resolver dados bancarios: prioridade = config global > input manual
        const dadosBanco = configGlobal
          ? cnabGlobalParaDadosBanco(
              configGlobal,
              configBoleto?.nomeBeneficiario || nomeCondominio,
              configBoleto?.cnpjBeneficiario || ""
            )
          : input.dadosBanco;

        if (!dadosBanco) throw new Error("Dados bancarios nao configurados. Configure o portador bancario em Banco > Configuracao CNAB 240 antes de gerar remessa.");

        // Validar CNPJ do beneficiario — obrigatorio para o BTG aceitar o arquivo
        const cnpjLimpo = dadosBanco.cnpjCedente?.replace(/[.\-\/]/g, "").trim();
        if (!cnpjLimpo || cnpjLimpo === "00000000000000" || cnpjLimpo.length < 11) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "CNPJ/CPF do beneficiario nao configurado. Acesse Banco > Configuracao de Boleto, aba Dados do Beneficiario, e preencha o campo CNPJ/CPF Beneficiario antes de gerar a remessa.",
          });
        }

        const cobList = await db.select().from(cobrancas)
          .where(and(inArray(cobrancas.id, input.cobrancaIds), eq(cobrancas.condominioId, condId)));

        if (cobList.some(cobranca => cobranca.status === "em_acordo")) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Dívida formalizada em acordo: gere a remessa pelas parcelas na revisão de canal bancário." });
        }
        const devList = await db.select().from(devedores).where(eq(devedores.condominioId, condId));
        const devMap = new Map(devList.map(d => [d.id, d]));

        const { gerarArquivoRemessaCNAB240, criarRemessaCNAB } = await import("./db-cnab");

        // Incrementar sequencial global e obter nosso numero inicial
        let nossoNumeroBase = 1000000001;
        let numeroRemessa = 1;
        if (configGlobal) {
          const seq = await incrementarSequencialGlobal(cobList.length);
          nossoNumeroBase = seq.nossoNumeroInicio;
          numeroRemessa = seq.numeroSequencial;
        } else {
          const { listarRemessasCNAB: listRemessas } = await import("./db-cnab");
          const remessas = await listRemessas(condId);
          numeroRemessa = remessas.length + 1;
        }

        // Converter taxas da config global para centavos
        const taxaJurosDia = configGlobal
          ? Math.round(parseFloat(configGlobal.taxaJurosDia) * 100)
          : 33; // 0,033% ao dia = 1% ao mes
        const taxaMulta = configGlobal
          ? Math.round(parseFloat(configGlobal.taxaMulta) * 100)
          : 200; // 2,00%
        const instrucoesCaixa = configGlobal?.instrucoesCaixa
          ? configGlobal.instrucoesCaixa
              .replace("#MULTA#", `${configGlobal.taxaMulta}%`)
              .replace("#JUROS#", `${configGlobal.taxaJurosDia}% ao dia`)
          : "COBRAR JUROS DE 1% AO MES";

        const titulos = cobList.map((cob, idx) => {
          const dev = devMap.get(cob.devedorId);
          const nossoNum = cob.nossoNumero || String(nossoNumeroBase + idx).padStart(10, "0");
          return {
            cobrancaId: cob.id,
            nossoNumero: nossoNum,
            devedorNome: dev?.name || "NAO INFORMADO",
            devedorCpfCnpj: dev?.cpfCnpj || "00000000000",
            devedorEndereco: `Unidade ${dev?.unitNumber || "S/N"} ${dev?.bloco ? "Bloco " + dev.bloco : ""}`.trim(),
            devedorCidade: "SAO PAULO",
            devedorUF: "SP",
            devedorCEP: "01310100",
            valorNominal: Math.round(Number(cob.amount)),
            dataVencimento: cob.dueDate ? (() => { const raw = cob.dueDate; const iso = raw instanceof Date ? raw.toISOString() : String(raw); const [y, m, d] = iso.substring(0, 10).split('-').map(Number); return new Date(y, m - 1, d); })() : new Date(),
            dataEmissao: new Date(cob.createdAt),
            instrucao1: instrucoesCaixa,
            instrucao2: "",
            carteira: configGlobal?.carteira || "1",
            especieDocumento: configGlobal?.especieDocumento || "12",
            aceite: configGlobal?.aceite || "N",
            taxaJurosDia,
            taxaMulta,
            enviarProtesto: configGlobal ? configGlobal.enviarInstrucoesProtesto === 1 : false,
          };
        });

        const conteudo = gerarArquivoRemessaCNAB240(dadosBanco, titulos, numeroRemessa);
        const valorTotal = cobList.reduce((s, c) => s + c.amount, 0);

        // Nome do arquivo conforme padrao configurado
        const nomeArquivo = configGlobal
          ? gerarNomeArquivoRemessaGlobal(configGlobal.padraoNomeArquivo)
          : `remessa_cnab240_${condId}_${Date.now()}.rem`;

        // Salvar arquivo no S3 para permitir download posterior
        let urlArquivo: string | undefined;
        try {
          const { storagePut } = await import("./storage");
          const fileKey = `remessas-cnab/${condId}/${Date.now()}-${nomeArquivo}`;
          const { url } = await storagePut(fileKey, Buffer.from(conteudo, "utf-8"), "text/plain");
          urlArquivo = url;
        } catch (e) {
          console.error("[CNAB] Falha ao salvar remessa no S3:", e);
        }

        await criarRemessaCNAB({
          condominioId: condId,
          usuarioId: ctx.user.id,
          banco: dadosBanco.codigoBanco,
          nomeArquivo,
          urlArquivo,
          totalTitulos: titulos.length,
          valorTotal,
          nossoNumeroInicio: titulos[0]?.nossoNumero,
          nossoNumeroFim: titulos[titulos.length - 1]?.nossoNumero,
          status: "gerado",
        });

        // Salvar nossoNumero e marcar cobranças como "remessa_gerada"
        // IMPORTANTE: salvar o nossoNumero individualmente para cada cobrança
        // pois é necessário para gerar o PDF do boleto e processar o arquivo de retorno
        for (const titulo of titulos) {
          await db.update(cobrancas)
            .set({
              nossoNumero: titulo.nossoNumero,
              statusRemessa: "remessa_gerada",
            })
            .where(eq(cobrancas.id, titulo.cobrancaId));
        }

        return {
          nomeArquivo,
          conteudo,
          totalTitulos: titulos.length,
          valorTotal,
        };
      }),

    processarRetorno: protectedProcedure
      .input(z.object({
        condominioId: z.number().optional(), // opcional — 0 ou omitido = global
        nomeArquivo: z.string(),
        conteudo: z.string(),
      }))
      .mutation(async ({ input, ctx }) => {
        // Apenas o contrato legado admite sentinela 0; escopo explícito exige tenant ativo.
        const condId = await (await import("./escopo-documentos-consumidores")).resolverCondominioRetornoDocumento(ctx.user, input.condominioId);
        const { parseRetornoCNAB240, determinarNovoStatus, isLiquidacaoParcialCNAB } = await import("./db-cnab-retorno");
        const { criarRetornoCNAB } = await import("./db-cnab");
        const { gerarPixCopiaCola } = await import("./pix-emv");
        const { getConfiguracaoBoleto } = await import("./db-configuracao-boleto");
        const { getCondominioById } = await import("./db-condominios");
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { cobrancas, parcelasAcordo, acordos, retornoItens, retornosCNAB } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");

        // Parsear o arquivo de retorno com o layout real do BTG (Segmentos T e U)
        const retorno = parseRetornoCNAB240(input.conteudo);

        let pagos = 0;
        let entradas = 0;
        let cancelados = 0;
        let naoEncontrados = 0;
        let valorTotalPago = 0;

        // Salvar arquivo de retorno no S3
        let urlArquivoRetorno: string | undefined;
        try {
          const { storagePut } = await import("./storage");
          const fileKey = `retornos-cnab/${condId}/${Date.now()}-${input.nomeArquivo}`;
          const { url } = await storagePut(fileKey, Buffer.from(input.conteudo, "utf-8"), "text/plain");
          urlArquivoRetorno = url;
        } catch (e) {
          console.error("[CNAB] Falha ao salvar retorno no S3:", e);
        }

        // Criar registro do retorno no banco
        const [retornoResult] = await db.insert(retornosCNAB).values({
          condominioId: condId,
          usuarioId: ctx.user.id,
          banco: "BTG",
          nomeArquivo: input.nomeArquivo,
          urlArquivo: urlArquivoRetorno,
          totalTitulos: retorno.pares.length,
          titulosPagos: 0, // será atualizado ao final
          titulosRejeitados: 0,
          valorTotalPago: 0,
          detalhes: "{}",
        });
        const retornoId = (retornoResult as any).insertId as number;

        const itensParaInserir: any[] = [];

        for (const par of retorno.pares) {
          const { segmentoT, segmentoU } = par;
          // O retorno BTG retorna o nosso número com zeros à esquerda (20 chars: '00000000001000000007')
          // mas o banco armazena sem zeros à esquerda ('1000000007').
          // Normalizar removendo zeros à esquerda para fazer o match correto.
          const nossoNumeroRaw = segmentoT.nossoNumero;
          const nossoNumero = nossoNumeroRaw.replace(/^0+/, '') || '0';
          const novoStatus = determinarNovoStatus(segmentoT.codMovimento, segmentoT.codOcorrencia);
          const liquidacaoParcial = isLiquidacaoParcialCNAB(segmentoT.codMovimento, segmentoT.codOcorrencia);
          // Limitar ao máximo do MySQL INT para evitar overflow com arquivos externos
          const MAX_INT = 2147483647;
          const valorPago = Math.min(segmentoU.valorPago || 0, MAX_INT);
          const dataVencimento = segmentoT.dataVencimento ? new Date(segmentoT.dataVencimento) : null;
          const dataOcorrencia = segmentoU.dataOcorrencia ? new Date(segmentoU.dataOcorrencia) : null;
          const dataCredito = segmentoU.dataCredito ? new Date(segmentoU.dataCredito) : null;

          let cobrancaId: number | null = null;
          let statusAnterior: string | null = null;
          let statusProcessamento: "processado" | "nao_encontrado" | "erro" = "nao_encontrado";
          let observacao = "";

          // 1. Buscar cobrança avulsa pelo nosso número
          // Busca global: se condId=0 (remessa global), busca em todos os condomínios
          const cobrancaWhere = condId > 0
            ? and(eq(cobrancas.nossoNumero, nossoNumero), eq(cobrancas.condominioId, condId))
            : eq(cobrancas.nossoNumero, nossoNumero);
          const [cobranca] = await db
            .select()
            .from(cobrancas)
            .where(cobrancaWhere)
            .limit(1);

          if (cobranca) {
            cobrancaId = cobranca.id;
            statusAnterior = cobranca.status;

            if (liquidacaoParcial) {
              statusProcessamento = "erro";
              observacao = "Liquidação parcial CNAB — revisão manual obrigatória; nenhuma baixa foi aplicada.";
            } else if (novoStatus && cobranca.status !== novoStatus) {
              const updateData: Record<string, any> = { status: novoStatus };
              if (novoStatus === "pago") {
                updateData.paidAt = dataCredito || dataOcorrencia || new Date();
                updateData.paidAmount = valorPago || cobranca.amount;
                valorTotalPago += valorPago;
                pagos++;
              } else if (novoStatus === "em_cobranca") {
                entradas++;
              } else if (novoStatus === "cancelado") {
                cancelados++;
              }
              // Salvar Pix copia e cola do Bolepix (Segmento Y-04) se presente
              if (par.segmentoY04?.chavePix) {
                const configBoleto = await getConfiguracaoBoleto(condId);
                const condominio = await getCondominioById(condId);
                const nomeBenef = configBoleto?.nomeBeneficiario || condominio?.name || "Beneficiario";
                const pixEMV = gerarPixCopiaCola({
                  chavePix: par.segmentoY04.chavePix,
                  nomeBeneficiario: nomeBenef,
                  cidade: condominio?.city || "SAO PAULO",
                  valor: cobranca.amount,
                  txid: par.segmentoY04.txid || cobranca.nossoNumero || undefined,
                });
                updateData.pixCopiaCola = pixEMV;
              }
              await db.update(cobrancas).set(updateData).where(eq(cobrancas.id, cobranca.id));
              statusProcessamento = "processado";
              observacao = `Status alterado de '${statusAnterior}' para '${novoStatus}'`;
            } else if (cobranca.status === novoStatus) {
              // Mesmo sem mudar status, salvar Pix copia e cola se vier no retorno
              if (par.segmentoY04?.chavePix && !cobranca.pixCopiaCola) {
                const configBoleto = await getConfiguracaoBoleto(condId);
                const condominio = await getCondominioById(condId);
                const nomeBenef = configBoleto?.nomeBeneficiario || condominio?.name || "Beneficiario";
                const pixEMV = gerarPixCopiaCola({
                  chavePix: par.segmentoY04.chavePix,
                  nomeBeneficiario: nomeBenef,
                  cidade: condominio?.city || "SAO PAULO",
                  valor: cobranca.amount,
                  txid: par.segmentoY04.txid || cobranca.nossoNumero || undefined,
                });
                await db.update(cobrancas).set({ pixCopiaCola: pixEMV }).where(eq(cobrancas.id, cobranca.id));
              }
              statusProcessamento = "processado";
              observacao = `Status já era '${novoStatus}' — sem alteração`;
            } else {
              statusProcessamento = "processado";
              observacao = `Ocorrência '${segmentoT.descOcorrencia}' registrada`;
            }
          } else {
            // 2. Buscar parcela de acordo pelo nosso número
            const [parcela] = await db
              .select({
                id: parcelasAcordo.id,
                acordoId: parcelasAcordo.acordoId,
                amount: parcelasAcordo.amount,
                status: parcelasAcordo.status,
              })
              .from(parcelasAcordo)
              .innerJoin(acordos, eq(parcelasAcordo.acordoId, acordos.id))
              .where(
                condId > 0
                  ? and(eq(parcelasAcordo.nossoNumero, nossoNumero), eq(acordos.condominioId, condId))
                  : eq(parcelasAcordo.nossoNumero, nossoNumero)
              )
              .limit(1);

            if (parcela) {
              statusAnterior = parcela.status;

              // Gerar e salvar Pix copia e cola do Bolepix (Segmento Y-04) se presente
              let pixEMVParcela: string | undefined;
              if (par.segmentoY04?.chavePix) {
                const configBoleto = await getConfiguracaoBoleto(condId);
                const condominio = await getCondominioById(condId);
                const nomeBenef = configBoleto?.nomeBeneficiario || condominio?.name || "Beneficiario";
                pixEMVParcela = gerarPixCopiaCola({
                  chavePix: par.segmentoY04.chavePix,
                  nomeBeneficiario: nomeBenef,
                  cidade: condominio?.city || "SAO PAULO",
                  valor: parcela.amount,
                  txid: par.segmentoY04.txid || nossoNumero || undefined,
                });
              }

              if (liquidacaoParcial) {
                statusProcessamento = "erro";
                observacao = "Liquidação parcial CNAB — revisão manual obrigatória; nenhuma baixa foi aplicada.";
              } else if (novoStatus === "pago" && parcela.status !== "pago") {
                const dataPag = dataCredito || dataOcorrencia || new Date();
                await db.update(parcelasAcordo).set({
                  status: "pago",
                  paymentDate: dataPag,
                  statusRemessa: "retorno_recebido",
                  ...(pixEMVParcela ? { pixCopiaCola: pixEMVParcela } : {}),
                }).where(eq(parcelasAcordo.id, parcela.id));

                // Verificar se todas as parcelas do acordo foram pagas
                const todasParcelas = await db
                  .select({ status: parcelasAcordo.status })
                  .from(parcelasAcordo)
                  .where(eq(parcelasAcordo.acordoId, parcela.acordoId));
                if (todasParcelas.every(p => p.status === "pago")) {
                  await db.update(acordos).set({ status: "pago" }).where(eq(acordos.id, parcela.acordoId));
                }

                valorTotalPago += valorPago;
                pagos++;
                statusProcessamento = "processado";
                observacao = "Parcela de acordo baixada";
              } else if (novoStatus === "em_cobranca") {
                await db.update(parcelasAcordo).set({
                  statusRemessa: "enviado",
                  ...(pixEMVParcela ? { pixCopiaCola: pixEMVParcela } : {}),
                }).where(eq(parcelasAcordo.id, parcela.id));
                entradas++;
                statusProcessamento = "processado";
                observacao = "Entrada confirmada para parcela de acordo";
              } else {
                if (pixEMVParcela) {
                  await db.update(parcelasAcordo).set({ pixCopiaCola: pixEMVParcela }).where(eq(parcelasAcordo.id, parcela.id));
                }
                statusProcessamento = "processado";
                observacao = `Ocorrência '${segmentoT.descOcorrencia}' registrada para parcela de acordo`;
              }
            } else {
              naoEncontrados++;
              statusProcessamento = "nao_encontrado";
              observacao = `Título com nosso número '${nossoNumero}' não encontrado no sistema`;
            }
          }

          // Extrair dados do Bolepix (Segmento Y-04), se presente
          const segY04 = par.segmentoY04;

          itensParaInserir.push({
            retornoId,
            cobrancaId,
            nossoNumero,
            codMovimento: segmentoT.codMovimento,
            descMovimento: segmentoT.descMovimento,
            codOcorrencia: segmentoT.codOcorrencia || null,
            descOcorrencia: segmentoT.descOcorrencia || null,
            dataVencimento,
            valorTitulo: Math.min(segmentoT.valorTitulo || 0, MAX_INT),
            valorPago,
            valorLiquido: Math.min(segmentoU.valorLiquido || 0, MAX_INT),
            jurosMora: Math.min(segmentoU.jurosMora || 0, MAX_INT),
            desconto: Math.min(segmentoU.desconto || 0, MAX_INT),
            abatimento: Math.min(segmentoU.abatimento || 0, MAX_INT),
            iof: Math.min(segmentoU.iof || 0, MAX_INT),
            dataOcorrencia,
            dataCredito,
            cpfCnpjPagador: segmentoT.cpfCnpjPagador || null,
            nomePagador: segmentoT.nomePagador || null,
            statusProcessamento,
            statusAnterior,
            statusNovo: novoStatus,
            observacao,
            // Dados do Bolepix (Segmento Y-04)
            pixTipoChave: segY04?.descTipoChavePix || null,
            pixChave: segY04?.chavePix || null,
            pixTxid: segY04?.txid || null,
          });
        }

        // Inserir todos os itens
        if (itensParaInserir.length > 0) {
          await db.insert(retornoItens).values(itensParaInserir);
        }

        // Atualizar totais do retorno
        await db.update(retornosCNAB).set({
          titulosPagos: pagos,
          titulosRejeitados: naoEncontrados,
          valorTotalPago,
          detalhes: JSON.stringify({ entradas, pagos, cancelados, naoEncontrados }),
        }).where(eq(retornosCNAB.id, retornoId));

        return {
          retornoId,
          totalTitulos: retorno.pares.length,
          entradas,
          pagos,
          cancelados,
          naoEncontrados,
          valorTotalPago,
          dataGeracao: retorno.header.dataGeracao,
          horaGeracao: retorno.header.horaGeracao,
        };
      }),

    listarItensRetorno: protectedProcedure
      .input(z.object({ retornoId: z.number(), condominioId: z.number() }))
      .query(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { retornoItens, retornosCNAB } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        const condId = await (await import("./escopo-documentos-consumidores")).resolverCondominioDocumento(ctx.user, input.condominioId, true);

        // Verificar que o retorno pertence ao condomínio
        const [retorno] = await db.select().from(retornosCNAB)
          .where(and(eq(retornosCNAB.id, input.retornoId), eq(retornosCNAB.condominioId, condId)))
          .limit(1);
        if (!retorno) throw new TRPCError({ code: "NOT_FOUND", message: "Retorno não encontrado" });

        return db.select().from(retornoItens)
          .where(eq(retornoItens.retornoId, input.retornoId))
          .orderBy(retornoItens.id);
      }),

    listarExcecoesRetorno: protectedProcedure
      .input(z.object({ condominioId: z.number().optional(), limit: z.number().min(1).max(100).default(20) }))
      .query(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { retornoItens, retornosCNAB, cobrancas, devedores, retornoExcecaoRevisoes } = await import("../drizzle/schema");
        const { and, desc, eq, inArray } = await import("drizzle-orm");
        const { classificarExcecaoRetorno } = await import("./db-cnab");
        const filtroCarteira = await (await import("./escopo-explicito")).prepararFiltroCarteira(ctx.user, input.condominioId);
        const adminPodeVerTodos = ["admin", "advogado"].includes(ctx.user.role) && !input.condominioId;
        const condominioId = adminPodeVerTodos ? undefined : (["admin", "advogado"].includes(ctx.user.role) ? input.condominioId : ctx.user.condominioId);
        if (!filtroCarteira && !adminPodeVerTodos && !condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Condomínio não especificado" });

        const condicoes = [inArray(retornoItens.statusProcessamento, ["nao_encontrado", "erro"] as const)];
        if (filtroCarteira) condicoes.push(inArray(retornosCNAB.condominioId, filtroCarteira.condominioIds));
        else if (condominioId) condicoes.push(eq(retornosCNAB.condominioId, condominioId));

        const itens = await db.select({
          id: retornoItens.id,
          retornoId: retornoItens.retornoId,
          nomeArquivo: retornosCNAB.nomeArquivo,
          condominioId: retornosCNAB.condominioId,
          nossoNumero: retornoItens.nossoNumero,
          descMovimento: retornoItens.descMovimento,
          descOcorrencia: retornoItens.descOcorrencia,
          statusProcessamento: retornoItens.statusProcessamento,
          observacao: retornoItens.observacao,
          valorTitulo: retornoItens.valorTitulo,
          valorPago: retornoItens.valorPago,
          dataOcorrencia: retornoItens.dataOcorrencia,
          devedorNome: devedores.name,
          cobrancaId: retornoItens.cobrancaId,
        })
          .from(retornoItens)
          .innerJoin(retornosCNAB, eq(retornoItens.retornoId, retornosCNAB.id))
          .leftJoin(cobrancas, eq(retornoItens.cobrancaId, cobrancas.id))
          .leftJoin(devedores, eq(cobrancas.devedorId, devedores.id))
          .where(and(...condicoes))
          .orderBy(desc(retornoItens.createdAt))
          .limit(input.limit);

        const ids = itens.map((item) => item.id);
        const revisoes = ids.length > 0
          ? await db.select().from(retornoExcecaoRevisoes)
            .where(inArray(retornoExcecaoRevisoes.retornoItemId, ids))
            .orderBy(desc(retornoExcecaoRevisoes.id))
          : [];
        const ultimaRevisaoPorItem = new Map<number, typeof revisoes[number]>();
        for (const revisao of revisoes) {
          if (!ultimaRevisaoPorItem.has(revisao.retornoItemId)) ultimaRevisaoPorItem.set(revisao.retornoItemId, revisao);
        }

        return itens.map((item) => ({
          ...item,
          gravidade: classificarExcecaoRetorno({
            statusProcessamento: item.statusProcessamento as "nao_encontrado" | "erro",
            valorPago: item.valorPago,
          }),
          revisao: ultimaRevisaoPorItem.get(item.id) ?? null,
        }));
      }),

    // Registra decisão de revisão humana. Esta procedure não altera cobrança, acordo ou baixa financeira.
    revisarExcecaoRetorno: protectedProcedure
      .input(z.object({
        retornoItemId: z.number().int().positive(),
        acao: z.enum(["em_revisao", "ignorada", "demanda_criada"]),
        justificativa: z.string().trim().min(3).max(2000),
        demandaId: z.number().int().positive().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        if (input.acao === "demanda_criada" && !input.demandaId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Informe a demanda criada para concluir esta revisão" });
        }
        const { validarDecisaoManual } = await import("./revisao-excecao-cnab");
        validarDecisaoManual(input.acao, input.demandaId);
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { retornoItens, retornosCNAB, retornoExcecaoRevisoes } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [item] = await db.select({ id: retornoItens.id, condominioId: retornosCNAB.condominioId })
          .from(retornoItens)
          .innerJoin(retornosCNAB, eq(retornoItens.retornoId, retornosCNAB.id))
          .where(eq(retornoItens.id, input.retornoItemId))
          .limit(1);
        if (!item) throw new TRPCError({ code: "NOT_FOUND", message: "Exceção não encontrada" });
        const escopoValidado = await (await import("./escopo-documentos-consumidores")).validarTenantDocumentoExplicito(ctx.user, item.condominioId);
        if (!escopoValidado && !["admin", "advogado"].includes(ctx.user.role) && ctx.user.condominioId !== item.condominioId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Sem permissão para revisar esta exceção" });
        }

        const [registro] = await db.insert(retornoExcecaoRevisoes).values({
          retornoItemId: input.retornoItemId,
          acao: input.acao,
          justificativa: input.justificativa,
          demandaId: input.demandaId,
          decididoPorId: ctx.user.id,
          decididoPorNome: ctx.user.name ?? ctx.user.email ?? null,
        });
        return { id: (registro as any).insertId, baixaAutomatica: false };
      }),

    // Lista parcelas de acordo pendentes de remessa (statusRemessa = nao_enviado)
    // Resolve carteira no handler após o parse do input, sem depender do
    // condomínio principal que o middleware condominial legado lê antes do parse.
    listarParcelasParaRemessa: protectedProcedure
      .input(z.object({
        condominioId: z.number(),
        diasAVencer: z.number().min(1).max(365).default(30),
      }))
      .query(async ({ input, ctx }) => {
        const condId = await (await import("./tenant-guard")).resolveCondominioEfetivo(ctx.user, input.condominioId);
        if (condId === undefined) throw new TRPCError({ code: "BAD_REQUEST", message: "Selecione um condomínio." });
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { parcelasAcordo, acordos, devedores } = await import("../drizzle/schema");
        const { eq, and, lte, or } = await import("drizzle-orm");

        const dataLimite = new Date();
        dataLimite.setDate(dataLimite.getDate() + input.diasAVencer);

        const rows = await db
          .select({
            parcelaId: parcelasAcordo.id,
            acordoId: parcelasAcordo.acordoId,
            installmentNumber: parcelasAcordo.installmentNumber,
            amount: parcelasAcordo.amount,
            dueDate: parcelasAcordo.dueDate,
            nossoNumero: parcelasAcordo.nossoNumero,
            statusRemessa: parcelasAcordo.statusRemessa,
            remessaId: parcelasAcordo.remessaId,
            statusParcela: parcelasAcordo.status,
            devedorId: devedores.id,
            devedorNome: devedores.name,
            devedorCpfCnpj: devedores.cpfCnpj,
            devedorPhone: devedores.phone,
            condominioId: acordos.condominioId,
          })
          .from(parcelasAcordo)
          .innerJoin(acordos, eq(parcelasAcordo.acordoId, acordos.id))
          .innerJoin(devedores, eq(acordos.devedorId, devedores.id))
          .where(
            and(
              eq(acordos.condominioId, condId),
              eq(acordos.status, "ativo"),
              or(eq(parcelasAcordo.status, "pendente"), eq(parcelasAcordo.status, "atrasado")),
              lte(parcelasAcordo.dueDate, dataLimite)
            )
          )
          .orderBy(parcelasAcordo.dueDate);

        return (await import("./btg-canais-cnab")).enriquecerFilaCnab(db, rows);
      }),

    // Gera arquivo de remessa CNAB 240 a partir de parcelas de acordo selecionadas
    gerarRemessaAcordos: protectedProcedure
      .input(z.object({
        condominioId: z.number().int().positive(),
        parcelaIds: z.array(z.number().int().positive()).min(1).max(500),
      }))
      .mutation(async ({ input, ctx }) => {
        const { resolveCondominioEfetivo } = await import("./tenant-guard");
        const condId = await resolveCondominioEfetivo(ctx.user, input.condominioId);
        const { gerarRemessaAcordosCnab } = await import("./btg-canais-cnab");
        return gerarRemessaAcordosCnab(ctx, input.parcelaIds, condId);
      }),

    // Lista TODAS as parcelas de acordo pendentes de remessa (todos os condomínios)
    listarParcelasParaRemessaGlobal: protectedProcedure
      .input(z.object({}))
      .query(async ({ ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { parcelasAcordo, acordos, devedores, condominios } = await import("../drizzle/schema");
        const { eq, and, inArray, or } = await import("drizzle-orm");

        const { condominiosPermitidosFilaCnab, enriquecerFilaCnab } = await import("./btg-canais-cnab");
        const permitidos = await condominiosPermitidosFilaCnab(ctx.user);
        if (permitidos && !permitidos.length) return [];
        const rows = await db
          .select({
            parcelaId: parcelasAcordo.id,
            acordoId: parcelasAcordo.acordoId,
            installmentNumber: parcelasAcordo.installmentNumber,
            amount: parcelasAcordo.amount,
            dueDate: parcelasAcordo.dueDate,
            nossoNumero: parcelasAcordo.nossoNumero,
            statusRemessa: parcelasAcordo.statusRemessa,
            remessaId: parcelasAcordo.remessaId,
            statusParcela: parcelasAcordo.status,
            devedorId: devedores.id,
            devedorNome: devedores.name,
            devedorCpfCnpj: devedores.cpfCnpj,
            condominioId: acordos.condominioId,
            condominioNome: condominios.name,
          })
          .from(parcelasAcordo)
          .innerJoin(acordos, eq(parcelasAcordo.acordoId, acordos.id))
          .innerJoin(devedores, eq(acordos.devedorId, devedores.id))
          .innerJoin(condominios, eq(acordos.condominioId, condominios.id))
          .where(
            and(
              eq(acordos.status, "ativo"),
              or(eq(parcelasAcordo.status, "pendente"), eq(parcelasAcordo.status, "atrasado")),
              permitidos ? inArray(acordos.condominioId, permitidos) : undefined
            )
          )
          .orderBy(parcelasAcordo.dueDate);

        return enriquecerFilaCnab(db, rows);
      }),

    // Lista todos os acordos ativos com TODAS as suas parcelas (inclusive futuras/bloqueadas)
    listarAcordosComTodasParcelas: protectedProcedure
      .input(z.object({}))
      .query(async ({ ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { parcelasAcordo, acordos, devedores, condominios } = await import("../drizzle/schema");
        const { eq, and, ne } = await import("drizzle-orm");

        const { condominiosPermitidosFilaCnab } = await import("./btg-canais-cnab");
        const permitidos = await condominiosPermitidosFilaCnab(ctx.user);
        if (permitidos && !permitidos.length) return [];
        const { inArray } = await import("drizzle-orm");
        // Buscar todos os acordos ativos com dados do devedor e condomínio
        const acordosAtivos = await db
          .select({
            acordoId: acordos.id,
            acordoStatus: acordos.status,
            totalAmount: acordos.totalAmount,
            agreedAmount: acordos.agreedAmount,
            installments: acordos.installments,
            firstPaymentDate: acordos.firstPaymentDate,
            paymentFrequency: acordos.paymentFrequency,
            notes: acordos.notes,
            createdAt: acordos.createdAt,
            devedorId: devedores.id,
            devedorNome: devedores.name,
            devedorCpfCnpj: devedores.cpfCnpj,
            condominioId: condominios.id,
            condominioNome: condominios.name,
          })
          .from(acordos)
          .innerJoin(devedores, eq(acordos.devedorId, devedores.id))
          .innerJoin(condominios, eq(acordos.condominioId, condominios.id))
          .where(and(eq(acordos.status, "ativo"), permitidos ? inArray(acordos.condominioId, permitidos) : undefined))
          .orderBy(acordos.createdAt);

        if (acordosAtivos.length === 0) return [];

        // Buscar todas as parcelas de todos os acordos ativos
        const acordoIds = acordosAtivos.map(a => a.acordoId);
        const todasParcelas = await db
          .select()
          .from(parcelasAcordo)
          .where(inArray(parcelasAcordo.acordoId, acordoIds))
          .orderBy(parcelasAcordo.acordoId, parcelasAcordo.installmentNumber);

        const { idsComEmissaoV2 } = await import("./btg-canais");
        const emitidas = await idsComEmissaoV2(db, todasParcelas.map(p => p.id));
        const { avaliarElegibilidadeCanalParcela } = await import("../shared/btg-canais");
        // Agrupar parcelas por acordo
        const parcelasPorAcordo = new Map<number, typeof todasParcelas>();
        for (const p of todasParcelas) {
          if (!parcelasPorAcordo.has(p.acordoId)) parcelasPorAcordo.set(p.acordoId, []);
          parcelasPorAcordo.get(p.acordoId)!.push(p);
        }

        // Montar resultado com parcelas enriquecidas com status de liberação
        return acordosAtivos.map(acordo => {
          const parcelas = (parcelasPorAcordo.get(acordo.acordoId) || []).map((p, idx, arr) => {
            // Determinar status de liberação da parcela
            const parcelaAnterior = idx > 0 ? arr[idx - 1] : null;
            const anteriorPaga = !parcelaAnterior || parcelaAnterior.status === "pago";
            const isVencida = new Date(p.dueDate) < new Date() && p.status === "pendente";

            let statusLiberacao: string;
            let motivoBloqueio: string | null = null;

            if (p.status === "pago") {
              statusLiberacao = "liquidada";
            } else if (p.status === "cancelado") {
              statusLiberacao = "cancelada";
            } else if (p.statusRemessa === "enviado" || p.statusRemessa === "retorno_recebido") {
              statusLiberacao = "enviada_banco";
            } else if (p.statusRemessa === "remessa_gerada") {
              statusLiberacao = "em_remessa";
            } else if (!anteriorPaga) {
              statusLiberacao = "aguardando_liberacao";
              motivoBloqueio = `Aguardando pagamento da parcela ${parcelaAnterior!.installmentNumber}`;
            } else if (isVencida) {
              statusLiberacao = "vencida";
            } else {
              statusLiberacao = "disponivel";
            }

            const elegibilidadeCnab = avaliarElegibilidadeCanalParcela({ ...p, btgEmissaoV2Existente: emitidas.has(p.id) }, "cnab240");
            if (!elegibilidadeCnab.elegivel && !["liquidada", "cancelada", "em_remessa", "enviada_banco"].includes(statusLiberacao)) {
              statusLiberacao = "bloqueada_canal";
              motivoBloqueio = elegibilidadeCnab.motivo;
            }
            return {
              ...p,
              elegivelCnab: elegibilidadeCnab.elegivel,
              motivoBloqueioCnab: elegibilidadeCnab.motivo,
              codigoBloqueioCnab: elegibilidadeCnab.codigo,
              confirmarReservaDisponivel: elegibilidadeCnab.confirmarReservaDisponivel,
              statusLiberacao,
              motivoBloqueio,
              parcelaAnteriorNumero: parcelaAnterior?.installmentNumber ?? null,
            };
          });

          const totalParcelas = parcelas.length;
          const parcelasPagas = parcelas.filter(p => p.status === "pago").length;
          const parcelasDisponiveis = parcelas.filter(p => p.statusLiberacao === "disponivel").length;
          const parcelasEmRemessa = parcelas.filter(p => p.statusLiberacao === "em_remessa" || p.statusLiberacao === "enviada_banco").length;
          const parcelasVencidas = parcelas.filter(p => p.statusLiberacao === "vencida").length;

          return {
            ...acordo,
            parcelas,
            totalParcelas,
            parcelasPagas,
            parcelasDisponiveis,
            parcelasEmRemessa,
            parcelasVencidas,
          };
        });
      }),

    // Gera remessa CNAB 240 global (todos os condomínios) a partir de parcelas selecionadas
    gerarRemessaAcordosGlobal: protectedProcedure
      .input(z.object({
        parcelaIds: z.array(z.number().int().positive()).min(1).max(1000),
      }))
      .mutation(async ({ input, ctx }) => {
        const { gerarRemessaAcordosCnab } = await import("./btg-canais-cnab");
        return gerarRemessaAcordosCnab(ctx, input.parcelaIds);
      }),
  }),
  operacoes: router({
    // Cobrança Ativa: fila priorizada para o operador
    filaAtiva: protectedProcedure
      .input(z.object({
        condominioId: z.number().nullable().optional(),
        limite: z.number().min(1).max(200).default(50),
      }))
      .query(async ({ input, ctx }) => {
        const { buscarFilaAtiva } = await import("./db-operacoes");
        const condId = ctx.user.role === "admin"
          ? (input.condominioId ?? null)
          : (ctx.user.condominioId ?? null);
        return await buscarFilaAtiva(condId, input.limite);
      }),

    // Detalhes completos do devedor para o painel de atendimento
    devedorParaAtendimento: protectedProcedure
      .input(z.object({ devedorId: z.number() }))
      .query(async ({ input }) => {
        const { buscarDevedorParaAtendimento } = await import("./db-operacoes");
        return await buscarDevedorParaAtendimento(input.devedorId);
      }),

    // Registrar ação da cobrança ativa (tentativa)
    registrarAcaoAtiva: protectedProcedure
      .input(z.object({
        devedorId: z.number(),
        cobrancaId: z.number().nullable().optional(),
        contactType: z.enum(["telefone", "email", "pessoal", "whatsapp"]),
        result: z.enum(["sem_resposta", "promessa_pagamento", "deseja_acordo", "recusa", "outro"]),
        notes: z.string().optional(),
        nextAttemptDate: z.date().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { tentativasCobranca: tc, devedores: dev, cobrancas } = await import("../drizzle/schema");
        const { eq, and, inArray } = await import("drizzle-orm");
        // Buscar condominioId do devedor
        const devedorResult = await db.select({ condominioId: dev.condominioId }).from(dev).where(eq(dev.id, input.devedorId)).limit(1);
        const condominioId = devedorResult[0]?.condominioId ?? 0;
        // Se cobrancaId não fornecido, usar a cobrança pendente mais antiga
        let cobrancaId = input.cobrancaId ?? null;
        if (!cobrancaId) {
          const pendentes = await db.select({ id: cobrancas.id, dueDate: cobrancas.dueDate })
            .from(cobrancas)
            .where(and(eq(cobrancas.devedorId, input.devedorId), inArray(cobrancas.status, ["pendente", "em_cobranca"])))
            .limit(10);
          if (pendentes.length > 0) {
            const mais = pendentes.reduce((a, b) => (a.dueDate ?? 0) < (b.dueDate ?? 0) ? a : b);
            cobrancaId = mais.id;
          }
        }
        await db.insert(tc).values({
          devedorId: input.devedorId,
          cobrancaId: cobrancaId ?? null,
          condominioId,
          userId: ctx.user.id,
          contactType: input.contactType,
          result: input.result,
          notes: input.notes ?? null,
          nextAttemptDate: input.nextAttemptDate ?? null,
          attemptDate: new Date(),
        });
        return { ok: true };
      }),

    // Cobrança Passiva: busca devedor por CPF/nome/unidade
    buscarDevedorPassivo: protectedProcedure
      .input(z.object({
        termo: z.string().min(2),
        condominioId: z.number().nullable().optional(),
      }))
      .query(async ({ input, ctx }) => {
        const { buscarDevedorPorIdentificador } = await import("./db-operacoes");
        const condId = ctx.user.role === "admin"
          ? (input.condominioId ?? null)
          : (ctx.user.condominioId ?? null);
        return await buscarDevedorPorIdentificador(input.termo, condId);
      }),

    // Registrar contato passivo (devedor ligou/veio ao escritório)
    registrarContatoPassivo: protectedProcedure
      .input(z.object({
        devedorId: z.number(),
        cobrancaId: z.number(),
        contactType: z.enum(["telefone", "email", "pessoal", "whatsapp"]),
        result: z.enum(["sem_resposta", "promessa_pagamento", "deseja_acordo", "recusa", "outro"]),
        propostaDevedor: z.string().optional(),
        notes: z.string().optional(),
        nextAttemptDate: z.date().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { tentativasCobranca: tc, devedores: dev } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const devedorResult = await db.select({ condominioId: dev.condominioId }).from(dev).where(eq(dev.id, input.devedorId)).limit(1);
        const condominioId = devedorResult[0]?.condominioId ?? 0;
        const notesCompleto = input.propostaDevedor
          ? `[CONTATO PASSIVO] Proposta do devedor: ${input.propostaDevedor}${input.notes ? ` | Obs: ${input.notes}` : ""}`
          : `[CONTATO PASSIVO]${input.notes ? ` ${input.notes}` : ""}`;
        await db.insert(tc).values({
          devedorId: input.devedorId,
          cobrancaId: input.cobrancaId,
          condominioId,
          userId: ctx.user.id,
          contactType: input.contactType,
          result: input.result,
          notes: notesCompleto,
          nextAttemptDate: input.nextAttemptDate ?? null,
          attemptDate: new Date(),
        });
        return { ok: true };
      }),
  }),

  // ===== PORTAL DE TRANSPARÊNCIA (SÍNDICO) =====
  portal: router({
    // KPIs executivos do condomínio
    kpis: protectedProcedure
      .input(z.object({ condominioId: z.number().optional() }))
      .query(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { devedores: dev, cobrancas: cob, acordos: ac, parcelasAcordo: pa, tentativasCobranca: tc } = await import("../drizzle/schema");
        const { eq, and, gte, lt, sql, count, sum } = await import("drizzle-orm");

        const condId = await condominioDoPortal(ctx.user, input.condominioId);

        const agora = new Date();
        const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
        const inicioMesAnterior = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
        const fimMesAnterior = new Date(agora.getFullYear(), agora.getMonth(), 0);

        // Total em aberto (cobranças ativas)
        const cobAberto = await db.select({ total: sql<number>`COALESCE(SUM(amount), 0)` })
          .from(cob).where(and(eq(cob.condominioId, condId), eq(cob.status, "em_cobranca")));
        const valorEmAberto = Number(cobAberto[0]?.total ?? 0);

        // Cobranças pagas este mês
        const cobPagoMes = await db.select({ total: sql<number>`COALESCE(SUM(amount), 0)` })
          .from(cob).where(and(eq(cob.condominioId, condId), eq(cob.status, "pago"), gte(cob.updatedAt, inicioMes)));
        const valorRecuperadoMes = Number(cobPagoMes[0]?.total ?? 0);

        // Cobranças pagas mês anterior
        const cobPagoMesAnt = await db.select({ total: sql<number>`COALESCE(SUM(amount), 0)` })
          .from(cob).where(and(eq(cob.condominioId, condId), eq(cob.status, "pago"), gte(cob.updatedAt, inicioMesAnterior), lt(cob.updatedAt, inicioMes)));
        const valorRecuperadoMesAnterior = Number(cobPagoMesAnt[0]?.total ?? 0);

        // Total inadimplentes (devedores ativos)
        const devAtivos = await db.select({ total: count() })
          .from(dev).where(and(eq(dev.condominioId, condId), eq(dev.status, "ativo")));
        const totalInadimplentes = Number(devAtivos[0]?.total ?? 0);

        // Acordos ativos
        const acAtivos = await db.select({ total: count() })
          .from(ac).where(and(eq(ac.condominioId, condId), eq(ac.status, "ativo")));
        const acordosAtivos = Number(acAtivos[0]?.total ?? 0);

        // Acordos cancelados ("quebrados")
        const acQuebrados = await db.select({ total: count() })
          .from(ac).where(and(eq(ac.condominioId, condId), eq(ac.status, "cancelado")));
        const acordosQuebrados = Number(acQuebrados[0]?.total ?? 0);

        // Parcelas de acordo em atraso (vencidas e não pagas)
        const parcelasAtrasadas = await db.select({ total: count() })
          .from(pa)
          .where(and(eq(pa.status, "pendente"), lt(pa.dueDate, agora)));
        const acordosEmRisco = Number(parcelasAtrasadas[0]?.total ?? 0);

        // Cobranças em jurídico
        const cobJuridico = await db.select({ total: count() })
          .from(cob).where(and(eq(cob.condominioId, condId), eq(cob.status, "judicial")));
        const casosJuridico = Number(cobJuridico[0]?.total ?? 0);

        // Taxa de recuperação
        const totalCob = await db.select({ total: count() })
          .from(cob).where(eq(cob.condominioId, condId));
        const cobPagas = await db.select({ total: count() })
          .from(cob).where(and(eq(cob.condominioId, condId), eq(cob.status, "pago")));
        const taxaRecuperacao = Number(totalCob[0]?.total ?? 0) > 0
          ? Math.round((Number(cobPagas[0]?.total ?? 0) / Number(totalCob[0]?.total ?? 0)) * 100)
          : 0;

        // Variação mês a mês
        const variacaoRecuperacao = valorRecuperadoMesAnterior > 0
          ? Math.round(((valorRecuperadoMes - valorRecuperadoMesAnterior) / valorRecuperadoMesAnterior) * 100)
          : 0;

        // Tentativas últimos 30 dias
        const trintaDiasAtras = new Date(agora.getTime() - 30 * 24 * 60 * 60 * 1000);
        const tentativas30d = await db.select({ total: count() })
          .from(tc).where(and(eq(tc.condominioId, condId), gte(tc.attemptDate, trintaDiasAtras)));
        const tentativasUltimos30Dias = Number(tentativas30d[0]?.total ?? 0);

        return {
          valorEmAberto,
          valorRecuperadoMes,
          valorRecuperadoMesAnterior,
          variacaoRecuperacao,
          taxaRecuperacao,
          totalInadimplentes,
          acordosAtivos,
          acordosQuebrados,
          acordosEmRisco,
          casosJuridico,
          tentativasUltimos30Dias,
        };
      }),

    // Score de saúde financeira (0-100)
    score: protectedProcedure
      .input(z.object({ condominioId: z.number().optional() }))
      .query(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { devedores: dev, cobrancas: cob, acordos: ac, parcelasAcordo: pa, tentativasCobranca: tc } = await import("../drizzle/schema");
        const { eq, and, gte, lt, sql, count } = await import("drizzle-orm");

        const condId = await condominioDoPortal(ctx.user, input.condominioId);

        const agora = new Date();
        const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);

        // Critério 1: Taxa de recuperação (peso 30)
        const totalCob = await db.select({ total: count() }).from(cob).where(eq(cob.condominioId, condId));
        const cobPagas = await db.select({ total: count() }).from(cob).where(and(eq(cob.condominioId, condId), eq(cob.status, "pago")));
        const taxaRec = Number(totalCob[0]?.total ?? 0) > 0
          ? (Number(cobPagas[0]?.total ?? 0) / Number(totalCob[0]?.total ?? 0))
          : 0;
        const pontoRecuperacao = Math.round(taxaRec * 30);

        // Critério 2: Acordos ativos vs cancelados (peso 20)
        const acAtivos = await db.select({ total: count() }).from(ac).where(and(eq(ac.condominioId, condId), eq(ac.status, "ativo")));
        const acQuebrados = await db.select({ total: count() }).from(ac).where(and(eq(ac.condominioId, condId), eq(ac.status, "cancelado")));
        const totalAc = Number(acAtivos[0]?.total ?? 0) + Number(acQuebrados[0]?.total ?? 0);
        const taxaAcordos = totalAc > 0 ? (Number(acAtivos[0]?.total ?? 0) / totalAc) : 0.5;
        const pontoAcordos = Math.round(taxaAcordos * 20);

        // Critério 3: Engajamento (tentativas nos últimos 30 dias) (peso 20)
        const trintaDiasAtras = new Date(agora.getTime() - 30 * 24 * 60 * 60 * 1000);
        const tentativas30d = await db.select({ total: count() }).from(tc).where(and(eq(tc.condominioId, condId), gte(tc.attemptDate, trintaDiasAtras)));
        const engajamento = Math.min(Number(tentativas30d[0]?.total ?? 0) / 20, 1);
        const pontoEngajamento = Math.round(engajamento * 20);

        // Critério 4: Inadimplência relativa (peso 30) — menos inadimplentes = melhor
        const devAtivos = await db.select({ total: count() }).from(dev).where(and(eq(dev.condominioId, condId), eq(dev.status, "ativo")));
        const devTotal = await db.select({ total: count() }).from(dev).where(eq(dev.condominioId, condId));
        const taxaInad = Number(devTotal[0]?.total ?? 0) > 0
          ? (Number(devAtivos[0]?.total ?? 0) / Number(devTotal[0]?.total ?? 0))
          : 0;
        const pontoInadimplencia = Math.round((1 - taxaInad) * 30);

        const score = pontoRecuperacao + pontoAcordos + pontoEngajamento + pontoInadimplencia;
        const scoreLabel = score >= 80 ? "Excelente" : score >= 60 ? "Bom" : score >= 40 ? "Moderado" : "Crítico";
        const scoreColor = score >= 80 ? "green" : score >= 60 ? "blue" : score >= 40 ? "yellow" : "red";

        return {
          score: Math.min(score, 100),
          label: scoreLabel,
          color: scoreColor,
          breakdown: {
            recuperacao: pontoRecuperacao,
            acordos: pontoAcordos,
            engajamento: pontoEngajamento,
            inadimplencia: pontoInadimplencia,
          },
          insights: [
            taxaRec < 0.3 ? "Taxa de recuperação abaixo do ideal — intensifique as ações de cobrança" : null,
            taxaAcordos < 0.5 ? "Muitos acordos quebrados — revise as condições de negociação" : null,
            engajamento < 0.5 ? "Baixo engajamento de cobrança nos últimos 30 dias" : null,
            taxaInad > 0.5 ? "Alta taxa de inadimplência — considere ação jurídica para casos críticos" : null,
          ].filter(Boolean) as string[],
        };
      }),

    // Alertas inteligentes automáticos
    alertas: protectedProcedure
      .input(z.object({ condominioId: z.number().optional() }))
      .query(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { devedores: dev, cobrancas: cob, acordos: ac, parcelasAcordo: pa, tentativasCobranca: tc } = await import("../drizzle/schema");
        const { eq, and, gte, lt, sql, count, inArray } = await import("drizzle-orm");

        const condId = await condominioDoPortal(ctx.user, input.condominioId);

        const agora = new Date();
        const trintaDiasAtras = new Date(agora.getTime() - 30 * 24 * 60 * 60 * 1000);
        const seteDiasAtras = new Date(agora.getTime() - 7 * 24 * 60 * 60 * 1000);
        const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
        const inicioMesAnterior = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);

        const alertas: Array<{ tipo: string; nivel: "critico" | "atencao" | "info"; mensagem: string; icone: string }> = [];

        // Alerta 1: Devedores sem contato há 30+ dias
        const devsAtivos = await db.select({ id: dev.id }).from(dev).where(and(eq(dev.condominioId, condId), eq(dev.status, "ativo")));
        const devsIds = devsAtivos.map(d => d.id);
        if (devsIds.length > 0) {
          const { inArray: inArr } = await import("drizzle-orm");
          const devsComContato = await db.select({ devedorId: tc.devedorId })
            .from(tc).where(and(inArr(tc.devedorId, devsIds), gte(tc.attemptDate, trintaDiasAtras)));
          const devsComContatoIds = new Set(devsComContato.map(d => d.devedorId));
          const semContato = devsIds.filter(id => !devsComContatoIds.has(id)).length;
          if (semContato > 0) {
            alertas.push({ tipo: "sem_contato", nivel: "atencao", mensagem: `${semContato} devedor(es) sem contato há mais de 30 dias`, icone: "⚠️" });
          }
        }

        // Alerta 2: Parcelas de acordo vencendo nos próximos 7 dias
        const seteDiasAFrente = new Date(agora.getTime() + 7 * 24 * 60 * 60 * 1000);
        const parcelasVencendo = await db.select({ total: count() })
          .from(pa).where(and(eq(pa.status, "pendente"), gte(pa.dueDate, agora), lt(pa.dueDate, seteDiasAFrente)));
        if (Number(parcelasVencendo[0]?.total ?? 0) > 0) {
          alertas.push({ tipo: "parcelas_vencendo", nivel: "atencao", mensagem: `${parcelasVencendo[0]?.total} parcela(s) de acordo vencendo nos próximos 7 dias`, icone: "📅" });
        }

        // Alerta 3: Parcelas de acordo em atraso
        const parcelasAtrasadas2 = await db.select({ total: count() })
          .from(pa).where(and(eq(pa.status, "pendente"), lt(pa.dueDate, agora)));
        if (Number(parcelasAtrasadas2[0]?.total ?? 0) > 0) {
          alertas.push({ tipo: "acordo_risco", nivel: "critico", mensagem: `${parcelasAtrasadas2[0]?.total} parcela(s) de acordo em atraso — acordos em risco`, icone: "🚨" });
        }

        // Alerta 4: Casos em jurídico
        const juridico = await db.select({ total: count() })
          .from(cob).where(and(eq(cob.condominioId, condId), eq(cob.status, "judicial")));
        if (Number(juridico[0]?.total ?? 0) > 0) {
          alertas.push({ tipo: "juridico", nivel: "critico", mensagem: `${juridico[0]?.total} caso(s) em fase jurídica`, icone: "⚖️" });
        }

        // Alerta 5: Comparativo de recuperação mês a mês
        const cobPagoMes = await db.select({ total: sql<number>`COALESCE(SUM(amount), 0)` })
          .from(cob).where(and(eq(cob.condominioId, condId), eq(cob.status, "pago"), gte(cob.updatedAt, inicioMes)));
        const cobPagoMesAnt = await db.select({ total: sql<number>`COALESCE(SUM(amount), 0)` })
          .from(cob).where(and(eq(cob.condominioId, condId), eq(cob.status, "pago"), gte(cob.updatedAt, inicioMesAnterior), lt(cob.updatedAt, inicioMes)));
        const recMes = Number(cobPagoMes[0]?.total ?? 0);
        const recAnt = Number(cobPagoMesAnt[0]?.total ?? 0);
        if (recAnt > 0 && recMes < recAnt * 0.8) {
          const queda = Math.round(((recAnt - recMes) / recAnt) * 100);
          alertas.push({ tipo: "queda_recuperacao", nivel: "atencao", mensagem: `Taxa de recuperação caiu ${queda}% em relação ao mês anterior`, icone: "📉" });
        } else if (recMes > recAnt * 1.1 && recAnt > 0) {
          const alta = Math.round(((recMes - recAnt) / recAnt) * 100);
          alertas.push({ tipo: "alta_recuperacao", nivel: "info", mensagem: `Recuperação aumentou ${alta}% em relação ao mês anterior`, icone: "📈" });
        }

        return alertas;
      }),

    // Pipeline de devedores por status
    pipeline: protectedProcedure
      .input(z.object({ condominioId: z.number().optional() }))
      .query(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { devedores: dev, cobrancas: cob, tentativasCobranca: tc, acordos: ac } = await import("../drizzle/schema");
        const { eq, and, sql, count, max, desc } = await import("drizzle-orm");

        const condId = await condominioDoPortal(ctx.user, input.condominioId);

        const devedoresList = await db.select({
          id: dev.id,
          name: dev.name,
          cpfCnpj: dev.cpfCnpj,
          unitNumber: dev.unitNumber,
          bloco: dev.bloco,
          status: dev.status,
          createdAt: dev.createdAt,
        }).from(dev).where(eq(dev.condominioId, condId));

        const result = await Promise.all(devedoresList.map(async (d) => {
          // Valor total em aberto
          const cobAtivas = await db.select({ total: sql<number>`COALESCE(SUM(amount), 0)` })
            .from(cob).where(and(eq(cob.devedorId, d.id), eq(cob.status, "em_cobranca")));
          const valorDevido = Number(cobAtivas[0]?.total ?? 0);

          // Dias em atraso (desde a primeira cobrança ativa)
          const primeiraCob = await db.select({ dueDate: cob.dueDate })
            .from(cob).where(and(eq(cob.devedorId, d.id), eq(cob.status, "em_cobranca")))
            .orderBy(cob.dueDate).limit(1);
          const diasAtraso = primeiraCob[0]?.dueDate
            ? Math.floor((Date.now() - new Date(primeiraCob[0].dueDate).getTime()) / (1000 * 60 * 60 * 24))
            : 0;

          // Último contato
          const ultimoContato = await db.select({ attemptDate: tc.attemptDate })
            .from(tc).where(eq(tc.devedorId, d.id))
            .orderBy(desc(tc.attemptDate)).limit(1);

          // Score de recuperação (0-100 baseado em dias atraso e tentativas)
          const tentativasCount = await db.select({ total: count() }).from(tc).where(eq(tc.devedorId, d.id));
          const numTentativas = Number(tentativasCount[0]?.total ?? 0);
          const scoreBase = Math.max(0, 100 - Math.floor(diasAtraso / 3) - (numTentativas > 5 ? 20 : 0));

          // Status no pipeline
          const acordoAtivo = await db.select({ id: ac.id }).from(ac)
            .where(and(eq(ac.devedorId, d.id), eq(ac.status, "ativo"))).limit(1);
          const cobJuridico = await db.select({ id: cob.id }).from(cob)
            .where(and(eq(cob.devedorId, d.id), eq(cob.status, "judicial"))).limit(1);

          let pipelineStatus: string;
          if (d.status === "pago") pipelineStatus = "quitado";
          else if (cobJuridico.length > 0) pipelineStatus = "juridico";
          else if (acordoAtivo.length > 0) pipelineStatus = "acordo_fechado";
          else if (diasAtraso > 90) pipelineStatus = "inadimplente_critico";
          else if (numTentativas > 0) pipelineStatus = "em_negociacao";
          else pipelineStatus = "em_atraso_recente";

          return {
            id: d.id,
            name: d.name,
            cpfCnpj: d.cpfCnpj,
            unitNumber: d.unitNumber,
            bloco: d.bloco,
            status: d.status,
            createdAt: d.createdAt,
            valorDevido,
            diasAtraso,
            ultimoContato: ultimoContato[0]?.attemptDate ?? null,
            scoreRecuperacao: Math.min(Math.max(scoreBase, 0), 100),
            pipelineStatus,
          };
        }));

        return result;
      }),

    // Atualizar status do pipeline (drag-and-drop)
    atualizarPipelineStatus: protectedProcedure
      .input(z.object({
        devedorId: z.number(),
        novoStatus: z.enum(["em_atraso_recente", "em_negociacao", "acordo_fechado", "inadimplente_critico", "juridico", "quitado"]),
      }))
      .mutation(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { devedores: dev, cobrancas: cob } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");

        // Só altera devedores de condomínios que o usuário pode acessar.
        const { assertDevedorAcessivel } = await import("./tenant-guard");
        await assertDevedorAcessivel(ctx.user, input.devedorId);

        // Mapear status do pipeline para status do devedor
        const statusDevedor: "pago" | "ativo" | "acordo" = input.novoStatus === "quitado" ? "pago" : "ativo";
        await db.update(dev).set({ status: statusDevedor, updatedAt: new Date() }).where(eq(dev.id, input.devedorId));

        // Se juridico, atualizar cobranças
        if (input.novoStatus === "juridico") {
          await db.update(cob).set({ status: "judicial", updatedAt: new Date() }).where(eq(cob.devedorId, input.devedorId));
        }

        return { ok: true };
      }),
  }),

  // ============================================================
  // ROUTER EXECUTIVO — Plataforma de Performance de Recuperação
  // ============================================================
  executivo: router({
    // Carteira em aberto por tempo de atraso (painel do administrador).
    // Valor original das cobranças, sem juros e correção.
    carteiraEmAberto: adminProcedure.query(async () => {
      const db = await (await import("./db")).getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
      const { cobrancas: cob, condominios: cond } = await import("../drizzle/schema");
      const { inArray } = await import("drizzle-orm");
      const { STATUS_CARTEIRA, agregarCarteira } = await import("../shared/carteira");
      const [linhas, nomes] = await Promise.all([
        db.select({ devedorId: cob.devedorId, condominioId: cob.condominioId, amount: cob.amount, status: cob.status, dueDate: cob.dueDate })
          .from(cob)
          .where(inArray(cob.status, [...STATUS_CARTEIRA])),
        db.select({ id: cond.id, name: cond.name }).from(cond),
      ]);
      return agregarCarteira(linhas, new Map(nomes.map((c) => [c.id, c.name])));
    }),
    // KPIs estratégicos do dono da operação
    kpisEstrategicos: adminProcedure
      .input(z.object({
        periodo: z.enum(["hoje", "semana", "mes", "trimestre"]).default("mes"),
      }))
      .query(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { devedores: dev, cobrancas: cob, acordos: ac, parcelasAcordo: pa, tentativasCobranca: tc, users } = await import("../drizzle/schema");
        const { eq, and, gte, lte, count, sum, avg, sql, inArray, isNotNull } = await import("drizzle-orm");

        const now = new Date();
        let dataInicio: Date;
        let dataInicioAnterior: Date;
        let dataFimAnterior: Date;

        if (input.periodo === "hoje") {
          dataInicio = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          dataInicioAnterior = new Date(dataInicio.getTime() - 86400000);
          dataFimAnterior = new Date(dataInicio.getTime() - 1);
        } else if (input.periodo === "semana") {
          const day = now.getDay();
          dataInicio = new Date(now.getTime() - day * 86400000);
          dataInicio.setHours(0, 0, 0, 0);
          dataInicioAnterior = new Date(dataInicio.getTime() - 7 * 86400000);
          dataFimAnterior = new Date(dataInicio.getTime() - 1);
        } else if (input.periodo === "trimestre") {
          const mesAtual = now.getMonth();
          const inicioTrimestre = Math.floor(mesAtual / 3) * 3;
          dataInicio = new Date(now.getFullYear(), inicioTrimestre, 1);
          dataInicioAnterior = new Date(now.getFullYear(), inicioTrimestre - 3, 1);
          dataFimAnterior = new Date(dataInicio.getTime() - 1);
        } else {
          // mes
          dataInicio = new Date(now.getFullYear(), now.getMonth(), 1);
          dataInicioAnterior = new Date(now.getFullYear(), now.getMonth() - 1, 1);
          dataFimAnterior = new Date(dataInicio.getTime() - 1);
        }

        // Parcelas pagas, pela data do pagamento (paymentDate; createdAt só em registros sem data).
        const { somarHonorarios, honorariosTotaisDoAcordo } = await import("../shared/honorarios");
        type AcordoHonorarios = import("../shared/honorarios").AcordoHonorarios;
        const { or, isNull } = await import("drizzle-orm");
        const { acordoCobrancas: acc } = await import("../drizzle/schema");
        const inicioHistorico = new Date(now.getFullYear(), now.getMonth() - 5, 1);
        const desde = dataInicioAnterior < inicioHistorico ? dataInicioAnterior : inicioHistorico;
        const pagasRows = await db.select({
          acordoId: pa.acordoId,
          amount: pa.amount,
          paymentDate: pa.paymentDate,
          createdAt: pa.createdAt,
        })
          .from(pa)
          .where(and(
            eq(pa.status, "pago"),
            or(gte(pa.paymentDate, desde), and(isNull(pa.paymentDate), gte(pa.createdAt, desde))),
          ));
        const pagas = pagasRows.map(r => ({ ...r, pagoEm: (r.paymentDate ?? r.createdAt).getTime() }));
        const pagasEntre = (inicio: Date, fim?: Date) =>
          pagas.filter(r => r.pagoEm >= inicio.getTime() && (fim === undefined || r.pagoEm <= fim.getTime()));
        const variacao = (atual: number, anterior: number) =>
          anterior > 0 ? Math.round(((atual - anterior) / anterior) * 100) : 0;

        // Previsão de receita: parcelas pendentes de acordos ativos
        // Acordo cancelado (quebrado, consolidado ou cancelado por atraso) não gera receita futura,
        // mesmo que parcelas antigas tenham ficado como pendentes.
        const parcelasPendentes = await db.select({ acordoId: pa.acordoId, amount: pa.amount })
          .from(pa)
          .innerJoin(ac, eq(pa.acordoId, ac.id))
          .where(and(eq(pa.status, "pendente"), eq(ac.status, "ativo")));

        // Honorário integral (sem desconto) de cada acordo envolvido, distribuído pelas parcelas.
        const acordoIds = Array.from(new Set([...pagas, ...parcelasPendentes].map(r => r.acordoId)));
        const honorariosPorAcordo = new Map<number, AcordoHonorarios>();
        for (let i = 0; i < acordoIds.length; i += 500) {
          const lote = acordoIds.slice(i, i + 500);
          const [parcelasLote, acordosLote, vinculosLote] = await Promise.all([
            db.select({ acordoId: pa.acordoId, amount: pa.amount, snapshotHonorarios: pa.snapshotHonorarios, snapshotPrincipal: pa.snapshotPrincipal })
              .from(pa).where(inArray(pa.acordoId, lote)),
            db.select({ id: ac.id, installments: ac.installments, createdAt: ac.createdAt })
              .from(ac).where(inArray(ac.id, lote)),
            db.select({ acordoId: acc.acordoId, total: sum(acc.valorOriginal) })
              .from(acc).where(inArray(acc.acordoId, lote)).groupBy(acc.acordoId),
          ]);
          const acordoPorId = new Map(acordosLote.map(r => [r.id, r]));
          const vinculosPorId = new Map(vinculosLote.map(r => [r.acordoId, Number(r.total ?? 0)]));
          for (const id of lote) {
            const parcelasDoAcordo = parcelasLote.filter(r => r.acordoId === id);
            const comSnapshot = parcelasDoAcordo.find(r => r.snapshotHonorarios !== null);
            honorariosPorAcordo.set(id, {
              valorParcelas: parcelasDoAcordo.reduce((s, r) => s + Number(r.amount ?? 0), 0),
              honorarios: honorariosTotaisDoAcordo({
                snapshotsHonorarios: parcelasDoAcordo.map(r => r.snapshotHonorarios),
                snapshotPrincipal: comSnapshot?.snapshotPrincipal ?? null,
                installments: acordoPorId.get(id)?.installments ?? null,
                principalVinculos: vinculosPorId.get(id) ?? null,
                criadoEm: acordoPorId.get(id)?.createdAt ?? null,
              }),
            });
          }
        }

        const resumoAtual = somarHonorarios(pagasEntre(dataInicio), honorariosPorAcordo);
        const resumoAnterior = somarHonorarios(pagasEntre(dataInicioAnterior, dataFimAnterior), honorariosPorAcordo);
        const valorRecuperado = resumoAtual.valor;
        const valorRecuperadoAnt = resumoAnterior.valor;
        const variacaoRecuperacao = variacao(valorRecuperado, valorRecuperadoAnt);
        const honorariosRecebidos = resumoAtual.honorarios;
        const variacaoHonorarios = variacao(honorariosRecebidos, resumoAnterior.honorarios);
        const parcelasPagasSemComposicao = resumoAtual.semComposicao;

        // Acordos fechados no período (sem os cancelados: consolidação conta só o acordo novo)
        const { ne } = await import("drizzle-orm");
        const acordosFechados = await db.select({ qtd: count(ac.id), total: sum(ac.agreedAmount) })
          .from(ac)
          .where(and(gte(ac.createdAt, dataInicio), ne(ac.status, "cancelado")));
        const qtdAcordos = Number(acordosFechados[0]?.qtd ?? 0);
        const ticketMedio = qtdAcordos > 0 ? Math.round(Number(acordosFechados[0]?.total ?? 0) / qtdAcordos) : 0;

        // Acordos fechados período anterior
        const acordosFechadosAnt = await db.select({ qtd: count(ac.id) })
          .from(ac)
          .where(and(gte(ac.createdAt, dataInicioAnterior), lte(ac.createdAt, dataFimAnterior), ne(ac.status, "cancelado")));
        const variacaoAcordos = Number(acordosFechadosAnt[0]?.qtd ?? 0) > 0
          ? Math.round(((qtdAcordos - Number(acordosFechadosAnt[0]?.qtd ?? 0)) / Number(acordosFechadosAnt[0]?.qtd ?? 0)) * 100)
          : 0;

        // Total de devedores ativos
        const totalDevedores = await db.select({ qtd: count(dev.id) }).from(dev).where(eq(dev.status, "ativo"));
        const totalInadimplentes = Number(totalDevedores[0]?.qtd ?? 0);

        // Devedores pagos no período
        const devedoresPagos = await db.select({ qtd: count(dev.id) })
          .from(dev)
          .where(and(eq(dev.status, "pago"), gte(dev.updatedAt, dataInicio)));
        const qtdPagos = Number(devedoresPagos[0]?.qtd ?? 0);
        const taxaRecuperacao = totalInadimplentes + qtdPagos > 0
          ? Math.round((qtdPagos / (totalInadimplentes + qtdPagos)) * 100)
          : 0;

        // Tentativas no período
        const tentativas = await db.select({ qtd: count(tc.id) })
          .from(tc)
          .where(gte(tc.attemptDate, dataInicio));
        const qtdTentativas = Number(tentativas[0]?.qtd ?? 0);

        const resumoPendentes = somarHonorarios(parcelasPendentes, honorariosPorAcordo);
        const previsaoReceita = resumoPendentes.valor;
        const qtdParcelasPendentes = parcelasPendentes.length;
        const honorariosPrevistos = resumoPendentes.honorarios;

        // Acordos em risco (atrasados)
        const acordosAtrasados = await db.select({ qtd: count(ac.id) })
          .from(ac)
          .where(eq(ac.status, "ativo"));
        // Parcelas atrasadas (somente de acordos ativos)
        const parcelasAtrasadas = await db.select({ qtd: count(pa.id), total: sum(pa.amount) })
          .from(pa)
          .innerJoin(ac, eq(pa.acordoId, ac.id))
          .where(and(eq(pa.status, "atrasado"), eq(ac.status, "ativo")));
        const qtdParcelasAtrasadas = Number(parcelasAtrasadas[0]?.qtd ?? 0);
        const valorParcelasAtrasadas = Number(parcelasAtrasadas[0]?.total ?? 0);

        // Série histórica dos últimos 6 meses para mini gráfico
        const historico: { mes: string; valor: number }[] = [];
        const historicoHonorarios: { mes: string; valor: number }[] = [];
        for (let i = 5; i >= 0; i--) {
          const mesInicio = new Date(now.getFullYear(), now.getMonth() - i, 1);
          const mesFim = new Date(new Date(now.getFullYear(), now.getMonth() - i + 1, 1).getTime() - 1);
          const mes = mesInicio.toLocaleDateString("pt-BR", { month: "short", year: "2-digit" });
          const resumoMes = somarHonorarios(pagasEntre(mesInicio, mesFim), honorariosPorAcordo);
          historico.push({ mes, valor: resumoMes.valor });
          historicoHonorarios.push({ mes, valor: resumoMes.honorarios });
        }

        return {
          valorRecuperado,
          variacaoRecuperacao,
          qtdAcordos,
          variacaoAcordos,
          ticketMedio,
          taxaRecuperacao,
          totalInadimplentes,
          qtdTentativas,
          previsaoReceita,
          qtdParcelasPendentes,
          qtdParcelasAtrasadas,
          valorParcelasAtrasadas,
          historico,
          honorariosRecebidos,
          variacaoHonorarios,
          parcelasPagasSemComposicao,
          honorariosPrevistos,
          historicoHonorarios,
          periodo: input.periodo,
        };
      }),

    // Funil de cobrança
    funilCobranca: adminProcedure
      .input(z.object({ condominioId: z.number().optional() }))
      .query(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { devedores: dev, cobrancas: cob, acordos: ac, tentativasCobranca: tc } = await import("../drizzle/schema");
        const { eq, and, count, inArray, sql } = await import("drizzle-orm");

        const whereCondominio = input.condominioId ? eq(dev.condominioId, input.condominioId) : undefined;

        const totalDevedores = await db.select({ qtd: count(dev.id) }).from(dev)
          .where(whereCondominio);
        const total = Number(totalDevedores[0]?.qtd ?? 0);

        // Contatados: pelo menos 1 tentativa
        const contatados = await db.select({ qtd: sql<number>`COUNT(DISTINCT ${tc.devedorId})` })
          .from(tc)
          .innerJoin(dev, eq(tc.devedorId, dev.id))
          .where(whereCondominio ? eq(dev.condominioId, input.condominioId!) : sql`1=1`);
        const qtdContatados = Number(contatados[0]?.qtd ?? 0);

        // Em negociação: tentativa com resultado deseja_acordo
        const emNegociacao = await db.select({ qtd: sql<number>`COUNT(DISTINCT ${tc.devedorId})` })
          .from(tc)
          .innerJoin(dev, eq(tc.devedorId, dev.id))
          .where(and(
            eq(tc.result, "deseja_acordo"),
            whereCondominio ? eq(dev.condominioId, input.condominioId!) : sql`1=1`
          ));
        const qtdNegociacao = Number(emNegociacao[0]?.qtd ?? 0);

        // Proposta enviada: cobrança em_negociacao
        const proposta = await db.select({ qtd: sql<number>`COUNT(DISTINCT ${cob.devedorId})` })
          .from(cob)
          .innerJoin(dev, eq(cob.devedorId, dev.id))
          .where(and(
            eq(cob.status, "em_negociacao"),
            whereCondominio ? eq(dev.condominioId, input.condominioId!) : sql`1=1`
          ));
        const qtdProposta = Number(proposta[0]?.qtd ?? 0);

        // Acordo fechado: acordos ativos
        const acordoFechado = await db.select({ qtd: sql<number>`COUNT(DISTINCT ${ac.devedorId})` })
          .from(ac)
          .innerJoin(dev, eq(ac.devedorId, dev.id))
          .where(and(
            eq(ac.status, "ativo"),
            whereCondominio ? eq(dev.condominioId, input.condominioId!) : sql`1=1`
          ));
        const qtdAcordoFechado = Number(acordoFechado[0]?.qtd ?? 0);

        // Pagos: devedores com status pago
        const pagos = await db.select({ qtd: count(dev.id) }).from(dev)
          .where(and(
            eq(dev.status, "pago"),
            whereCondominio ? eq(dev.condominioId, input.condominioId!) : sql`1=1`
          ));
        const qtdPagos = Number(pagos[0]?.qtd ?? 0);

        // Perdidos: judicial
        const perdidos = await db.select({ qtd: sql<number>`COUNT(DISTINCT ${cob.devedorId})` })
          .from(cob)
          .innerJoin(dev, eq(cob.devedorId, dev.id))
          .where(and(
            eq(cob.status, "judicial"),
            whereCondominio ? eq(dev.condominioId, input.condominioId!) : sql`1=1`
          ));
        const qtdPerdidos = Number(perdidos[0]?.qtd ?? 0);

        const conv = (a: number, b: number) => b > 0 ? Math.round((a / b) * 100) : 0;

        return [
          { etapa: "Total de Devedores", qtd: total,            conv: 100,                         cor: "#6366f1" },
          { etapa: "Contatados",         qtd: qtdContatados,   conv: conv(qtdContatados, total),   cor: "#3b82f6" },
          { etapa: "Em Negociação",      qtd: qtdNegociacao,   conv: conv(qtdNegociacao, qtdContatados), cor: "#f59e0b" },
          { etapa: "Proposta Enviada",   qtd: qtdProposta,     conv: conv(qtdProposta, qtdNegociacao),  cor: "#f97316" },
          { etapa: "Acordo Fechado",     qtd: qtdAcordoFechado,conv: conv(qtdAcordoFechado, qtdProposta), cor: "#22c55e" },
          { etapa: "Pagos",              qtd: qtdPagos,        conv: conv(qtdPagos, qtdAcordoFechado),  cor: "#10b981" },
          { etapa: "Perdidos/Judicial",  qtd: qtdPerdidos,     conv: conv(qtdPerdidos, total),     cor: "#ef4444" },
        ];
      }),

    // Produtividade da equipe
    produtividadeEquipe: adminProcedure
      .input(z.object({
        periodo: z.enum(["hoje", "semana", "mes"]).default("mes"),
      }))
      .query(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { users, tentativasCobranca: tc, acordos: ac, parcelasAcordo: pa } = await import("../drizzle/schema");
        const { eq, and, gte, count, sum, sql } = await import("drizzle-orm");

        const now = new Date();
        let dataInicio: Date;
        if (input.periodo === "hoje") {
          dataInicio = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        } else if (input.periodo === "semana") {
          dataInicio = new Date(now.getTime() - 7 * 86400000);
        } else {
          dataInicio = new Date(now.getFullYear(), now.getMonth(), 1);
        }

        // Buscar colaboradores
        const colaboradores = await db.select({ id: users.id, name: users.name, role: users.role })
          .from(users)
          .where(eq(users.role, "cobrador"));

        const resultado = await Promise.all(colaboradores.map(async (col) => {
          // Tentativas no período
          const tentativas = await db.select({
            total: count(tc.id),
            whatsapp: sql<number>`SUM(CASE WHEN ${tc.contactType} = 'whatsapp' THEN 1 ELSE 0 END)`,
            telefone: sql<number>`SUM(CASE WHEN ${tc.contactType} = 'telefone' THEN 1 ELSE 0 END)`,
            email: sql<number>`SUM(CASE WHEN ${tc.contactType} = 'email' THEN 1 ELSE 0 END)`,
            promessas: sql<number>`SUM(CASE WHEN ${tc.result} = 'promessa_pagamento' THEN 1 ELSE 0 END)`,
            acordos_desejados: sql<number>`SUM(CASE WHEN ${tc.result} = 'deseja_acordo' THEN 1 ELSE 0 END)`,
          })
            .from(tc)
            .where(and(eq(tc.userId, col.id), gte(tc.attemptDate, dataInicio)));

          const t = tentativas[0];
          const totalTentativas = Number(t?.total ?? 0);
          const qtdWhatsapp = Number(t?.whatsapp ?? 0);
          const qtdTelefone = Number(t?.telefone ?? 0);
          const qtdEmail = Number(t?.email ?? 0);
          const qtdPromessas = Number(t?.promessas ?? 0);
          const qtdAcordosDesejados = Number(t?.acordos_desejados ?? 0);

          // Acordos fechados no período
          const acordosFechados = await db.select({ qtd: count(ac.id), total: sum(ac.agreedAmount) })
            .from(ac)
            .innerJoin(tc, eq(ac.devedorId, tc.devedorId))
            .where(and(eq(tc.userId, col.id), gte(ac.createdAt, dataInicio), sql`${ac.status} <> 'cancelado'`));
          const qtdAcordos = Number(acordosFechados[0]?.qtd ?? 0);
          const valorRecuperado = Number(acordosFechados[0]?.total ?? 0);

          // Taxa de conversão
          const taxaConversao = totalTentativas > 0 ? Math.round((qtdAcordos / totalTentativas) * 100) : 0;

          // Score gamificado (0-100)
          const score = Math.min(100, Math.round(
            (taxaConversao * 0.35) +
            (Math.min(totalTentativas / 50, 1) * 25) +
            (Math.min(qtdAcordos / 10, 1) * 25) +
            (Math.min(valorRecuperado / 1000000, 1) * 15)
          ));

          // Badge
          const badge = score >= 85 ? "🏆 Top Performer" :
            score >= 70 ? "⭐ Alta Performance" :
            score >= 50 ? "📈 Em Crescimento" :
            score >= 30 ? "⚠️ Precisa Melhorar" : "🔴 Baixa Produtividade";

          return {
            id: col.id,
            nome: col.name ?? "Colaborador",
            totalTentativas,
            qtdWhatsapp,
            qtdTelefone,
            qtdEmail,
            qtdPromessas,
            qtdAcordosDesejados,
            qtdAcordos,
            valorRecuperado,
            taxaConversao,
            score,
            badge,
          };
        }));

        return resultado.sort((a, b) => b.score - a.score);
      }),

    // Painel de perdas
    painelPerdas: adminProcedure
      .input(z.object({ condominioId: z.number().optional() }))
      .query(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { devedores: dev, cobrancas: cob, acordos: ac, parcelasAcordo: pa, tentativasCobranca: tc } = await import("../drizzle/schema");
        const { eq, and, count, sum, sql, lt, gte, isNull } = await import("drizzle-orm");

        const whereCondominio = input.condominioId ? eq(dev.condominioId, input.condominioId) : sql`1=1`;
        const agora = new Date();
        const limite90dias = new Date(agora.getTime() - 90 * 86400000);
        const limite30dias = new Date(agora.getTime() - 30 * 86400000);

        // Acordos cancelados (quebrados). Os substituídos por consolidação não são perda.
        const acordosQuebrados = await db.select({ qtd: count(ac.id), total: sum(ac.agreedAmount) })
          .from(ac)
          .innerJoin(dev, eq(ac.devedorId, dev.id))
          .where(and(
            eq(ac.status, "cancelado"),
            sql`NOT EXISTS (SELECT 1 FROM acordos AS consolidado WHERE consolidado.acordoOrigemId = ${ac.id})`,
            whereCondominio,
          ));

        // Parcelas atrasadas
        const parcelasAtrasadas = await db.select({ qtd: count(pa.id), total: sum(pa.amount) })
          .from(pa)
          .innerJoin(ac, eq(pa.acordoId, ac.id))
          .innerJoin(dev, eq(ac.devedorId, dev.id))
          .where(and(eq(pa.status, "atrasado"), eq(ac.status, "ativo"), whereCondominio));

        // Devedores sem contato nos últimos 30 dias
        const semContato = await db.select({ qtd: sql<number>`COUNT(DISTINCT ${dev.id})` })
          .from(dev)
          .where(and(eq(dev.status, "ativo"), whereCondominio));
        // Simplificado: devedores ativos sem tentativa recente
        const comContato = await db.select({ qtd: sql<number>`COUNT(DISTINCT ${tc.devedorId})` })
          .from(tc)
          .innerJoin(dev, eq(tc.devedorId, dev.id))
          .where(and(gte(tc.attemptDate, limite30dias), whereCondominio));
        const qtdSemContato = Math.max(0, Number(semContato[0]?.qtd ?? 0) - Number(comContato[0]?.qtd ?? 0));

        // Cobranças paradas (sem ação há mais de 90 dias)
        const cobParadas = await db.select({ qtd: sql<number>`COUNT(DISTINCT ${cob.devedorId})` })
          .from(cob)
          .innerJoin(dev, eq(cob.devedorId, dev.id))
          .where(and(
            eq(cob.status, "em_cobranca"),
            lt(cob.updatedAt, limite90dias),
            whereCondominio
          ));

        // Valor total em risco (devedores ativos)
        const valorEmRisco = await db.select({ total: sum(cob.amount) })
          .from(cob)
          .innerJoin(dev, eq(cob.devedorId, dev.id))
          .where(and(
            sql`${cob.status} IN ('em_cobranca', 'pendente', 'em_negociacao')`,
            whereCondominio
          ));

        return {
          acordosQuebrados: {
            qtd: Number(acordosQuebrados[0]?.qtd ?? 0),
            valor: Number(acordosQuebrados[0]?.total ?? 0),
          },
          parcelasAtrasadas: {
            qtd: Number(parcelasAtrasadas[0]?.qtd ?? 0),
            valor: Number(parcelasAtrasadas[0]?.total ?? 0),
          },
          devedoresSemContato: qtdSemContato,
          cobParadas: Number(cobParadas[0]?.qtd ?? 0),
          valorEmRisco: Number(valorEmRisco[0]?.total ?? 0),
        };
      }),

    // Performance por carteira (condomínio)
    performanceCarteira: adminProcedure
      .query(async ({ ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { condominios, devedores: dev, cobrancas: cob, acordos: ac, parcelasAcordo: pa } = await import("../drizzle/schema");
        const { eq, and, count, sum, sql } = await import("drizzle-orm");

        const lista = await db.select({ id: condominios.id, nome: condominios.name }).from(condominios);

        const resultado = await Promise.all(lista.map(async (cond) => {
          const totalDevedores = await db.select({ qtd: count(dev.id) }).from(dev).where(eq(dev.condominioId, cond.id));
          const devedoresAtivos = await db.select({ qtd: count(dev.id) }).from(dev)
            .where(and(eq(dev.condominioId, cond.id), eq(dev.status, "ativo")));
          const devedoresPagos = await db.select({ qtd: count(dev.id) }).from(dev)
            .where(and(eq(dev.condominioId, cond.id), eq(dev.status, "pago")));

          const parcelasPagas = await db.select({ total: sum(pa.amount) })
            .from(pa)
            .innerJoin(ac, eq(pa.acordoId, ac.id))
            .innerJoin(dev, eq(ac.devedorId, dev.id))
            .where(and(eq(dev.condominioId, cond.id), eq(pa.status, "pago")));

          const valorEmAberto = await db.select({ total: sum(cob.amount) })
            .from(cob)
            .innerJoin(dev, eq(cob.devedorId, dev.id))
            .where(and(eq(dev.condominioId, cond.id), sql`${cob.status} NOT IN ('pago', 'cancelado')`));

          const total = Number(totalDevedores[0]?.qtd ?? 0);
          const ativos = Number(devedoresAtivos[0]?.qtd ?? 0);
          const pagos = Number(devedoresPagos[0]?.qtd ?? 0);
          const receita = Number(parcelasPagas[0]?.total ?? 0);
          const emAberto = Number(valorEmAberto[0]?.total ?? 0);
          const taxaRecuperacao = total > 0 ? Math.round((pagos / total) * 100) : 0;

          return {
            id: cond.id,
            nome: cond.nome ?? cond.nome,
            totalDevedores: total,
            devedoresAtivos: ativos,
            devedoresPagos: pagos,
            receita,
            emAberto,
            taxaRecuperacao,
          };
        }));

        return resultado.sort((a, b) => b.receita - a.receita);
      }),
  }),

  // ─── Auditoria ────────────────────────────────────────────────────────────────
  auditoria: router({
    // Listar logs com filtros avançados
    listarLogs: adminProcedure
      .input(z.object({
        page: z.number().default(1),
        limit: z.number().min(10).max(100).default(20),
        action: z.string().optional(),
        entity: z.string().optional(),
        userId: z.number().optional(),
        condominioId: z.number().optional(),
        severity: z.enum(["info", "warning", "critical"]).optional(),
        success: z.boolean().optional(),
        search: z.string().optional(),
        dataInicio: z.date().optional(),
        dataFim: z.date().optional(),
      }))
      .query(async ({ input }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { auditLogs } = await import("../drizzle/schema");
        const { eq, and, gte, lte, like, desc, count, or } = await import("drizzle-orm");

        const conditions: ReturnType<typeof eq>[] = [];
        if (input.action) conditions.push(eq(auditLogs.action, input.action as any));
        if (input.entity) conditions.push(eq(auditLogs.entity, input.entity as any));
        if (input.userId) conditions.push(eq(auditLogs.userId, input.userId));
        if (input.condominioId) conditions.push(eq(auditLogs.condominioId, input.condominioId));
        if (input.severity) conditions.push(eq(auditLogs.severity, input.severity));
        if (input.success !== undefined) conditions.push(eq(auditLogs.success, input.success ? 1 : 0));
        if (input.dataInicio) conditions.push(gte(auditLogs.createdAt, input.dataInicio));
        if (input.dataFim) conditions.push(lte(auditLogs.createdAt, input.dataFim));
        if (input.search) {
          conditions.push(or(
            like(auditLogs.userName, `%${input.search}%`),
            like(auditLogs.entityLabel, `%${input.search}%`),
            like(auditLogs.ipAddress, `%${input.search}%`),
            like(auditLogs.errorMessage, `%${input.search}%`),
          ) as any);
        }

        const where = conditions.length > 0 ? and(...conditions) : undefined;
        const offset = (input.page - 1) * input.limit;

        const [logs, totalResult] = await Promise.all([
          db.select().from(auditLogs)
            .where(where)
            .orderBy(desc(auditLogs.createdAt))
            .limit(input.limit)
            .offset(offset),
          db.select({ total: count() }).from(auditLogs).where(where),
        ]);

        return {
          logs,
          total: Number(totalResult[0]?.total ?? 0),
          page: input.page,
          totalPages: Math.ceil(Number(totalResult[0]?.total ?? 0) / input.limit),
        };
      }),

    // Estatísticas de auditoria
    estatisticas: adminProcedure.query(async () => {
      const db = await (await import("./db")).getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
      const { auditLogs } = await import("../drizzle/schema");
      const { eq, gte, count, sql } = await import("drizzle-orm");

      const agora = new Date();
      const inicio24h = new Date(agora.getTime() - 24 * 60 * 60 * 1000);
      const inicio7d = new Date(agora.getTime() - 7 * 24 * 60 * 60 * 1000);

      const [total, ultimas24h, criticos, falhas, porAcao] = await Promise.all([
        db.select({ total: count() }).from(auditLogs),
        db.select({ total: count() }).from(auditLogs).where(gte(auditLogs.createdAt, inicio24h)),
        db.select({ total: count() }).from(auditLogs).where(eq(auditLogs.severity, "critical")),
        db.select({ total: count() }).from(auditLogs).where(eq(auditLogs.success, 0)),
        db.select({ action: auditLogs.action, total: count() })
          .from(auditLogs)
          .where(gte(auditLogs.createdAt, inicio7d))
          .groupBy(auditLogs.action)
          .orderBy(sql`count(*) DESC`)
          .limit(10),
      ]);

      return {
        total: Number(total[0]?.total ?? 0),
        ultimas24h: Number(ultimas24h[0]?.total ?? 0),
        criticos: Number(criticos[0]?.total ?? 0),
        falhas: Number(falhas[0]?.total ?? 0),
        porAcao,
      };
    }),

    // Logs de um usuário específico (para painel de detalhes do usuário)
    logsUsuario: adminProcedure
      .input(z.object({ userId: z.number(), limit: z.number().default(10) }))
      .query(async ({ input }) => {
        const db = await (await import("./db")).getDb();
        if (!db) return [];
        const { auditLogs } = await import("../drizzle/schema");
        const { eq, desc } = await import("drizzle-orm");
        return db.select().from(auditLogs)
          .where(eq(auditLogs.userId, input.userId))
          .orderBy(desc(auditLogs.createdAt))
          .limit(input.limit);
      }),
  }),

  // ─── Modelos de Documentos ─────────────────────────────────────────────────
  modelosDocumento: router({
    list: protectedProcedure
      .input(z.object({ condominioId: z.number().nullable().optional() }))
      .query(async ({ ctx, input }) => {
        const { listModelosByCondominio } = await import("./db-modelos");
        const carteiraRows = await (await import("./escopo-documentos-consumidores")).listarModelosDocumentoExplicitos(ctx.user, input.condominioId);
        const condId = input?.condominioId ?? (ctx.user?.condominioId ?? null);
        const rows = carteiraRows ?? await listModelosByCondominio(condId);
        // Garantir que id seja number (não bigint) para serialização JSON correta
        return rows.map(r => ({ ...r, id: Number(r.id) }));
      }),

    listarCondominiosPreenchimento: protectedProcedure
      .input(z.object({ modeloId: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const { listarCondominiosPreenchimento } = await import("./modelo-condominio-dados");
        return listarCondominiosPreenchimento(ctx.user, input.modeloId);
      }),

    obterDadosPreenchimento: protectedProcedure
      .input(z.object({ modeloId: z.number().int().positive(), condominioId: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const { obterDadosPreenchimento } = await import("./modelo-condominio-dados");
        return obterDadosPreenchimento(ctx.user, input.modeloId, input.condominioId);
      }),

    validarPreenchimento: protectedProcedure
      .input(z.object({ modeloId: z.number().int().positive(), condominioId: z.number().int().positive().nullable() }).strict())
      .query(async ({ input, ctx }) => {
        await (await import("./modelo-condominio-dados")).validarContextoPreenchimento(ctx.user, input.modeloId, input.condominioId);
        return { autorizado: true as const };
      }),

    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        const modelo = await (await import("./escopo-documentos-consumidores")).obterModeloDocumentoAutorizado(ctx.user, input.id);
        return modelo;
      }),

    create: protectedProcedure
      .input(z.object({
        nome: z.string().min(1),
        tipo: z.enum(["proposta_acordo","termo_acordo","notificacao_debito","carta_cobranca","recibo_pagamento","contrato_parcelamento","procuracao","carta_preposto","ata_audiencia","notificacao_juridica","outro"]),
        conteudoHtml: z.string(),
        condominioId: z.number().nullable().optional(),
        logoUrl: z.string().nullable().optional(),
        logoAlinhamento: z.enum(["esquerda","centro","direita"]).optional(),
        logoPosicaoVertical: z.enum(["topo","rodape"]).optional(),
        logoLargura: z.number().min(40).max(400).optional(),
        marcaDaguaUrl: z.string().nullable().optional(),
        marcaDaguaOpacidade: z.number().min(1).max(50).optional(),
        marcaDaguaPosicao: z.enum(["diagonal","centro","topo","rodape"]).optional(),
        margemSuperior: z.number().optional(),
        margemInferior: z.number().optional(),
        margemEsquerda: z.number().optional(),
        margemDireita: z.number().optional(),
        canvasElements: z.string().nullable().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { createModelo } = await import("./db-modelos");
        const condominioId = await (await import("./escopo-documentos-consumidores")).resolverCondominioCriacaoModelo(ctx.user, input.condominioId);
        const rawId = await createModelo({
          ...input,
          condominioId,
          createdBy: ctx.user?.id,
        });
        // Garantir que id seja number primitivo (não bigint) para serialização JSON
        const id = typeof rawId === 'bigint' ? Number(rawId) : (rawId as number);
        return { id };
      }),

    update: protectedProcedure
      .input(z.object({
        id: z.number().int().positive(),
        nome: z.string().min(1).optional(),
        tipo: z.enum(["proposta_acordo","termo_acordo","notificacao_debito","carta_cobranca","recibo_pagamento","contrato_parcelamento","procuracao","carta_preposto","ata_audiencia","notificacao_juridica","outro"]).optional(),
        conteudoHtml: z.string().optional(),
        logoUrl: z.string().nullable().optional(),
        logoAlinhamento: z.enum(["esquerda","centro","direita"]).optional(),
        logoPosicaoVertical: z.enum(["topo","rodape"]).optional(),
        logoLargura: z.number().min(40).max(400).optional(),
        marcaDaguaUrl: z.string().nullable().optional(),
        marcaDaguaOpacidade: z.number().min(1).max(50).optional(),
        marcaDaguaPosicao: z.enum(["diagonal","centro","topo","rodape"]).optional(),
        margemSuperior: z.number().optional(),
        margemInferior: z.number().optional(),
        margemEsquerda: z.number().optional(),
        margemDireita: z.number().optional(),
        canvasElements: z.string().nullable().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        if (await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user)) await (await import("./escopo-documentos-consumidores")).obterModeloDocumentoAutorizado(ctx.user, input.id);
        const { updateModelo } = await import("./db-modelos");
        const { id, ...data } = input;
        await updateModelo(id, data);
        return { success: true };
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        if (await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user)) await (await import("./escopo-documentos-consumidores")).obterModeloDocumentoAutorizado(ctx.user, input.id);
        const { deleteModelo } = await import("./db-modelos");
        await deleteModelo(input.id);
        return { success: true };
      }),

    // Upload de logo ou marca d'água para S3
    uploadImagem: protectedProcedure
      .input(z.object({
        nomeArquivo: z.string(),
        mimeType: z.string(),
        base64: z.string(), // imagem em base64
        tipo: z.enum(["logo", "marca_dagua"]),
      }))
      .mutation(async ({ ctx, input }) => {
        const { storagePut } = await import("./storage");
        const buffer = Buffer.from(input.base64, "base64");
        const ext = input.nomeArquivo.split(".").pop() || "png";
        const randomSuffix = Math.random().toString(36).substring(2, 10);
        const fileKey = `modelos/${input.tipo}/${ctx.user?.id ?? "anon"}-${randomSuffix}.${ext}`;
        const { url } = await storagePut(fileKey, buffer, input.mimeType);
        return { url };
      }),

    // Gerar PDF de um modelo com variáveis preenchidas
    gerarPDF: protectedProcedure
      .input(z.object({
        modeloId: z.number(),
        variaveis: z.record(z.string(), z.string()).optional(),
        contextoPreenchimento: z.object({
          condominioId: z.number().int().positive().nullable(),
        }).strict().optional(),
        parcelas: z.array(z.object({
          numero: z.number().optional(),
          descricao: z.string().optional(),
          vencimento: z.string(),
          valorOriginal: z.string().optional(),
          juros: z.string().optional(),
          multa: z.string().optional(),
          honorarios: z.string().optional(),
          correcao: z.string().optional(),
          valorAtualizado: z.string().optional(),
          valor: z.string().optional(), // compat. retroativa
          status: z.string().optional(),
        })).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const modelo = input.contextoPreenchimento
          ? await (await import("./modelo-condominio-dados")).validarContextoPreenchimento(ctx.user, input.modeloId, input.contextoPreenchimento.condominioId)
          : await (await import("./escopo-documentos-consumidores")).obterModeloDocumentoAutorizado(ctx.user, input.modeloId);
        const { gerarPDFModelo, gerarHtmlTabelaParcelas } = await import("./modelo-pdf");
        const { storagePut } = await import("./storage");

        // Adicionar data atual nas variáveis se não fornecida
        const agora = new Date();
        const variaveis: Record<string, string> = {
          dataAtual: agora.toLocaleDateString("pt-BR"),
          dataAtualExtenso: agora.toLocaleDateString("pt-BR", { weekday: "long", year: "numeric", month: "long", day: "numeric" }),
          ...(input.variaveis ?? {}),
        };

        // Gerar tabela de parcelas automaticamente se fornecidas
        if (input.parcelas && input.parcelas.length > 0) {
          variaveis.tabelaParcelas = gerarHtmlTabelaParcelas(input.parcelas);
          // Preencher variáveis derivadas das parcelas se não fornecidas
          if (!variaveis.numeroParcelas) variaveis.numeroParcelas = String(input.parcelas.length);
          if (!variaveis.valorParcela && input.parcelas[0]) variaveis.valorParcela = input.parcelas[0].valorAtualizado || input.parcelas[0].valor || "";
          if (!variaveis.dataVencimentoPrimeiraParcela && input.parcelas[0]) variaveis.dataVencimentoPrimeiraParcela = input.parcelas[0].vencimento;
        }

        // Buscar anexos do modelo
        const { listAnexosByModelo } = await import("./db-modelos");
        const anexos = await listAnexosByModelo(input.modeloId);

        const pdfBuffer = await gerarPDFModelo({
          conteudoHtml: modelo.conteudoHtml,
          logoUrl: modelo.logoUrl,
          marcaDaguaUrl: modelo.marcaDaguaUrl,
          logoAlinhamento: (modelo.logoAlinhamento as any) ?? "esquerda",
          logoPosicaoVertical: (modelo.logoPosicaoVertical as any) ?? "topo",
          logoLargura: modelo.logoLargura ?? 120,
          marcaDaguaOpacidade: modelo.marcaDaguaOpacidade ?? 8,
          marcaDaguaPosicao: (modelo.marcaDaguaPosicao as any) ?? "diagonal",
          margemSuperior: modelo.margemSuperior ?? 40,
          margemInferior: modelo.margemInferior ?? 40,
          margemEsquerda: modelo.margemEsquerda ?? 50,
          margemDireita: modelo.margemDireita ?? 50,
          variaveis,
          ...(input.contextoPreenchimento ? { modoVariaveis: "texto" as const } : {}),
          anexos: anexos.map(a => ({ url: a.url, largura: a.largura ?? 400, alinhamento: (a.alinhamento as any) ?? "centro", legenda: a.legenda ?? undefined })),
        });

        if (input.contextoPreenchimento) {
          await (await import("./modelo-condominio-dados")).validarContextoPreenchimento(ctx.user, input.modeloId, input.contextoPreenchimento.condominioId);
        }
        const randomSuffix = Math.random().toString(36).substring(2, 10);
        const fileKey = `modelos/pdfs/doc-${input.modeloId}-${randomSuffix}.pdf`;
        const { url } = await storagePut(fileKey, pdfBuffer, "application/pdf");
        return { url };
      }),

    // Retorna lista de variáveis disponíveis para o editor
    listarVariaveis: protectedProcedure.query(async () => {
      const { VARIAVEIS_DISPONIVEIS } = await import("./modelo-pdf");
      return VARIAVEIS_DISPONIVEIS;
    }),

    // ─── Gerenciamento de Anexos ────────────────────────────────────────────
    listAnexos: protectedProcedure
      .input(z.object({ modeloId: z.number() }))
      .query(async ({ input, ctx }) => {
        if (await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user)) await (await import("./escopo-documentos-consumidores")).obterModeloDocumentoAutorizado(ctx.user, input.modeloId);
        const { listAnexosByModelo } = await import("./db-modelos");
        const rows = await listAnexosByModelo(input.modeloId);
        return rows.map(r => ({ ...r, id: Number(r.id), modeloId: Number(r.modeloId) }));
      }),

    addAnexo: protectedProcedure
      .input(z.object({
        modeloId: z.number(),
        nomeArquivo: z.string(),
        mimeType: z.string(),
        base64: z.string(),
        legenda: z.string().optional(),
        largura: z.number().min(40).max(800).optional(),
        alinhamento: z.enum(["esquerda","centro","direita"]).optional(),
        ordem: z.number().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        if (await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user)) await (await import("./escopo-documentos-consumidores")).obterModeloDocumentoAutorizado(ctx.user, input.modeloId);
        const { storagePut } = await import("./storage");
        const { createAnexo, listAnexosByModelo } = await import("./db-modelos");
        const buffer = Buffer.from(input.base64, "base64");
        const ext = input.nomeArquivo.split(".").pop() || "jpg";
        const randomSuffix = Math.random().toString(36).substring(2, 10);
        const fileKey = `modelos/anexos/${input.modeloId}-${randomSuffix}.${ext}`;
        const { url } = await storagePut(fileKey, buffer, input.mimeType);
        // Calcular próxima ordem
        const existentes = await listAnexosByModelo(input.modeloId);
        const proximaOrdem = input.ordem ?? existentes.length;
        const id = await createAnexo({
          modeloId: input.modeloId,
          url,
          nomeOriginal: input.nomeArquivo,
          mimeType: input.mimeType,
          tamanhoBytes: buffer.length,
          legenda: input.legenda,
          largura: input.largura ?? 400,
          alinhamento: input.alinhamento ?? "centro",
          ordem: proximaOrdem,
        });
        return { id, url };
      }),

    updateAnexo: protectedProcedure
      .input(z.object({
        id: z.number(),
        legenda: z.string().optional(),
        largura: z.number().min(40).max(800).optional(),
        alinhamento: z.enum(["esquerda","centro","direita"]).optional(),
        ordem: z.number().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        await (await import("./escopo-documentos-consumidores")).validarAnexoDocumento(ctx.user, input.id);
        const { updateAnexo } = await import("./db-modelos");
        const { id, ...data } = input;
        await updateAnexo(id, data);
        return { success: true };
      }),

    deleteAnexo: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        await (await import("./escopo-documentos-consumidores")).validarAnexoDocumento(ctx.user, input.id);
        const { deleteAnexo } = await import("./db-modelos");
        await deleteAnexo(input.id);
        return { success: true };
      }),

    reordenarAnexos: protectedProcedure
      .input(z.object({
        modeloId: z.number(),
        ids: z.array(z.number()), // IDs na nova ordem
      }))
      .mutation(async ({ input, ctx }) => {
        if (await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user)) await (await import("./escopo-documentos-consumidores")).validarOrdemAnexosDocumento(ctx.user, input.modeloId, input.ids);
        const { reordenarAnexos } = await import("./db-modelos");
        await reordenarAnexos(input.modeloId, input.ids);
        return { success: true };
      }),
  }),

  // ─── Módulo Jurídico ────────────────────────────────────────────────────────
  juridico: router({
    // Listar tickets (admin vê todos; síndico vê apenas do seu condomínio)
    listTickets: requirePermission("juridico_demandas", "visualizar")
      .input(z.object({ condominioId: z.number().optional() }))
      .query(async ({ input, ctx }) => {
        const { getAllTickets, getTicketsByCondominio } = await import("./db-juridico");
        const carteira = await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user);
        if (carteira) {
          if (input.condominioId != null) await (await import("./tenant-guard")).assertCondominioAccess(carteira.actor, input.condominioId);
          const ids = input.condominioId != null ? [input.condominioId] : carteira.ids;
          const tickets = (await Promise.all(ids.map(id => getTicketsByCondominio(id)))).flat();
          return tickets.map((t) => ({ ...t, id: Number(t.id) }));
        }
        if (ctx.user.role === "admin") {
          const tickets = await getAllTickets();
          return tickets.map((t) => ({ ...t, id: Number(t.id) }));
        }
        const condId = ctx.user.condominioId;
        if (!condId) return [];
        const tickets = await getTicketsByCondominio(condId);
        return tickets.map((t) => ({ ...t, id: Number(t.id) }));
      }),

    getTicket: requirePermission("juridico_demandas", "visualizar")
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        const { getTicketById } = await import("./db-juridico");
        const ticket = await getTicketById(input.id);
        if (!ticket) throw new TRPCError({ code: "NOT_FOUND" });
        // Sindico só pode ver tickets do seu condomínio
        const carteira = await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user);
        if (carteira) {
          await (await import("./tenant-guard")).assertCondominioAccess(carteira.actor, ticket.condominioId);
        } else if (ctx.user.role !== "admin" && ticket.condominioId !== ctx.user.condominioId) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        return { ...ticket, id: Number(ticket.id) };
      }),

    createTicket: requirePermission("juridico_demandas", "criar")
      .input(z.object({
        condominioId: z.number().int().positive().optional(),
        titulo: z.string().min(3).max(255),
        descricao: z.string().min(10),
        categoria: z.enum(["consultoria", "notificacao", "acao_judicial", "cobranca_judicial", "assembleia", "contrato", "outro"]),
        prioridade: z.enum(["baixa", "media", "alta", "urgente"]),
      }))
      .mutation(async ({ input, ctx }) => {
        const carteira = await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user);
        const condominioId = carteira
          ? await (await import("./tenant-guard")).resolveCondominioEfetivo(carteira.actor, input.condominioId)
          : ctx.user.condominioId;
        if (carteira && !condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe um condomínio ativo autorizado." });
        if (!condominioId && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Usuário não vinculado a um condomínio" });
        }
        const { createTicket } = await import("./db-juridico");
        const result = await createTicket({
          condominioId: condominioId ?? 0,
          titulo: input.titulo,
          descricao: input.descricao,
          categoria: input.categoria,
          prioridade: input.prioridade,
          criadoPorId: ctx.user.id,
        });
        return result;
      }),

    // Criação de ticket pelo admin (escolhe o condomínio manualmente)
    createTicketAdmin: adminProcedure
      .input(z.object({
        condominioId: z.number().int().positive(),
        titulo: z.string().min(3).max(255),
        descricao: z.string().min(10),
        categoria: z.enum(["consultoria", "notificacao", "acao_judicial", "cobranca_judicial", "assembleia", "contrato", "outro"]),
        prioridade: z.enum(["baixa", "media", "alta", "urgente"]),
        responsavelId: z.number().nullable().optional(),
        mensagemInicial: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { createTicket, createMensagem } = await import("./db-juridico");
        const ticket = await createTicket({
          condominioId: input.condominioId,
          titulo: input.titulo,
          descricao: input.descricao,
          categoria: input.categoria,
          prioridade: input.prioridade,
          criadoPorId: ctx.user.id,
          responsavelId: input.responsavelId ?? null,
        });
        // Se houver mensagem inicial, adicioná-la como primeira mensagem do escritório
        if (input.mensagemInicial?.trim()) {
          await createMensagem({
            ticketId: Number(ticket.id),
            autorId: ctx.user.id,
            conteudo: input.mensagemInicial.trim(),
            tipoAutor: "escritorio",
          });
        }
        return { ...ticket, id: Number(ticket.id) };
      }),

    updateTicket: requirePermission("juridico_demandas", "editar")
      .input(z.object({
        id: z.number(),
        status: z.enum(["aberto", "em_andamento", "aguardando_cliente", "resolvido", "cancelado"]).optional(),
        prioridade: z.enum(["baixa", "media", "alta", "urgente"]).optional(),
        responsavelId: z.number().nullable().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getTicketById, updateTicket, createMensagem } = await import("./db-juridico");
        const ticket = await getTicketById(input.id);
        if (!ticket) throw new TRPCError({ code: "NOT_FOUND" });
        const carteira = await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user);
        if (carteira) {
          await (await import("./tenant-guard")).assertCondominioAccess(carteira.actor, ticket.condominioId);
        } else if (ctx.user.role !== "admin" && ticket.condominioId !== ctx.user.condominioId) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        const { id, ...data } = input;
        const updateData: any = { ...data };
        if (data.status === "resolvido") updateData.resolvidoEm = new Date();

        // Se o responsável está sendo alterado, registrar mensagem de sistema no chat
        if ("responsavelId" in data && data.responsavelId !== undefined) {
          const responsavelAnteriorId = ticket.responsavelId ? Number(ticket.responsavelId) : null;
          const novoResponsavelId = data.responsavelId;
          const mudou = responsavelAnteriorId !== novoResponsavelId;
          if (mudou) {
            // Busca nomes para compor a mensagem
            const db = await getDb();
            let nomeAnterior = "Ninguém";
            let nomeNovo = "Ninguém";
            if (db) {
              const { users } = await import("../drizzle/schema");
              const { eq } = await import("drizzle-orm");
              if (responsavelAnteriorId) {
                const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, responsavelAnteriorId));
                if (u?.name) nomeAnterior = u.name;
              }
              if (novoResponsavelId) {
                const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, novoResponsavelId));
                if (u?.name) nomeNovo = u.name;
              }
            }
            const quemAlterou = ctx.user.name ?? ctx.user.email ?? "Admin";
            const conteudo = novoResponsavelId
              ? `🔄 **${quemAlterou}** reatribuiu o ticket de **${nomeAnterior}** para **${nomeNovo}**.`
              : `🔄 **${quemAlterou}** removeu o responsável **${nomeAnterior}** do ticket.`;
            await createMensagem({
              ticketId: id,
              autorId: ctx.user.id,
              conteudo,
              tipoAutor: "sistema",
            });
          }
        }

        return await updateTicket(id, updateData);
      }),

    // Mensagens do ticket
    getMensagens: protectedProcedure
      .input(z.object({ ticketId: z.number() }))
      .query(async ({ input, ctx }) => {
        const { getTicketById, getMensagensByTicket } = await import("./db-juridico");
        const ticket = await getTicketById(input.ticketId);
        if (!ticket) throw new TRPCError({ code: "NOT_FOUND" });
        const carteira = await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user);
        if (carteira) {
          await (await import("./tenant-guard")).assertCondominioAccess(carteira.actor, ticket.condominioId);
        } else if (ctx.user.role !== "admin" && ticket.condominioId !== ctx.user.condominioId) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        return getMensagensByTicket(input.ticketId);
      }),

    sendMensagem: protectedProcedure
      .input(z.object({
        ticketId: z.number(),
        conteudo: z.string().min(1),
        anexos: z.array(z.object({
          nome: z.string(),
          url: z.string(),
          tipo: z.string(),
        })).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getTicketById, createMensagem } = await import("./db-juridico");
        const ticket = await getTicketById(input.ticketId);
        if (!ticket) throw new TRPCError({ code: "NOT_FOUND" });
        const carteira = await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user);
        if (carteira) {
          await (await import("./tenant-guard")).assertCondominioAccess(carteira.actor, ticket.condominioId);
        } else if (ctx.user.role !== "admin" && ticket.condominioId !== ctx.user.condominioId) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }
        const tipoAutor: "cliente" | "escritorio" = ctx.user.role === "admin" ? "escritorio" : "cliente";
        // Se admin responde, muda status para em_andamento automaticamente
        if (ctx.user.role === "admin" && ticket.status === "aberto") {
          const { updateTicket } = await import("./db-juridico");
          await updateTicket(input.ticketId, { status: "em_andamento" });
        }
        return createMensagem({
          ticketId: input.ticketId,
          autorId: ctx.user.id,
          conteudo: input.conteudo,
          tipoAutor,
          anexos: input.anexos,
        });
      }),

    // Upload de anexo para S3
    uploadAnexo: protectedProcedure
      .input(z.object({
        fileBase64: z.string(),
        fileName: z.string(),
        mimeType: z.string(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { storagePut } = await import("./storage");
        const buffer = Buffer.from(input.fileBase64, "base64");
        const ext = input.fileName.split(".").pop() ?? "bin";
        const key = `juridico/anexos/${ctx.user.id}-${Date.now()}.${ext}`;
        const { url } = await storagePut(key, buffer, input.mimeType);
        return { url, nome: input.fileName, tipo: input.mimeType };
      }),

    // Estatísticas de produtividade por responsável (admin only)
    statsResponsaveis: adminProcedure
      .query(async () => {
        const db = await getDb();
        if (!db) return [];
        const { juridicoTickets } = await import("../drizzle/schema");
        const { users } = await import("../drizzle/schema");
        const { eq, and, isNotNull, sql, count } = await import("drizzle-orm");

        // Busca todos os tickets com responsavel
        const rows = await db
          .select({
            responsavelId: juridicoTickets.responsavelId,
            responsavelNome: users.name,
            status: juridicoTickets.status,
            resolvidoEm: juridicoTickets.resolvidoEm,
            createdAt: juridicoTickets.createdAt,
          })
          .from(juridicoTickets)
          .leftJoin(users, eq(juridicoTickets.responsavelId, users.id))
          .where(isNotNull(juridicoTickets.responsavelId));

        // Agrupa por responsável
        const mapa = new Map<number, {
          id: number;
          nome: string;
          total: number;
          aberto: number;
          emAndamento: number;
          aguardando: number;
          resolvido: number;
          cancelado: number;
          tempoMedioMs: number | null;
          temposResolucao: number[];
        }>();

        for (const r of rows) {
          if (!r.responsavelId) continue;
          const id = Number(r.responsavelId);
          if (!mapa.has(id)) {
            mapa.set(id, {
              id,
              nome: r.responsavelNome ?? "Desconhecido",
              total: 0,
              aberto: 0,
              emAndamento: 0,
              aguardando: 0,
              resolvido: 0,
              cancelado: 0,
              tempoMedioMs: null,
              temposResolucao: [],
            });
          }
          const entry = mapa.get(id)!;
          entry.total++;
          if (r.status === "aberto") entry.aberto++;
          else if (r.status === "em_andamento") entry.emAndamento++;
          else if (r.status === "aguardando_cliente") entry.aguardando++;
          else if (r.status === "resolvido") entry.resolvido++;
          else if (r.status === "cancelado") entry.cancelado++;

          if (r.status === "resolvido" && r.resolvidoEm && r.createdAt) {
            const ms = new Date(r.resolvidoEm).getTime() - new Date(r.createdAt).getTime();
            if (ms > 0) entry.temposResolucao.push(ms);
          }
        }

        return Array.from(mapa.values()).map((e) => ({
          id: e.id,
          nome: e.nome,
          total: e.total,
          aberto: e.aberto,
          emAndamento: e.emAndamento,
          aguardando: e.aguardando,
          resolvido: e.resolvido,
          cancelado: e.cancelado,
          taxaResolucao: e.total > 0 ? Math.round((e.resolvido / e.total) * 100) : 0,
          tempoMedioDias: e.temposResolucao.length > 0
            ? Math.round(e.temposResolucao.reduce((a, b) => a + b, 0) / e.temposResolucao.length / (1000 * 60 * 60 * 24))
            : null,
        })).sort((a, b) => b.total - a.total);
      }),
  }),

  // ─── Módulo de Perfis e Permissões (RBAC) ────────────────────────────────────
  profiles: router({

    // Listar todos os perfis com contagem de usuários
    list: adminProcedure.query(async () => {
      const { getProfileStats } = await import("./db-profiles");
      return getProfileStats();
    }),

    // Buscar perfil por ID com suas permissões
    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const { getProfileById, getPermissionsByProfile } = await import("./db-profiles");
        const profile = await getProfileById(input.id);
        if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
        const permissions = await getPermissionsByProfile(input.id);
        return { ...profile, permissions };
      }),

    // Criar novo perfil
    create: adminProcedure
      .input(z.object({
        nome: z.string().min(2).max(100),
        descricao: z.string().optional(),
        cor: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const { createProfile } = await import("./db-profiles");
        return createProfile(input);
      }),

    // Atualizar dados do perfil
    update: adminProcedure
      .input(z.object({
        id: z.number(),
        nome: z.string().min(2).max(100).optional(),
        descricao: z.string().optional(),
        cor: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const { updateProfile, getProfileById } = await import("./db-profiles");
        const profile = await getProfileById(input.id);
        if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
        if (profile.isSystem) throw new TRPCError({ code: "FORBIDDEN", message: "Perfis do sistema não podem ser editados" });
        const { id, ...data } = input;
        return updateProfile(id, data);
      }),

    // Excluir perfil
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        const { deleteProfile, getProfileById } = await import("./db-profiles");
        const profile = await getProfileById(input.id);
        if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
        if (profile.isSystem) throw new TRPCError({ code: "FORBIDDEN", message: "Perfis do sistema não podem ser excluídos" });
        return deleteProfile(input.id);
      }),

    // Salvar permissões de um perfil (substitui todas)
    setPermissions: adminProcedure
      .input(z.object({
        profileId: z.number(),
        permissions: z.array(z.object({
          modulo: z.string(),
          acao: z.string(),
          permitido: z.number(),
        })),
      }))
      .mutation(async ({ input }) => {
        const { setPermissions, getProfileById } = await import("./db-profiles");
        const { invalidatePermCacheForProfile } = await import("./rbac");
        const profile = await getProfileById(input.profileId);
        if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
        const result = await setPermissions(input.profileId, input.permissions);
        // Invalidar cache de todos os usuários com este perfil
        await invalidatePermCacheForProfile(input.profileId);
        return result;
      }),

    // Atribuir perfil a um usuário
    assignToUser: adminProcedure
      .input(z.object({
        userId: z.number(),
        profileId: z.number().nullable(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { assignProfileToUser } = await import("./db-profiles");
        const { invalidatePermCache } = await import("./rbac");
        const result = await assignProfileToUser(input.userId, input.profileId, ctx.user.id);
        // Invalidar cache de permissões do usuário afetado
        invalidatePermCache(input.userId);
        return result;
      }),

    // Listar módulos e ações disponíveis (para o editor de permissões)
    getModulosAcoes: adminProcedure.query(async () => {
      const { MODULOS, ACOES } = await import("./db-profiles");
      return { modulos: MODULOS, acoes: ACOES };
    }),

    // Listar usuários com seus perfis atribuídos
    listUsersWithProfiles: adminProcedure.query(async () => {
      const db = await getDb();
      if (!db) return [];
      const { users, profiles } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");
      const rows = await db
        .select({
          userId: users.id,
          userName: users.name,
          userEmail: users.email,
          userRole: users.role,
          isActive: users.isActive,
          condominioId: users.condominioId,
          profileId: users.profileId,
          profileNome: profiles.nome,
          profileCor: profiles.cor,
        })
        .from(users)
        .leftJoin(profiles, eq(users.profileId, profiles.id))
        .orderBy(users.name);
      // Converter BigInt para Number para serialização JSON correta
      return rows.map((r) => ({
        ...r,
        userId: Number(r.userId),
        condominioId: r.condominioId ? Number(r.condominioId) : null,
        profileId: r.profileId ? Number(r.profileId) : null,
      }));
    }),

    // Criar perfis padrão do sistema (idempotente)
    seedDefaultProfiles: adminProcedure.mutation(async () => {
      const { PERFIS_PADRAO, MODULOS, ACOES } = await import("./db-profiles");
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { profiles: profilesTable, profilePermissions: ppTable } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");

      const resultados: string[] = [];
      for (const p of PERFIS_PADRAO) {
        // Verificar se já existe
        const existing = await db.select({ id: profilesTable.id }).from(profilesTable).where(eq(profilesTable.nome, p.nome)).limit(1);
        if (existing.length) {
          resultados.push(`Já existe: ${p.nome}`);
          continue;
        }
        const inserted = await db.insert(profilesTable).values({
          nome: p.nome,
          descricao: p.descricao,
          cor: p.cor,
          isSystem: p.nome === "Administrador Master" ? 1 : 0,
        });
        const profileId = Number((inserted as any).insertId);

        // Inserir permissões
        const perms: Array<{ profileId: number; modulo: string; acao: string; permitido: number }> = [];
        if (p.permissoes === "all") {
          for (const m of MODULOS) {
            for (const a of ACOES) {
              perms.push({ profileId, modulo: m.id, acao: a.id, permitido: 1 });
            }
          }
        } else {
          for (const perm of p.permissoes as readonly string[]) {
            const [modulo, acao] = perm.split(":");
            perms.push({ profileId, modulo, acao, permitido: 1 });
          }
        }
        if (perms.length > 0) await db.insert(ppTable).values(perms);
        resultados.push(`Criado: ${p.nome} (${perms.length} permissões)`);
      }
      return { resultados };
    }),

    // Buscar permissões do usuário logado (para colaborador filtrar o menu)
    getMyPermissions: protectedProcedure.query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) return { modulos: [], permissoes: {} as Record<string, Record<string, boolean>> };
      const { users, profilePermissions, profiles } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");

      // Buscar profileId do usuário logado
      const userRow = await db.select({ profileId: users.profileId }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
      const profileId = userRow[0]?.profileId ? Number(userRow[0].profileId) : null;

      if (!profileId) {
        // Sem perfil: retorna permissões vazias
        return { profileId: null, profileNome: null, permissoes: {} as Record<string, Record<string, boolean>> };
      }

      const perms = await db.select().from(profilePermissions).where(eq(profilePermissions.profileId, profileId));
      const profileRow = await db.select({ nome: profiles.nome, cor: profiles.cor }).from(profiles).where(eq(profiles.id, profileId)).limit(1);

      // Montar mapa { modulo: { acao: boolean } }
      const permissoes: Record<string, Record<string, boolean>> = {};
      for (const p of perms) {
        if (!permissoes[p.modulo]) permissoes[p.modulo] = {};
        permissoes[p.modulo][p.acao] = p.permitido === 1;
      }

      return {
        profileId,
        profileNome: profileRow[0]?.nome ?? null,
        profileCor: profileRow[0]?.cor ?? null,
        permissoes,
      };
    }),
  }),
  // ─── E-mail Microsoft 365 ─────────────────────────────────────────────────
  emailConfig: router({
    get: adminProcedure.query(async () => {
      const { getEmailConfig } = await import("./email-service");
      const config = await getEmailConfig();
      if (!config) return null;
      // Nunca retornar o clientSecret completo — mascarar
      return {
        id: config.id,
        tenantId: config.tenantId,
        clientId: config.clientId,
        clientSecretMasked: config.clientSecret ? "***" + config.clientSecret.slice(-4) : "",
        emailRemetente: config.emailRemetente,
        nomeRemetente: config.nomeRemetente,
        ativo: config.ativo,
      };
    }),

    save: adminProcedure
      .input(z.object({
        tenantId: z.string().min(1),
        clientId: z.string().min(1),
        clientSecret: z.string().min(1),
        emailRemetente: z.string().email(),
        nomeRemetente: z.string().min(1).default("Sistema de Cobranças"),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" });
        const { emailConfig } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        // Verificar se já existe uma config
        const [existing] = await db.select({ id: emailConfig.id }).from(emailConfig).limit(1);
        if (existing) {
          await db.update(emailConfig).set({ ...input, updatedAt: new Date() }).where(eq(emailConfig.id, existing.id));
          return { id: existing.id };
        } else {
          const [result] = await db.insert(emailConfig).values(input);
          const id = typeof (result as any).insertId === "bigint" ? Number((result as any).insertId) : (result as any).insertId;
          return { id };
        }
      }),

    testar: adminProcedure.mutation(async () => {
      const { testarConexaoEmail } = await import("./email-service");
      return testarConexaoEmail();
    }),
  }),

  email: router({
    enviar: protectedProcedure
      .input(z.object({
        devedorId: z.number().int().positive(),
        destinatario: z.string().email(),
        nomeDestinatario: z.string().optional(),
        assunto: z.string().min(1),
        corpoHtml: z.string().min(1),
        condominioId: z.number().optional(),
        modeloId: z.number().optional(),
        // Anexos: cada item pode ser URL pública ou base64 direto
        anexos: z.array(z.object({
          nome: z.string().min(1),
          url: z.string().optional(),          // URL pública (boleto S3, etc.)
          conteudoBase64: z.string().optional(), // base64 direto
          mimeType: z.string().default("application/pdf"),
        })).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // Mesma regra de acesso da ficha do devedor, de onde o e-mail é enviado.
        await (await import("./tenant-guard")).assertDevedorAcessivel(ctx.user, input.devedorId);
        const { enviarEmailMicrosoft365, urlParaBase64 } = await import("./email-service");

        // Resolver anexos: baixar URLs e converter para base64
        const anexosResolvidos: { nome: string; conteudoBase64: string; mimeType: string }[] = [];
        if (input.anexos && input.anexos.length > 0) {
          for (const anexo of input.anexos) {
            if (anexo.conteudoBase64) {
              anexosResolvidos.push({
                nome: anexo.nome,
                conteudoBase64: anexo.conteudoBase64,
                mimeType: anexo.mimeType,
              });
            } else if (anexo.url) {
              const { base64, mimeType, nome } = await urlParaBase64(anexo.url);
              anexosResolvidos.push({
                nome: anexo.nome || nome,
                conteudoBase64: base64,
                mimeType: anexo.mimeType || mimeType,
              });
            }
          }
        }

        return enviarEmailMicrosoft365({
          devedorId: input.devedorId,
          destinatario: input.destinatario,
          nomeDestinatario: input.nomeDestinatario,
          assunto: input.assunto,
          corpoHtml: input.corpoHtml,
          condominioId: input.condominioId,
          modeloId: input.modeloId,
          enviadoPorId: ctx.user.id,
          anexos: anexosResolvidos.length > 0 ? anexosResolvidos : undefined,
        });
      }),

    listarPorDevedor: protectedProcedure
      .input(z.object({ devedorId: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const { assertDevedorAcessivel } = await import("./tenant-guard");
        await assertDevedorAcessivel(ctx.user, input.devedorId);
        const db = await getDb();
        if (!db) return [];
        const { emailsEnviados } = await import("../drizzle/schema");
        const { eq, desc } = await import("drizzle-orm");
        return db
          .select()
          .from(emailsEnviados)
          .where(eq(emailsEnviados.devedorId, input.devedorId))
          .orderBy(desc(emailsEnviados.createdAt))
          .limit(50);
      }),

    // ── Gestão dos e-mails enviados e comprovantes (admin) ──
    gestaoListar: adminProcedure.input(z.object({ ...filtrosEmailsGestao,
      limit: z.number().int().min(1).max(500).default(50), offset: z.number().int().min(0).default(0) }))
      .query(async ({ input }) => (await import("./emails-gestao")).listarEmails(input)),
    gestaoResumo: adminProcedure.input(z.object(filtrosEmailsGestao))
      .query(async ({ input }) => (await import("./emails-gestao")).resumoEmails(input)),
    gestaoDetalhe: adminProcedure.input(z.object({ id: z.number().int().positive() }))
      .query(async ({ input }) => (await import("./emails-gestao")).detalheEmail(input.id)),
    comprovante: adminProcedure.input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const { gerarComprovanteEmailPdf } = await import("./emails-gestao");
        const { pdf, nomeArquivo } = await gerarComprovanteEmailPdf(input.id, ctx.user.name || ctx.user.email || `usuário #${ctx.user.id}`);
        await logAudit(ctx, { action: "export", entity: "configuracao", entityId: String(input.id), afterData: { comprovanteEmail: input.id }, severity: "info" });
        return { nomeArquivo, base64: pdf.toString("base64") };
      }),
    reenviar: adminProcedure.input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const { reenviarEmail } = await import("./emails-gestao");
        const r = await reenviarEmail(input.id, ctx.user.id);
        await logAudit(ctx, { action: "update", entity: "configuracao", entityId: String(input.id), afterData: { reenvioEmail: input.id, sucesso: r.sucesso }, severity: "warning" });
        if (!r.sucesso) throw new TRPCError({ code: "BAD_REQUEST", message: r.erro ?? "Falha no reenvio" });
        return { ok: true, novoId: r.emailEnviadoId };
      }),
  }),

  // ─── WhatsApp (Evolution API) ────────────────────────────────────────────────
  whatsapp: router({
    // ── Instâncias (Evolution API) ───────────────────────────────────────────
    listarInstancias: escritorioProcedure.query(async () => {
      const db = await getDb();
      if (!db) return [];
      const { whatsappInstancias } = await import("../drizzle/schema");
      const { asc } = await import("drizzle-orm");
      const { instanciaPublica } = await import("./whatsapp-instancias");
      const linhas = await db.select().from(whatsappInstancias).orderBy(asc(whatsappInstancias.nome));
      return linhas.map(instanciaPublica);
    }),

    salvarInstancia: adminProcedure
      .input(z.object({
        id: z.number().int().positive().optional(),
        nome: z.string().min(1).max(100),
        setor: z.enum(["cobranca", "juridico", "geral"]),
        ativo: z.number().int().min(0).max(1).default(1),
        // Horário de atendimento humano
        horarioAtendimentoInicio: z.string().regex(/^\d{2}:\d{2}$/).default("08:00"),
        horarioAtendimentoFim: z.string().regex(/^\d{2}:\d{2}$/).default("18:00"),
        diasAtendimento: z.string().default("1,2,3,4,5"),
        mensagemForaHorario: z.string().max(2000).optional(),
        // Cadência anti-ban (fila proativa)
        delayMinSegundos: z.number().int().min(1).max(300).default(8),
        delayMaxSegundos: z.number().int().min(1).max(600).default(25),
        limiteHora: z.number().int().min(1).max(500).default(20),
        limiteDia: z.number().int().min(1).max(5000).default(150),
        horarioInicioEnvio: z.string().regex(/^\d{2}:\d{2}$/).default("08:00"),
        horarioFimEnvio: z.string().regex(/^\d{2}:\d{2}$/).default("20:00"),
        diasSemana: z.string().default("1,2,3,4,5"),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const campos = {
          nome: input.nome,
          setor: input.setor,
          ativo: input.ativo,
          horarioAtendimentoInicio: input.horarioAtendimentoInicio,
          horarioAtendimentoFim: input.horarioAtendimentoFim,
          diasAtendimento: input.diasAtendimento,
          mensagemForaHorario: input.mensagemForaHorario ?? null,
          delayMinSegundos: input.delayMinSegundos,
          delayMaxSegundos: Math.max(input.delayMaxSegundos, input.delayMinSegundos),
          limiteHora: input.limiteHora,
          limiteDia: input.limiteDia,
          horarioInicioEnvio: input.horarioInicioEnvio,
          horarioFimEnvio: input.horarioFimEnvio,
          diasSemana: input.diasSemana,
        };
        if (input.id) {
          await db.update(whatsappInstancias).set(campos).where(eq(whatsappInstancias.id, input.id));
          return { success: true, id: input.id };
        }
        const { novoSegredo } = await import("./whatsapp-instancias");
        // A instância na Evolution é criada ao clicar em "Conectar"
        const [res] = await db.insert(whatsappInstancias).values({ ...campos, instanceId: "pendente", token: "", clientToken: novoSegredo() });
        return { success: true, id: Number((res as any).insertId) };
      }),

    /** Cria/atualiza a instância na Evolution (webhook com segredo) e devolve o QR Code. */
    conectarInstancia: adminProcedure
      .input(z.object({ instanciaId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new TRPCError({ code: "NOT_FOUND", message: "Instância não encontrada" });
        const { conectarInstancia, urlPublicaSistema } = await import("./whatsapp-instancias");
        try {
          return await conectarInstancia(db, inst, urlPublicaSistema(ctx.req));
        } catch (e: any) {
          throw new TRPCError({ code: "BAD_GATEWAY", message: e?.message ?? "Falha ao falar com a Evolution API" });
        }
      }),

    configurarWebhook: adminProcedure
      .input(z.object({ instanciaId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new TRPCError({ code: "NOT_FOUND", message: "Instância não encontrada" });
        const { prepararInstanciaEvolution, urlPublicaSistema } = await import("./whatsapp-instancias");
        try {
          const pronta = await prepararInstanciaEvolution(db, inst, urlPublicaSistema(ctx.req));
          return { success: true, webhookUrl: pronta.webhookUrl };
        } catch (e: any) {
          throw new TRPCError({ code: "BAD_GATEWAY", message: e?.message ?? "Falha ao falar com a Evolution API" });
        }
      }),

    desconectarInstancia: adminProcedure
      .input(z.object({ instanciaId: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new TRPCError({ code: "NOT_FOUND", message: "Instância não encontrada" });
        const { instanciaMigrada } = await import("./whatsapp-instancias");
        if (!instanciaMigrada(inst)) return { success: true };
        const { desconectarInstancia } = await import("./evolution-service");
        try {
          await desconectarInstancia({ instanceId: inst.instanceId, token: inst.token });
        } catch (e: any) {
          throw new TRPCError({ code: "BAD_GATEWAY", message: e?.message ?? "Falha ao desconectar" });
        }
        return { success: true };
      }),

    deletarInstancia: adminProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.id));
        if (inst) {
          const { instanciaMigrada } = await import("./whatsapp-instancias");
          if (instanciaMigrada(inst)) {
            const { apagarInstancia, desconectarInstancia } = await import("./evolution-service");
            const cfg = { instanceId: inst.instanceId, token: inst.token };
            await desconectarInstancia(cfg).catch(() => undefined);
            await apagarInstancia(cfg).catch((e) => console.error("[WhatsApp] Erro ao apagar instância na Evolution:", e?.message));
          }
        }
        await db.delete(whatsappInstancias).where(eq(whatsappInstancias.id, input.id));
        return { success: true };
      }),

    statusInstancia: escritorioProcedure
      .input(z.object({ instanciaId: z.number().int().positive() }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) return { connected: false, smartphoneConnected: false, session: "disconnected", estado: "desconhecido" };
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new TRPCError({ code: "NOT_FOUND", message: "Instância não encontrada" });
        const { instanciaMigrada } = await import("./whatsapp-instancias");
        if (!instanciaMigrada(inst)) {
          return { connected: false, smartphoneConnected: false, session: "nao_conectada", estado: "desconhecido", erro: "Ainda não conectada à Evolution: clique em Conectar e leia o QR Code." };
        }
        const { getInstanceStatus } = await import("./evolution-service");
        return getInstanceStatus({ instanceId: inst.instanceId, token: inst.token });
      }),

    qrCode: adminProcedure
      .input(z.object({ instanciaId: z.number().int().positive() }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new TRPCError({ code: "NOT_FOUND", message: "Instância não encontrada" });
        const { instanciaMigrada } = await import("./whatsapp-instancias");
        if (!instanciaMigrada(inst)) return { qrcode: null, pairingCode: null, conectado: false };
        const { getQRCode } = await import("./evolution-service");
        try {
          return await getQRCode({ instanceId: inst.instanceId, token: inst.token });
        } catch (e: any) {
          throw new TRPCError({ code: "BAD_GATEWAY", message: e?.message ?? "Falha ao gerar QR Code" });
        }
      }),

    // ── Conversas ────────────────────────────────────────────────────────────
    listarConversas: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive().optional(),
        busca: z.string().optional(),
        status: z.enum(["aberta", "fechada", "aguardando"]).optional(),
      }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) return [];
        const { whatsappConversas, whatsappInstancias } = await import("../drizzle/schema");
        const { eq, desc, like, and } = await import("drizzle-orm");
        const conditions: any[] = [
          eq(whatsappConversas.isGroup, 0), // NUNCA incluir grupos na lista de conversas individuais
        ];
        if (input.instanciaId) conditions.push(eq(whatsappConversas.instanciaId, input.instanciaId));
        if (input.status) conditions.push(eq(whatsappConversas.status, input.status));
        if (input.busca) conditions.push(like(whatsappConversas.nomeContato, `%${input.busca}%`));
        const rows = await db
          .select({
            conversa: whatsappConversas,
            instancia: { nome: whatsappInstancias.nome, setor: whatsappInstancias.setor },
          })
          .from(whatsappConversas)
          .leftJoin(whatsappInstancias, eq(whatsappConversas.instanciaId, whatsappInstancias.id))
          .where(and(...conditions))
          .orderBy(desc(whatsappConversas.ultimaMensagemEm));
        return rows;
      }),

    listarConversasSemAtendimento: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive().optional(),
        busca: z.string().optional(),
      }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) return [];
        const { whatsappConversas, whatsappInstancias, atendimentos } = await import("../drizzle/schema");
        const { eq, desc, like, and, notInArray, inArray } = await import("drizzle-orm");
        // Buscar IDs de conversas com atendimento ativo
        const atendimentosAtivos = await db
          .select({ conversaId: atendimentos.conversaId })
          .from(atendimentos)
          .where(
            (atendimentos.status as any).__enumValues
              ? undefined
              : undefined
          );
        // Usar subquery manual: buscar conversaIds com status ativo
        const idsAtivos = await db
          .selectDistinct({ conversaId: atendimentos.conversaId })
          .from(atendimentos)
          .where(
            (await import("drizzle-orm")).or(
              eq(atendimentos.status, "aguardando"),
              eq(atendimentos.status, "em_atendimento"),
              eq(atendimentos.status, "transferido"),
            )
          );
        const conversaIdsAtivos = idsAtivos.map((r) => r.conversaId).filter(Boolean) as number[];
        const conditions: any[] = [
          eq(whatsappConversas.isGroup, 0), // NUNCA incluir grupos na lista de conversas individuais
        ];
        if (input.instanciaId) conditions.push(eq(whatsappConversas.instanciaId, input.instanciaId));
        if (input.busca) conditions.push(like(whatsappConversas.nomeContato, `%${input.busca}%`));
        if (conversaIdsAtivos.length > 0) {
          conditions.push(notInArray(whatsappConversas.id, conversaIdsAtivos));
        }
        const rows = await db
          .select({
            conversa: whatsappConversas,
            instancia: { nome: whatsappInstancias.nome, setor: whatsappInstancias.setor },
          })
          .from(whatsappConversas)
          .leftJoin(whatsappInstancias, eq(whatsappConversas.instanciaId, whatsappInstancias.id))
          .where(conditions.length > 0 ? and(...conditions) : undefined)
          .orderBy(desc(whatsappConversas.ultimaMensagemEm));
        return rows;
      }),

    buscarOuCriarConversa: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        telefone: z.string().min(8),
        nomeContato: z.string().optional(),
        devedorId: z.number().int().positive().optional(),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappConversas } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        const { formatPhone } = await import("./evolution-service");
        const telefone = formatPhone(input.telefone);
        const [existing] = await db.select().from(whatsappConversas)
          .where(and(eq(whatsappConversas.instanciaId, input.instanciaId), eq(whatsappConversas.telefone, telefone)));
        if (existing) return existing;
        const [res] = await db.insert(whatsappConversas).values({
          instanciaId: input.instanciaId,
          telefone,
          nomeContato: input.nomeContato,
          devedorId: input.devedorId,
          status: "aberta",
          naoLidas: 0,
        });
        const [nova] = await db.select().from(whatsappConversas).where(eq(whatsappConversas.id, (res as any).insertId));
        return nova;
      }),

    criarConversa: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        telefone: z.string().min(8),
        nomeContato: z.string().optional(),
        devedorId: z.number().int().positive().optional(),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappConversas } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        const { formatPhone } = await import("./evolution-service");
        const telefoneFormatado = formatPhone(input.telefone);
        // Verificar se já existe conversa com esse número nessa instância
        const [existente] = await db.select().from(whatsappConversas)
          .where(and(
            eq(whatsappConversas.instanciaId, input.instanciaId),
            eq(whatsappConversas.telefone, telefoneFormatado)
          ));
        if (existente) return existente;
        // Criar nova conversa
        const [res] = await db.insert(whatsappConversas).values({
          instanciaId: input.instanciaId,
          telefone: telefoneFormatado,
          nomeContato: input.nomeContato ?? null,
          devedorId: input.devedorId ?? null,
          status: "aberta",
          naoLidas: 0,
        });
        const [nova] = await db.select().from(whatsappConversas).where(eq(whatsappConversas.id, (res as any).insertId));
        return nova;
      }),

    vincularDevedor: escritorioProcedure
      .input(z.object({ conversaId: z.number().int().positive(), devedorId: z.number().int().positive().nullable() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappConversas } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        await db.update(whatsappConversas).set({ devedorId: input.devedorId }).where(eq(whatsappConversas.id, input.conversaId));
        return { success: true };
      }),

    // ── Mensagens ────────────────────────────────────────────────────────────
    listarMensagens: escritorioProcedure
      .input(z.object({
        conversaId: z.number().int().positive(),
        limit: z.number().int().min(1).max(1000).default(50),
      }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) return [];
        const { whatsappMensagens, users } = await import("../drizzle/schema");
        const { eq, desc, sql, getTableColumns } = await import("drizzle-orm");
        const rows = await db
          .select({
            ...getTableColumns(whatsappMensagens),
            // Hora real da mensagem, sem depender do fuso do banco (createdAt é gravado pelo MariaDB)
            criadoEmSeg: sql<number>`UNIX_TIMESTAMP(${whatsappMensagens.createdAt})`,
            enviadoPorNome: users.name,
          })
          .from(whatsappMensagens)
          .leftJoin(users, eq(users.id, whatsappMensagens.enviadoPorId))
          .where(eq(whatsappMensagens.conversaId, input.conversaId))
          .orderBy(desc(whatsappMensagens.createdAt), desc(whatsappMensagens.id))
          .limit(input.limit);
        return rows.reverse().map(({ criadoEmSeg, ...m }) => {
          const seg = Number(criadoEmSeg);
          return { ...m, createdAt: Number.isFinite(seg) && seg > 0 ? new Date(seg * 1000) : m.createdAt };
        });
      }),

    // ─── Upload de mídia para S3 e retorno de URL pública ──────────────────────
    uploadMidia: escritorioProcedure
      .input(z.object({
        base64: z.string().max(90_000_000), // conteudo base64 sem prefixo data:...
        mimeType: z.string().max(120),      // ex: "image/jpeg", "application/pdf", "audio/ogg"
        nomeArquivo: z.string().max(255),   // ex: "foto.jpg"
      }))
      .mutation(async ({ input }) => {
        // Guardado no disco da VPS; a Evolution recebe o arquivo em base64 no envio.
        const { salvarMidiaBase64 } = await import("./whatsapp-midia");
        const { url, arquivo } = await salvarMidiaBase64(input.base64, input.mimeType, input.nomeArquivo);
        return { url, key: arquivo };
      }),

    enviarMensagem: escritorioProcedure
      .input(z.object({
        conversaId: z.number().int().positive(),
        tipo: z.enum(["text", "document", "image", "audio"]).default("text"),
        conteudo: z.string().optional(),
        mediaUrl: z.string().max(2000).refine((u) => /^https:\/\//i.test(u) || u.startsWith("/api/whatsapp/midia/"), "Endereço de mídia inválido").optional(),
        nomeArquivo: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappConversas, whatsappInstancias, whatsappMensagens } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const { sendText, sendDocument, sendImage, sendAudio, formatPhone } = await import("./evolution-service");

        const [conversa] = await db.select().from(whatsappConversas).where(eq(whatsappConversas.id, input.conversaId));
        if (!conversa) throw new Error("Conversa não encontrada");

        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, conversa.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");

        const configWhats = { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken };
        const phone = formatPhone(conversa.telefone);

        let envio: { zaapId: string; messageId: string };
        if (input.tipo === "document" && input.mediaUrl) {
          envio = await sendDocument(configWhats, phone, input.mediaUrl, input.nomeArquivo ?? "documento.pdf", input.conteudo);
        } else if (input.tipo === "image" && input.mediaUrl) {
          envio = await sendImage(configWhats, phone, input.mediaUrl, input.conteudo);
        } else if (input.tipo === "audio" && input.mediaUrl) {
          envio = await sendAudio(configWhats, phone, input.mediaUrl);
        } else {
          if (!input.conteudo) throw new Error("Conteúdo obrigatório para mensagem de texto");
          envio = await sendText(configWhats, phone, input.conteudo);
        }

        // Salvar mensagem no banco
        await db.insert(whatsappMensagens).values({
          conversaId: input.conversaId,
          instanciaId: inst.id,
          direction: "out",
          tipo: input.tipo,
          conteudo: input.conteudo,
          mediaUrl: input.mediaUrl,
          nomeArquivo: input.nomeArquivo,
          status: "enviada",
          zApiMessageId: envio.messageId,
          enviadoPorId: ctx.user.id,
        });

        // Atualizar última mensagem da conversa
        await db.update(whatsappConversas).set({
          ultimaMensagem: input.conteudo ?? input.nomeArquivo ?? "[arquivo]",
          ultimaMensagemEm: new Date(),
        }).where(eq(whatsappConversas.id, input.conversaId));

        return { success: true, messageId: envio.messageId };
      }),

    marcarLida: escritorioProcedure
      .input(z.object({ conversaId: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappConversas } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        await db.update(whatsappConversas).set({ naoLidas: 0 }).where(eq(whatsappConversas.id, input.conversaId));
        return { success: true };
      }),

    // ─── Monitoramento da Fila de Envio ────────────────────────────────────────
    estatisticasFila: escritorioProcedure.query(async () => {
      const db = await getDb();
      if (!db) throw new Error("DB indisponível");
      const { whatsappFilaEnvio } = await import("../drizzle/schema");
      const { sql, eq } = await import("drizzle-orm");
      const inicioDia = new Date(); inicioDia.setHours(0, 0, 0, 0);
      const umaHoraAtras = new Date(Date.now() - 60 * 60 * 1000);
      const [stats] = await db.select({
        aguardando: sql<number>`SUM(CASE WHEN status = 'aguardando' THEN 1 ELSE 0 END)`,
        enviando: sql<number>`SUM(CASE WHEN status = 'enviando' THEN 1 ELSE 0 END)`,
        enviado: sql<number>`SUM(CASE WHEN status = 'enviado' THEN 1 ELSE 0 END)`,
        erro: sql<number>`SUM(CASE WHEN status = 'erro' THEN 1 ELSE 0 END)`,
        cancelado: sql<number>`SUM(CASE WHEN status = 'cancelado' THEN 1 ELSE 0 END)`,
        total: sql<number>`COUNT(*)`,
        enviadosHoje: sql<number>`SUM(CASE WHEN status = 'enviado' AND enviadoEm >= ${inicioDia} THEN 1 ELSE 0 END)`,
        enviadosUltimaHora: sql<number>`SUM(CASE WHEN status = 'enviado' AND enviadoEm >= ${umaHoraAtras} THEN 1 ELSE 0 END)`,
      }).from(whatsappFilaEnvio);
      return {
        aguardando: Number(stats?.aguardando ?? 0),
        enviando: Number(stats?.enviando ?? 0),
        enviado: Number(stats?.enviado ?? 0),
        erro: Number(stats?.erro ?? 0),
        cancelado: Number(stats?.cancelado ?? 0),
        total: Number(stats?.total ?? 0),
        enviadosHoje: Number(stats?.enviadosHoje ?? 0),
        enviadosUltimaHora: Number(stats?.enviadosUltimaHora ?? 0),
      };
    }),

    listarFila: escritorioProcedure
      .input(z.object({
        status: z.enum(["aguardando", "enviando", "enviado", "erro", "cancelado", "todos"]).default("todos"),
        pagina: z.number().int().min(1).default(1),
        porPagina: z.number().int().min(1).max(100).default(30),
      }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappFilaEnvio } = await import("../drizzle/schema");
        const { eq, desc, sql } = await import("drizzle-orm");
        const offset = (input.pagina - 1) * input.porPagina;
        const where = input.status !== "todos" ? eq(whatsappFilaEnvio.status, input.status) : undefined;
        const items = await db.select().from(whatsappFilaEnvio)
          .where(where)
          .orderBy(desc(whatsappFilaEnvio.createdAt))
          .limit(input.porPagina)
          .offset(offset);
        const [{ total }] = await db.select({ total: sql<number>`COUNT(*)` }).from(whatsappFilaEnvio).where(where);
        return { items, total: Number(total), pagina: input.pagina, porPagina: input.porPagina };
      }),

    reprocessarErros: escritorioProcedure.mutation(async () => {
      const db = await getDb();
      if (!db) throw new Error("DB indisponível");
      const { whatsappFilaEnvio } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");
      await db.update(whatsappFilaEnvio)
        .set({ status: "aguardando", tentativas: 0, erro: null, proximaTentativa: new Date() })
        .where(eq(whatsappFilaEnvio.status, "erro"));
      return { success: true };
    }),

    cancelarAguardando: escritorioProcedure.mutation(async () => {
      const db = await getDb();
      if (!db) throw new Error("DB indisponível");
      const { whatsappFilaEnvio } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");
      await db.update(whatsappFilaEnvio)
        .set({ status: "cancelado" })
        .where(eq(whatsappFilaEnvio.status, "aguardando"));
      return { success: true };
    }),

    cancelarItem: escritorioProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappFilaEnvio } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        await db.update(whatsappFilaEnvio)
          .set({ status: "cancelado" })
          .where(eq(whatsappFilaEnvio.id, input.id));
        return { success: true };
      }),

    // ─── Grupos ──────────────────────────────────────────────────────────────────
    listarGrupos: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        page: z.number().int().min(1).default(1),
        pageSize: z.number().int().min(1).max(200).default(100),
      }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");
        const { getGroups } = await import("./evolution-service");
        return getGroups(
          { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken },
          input.page,
          input.pageSize
        );
      }),

    metadadosGrupo: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        groupPhone: z.string().min(1),
      }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");
        const { getGroupMetadata } = await import("./evolution-service");
        return getGroupMetadata(
          { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken },
          input.groupPhone
        );
      }),

    criarGrupo: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        groupName: z.string().min(1).max(100),
        phones: z.array(z.string().min(1)).min(1),
        autoInvite: z.boolean().default(false),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");
        const { createGroup } = await import("./evolution-service");
        return createGroup(
          { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken },
          input.groupName,
          input.phones,
          input.autoInvite
        );
      }),

    enviarMensagemGrupo: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        groupPhone: z.string().min(1),
        message: z.string().min(1),
      }))
      .mutation(async ({ input, ctx }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias, whatsappConversas, whatsappMensagens } = await import("../drizzle/schema");
        const { eq, and, or } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");

        // Enviar via Evolution API
        const { sendTextToGroup } = await import("./evolution-service");
        const resultado = await sendTextToGroup(
          { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken },
          input.groupPhone,
          input.message
        );

        // Normalizar telefone do grupo para @g.us
        const groupPhoneNorm = input.groupPhone.includes("-group")
          ? input.groupPhone.replace("-group", "") + "@g.us"
          : input.groupPhone;
        const groupPhoneAlt = groupPhoneNorm.includes("@g.us")
          ? groupPhoneNorm.replace("@g.us", "-group")
          : groupPhoneNorm.replace("-group", "") + "@g.us";

        // Buscar ou criar conversa de grupo no banco
        let [conversa] = await db
          .select()
          .from(whatsappConversas)
          .where(and(
            eq(whatsappConversas.instanciaId, input.instanciaId),
            or(eq(whatsappConversas.telefone, groupPhoneNorm), eq(whatsappConversas.telefone, groupPhoneAlt))
          ));

        if (!conversa) {
          const [insertResult] = await db.insert(whatsappConversas).values({
            instanciaId: input.instanciaId,
            telefone: groupPhoneNorm,
            nomeGrupo: groupPhoneNorm,
            isGroup: 1,
            status: "aberta",
            naoLidas: 0,
            ultimaMensagem: input.message,
            ultimaMensagemEm: new Date(),
          });
          const [nova] = await db.select().from(whatsappConversas).where(eq(whatsappConversas.id, (insertResult as any).insertId));
          conversa = nova;
        } else {
          // Garantir que isGroup está marcado
          await db.update(whatsappConversas).set({
            isGroup: 1,
            ultimaMensagem: input.message,
            ultimaMensagemEm: new Date(),
          }).where(eq(whatsappConversas.id, conversa.id));
        }

        if (conversa) {
          // Salvar mensagem enviada no banco
          await db.insert(whatsappMensagens).values({
            conversaId: conversa.id,
            instanciaId: input.instanciaId,
            direction: "out",
            tipo: "text",
            conteudo: input.message,
            status: "enviada",
            zApiMessageId: (resultado as any)?.messageId ?? null,
          });
        }

        return resultado;
      }),

    adicionarParticipante: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        groupPhone: z.string().min(1),
        phones: z.array(z.string().min(1)).min(1),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");
        const { addParticipants } = await import("./evolution-service");
        return addParticipants(
          { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken },
          input.groupPhone,
          input.phones
        );
      }),

    removerParticipante: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        groupPhone: z.string().min(1),
        phones: z.array(z.string().min(1)).min(1),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");
        const { removeParticipants } = await import("./evolution-service");
        return removeParticipants(
          { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken },
          input.groupPhone,
          input.phones
        );
      }),

    atualizarNome: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        groupPhone: z.string().min(1),
        groupName: z.string().min(1).max(100),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");
        const { updateGroupName } = await import("./evolution-service");
        return updateGroupName(
          { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken },
          input.groupPhone,
          input.groupName
        );
      }),

    atualizarDescricao: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        groupPhone: z.string().min(1),
        description: z.string().max(512),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");
        const { updateGroupDescription } = await import("./evolution-service");
        return updateGroupDescription(
          { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken },
          input.groupPhone,
          input.description
        );
      }),

    obterLinkConvite: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        groupPhone: z.string().min(1),
      }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");
        const { getGroupInviteLink } = await import("./evolution-service");
        return getGroupInviteLink(
          { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken },
          input.groupPhone
        );
      }),

    promoverAdmin: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        groupPhone: z.string().min(1),
        phones: z.array(z.string().min(1)).min(1),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");
        const { promoteToAdmin } = await import("./evolution-service");
        return promoteToAdmin(
          { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken },
          input.groupPhone,
          input.phones
        );
      }),

    removerAdmin: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        groupPhone: z.string().min(1),
        phones: z.array(z.string().min(1)).min(1),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");
        const { removeAdmin } = await import("./evolution-service");
        return removeAdmin(
          { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken },
          input.groupPhone,
          input.phones
        );
      }),

    sairDoGrupo: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        groupPhone: z.string().min(1),
      }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new Error("DB indisponível");
        const { whatsappInstancias } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, input.instanciaId));
        if (!inst) throw new Error("Instância não encontrada");
        const { leaveGroup } = await import("./evolution-service");
        return leaveGroup(
          { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken },
          input.groupPhone
        );
      }),

    // ─── Conversas de grupo salvas no banco ───────────────────────────────────
    listarConversasGrupo: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        busca: z.string().optional(),
      }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) return [];
        const { whatsappConversas } = await import("../drizzle/schema");
        const { eq, and, like, desc } = await import("drizzle-orm");
        const conditions = [eq(whatsappConversas.instanciaId, input.instanciaId), eq(whatsappConversas.isGroup, 1)];
        if (input.busca) conditions.push(like(whatsappConversas.nomeGrupo, `%${input.busca}%`));
        return db.select().from(whatsappConversas)
          .where(and(...conditions))
          .orderBy(desc(whatsappConversas.ultimaMensagemEm));
      }),

    listarMensagensGrupo: escritorioProcedure
      .input(z.object({
        conversaId: z.number().int().positive(),
        limit: z.number().int().min(1).max(200).default(80),
      }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) return [];
        const { whatsappMensagens } = await import("../drizzle/schema");
        const { eq, desc } = await import("drizzle-orm");
        const rows = await db.select().from(whatsappMensagens)
          .where(eq(whatsappMensagens.conversaId, input.conversaId))
          .orderBy(desc(whatsappMensagens.createdAt), desc(whatsappMensagens.id))
          .limit(input.limit);
        return rows.reverse();
      }),

    marcarGrupoLido: escritorioProcedure
      .input(z.object({ conversaId: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) return;
        const { whatsappConversas } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        await db.update(whatsappConversas).set({ naoLidas: 0 }).where(eq(whatsappConversas.id, input.conversaId));
      }),

    /** Busca (ou cria) conversa de grupo pelo telefone e retorna mensagens */
    getMensagensGrupoPorTelefone: escritorioProcedure
      .input(z.object({
        instanciaId: z.number().int().positive(),
        telefone: z.string().min(1),
        nomeGrupo: z.string().optional(),
        limit: z.number().int().min(1).max(200).default(80),
      }))
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) return { conversaId: null, mensagens: [] };
        const { whatsappConversas, whatsappMensagens } = await import("../drizzle/schema");
        const { eq, and, desc, or } = await import("drizzle-orm");

        // Normalizar telefone: -group -> @g.us
        const telefoneNorm = input.telefone.includes("-group")
          ? input.telefone.replace("-group", "") + "@g.us"
          : input.telefone;
        // Buscar conversa existente (aceita ambos os formatos para compatibilidade)
        const telefoneAlt = telefoneNorm.includes("@g.us")
          ? telefoneNorm.replace("@g.us", "-group")
          : telefoneNorm.replace("-group", "") + "@g.us";

        let [conversa] = await db
          .select()
          .from(whatsappConversas)
          .where(and(
            eq(whatsappConversas.instanciaId, input.instanciaId),
            or(eq(whatsappConversas.telefone, telefoneNorm), eq(whatsappConversas.telefone, telefoneAlt))
          ));

        // Se não existe, criar (sem mensagens ainda)
        if (!conversa) {
          const [insertResult] = await db.insert(whatsappConversas).values({
            instanciaId: input.instanciaId,
            telefone: telefoneNorm, // sempre usar formato @g.us
            nomeGrupo: input.nomeGrupo ?? telefoneNorm,
            isGroup: 1,
            status: "aberta",
            naoLidas: 0,
          });
          const [nova] = await db.select().from(whatsappConversas).where(eq(whatsappConversas.id, (insertResult as any).insertId));
          conversa = nova;
        } else {
          // Garantir isGroup=1, nomeGrupo e telefone no formato correto
          await db.update(whatsappConversas).set({
            isGroup: 1,
            telefone: telefoneNorm,
            nomeGrupo: input.nomeGrupo ?? conversa.nomeGrupo ?? telefoneNorm,
          }).where(eq(whatsappConversas.id, conversa.id));
        }

        if (!conversa) return { conversaId: null, mensagens: [] };

        const rows = await db.select().from(whatsappMensagens)
          .where(eq(whatsappMensagens.conversaId, conversa.id))
          .orderBy(desc(whatsappMensagens.createdAt), desc(whatsappMensagens.id))
          .limit(input.limit);

        return { conversaId: conversa.id, mensagens: rows.reverse() };
      }),
  }),

  // ─── Custas Judiciais ───────────────────────────────────────────────────────
  custas: router({
    getByDevedor: protectedProcedure
      .input(z.object({ devedorId: z.number().int().positive() }))
      .query(async ({ input }) => {
        const { getCustasByDevedor } = await import("./db-custas");
        return getCustasByDevedor(input.devedorId);
      }),

    /** Custas livres (sem acordo ativo vinculado) — usadas no modal de novo acordo */
    getLivresByDevedor: protectedProcedure
      .input(z.object({ devedorId: z.number().int().positive() }))
      .query(async ({ input }) => {
        const { getCustasLivresByDevedor } = await import("./db-custas");
        return getCustasLivresByDevedor(input.devedorId);
      }),

    create: protectedProcedure
      .input(z.object({
        devedorId: z.number().int().positive(),
        condominioId: z.number().int().positive(),
        descricao: z.string().min(1).max(255),
        valor: z.number().positive(),
        data: z.string(),
        tipo: z.enum(["distribuicao", "citacao", "pericia", "honorarios_periciais", "diligencia", "outros"]).default("outros"),
        observacoes: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { createCusta } = await import("./db-custas");
        await createCusta({
          devedorId: input.devedorId,
          condominioId: input.condominioId,
          descricao: input.descricao,
          valor: Math.round(input.valor * 100),
          data: new Date(input.data),
          tipo: input.tipo,
          observacoes: input.observacoes ?? null,
          createdBy: ctx.user.id,
        });
        return { success: true };
      }),

    delete: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        const { deleteCusta } = await import("./db-custas");
        await deleteCusta(input.id);
        return { success: true };
      }),

    getTotal: protectedProcedure
      .input(z.object({ devedorId: z.number().int().positive() }))
      .query(async ({ input }) => {
        const { getTotalCustasByDevedor } = await import("./db-custas");
        const total = await getTotalCustasByDevedor(input.devedorId);
        return { total };
      }),

    /** Total de custas livres (não vinculadas a acordo ativo) */
    getTotalLivres: protectedProcedure
      .input(z.object({ devedorId: z.number().int().positive() }))
      .query(async ({ input }) => {
        const { getTotalCustasLivresByDevedor } = await import("./db-custas");
        const total = await getTotalCustasLivresByDevedor(input.devedorId);
        return { total };
      }),
  }),

  // ─── Módulo Jurídico — Central de Demandas ────────────────────────────────────
  juridicoDemandas: router({
    tarefas: tarefasDemandaRouter,
    seedColunas: protectedProcedure
      .input(z.object({ targetUserId: z.number().int().positive().optional() }).optional())
      .mutation(async ({ input, ctx }) => {
        const scope = await getJuridicoScope(ctx.user, "criar");
        const { seedColunasPadrao } = await import("./db-demandas");
        await seedColunasPadrao(demandaTargetUser(scope, input?.targetUserId));
        return { success: true };
      }),
    getColunas: protectedProcedure
      .input(z.object({ targetUserId: z.number().int().positive().optional() }).optional())
      .query(async ({ input, ctx }) => {
        const scope = await getJuridicoScope(ctx.user);
        const { getColunasDemanda } = await import("./db-demandas");
        return getColunasDemanda(demandaTargetUser(scope, input?.targetUserId));
      }),
    getColunaEntrada: protectedProcedure.query(async ({ ctx }) => {
      await getJuridicoScope(ctx.user);
      const { getColunaEntrada } = await import("./db-demandas");
      return getColunaEntrada();
    }),
    createColuna: protectedProcedure
      .input(z.object({ nome: z.string().min(1).max(100), icone: z.string().optional(), cor: z.string().optional(), targetUserId: z.number().int().positive().optional() }))
      .mutation(async ({ input, ctx }) => {
        const scope = await getJuridicoScope(ctx.user, "criar");
        const { createColunaDemanda } = await import("./db-demandas");
        const { targetUserId, ...data } = input;
        await createColunaDemanda({ ...data, userId: demandaTargetUser(scope, targetUserId) });
        return { success: true };
      }),
    updateColuna: protectedProcedure
      .input(z.object({ id: z.number().int().positive(), nome: z.string().min(1).max(100).optional(), icone: z.string().optional(), cor: z.string().optional(), targetUserId: z.number().int().positive().optional() }))
      .mutation(async ({ input, ctx }) => {
        const scope = await getJuridicoScope(ctx.user, "editar");
        const { updateColunaDemanda } = await import("./db-demandas");
        const { id, targetUserId, ...data } = input;
        await updateColunaDemanda(id, demandaTargetUser(scope, targetUserId), data);
        return { success: true };
      }),
    deleteColuna: protectedProcedure
      .input(z.object({ id: z.number().int().positive(), targetUserId: z.number().int().positive().optional() }))
      .mutation(async ({ input, ctx }) => {
        const scope = await getJuridicoScope(ctx.user, "editar");
        const { deleteColunaDemanda } = await import("./db-demandas");
        await deleteColunaDemanda(input.id, demandaTargetUser(scope, input.targetUserId), async id => {
          await assertDemandaAccess(ctx.user, id, "editar");
        });
        return { success: true };
      }),
    reordenarColunas: protectedProcedure
      .input(z.object({ colunaIds: z.array(z.number().int().positive()).min(1).max(100), targetUserId: z.number().int().positive().optional() }))
      .mutation(async ({ input, ctx }) => {
        const scope = await getJuridicoScope(ctx.user, "editar");
        const { reordenarColunas } = await import("./db-demandas");
        await reordenarColunas(input.colunaIds, demandaTargetUser(scope, input.targetUserId));
        return { success: true };
      }),
    listar: protectedProcedure
      .input(z.object({ condominioId: z.number().int().positive().optional(), colunaId: z.number().int().positive().optional(), responsavelId: z.number().int().positive().optional() }).optional())
      .query(async ({ input, ctx }) => {
        const scope = await getJuridicoScope(ctx.user);
        if (input?.condominioId) assertDemandaTenant(scope, input.condominioId);
        const { getDemandas, assertColunaDemandaAccess } = await import("./db-demandas");
        if (input?.colunaId) await assertColunaDemandaAccess(input.colunaId, scope.actor.id, scope.admin);
        const rows = await getDemandas({ ...input, scopeCondition: demandaScopeCondition(scope, true) });
        // Recheck each case: task context never turns into document/financial access.
        return Promise.all(rows.map(async row => {
          const access = await assertDemandaAccess(ctx.user, row.id, "visualizar", true);
          return redigirContextoDemanda(row, access.acessoCompleto, access.gerencia);
        }));
      }),
    getById: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const access = await assertDemandaAccess(ctx.user, input.id, "visualizar", true);
        const { getDemandaById } = await import("./db-demandas");
        const row = await getDemandaById(input.id);
        if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Demanda não encontrada" });
        return redigirContextoDemanda(row, access.acessoCompleto, access.gerencia);
      }),
    create: protectedProcedure
      .input(z.object({
        condominioId: z.number().int().positive().optional().nullable(), equipeId: z.number().int().positive().optional().nullable(),
        colunaId: z.number().int().positive().optional(), solicitante: z.string().optional(), solicitanteTipo: z.string().optional(),
        canal: z.enum(["whatsapp", "email", "portal", "telefone", "presencial", "assembleia", "processo_interno", "manual"]),
        assunto: z.string().min(1).max(255), descricao: z.string().optional(),
        tipo: z.enum(["parecer", "convencao", "assembleia", "multa", "notificacao", "contratos", "cobranca_judicial", "processo", "audiencia", "execucao", "acompanhamento", "documentacao", "relatorio", "cadastro", "outro"]),
        prioridade: z.enum(["baixa", "media", "alta", "urgente"]).optional(), prazo: z.string().optional().nullable(),
        responsavelId: z.number().int().positive().optional().nullable(), responsavelNome: z.string().optional(),
        devedorId: z.number().int().positive().optional().nullable(), cobrancaId: z.number().int().positive().optional().nullable(),
      }))
      .mutation(async ({ input, ctx }) => {
        const scope = await getJuridicoScope(ctx.user, "criar");
        assertDemandaTenant(scope, input.condominioId);
        const { createDemanda, getColunaEntrada, assertColunaDemandaAccess, validarVinculosDemanda } = await import("./db-demandas");
        const atribuido = await validarAtribuicaoDemanda(ctx.user, scope, null, input, "criar");
        await validarVinculosDemanda(input);
        const colunaId = input.colunaId ?? (await getColunaEntrada())?.id;
        if (!colunaId) throw new TRPCError({ code: "BAD_REQUEST", message: "Coluna de entrada não configurada" });
        await assertColunaDemandaAccess(colunaId, scope.actor.id, scope.admin);
        const { responsavelNome: _ignorado, ...data } = input;
        return createDemanda({ ...data, ...atribuido, colunaId, prazo: input.prazo ? new Date(input.prazo) : null, criadoPorId: scope.actor.id });
      }),
    update: protectedProcedure
      .input(z.object({
        id: z.number().int().positive(), colunaId: z.number().int().positive().optional(),
        solicitante: z.string().optional(), solicitanteTipo: z.string().optional(),
        canal: z.enum(["whatsapp", "email", "portal", "telefone", "presencial", "assembleia", "processo_interno", "manual"]).optional(),
        assunto: z.string().min(1).max(255).optional(), descricao: z.string().optional(),
        tipo: z.enum(["parecer", "convencao", "assembleia", "multa", "notificacao", "contratos", "cobranca_judicial", "processo", "audiencia", "execucao", "acompanhamento", "documentacao", "relatorio", "cadastro", "outro"]).optional(),
        prioridade: z.enum(["baixa", "media", "alta", "urgente"]).optional(), prazo: z.string().optional().nullable(),
        responsavelId: z.number().int().positive().optional().nullable(), responsavelNome: z.string().optional().nullable(),
        condominioId: z.number().int().positive().optional().nullable(), equipeId: z.number().int().positive().optional().nullable(),
      }))
      .mutation(async ({ input, ctx }) => {
        const access = await assertDemandaAccess(ctx.user, input.id, "editar");
        const { executarDemandasAtomico, assertColunaDemandaAccess, getColunaEntrada, getColunaDemanda, validarVinculosDemanda } = await import("./db-demandas");
        const { id, prazo, responsavelNome: _ignorado, ...rest } = input;
        if ((rest.equipeId !== undefined && rest.equipeId !== access.demanda.equipeId) ||
            (rest.condominioId !== undefined && rest.condominioId !== access.demanda.condominioId)) {
          const { assertTrocaEquipeSemTarefas } = await import("./db-demandas");
          await assertTrocaEquipeSemTarefas(id);
        }
        const atribuido = await validarAtribuicaoDemanda(ctx.user, access.scope, access.demanda, rest);
        const condominioId = rest.condominioId !== undefined ? rest.condominioId : access.demanda.condominioId;
        if (rest.condominioId !== undefined) await validarVinculosDemanda({ condominioId, devedorId: access.demanda.devedorId, cobrancaId: access.demanda.cobrancaId });
        let colunaId = rest.colunaId;
        if (rest.responsavelId !== undefined && rest.responsavelId !== access.demanda.responsavelId && colunaId === undefined) {
          const atual = await getColunaDemanda(access.demanda.colunaId);
          if (atual?.tipo === "intermediaria") colunaId = (await getColunaEntrada())?.id;
        }
        if (colunaId !== undefined) await assertColunaDemandaAccess(colunaId, access.scope.actor.id, access.scope.admin);
        await executarDemandasAtomico([{ id, esperada: access.demanda, data: {
          ...rest, ...atribuido, ...(colunaId !== undefined ? { colunaId } : {}),
          ...(prazo !== undefined ? { prazo: prazo ? new Date(prazo) : null } : {}),
        } }], access.scope.actor, async () => {
          const fresh = await assertDemandaAccess(ctx.user, id, "editar");
          await validarAtribuicaoDemanda(ctx.user, fresh.scope, fresh.demanda, rest);
          if (colunaId !== undefined) await assertColunaDemandaAccess(colunaId, fresh.scope.actor.id, fresh.scope.admin);
          if (rest.condominioId !== undefined) await validarVinculosDemanda({ condominioId, devedorId: fresh.demanda.devedorId, cobrancaId: fresh.demanda.cobrancaId });
        });
        return { success: true };
      }),
    mover: protectedProcedure
      .input(z.object({ id: z.number().int().positive(), novaColunaId: z.number().int().positive(), novaOrdem: z.number().int().min(0).optional() }))
      .mutation(async ({ input, ctx }) => {
        const access = await assertDemandaAccess(ctx.user, input.id, "editar");
        const { executarDemandasAtomico, assertColunaDemandaAccess, contarTarefasAbertasDemanda } = await import("./db-demandas");
        await assertColunaDemandaAccess(input.novaColunaId, access.scope.actor.id, access.scope.admin);
        await executarDemandasAtomico([{ id: input.id, esperada: access.demanda, data: { colunaId: input.novaColunaId, ordemColuna: input.novaOrdem ?? 0 } }], access.scope.actor,
          async () => {
            const fresh = await assertDemandaAccess(ctx.user, input.id, "editar");
            await assertColunaDemandaAccess(input.novaColunaId, fresh.scope.actor.id, fresh.scope.admin);
          });
        return { success: true, tarefasAbertas: await contarTarefasAbertasDemanda(input.id) };
      }),
    acaoEmLote: protectedProcedure
      .input(z.object({
        ids: z.array(z.number().int().positive()).min(1).max(100), acao: z.enum(["reatribuir", "mover_coluna", "alterar_prioridade"]),
        responsavelId: z.number().int().positive().optional().nullable(), responsavelNome: z.string().optional().nullable(),
        colunaId: z.number().int().positive().optional(), prioridade: z.enum(["baixa", "media", "alta", "urgente"]).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        if (new Set(input.ids).size !== input.ids.length) throw new TRPCError({ code: "BAD_REQUEST", message: "IDs duplicados" });
        if ((input.acao === "reatribuir" && input.responsavelId === undefined) || (input.acao === "mover_coluna" && !input.colunaId) || (input.acao === "alterar_prioridade" && !input.prioridade)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o destino da ação em lote" });
        }
        const { executarDemandasAtomico, assertColunaDemandaAccess, getColunaDemanda, getColunaEntrada } = await import("./db-demandas");
        const operacoes: Parameters<typeof executarDemandasAtomico>[0] = [];
        let autor;
        // All selections, destinations and executors checked before the first write.
        for (const id of input.ids) {
          const access = await assertDemandaAccess(ctx.user, id, "editar");
          autor = access.scope.actor;
          if (!access.scope.admin && !access.gerencia) throw new TRPCError({ code: "FORBIDDEN", message: "Ação em lote exige gestão da equipe" });
          const data: Record<string, any> = {};
          if (input.acao === "reatribuir") {
            Object.assign(data, await validarAtribuicaoDemanda(ctx.user, access.scope, access.demanda, { responsavelId: input.responsavelId }));
            if (input.responsavelId !== access.demanda.responsavelId && (await getColunaDemanda(access.demanda.colunaId))?.tipo === "intermediaria") {
              data.colunaId = (await getColunaEntrada())?.id;
            }
          } else if (input.acao === "mover_coluna") {
            await assertColunaDemandaAccess(input.colunaId!, access.scope.actor.id, access.scope.admin);
            data.colunaId = input.colunaId;
          } else data.prioridade = input.prioridade;
          operacoes.push({ id, esperada: access.demanda, data });
        }
        await executarDemandasAtomico(operacoes, autor!, async () => {
          for (const id of input.ids) {
            const fresh = await assertDemandaAccess(ctx.user, id, "editar");
            if (!fresh.scope.admin && !fresh.gerencia) throw new TRPCError({ code: "FORBIDDEN", message: "Gestão revogada" });
            if (input.acao === "reatribuir") await validarAtribuicaoDemanda(ctx.user, fresh.scope, fresh.demanda, { responsavelId: input.responsavelId });
            const coluna = operacoes.find(op => op.id === id)?.data.colunaId;
            if (coluna !== undefined) await assertColunaDemandaAccess(coluna, fresh.scope.actor.id, fresh.scope.admin);
          }
        });
        return { atualizadas: input.ids.length };
      }),
    reordenarDemandas: protectedProcedure
      .input(z.object({ ids: z.array(z.number().int().positive()).min(1).max(200) }))
      .mutation(async ({ input, ctx }) => {
        if (new Set(input.ids).size !== input.ids.length) throw new TRPCError({ code: "BAD_REQUEST", message: "IDs duplicados" });
        const { executarDemandasAtomico, assertColunaDemandaAccess } = await import("./db-demandas");
        const operacoes = [];
        let colunaId: number | undefined;
        let autor;
        for (const [index, id] of Array.from(input.ids.entries())) {
          const access = await assertDemandaAccess(ctx.user, id, "editar");
          autor = access.scope.actor;
          if (colunaId !== undefined && colunaId !== access.demanda.colunaId) throw new TRPCError({ code: "BAD_REQUEST", message: "Reordene uma coluna por vez" });
          colunaId = access.demanda.colunaId;
          await assertColunaDemandaAccess(colunaId, access.scope.actor.id, access.scope.admin);
          operacoes.push({ id, esperada: access.demanda, data: { ordemColuna: index } });
        }
        await executarDemandasAtomico(operacoes, autor!, async () => {
          for (const id of input.ids) {
            const fresh = await assertDemandaAccess(ctx.user, id, "editar");
            await assertColunaDemandaAccess(fresh.demanda.colunaId, fresh.scope.actor.id, fresh.scope.admin);
          }
        });
        return { success: true };
      }),
    delete: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const access = await assertDemandaAccess(ctx.user, input.id, "excluir");
        const { deleteDemanda } = await import("./db-demandas");
        await deleteDemanda(input.id, access.scope.actor, access.demanda, async () => { await assertDemandaAccess(ctx.user, input.id, "excluir"); });
        return { success: true, cancelada: true };
      }),
    getTimeline: protectedProcedure
      .input(z.object({ demandaId: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const access = await assertDemandaAccess(ctx.user, input.demandaId, "visualizar", true);
        const { getTimelineDemanda } = await import("./db-demandas");
        const rows = await getTimelineDemanda(input.demandaId);
        return access.acessoCompleto ? rows : rows.filter(row => row.tipo === "comentario" && row.usuarioId === access.scope.actor.id);
      }),
    addComentario: protectedProcedure
      .input(z.object({ demandaId: z.number().int().positive(), descricao: z.string().trim().min(1).max(20000), tipo: z.enum(["comentario", "whatsapp", "email", "outro"]).default("comentario") }))
      .mutation(async ({ input, ctx }) => {
        const access = await assertDemandaAccess(ctx.user, input.demandaId, "visualizar", true);
        if (!access.acessoCompleto && input.tipo !== "comentario") {
          throw new TRPCError({ code: "FORBIDDEN", message: "Contexto de tarefa permite somente comentário" });
        }
        const { addTimelineEvento, getNomeActorDemanda } = await import("./db-demandas");
        await addTimelineEvento({ demandaId: input.demandaId, tipo: input.tipo, descricao: input.descricao,
          usuarioId: access.scope.actor.id, usuarioNome: await getNomeActorDemanda(access.scope.actor.id) });
        return { success: true };
      }),
    listarAssembleias: protectedProcedure
      .input(z.object({
        condominioId: z.number().int().positive().optional(),
        status: z.string().optional(),
      }).optional())
      .query(async ({ input, ctx }) => {
        const { getAssembleias } = await import("./db-demandas");
        const carteira = await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user);
        if (carteira) {
          if (input?.condominioId) await (await import("./tenant-guard")).assertCondominioAccess(carteira.actor, input.condominioId);
          const ids = input?.condominioId ? [input.condominioId] : carteira.ids;
          const rows = (await Promise.all(ids.map(condominioId => getAssembleias({ ...input, condominioId })))).flat();
          return rows.sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());
        }
        return getAssembleias(input);
      }),
    getAssembleiaById: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const { getAssembleiaById } = await import("./db-demandas");
        const assembleia = await getAssembleiaById(input.id);
        const carteira = await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user);
        if (carteira) {
          if (!assembleia?.condominioId) throw new TRPCError({ code: "NOT_FOUND", message: "Assembleia não encontrada" });
          await (await import("./tenant-guard")).assertCondominioAccess(carteira.actor, assembleia.condominioId);
        }
        return assembleia;
      }),
    createAssembleia: protectedProcedure
      .input(z.object({
        condominioId: z.number().int().positive().optional().nullable(),
        tipo: z.enum(["ordinaria", "extraordinaria", "prestacao_contas", "eleicao", "outro"]),
        data: z.string(),
        hora: z.string().regex(/^\d{2}:\d{2}$/),
        endereco: z.string().optional(),
        advogadoResponsavelId: z.number().int().positive().optional().nullable(),
        advogadoNome: z.string().optional(),
        pauta: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { createAssembleia } = await import("./db-demandas");
        const carteira = await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user);
        const condominioId = carteira
          ? await (await import("./tenant-guard")).resolveCondominioEfetivo(carteira.actor, input.condominioId ?? undefined)
          : input.condominioId;
        if (carteira && !condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe um condomínio ativo autorizado." });
        await createAssembleia({
          ...input,
          condominioId,
          data: new Date(input.data),
          criadoPorId: ctx.user.id,
        });
        return { success: true };
      }),
    updateAssembleia: protectedProcedure
      .input(z.object({
        id: z.number().int().positive(),
        tipo: z.enum(["ordinaria", "extraordinaria", "prestacao_contas", "eleicao", "outro"]).optional(),
        data: z.string().optional(),
        hora: z.string().optional(),
        endereco: z.string().optional(),
        advogadoResponsavelId: z.number().int().positive().optional().nullable(),
        advogadoNome: z.string().optional(),
        status: z.enum(["agendada", "realizada", "cancelada"]).optional(),
        pauta: z.string().optional(),
        ata: z.string().optional(),
        horasGastas: z.string().optional(),
        observacoes: z.string().optional(),
        condominioId: z.number().int().positive().optional().nullable(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { updateAssembleia } = await import("./db-demandas");
        const carteira = await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user);
        if (carteira) {
          const assembleia = await (await import("./db-demandas")).getAssembleiaById(input.id);
          if (!assembleia?.condominioId) throw new TRPCError({ code: "NOT_FOUND", message: "Assembleia não encontrada" });
          const { assertCondominioAccess } = await import("./tenant-guard");
          await assertCondominioAccess(carteira.actor, assembleia.condominioId);
          if (input.condominioId === null) throw new TRPCError({ code: "FORBIDDEN", message: "Assembleia deve possuir condomínio autorizado." });
          if (input.condominioId !== undefined) await assertCondominioAccess(carteira.actor, input.condominioId);
        }
        const { id, data, ...rest } = input;
        await updateAssembleia(id, {
          ...rest,
          ...(data ? { data: new Date(data) } : {}),
        });
        return { success: true };
      }),
    deleteAssembleia: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const { deleteAssembleia } = await import("./db-demandas");
        const carteira = await (await import("./escopo-explicito")).getCarteiraExplicita(ctx.user);
        if (carteira) {
          const assembleia = await (await import("./db-demandas")).getAssembleiaById(input.id);
          if (!assembleia?.condominioId) throw new TRPCError({ code: "NOT_FOUND", message: "Assembleia não encontrada" });
          await (await import("./tenant-guard")).assertCondominioAccess(carteira.actor, assembleia.condominioId);
        }
        await deleteAssembleia(input.id);
        return { success: true };
      }),
    dashboard: protectedProcedure.query(async ({ ctx }) => {
      const scope = await getJuridicoScope(ctx.user);
      const { getDashboardJuridico } = await import("./db-demandas");
      return getDashboardJuridico(demandaScopeCondition(scope, true), scope.admin);
    }),
    // Listar todos os usuários com role "advogado" para usar como responsáveis
    getAdvogados: protectedProcedure
      .input(z.object({ demandaId: z.number().int().positive().optional(), equipeId: z.number().int().positive().optional(), condominioId: z.number().int().positive().optional() }).optional())
      .query(async ({ input, ctx }) => {
        const scope = await getJuridicoScope(ctx.user);
        const { getAdvogados } = await import("./db-demandas");
        let equipeId = input?.equipeId;
        let condominioId = input?.condominioId;
        if (input?.demandaId) {
          const access = await assertDemandaAccess(ctx.user, input.demandaId);
          equipeId = access.demanda.equipeId ?? undefined;
          condominioId = access.demanda.condominioId ?? undefined;
        }
        if (condominioId) assertDemandaTenant(scope, condominioId);
        if (!scope.admin && equipeId && !scope.equipeIds.includes(equipeId) && !scope.gestorEquipeIds.includes(equipeId)) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Equipe fora do escopo" });
        }
        return getAdvogados({ admin: scope.admin, somenteProprio: !!input?.demandaId && !equipeId, actorId: scope.actor.id, equipeIds: equipeId ? [equipeId] : Array.from(new Set([...scope.equipeIds, ...scope.gestorEquipeIds])), condominioIds: condominioId ? [condominioId] : scope.condominioIds });
      }),

    // ── Visão Consolidada do Administrador ───────────────────────────────────
    listarDemandasConsolidadas: protectedProcedure
      .input(z.object({ filtroAdvogadoId: z.number().int().positive().optional() }).optional())
      .query(async ({ input, ctx }) => {
        const scope = await getJuridicoScope(ctx.user);
        if (!scope.admin) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Apenas administradores podem acessar a visão consolidada" });
        }
        const { listarDemandasConsolidadas } = await import("./db-demandas");
        return listarDemandasConsolidadas(input?.filtroAdvogadoId);
      }),

    listarAdvogadosComDemandas: protectedProcedure
      .query(async ({ ctx }) => {
        const scope = await getJuridicoScope(ctx.user);
        if (!scope.admin) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Apenas administradores podem acessar esta lista" });
        }
        const { listarAdvogadosComDemandas } = await import("./db-demandas");
        return listarAdvogadosComDemandas();
      }),
    // Escalar devedor inadimplente para o jurídico
    escalarParaJuridico: protectedProcedure
      .input(z.object({
        devedorId: z.number().int().positive(),
        condominioId: z.number().int().positive().optional(),
        nomeDevedor: z.string().min(1),
        cpfDevedor: z.string().optional(),
        unidadeDevedor: z.string().min(1),
        valorDivida: z.number().int().min(0),
        qtdCobrancas: z.number().int().min(0),
        assunto: z.string().min(1).max(255),
        descricao: z.string().optional(),
        prioridade: z.enum(["baixa", "media", "alta", "urgente"]).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const scope = await getJuridicoScope(ctx.user, "criar");
        assertDemandaTenant(scope, input.condominioId);
        const { escalarParaJuridico, validarVinculosDemanda, getNomeActorDemanda } = await import("./db-demandas");
        await validarVinculosDemanda(input);
        const result = await escalarParaJuridico({
          ...input,
          criadoPorId: scope.actor.id,
          criadoPorNome: await getNomeActorDemanda(scope.actor.id),
        });
        return { demandaId: result.demandaId, numero: result.numero };
      }),
        // Obter dados do devedor vinculado a uma demanda
    getCobrancasVinculadas: protectedProcedure
      .input(z.object({ demandaId: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        await assertDemandaAccess(ctx.user, input.demandaId);
        const { getCobrancasVinculadas } = await import("./db-demandas");
        return getCobrancasVinculadas(input.demandaId);
      }),

    // ── Anexos de Demandas ────────────────────────────────────────────────────
    getAnexos: protectedProcedure
      .input(z.object({ demandaId: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const access = await assertDemandaAccess(ctx.user, input.demandaId);
        if (!access.acessoCompleto) throw new TRPCError({ code: "NOT_FOUND", message: "Demanda não encontrada" });
        const db = await getDb();
        if (!db) return [];
        const { anexosDemanda } = await import("../drizzle/schema");
        const { eq, desc } = await import("drizzle-orm");
        return db.select().from(anexosDemanda)
          .where(eq(anexosDemanda.demandaId, input.demandaId))
          .orderBy(desc(anexosDemanda.createdAt));
      }),

    uploadAnexoDemanda: protectedProcedure
      .input(z.object({
        demandaId: z.number().int().positive(),
        fileBase64: z.string(),
        fileName: z.string().max(255),
        mimeType: z.string().max(100),
        tamanho: z.number().int().positive(),
      }))
      .mutation(async ({ input, ctx }) => {
        const access = await assertDemandaAccess(ctx.user, input.demandaId, "editar");
        if (!access.acessoCompleto) throw new TRPCError({ code: "NOT_FOUND", message: "Demanda não encontrada" });
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { storagePut } = await import("./storage");
        const { getNomeActorDemanda } = await import("./db-demandas");
        const { anexosDemanda } = await import("../drizzle/schema");
        const buffer = Buffer.from(input.fileBase64, "base64");
        const ext = input.fileName.split(".").pop() ?? "bin";
        const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const fileKey = `juridico/demandas/${input.demandaId}/anexos/${suffix}.${ext}`;
        const { url } = await storagePut(fileKey, buffer, input.mimeType);
        const [result] = await db.insert(anexosDemanda).values({
          demandaId: input.demandaId,
          nome: input.fileName,
          fileKey,
          url,
          mimeType: input.mimeType,
          tamanho: input.tamanho,
          uploadadoPorId: access.scope.actor.id,
          uploadadoPorNome: await getNomeActorDemanda(access.scope.actor.id),
        });
        return { id: (result as any).insertId, url, nome: input.fileName };
      }),

    deleteAnexoDemanda: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { anexosDemanda } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        const [anexo] = await db.select().from(anexosDemanda).where(eq(anexosDemanda.id, input.id));
        if (!anexo) throw new TRPCError({ code: "NOT_FOUND", message: "Anexo não encontrado" });
        const access = await assertDemandaAccess(ctx.user, anexo.demandaId, "editar");
        if (!access.acessoCompleto) throw new TRPCError({ code: "NOT_FOUND", message: "Demanda não encontrada" });
        if (!access.scope.admin && !access.gerencia && anexo.uploadadoPorId !== access.scope.actor.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Sem permissão para excluir este anexo" });
        }
        await db.delete(anexosDemanda).where(eq(anexosDemanda.id, input.id));
        return { ok: true };
      }),

    // Produtividade por advogado (admin only) — para o Dashboard Jurídico Unificado
    produtividadeAdvogados: adminProcedure
      .input(z.object({ mes: z.number().int().min(1).max(12).optional(), ano: z.number().int().optional() }).optional())
      .query(async ({ input, ctx }) => {
        const scope = await getJuridicoScope(ctx.user);
        if (!scope.admin) throw new TRPCError({ code: "FORBIDDEN", message: "Apenas administradores" });
        const db = await getDb();
        if (!db) return [];
        const { demandas, prazosJuridicos, processosJudiciais, users } = await import("../drizzle/schema");
        const { eq, and, gte, lte, sql, asc } = await import("drizzle-orm");

        const agora = new Date();
        const ano = input?.ano ?? agora.getFullYear();
        const mes = input?.mes ?? (agora.getMonth() + 1);
        const inicioMes = new Date(ano, mes - 1, 1);
        const fimMes = new Date(ano, mes, 0, 23, 59, 59);

        // Buscar todos os advogados ativos
        const advogados = await db
          .select({ id: users.id, name: users.name, email: users.email })
          .from(users)
          .where(and(eq(users.role, "advogado"), eq(users.isActive, 1)))
          .orderBy(asc(users.name));

        if (advogados.length === 0) return [];

        // Demandas concluídas no mês por advogado (colunaId = coluna de saída)
        const { colunasDemanda } = await import("../drizzle/schema");
        const [colunaSaida] = await db
          .select({ id: colunasDemanda.id })
          .from(colunasDemanda)
          .where(eq(colunasDemanda.tipo, "saida"))
          .limit(1);

        const demandasConcluidasPorAdv = colunaSaida ? await db
          .select({
            responsavelId: demandas.responsavelId,
            total: sql<number>`COUNT(*)`,
          })
          .from(demandas)
          .where(
            and(
              eq(demandas.colunaId, colunaSaida.id),
              gte(demandas.updatedAt, inicioMes),
              lte(demandas.updatedAt, fimMes)
            )
          )
          .groupBy(demandas.responsavelId) : [];

        // Demandas ativas por advogado
        const demandasAtivasPorAdv = await db
          .select({
            responsavelId: demandas.responsavelId,
            total: sql<number>`COUNT(*)`,
          })
          .from(demandas)
          .where(colunaSaida ? sql`${demandas.colunaId} != ${colunaSaida.id}` : sql`1=1`)
          .groupBy(demandas.responsavelId);

        // Prazos cumpridos vs atrasados por advogado
        const prazosCumpridosPorAdv = await db
          .select({
            responsavelId: prazosJuridicos.responsavelId,
            cumpridos: sql<number>`SUM(CASE WHEN ${prazosJuridicos.status} = 'concluido' THEN 1 ELSE 0 END)`,
            atrasados: sql<number>`SUM(CASE WHEN ${prazosJuridicos.status} = 'atrasado' THEN 1 ELSE 0 END)`,
          })
          .from(prazosJuridicos)
          .groupBy(prazosJuridicos.responsavelId);

        // Processos ativos por advogado
        const processosAtivosPorAdv = await db
          .select({
            advogadoId: processosJudiciais.advogadoId,
            total: sql<number>`COUNT(*)`,
          })
          .from(processosJudiciais)
          .where(eq(processosJudiciais.status, "ativo"))
          .groupBy(processosJudiciais.advogadoId);

        // Montar mapas para lookup O(1)
        const mapConcluidas = new Map(demandasConcluidasPorAdv.map(r => [r.responsavelId, r.total ?? 0]));
        const mapAtivas = new Map(demandasAtivasPorAdv.map(r => [r.responsavelId, r.total ?? 0]));
        const mapPrazos = new Map(prazosCumpridosPorAdv.map(r => [r.responsavelId, r]));
        const mapProcessos = new Map(processosAtivosPorAdv.map(r => [r.advogadoId, r.total ?? 0]));

        return advogados.map(adv => ({
          id: adv.id,
          nome: adv.name,
          email: adv.email,
          demandasConcluidasMes: mapConcluidas.get(adv.id) ?? 0,
          demandasAtivas: mapAtivas.get(adv.id) ?? 0,
          prazosCumpridos: mapPrazos.get(adv.id)?.cumpridos ?? 0,
          prazosAtrasados: mapPrazos.get(adv.id)?.atrasados ?? 0,
          processosAtivos: mapProcessos.get(adv.id) ?? 0,
        }));
      }),
  }),
  // ─── Publicações Jurídicas ────────────────────────────────────────────────────────────────────
  publicacoes: router({
    // Dashboard com contadores
    dashboard: protectedProcedure.query(async () => {
      const { getDashboardPublicacoes } = await import("./db-publicacoes");
      return getDashboardPublicacoes();
    }),

    // Listagem de publicações com filtros
    listar: protectedProcedure
      .input(z.object({
        status: z.string().optional(),
        monitoramentoId: z.number().int().positive().optional(),
        lida: z.number().int().min(0).max(1).optional(),
        limit: z.number().int().positive().max(200).optional(),
        offset: z.number().int().min(0).optional(),
      }).optional())
      .query(async ({ input }) => {
        const { listarPublicacoes } = await import("./db-publicacoes");
        return listarPublicacoes(input ?? undefined);
      }),

    // Detalhe de uma publicação
    getById: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .query(async ({ input }) => {
        const { getPublicacao } = await import("./db-publicacoes");
        return getPublicacao(input.id);
      }),

    // Criar publicação manual
    criarManual: protectedProcedure
      .input(z.object({
        monitoramentoId: z.number().int().positive().optional(),
        tribunal: z.string().max(100).optional(),
        comarca: z.string().max(100).optional(),
        vara: z.string().max(150).optional(),
        dataPublicacao: z.string().optional(),
        tipo: z.enum(["intimacao", "sentenca", "despacho", "audiencia", "decisao", "outro"]),
        textoCompleto: z.string().min(1),
        numeroCNJ: z.string().max(30).optional(),
        responsavelNome: z.string().max(255).optional(),
      }))
      .mutation(async ({ input }) => {
        const { createPublicacaoManual } = await import("./db-publicacoes");
        return createPublicacaoManual({
          ...input,
          dataPublicacao: input.dataPublicacao ? new Date(input.dataPublicacao) : null,
        });
      }),

    // Atualizar status
    updateStatus: protectedProcedure
      .input(z.object({
        id: z.number().int().positive(),
        status: z.enum(["nova", "analisando", "aguardando_providencia", "providenciada", "arquivada"]),
      }))
      .mutation(async ({ input }) => {
        const { updatePublicacaoStatus, marcarPublicacaoLida } = await import("./db-publicacoes");
        await updatePublicacaoStatus(input.id, input.status);
        await marcarPublicacaoLida(input.id);
      }),

    // Atualizar campos da publicação
    update: protectedProcedure
      .input(z.object({
        id: z.number().int().positive(),
        status: z.enum(["nova", "analisando", "aguardando_providencia", "providenciada", "arquivada"]).optional(),
        lida: z.number().int().min(0).max(1).optional(),
        observacoes: z.string().optional(),
        responsavelNome: z.string().max(255).optional(),
        numeroCNJ: z.string().max(30).optional(),
      }))
      .mutation(async ({ input }) => {
        const { updatePublicacao } = await import("./db-publicacoes");
        const { id, ...rest } = input;
        await updatePublicacao(id, rest);
      }),

    // Marcar como lida
    marcarLida: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        const { marcarPublicacaoLida } = await import("./db-publicacoes");
        await marcarPublicacaoLida(input.id);
      }),

    // ─── Monitoramentos ────────────────────────────────────────────────────────────────────
    monitoramentos: router({
      listar: protectedProcedure.query(async () => {
        const { listarMonitoramentos } = await import("./db-publicacoes");
        return listarMonitoramentos();
      }),

      create: protectedProcedure
        .input(z.object({
          advogadoNome: z.string().min(1).max(255),
          oab: z.string().max(30).optional(),
          uf: z.string().max(2).optional(),
          palavrasChave: z.string().optional(),
        }))
        .mutation(async ({ input }) => {
          const { createMonitoramento } = await import("./db-publicacoes");
          return createMonitoramento(input);
        }),

      update: protectedProcedure
        .input(z.object({
          id: z.number().int().positive(),
          advogadoNome: z.string().min(1).max(255).optional(),
          oab: z.string().max(30).optional(),
          uf: z.string().max(2).optional(),
          palavrasChave: z.string().optional(),
        }))
        .mutation(async ({ input }) => {
          const { updateMonitoramento } = await import("./db-publicacoes");
          const { id, ...rest } = input;
          await updateMonitoramento(id, rest);
        }),

      delete: protectedProcedure
        .input(z.object({ id: z.number().int().positive() }))
        .mutation(async ({ input }) => {
          const { deleteMonitoramento } = await import("./db-publicacoes");
          await deleteMonitoramento(input.id);
        }),

      toggle: protectedProcedure
        .input(z.object({ id: z.number().int().positive() }))
        .mutation(async ({ input }) => {
          const { toggleMonitoramento } = await import("./db-publicacoes");
          await toggleMonitoramento(input.id);
        }),
    }),
  }),

  // ─── Alertas de Inadimplência de Acordos ─────────────────────────────────────
  alertasAcordo: router({
    // Listar alertas com filtros
    list: protectedProcedure
      .input(z.object({
        status: z.enum(["pendente", "em_tratativa", "resolvido", "ignorado"]).optional(),
        nivel: z.number().optional(),
        condominioId: z.number().optional(),
        page: z.number().default(1),
        limit: z.number().default(50),
      }))
      .query(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { alertasInadimplenciaAcordo, acordos, devedores, condominios } = await import("../drizzle/schema");
        const { eq, and, desc, count } = await import("drizzle-orm");

        const conditions: any[] = [];
        if (input.status) conditions.push(eq(alertasInadimplenciaAcordo.status, input.status));
        if (input.nivel !== undefined) conditions.push(eq(alertasInadimplenciaAcordo.nivel, input.nivel));
        if (input.condominioId) conditions.push(eq(alertasInadimplenciaAcordo.condominioId, input.condominioId));
        // Cobrador só vê alertas do seu condomínio
        if (ctx.user.role !== "admin" && ctx.user.condominioId) {
          conditions.push(eq(alertasInadimplenciaAcordo.condominioId, ctx.user.condominioId));
        }

        const offset = (input.page - 1) * input.limit;
        const where = conditions.length > 0 ? and(...conditions) : undefined;

        const [rows, totalRows] = await Promise.all([
          db.select({
            id: alertasInadimplenciaAcordo.id,
            acordoId: alertasInadimplenciaAcordo.acordoId,
            parcelaId: alertasInadimplenciaAcordo.parcelaId,
            condominioId: alertasInadimplenciaAcordo.condominioId,
            devedorId: alertasInadimplenciaAcordo.devedorId,
            nivel: alertasInadimplenciaAcordo.nivel,
            diasAtraso: alertasInadimplenciaAcordo.diasAtraso,
            valorParcela: alertasInadimplenciaAcordo.valorParcela,
            dataVencimento: alertasInadimplenciaAcordo.dataVencimento,
            installmentNumber: alertasInadimplenciaAcordo.installmentNumber,
            totalParcelas: alertasInadimplenciaAcordo.totalParcelas,
            statusBoleto: alertasInadimplenciaAcordo.statusBoleto,
            temBoletoAtualizado: alertasInadimplenciaAcordo.temBoletoAtualizado,
            status: alertasInadimplenciaAcordo.status,
            resolvidoEm: alertasInadimplenciaAcordo.resolvidoEm,
            observacao: alertasInadimplenciaAcordo.observacao,
            createdAt: alertasInadimplenciaAcordo.createdAt,
            // Joins
            devedorNome: devedores.name,
            devedorUnidade: devedores.unitNumber,
            devedorBloco: devedores.bloco,
            condominioNome: condominios.name,
          })
          .from(alertasInadimplenciaAcordo)
          .innerJoin(devedores, eq(alertasInadimplenciaAcordo.devedorId, devedores.id))
          .innerJoin(condominios, eq(alertasInadimplenciaAcordo.condominioId, condominios.id))
          .where(where)
          .orderBy(desc(alertasInadimplenciaAcordo.nivel), desc(alertasInadimplenciaAcordo.diasAtraso))
          .limit(input.limit)
          .offset(offset),
          db.select({ total: count() }).from(alertasInadimplenciaAcordo).where(where),
        ]);

        return { rows, total: Number(totalRows[0]?.total ?? 0) };
      }),

    // Atualizar status de um alerta
    atualizarStatus: protectedProcedure
      .input(z.object({
        id: z.number(),
        status: z.enum(["pendente", "em_tratativa", "resolvido", "ignorado"]),
        observacao: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const db = await (await import("./db")).getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB indisponível" });
        const { alertasInadimplenciaAcordo } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");

        await db.update(alertasInadimplenciaAcordo)
          .set({
            status: input.status,
            observacao: input.observacao,
            resolvidoPor: ["resolvido", "ignorado"].includes(input.status) ? ctx.user.id : undefined,
            resolvidoEm: ["resolvido", "ignorado"].includes(input.status) ? new Date() : undefined,
            updatedAt: new Date(),
          })
          .where(eq(alertasInadimplenciaAcordo.id, input.id));

        return { ok: true };
      }),

    // Contagem de alertas pendentes (para badge no menu)
    contarPendentes: protectedProcedure.query(async ({ ctx }) => {
      const db = await (await import("./db")).getDb();
      if (!db) return { total: 0, criticos: 0 };
      const { alertasInadimplenciaAcordo } = await import("../drizzle/schema");
      const { eq, and, count } = await import("drizzle-orm");

      const conditions: any[] = [eq(alertasInadimplenciaAcordo.status, "pendente")];
      if (ctx.user.role !== "admin" && ctx.user.condominioId) {
        conditions.push(eq(alertasInadimplenciaAcordo.condominioId, ctx.user.condominioId));
      }

      const [total, criticos] = await Promise.all([
        db.select({ total: count() }).from(alertasInadimplenciaAcordo).where(and(...conditions)),
        db.select({ total: count() }).from(alertasInadimplenciaAcordo)
          .where(and(...conditions, eq(alertasInadimplenciaAcordo.nivel, 3))),
      ]);

      return { total: Number(total[0]?.total ?? 0), criticos: Number(criticos[0]?.total ?? 0) };
    }),
  }),

  // ─── Agendamentos — Status dos jobs Heartbeat ─────────────────────────────────
  agendamentos: router({
    listar: protectedProcedure
      .query(async ({ ctx }) => {
        const cookies = parseCookieHeader(ctx.req.headers.cookie || "");
        const sessionCookie = cookies[COOKIE_NAME] ?? "";
        try {
          const result = await listHeartbeatJobs(sessionCookie);
          return { jobs: result.jobs, total: result.total };
        } catch {
          return { jobs: [], total: 0 };
        }
      }),
  }),
  doerjMonitoramentos: doerjMonitoramentosRouter,
  pjePublicacoes: pjePublicacoesRouter,
  tjrj: tjrjRouter,
  // ─── DOERJ — Monitoramento do Diário Oficial do Estado do RJ ─────────────────
  doerj: router({
    // Listar publicações encontradas
    listar: protectedProcedure
      .input(z.object({
        lida: z.boolean().optional(),
        limit: z.number().min(1).max(200).default(50),
        offset: z.number().min(0).default(0),
      }).optional())
      .query(async ({ input }) => {
        const db = await getDb();
        if (!db) return { publicacoes: [], total: 0 };
        const { doerjPublicacoes } = await import("../drizzle/schema");
        const { eq, desc, count, and } = await import("drizzle-orm");
        const limit = input?.limit ?? 50;
        const offset = input?.offset ?? 0;
        const conditions: ReturnType<typeof eq>[] = [];
        if (input?.lida !== undefined) {
          conditions.push(eq(doerjPublicacoes.lida, input.lida ? 1 : 0));
        }
        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
        const [rows, totalRows] = await Promise.all([
          db.select().from(doerjPublicacoes)
            .where(whereClause)
            .orderBy(desc(doerjPublicacoes.dataPublicacao), desc(doerjPublicacoes.createdAt))
            .limit(limit)
            .offset(offset),
          db.select({ total: count() }).from(doerjPublicacoes).where(whereClause),
        ]);
        return { publicacoes: rows, total: Number(totalRows[0]?.total ?? 0) };
      }),

    // Marcar uma publicação como lida
    marcarLida: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input }) => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { doerjPublicacoes } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        await db.update(doerjPublicacoes).set({ lida: 1 }).where(eq(doerjPublicacoes.id, input.id));
        return { ok: true };
      }),

    // Marcar todas como lidas
    marcarTodasLidas: protectedProcedure
      .mutation(async () => {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
        const { doerjPublicacoes } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        await db.update(doerjPublicacoes).set({ lida: 1 }).where(eq(doerjPublicacoes.lida, 0));
        return { ok: true };
      }),

    // Contador de não lidas (para badge no menu)
    contadorNaoLidas: protectedProcedure
      .query(async () => {
        const db = await getDb();
        if (!db) return { total: 0 };
        const { doerjPublicacoes } = await import("../drizzle/schema");
        const { eq, count } = await import("drizzle-orm");
        const [row] = await db.select({ total: count() }).from(doerjPublicacoes)
          .where(eq(doerjPublicacoes.lida, 0));
        return { total: Number(row?.total ?? 0) };
      }),
  }),
});
export type AppRouter = typeof appRouter;
