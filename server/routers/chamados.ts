import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, adminProcedure } from "../_core/trpc";
import { requirePermission } from "../rbac";
import { logAudit } from "../audit";
import { AREAS_IDS, STATUS_IDS, type AreaChamado } from "../../shared/chamados";
import * as svc from "../chamados";
import * as avisos from "../chamados-avisos";

const areaZ = z.enum(AREAS_IDS as [AreaChamado, ...AreaChamado[]]);
const statusZ = z.enum(STATUS_IDS as [typeof STATUS_IDS[number], ...typeof STATUS_IDS[number][]]);
const anexosZ = z.array(z.object({
  nome: z.string().min(1).max(255),
  // base64 de até 5 MB (≈ 6,7 milhões de caracteres); o limite exato é conferido no serviço
  base64: z.string().min(1).max(7_200_000),
})).max(5).optional();

const ver = requirePermission("chamados", "visualizar");
const criar = requirePermission("chamados", "criar");
const editar = requirePermission("chamados", "editar");

const ator = (u: any): svc.Ator => ({
  id: u.id, role: u.role, condominioId: u.condominioId ?? null, escopoCondominios: u.escopoCondominios ?? null,
  name: u.name ?? null, email: u.email ?? null,
});

export const chamadosRouter = router({
  listar: ver
    .input(z.object({
      condominioId: z.number().int().positive().optional(),
      status: z.union([statusZ, z.literal("abertos"), z.literal("todos")]).optional(),
      area: areaZ.optional(),
      responsavelId: z.union([z.number().int().positive(), z.literal("sem"), z.literal("eu")]).optional(),
      busca: z.string().max(100).optional(),
      limit: z.number().int().min(1).max(200).optional(),
      offset: z.number().int().min(0).optional(),
    }))
    .query(({ ctx, input }) => svc.listarChamados(ator(ctx.user), input)),

  resumo: ver.query(({ ctx }) => svc.resumoFila(ator(ctx.user))),

  detalhe: ver
    .input(z.object({ id: z.number().int().positive() }))
    .query(({ ctx, input }) => svc.detalheChamado(ator(ctx.user), input.id)),

  baixarAnexo: ver
    .input(z.object({ anexoId: z.number().int().positive() }))
    .mutation(({ ctx, input }) => svc.baixarAnexo(ator(ctx.user), input.anexoId)),

  responsaveis: ver.query(({ ctx }) => {
    svc.exigirEscritorio(ator(ctx.user));
    return svc.responsaveisDisponiveis();
  }),

  abrir: criar
    .input(z.object({
      condominioId: z.number().int().positive().optional(),
      area: areaZ,
      assunto: z.string().min(1).max(40),
      titulo: z.string().trim().min(3, "Descreva o assunto em poucas palavras").max(200),
      descricao: z.string().trim().min(5, "Conte um pouco mais").max(10_000),
      unidade: z.string().trim().max(60).optional().nullable(),
      prioridade: z.enum(["normal", "urgente"]).default("normal"),
      canal: z.enum(["portal", "whatsapp", "email", "telefone", "presencial"]).optional(),
      anexos: anexosZ,
    }))
    .mutation(async ({ ctx, input }) => {
      const a = ator(ctx.user);
      const r = await svc.abrirChamado(a, input);
      await logAudit(ctx, {
        action: "create", entity: "chamado", entityId: String(r.id), entityLabel: r.protocolo,
        condominioId: r.condominioId, condominioNome: r.condominioNome,
        afterData: { area: input.area, assunto: input.assunto, prioridade: input.prioridade, lado: r.lado, anexos: input.anexos?.length ?? 0 },
      });
      const base = avisos.urlBaseDoPedido(ctx.req as any);
      const resumo: avisos.ChamadoResumo = {
        id: r.id, protocolo: r.protocolo, condominioId: r.condominioId, condominioNome: r.condominioNome,
        area: input.area, assunto: input.assunto, titulo: input.titulo, prioridade: input.prioridade, responsavelId: null,
      };
      // Aberto pelo condomínio: avisa a triagem. Registrado pelo escritório: avisa o condomínio do protocolo.
      if (r.lado === "condominio") avisos.emSegundoPlano("novo chamado", () => avisos.avisarNovoChamado(resumo, input.descricao, base));
      else avisos.emSegundoPlano("registro pelo escritório", () => avisos.avisarRespostaDoEscritorio(resumo,
        `Registramos sua solicitação com o protocolo ${r.protocolo}:\n\n${input.descricao}`, base));
      return { id: r.id, protocolo: r.protocolo };
    }),

  responder: ver
    .input(z.object({
      id: z.number().int().positive(),
      conteudo: z.string().trim().min(1).max(10_000),
      interna: z.boolean().optional(),
      anexos: anexosZ,
    }))
    .mutation(async ({ ctx, input }) => {
      const r = await svc.responderChamado(ator(ctx.user), input);
      if (!r.interna) {
        const c = r.chamado;
        const base = avisos.urlBaseDoPedido(ctx.req as any);
        const resumo: avisos.ChamadoResumo = { ...c, id: Number(c.id) };
        if (r.lado === "escritorio") avisos.emSegundoPlano("resposta", () => avisos.avisarRespostaDoEscritorio(resumo, input.conteudo, base));
        else avisos.emSegundoPlano("mensagem do condomínio", () => avisos.avisarRespostaDoCondominio(resumo, input.conteudo, base, r.reaberto));
      }
      return { mensagemId: r.mensagemId };
    }),

  atualizar: editar
    .input(z.object({
      id: z.number().int().positive(),
      status: statusZ.optional(),
      responsavelId: z.number().int().positive().nullable().optional(),
      prioridade: z.enum(["normal", "urgente"]).optional(),
      area: areaZ.optional(),
      assunto: z.string().min(1).max(40).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const a = ator(ctx.user);
      const r = await svc.atualizarChamado(a, input);
      if (!r.alterado) return { alterado: false };
      const c = r.chamado;
      await logAudit(ctx, {
        action: "update", entity: "chamado", entityId: String(c.id), entityLabel: c.protocolo ?? undefined,
        condominioId: c.condominioId,
        beforeData: { status: c.status, responsavelId: c.responsavelId, prioridade: c.prioridade, area: c.area, assunto: c.assunto },
        afterData: r.mudancas,
      });
      const base = avisos.urlBaseDoPedido(ctx.req as any);
      const resumo: avisos.ChamadoResumo = {
        ...c, id: Number(c.id), area: (input.area ?? c.area), assunto: (r.mudancas.assunto as string | undefined) ?? c.assunto,
        prioridade: input.prioridade ?? c.prioridade,
      };
      if (r.statusNovo) {
        const status = r.statusNovo;
        avisos.emSegundoPlano("status", () => avisos.avisarMudancaStatus(resumo, status, base));
      }
      if (r.novoResponsavel && r.novoResponsavel.id !== a.id) {
        const email = await svc.emailDoUsuario(r.novoResponsavel.id);
        avisos.emSegundoPlano("atribuição", () => avisos.avisarAtribuicao(resumo, email, base));
      }
      return { alterado: true };
    }),

  cancelar: ver
    .input(z.object({ id: z.number().int().positive(), motivo: z.string().max(500).optional() }))
    .mutation(async ({ ctx, input }) => {
      const r = await svc.cancelarPeloCondominio(ator(ctx.user), input.id, input.motivo);
      await logAudit(ctx, {
        action: "update", entity: "chamado", entityId: String(input.id), entityLabel: r.chamado.protocolo ?? undefined,
        condominioId: r.chamado.condominioId, beforeData: { status: r.chamado.status }, afterData: { status: "cancelado", por: "condominio" },
      });
      return { ok: true };
    }),

  // ── Acessos dos síndicos (somente admin) ──────────────────────────────────
  acessos: adminProcedure.query(() => svc.listarAcessosSindicos()),

  convidarSindico: adminProcedure
    .input(z.object({
      nome: z.string().trim().min(2).max(255),
      email: z.string().trim().email().max(320),
      condominioIds: z.array(z.number().int().positive()).min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      const { getDb } = await import("../db");
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
      const { criarUsuarioComEscopo } = await import("../user-escopo-management");
      const result = await criarUsuarioComEscopo(db, ctx.user.id, {
        name: input.nome, email: input.email, password: svc.senhaProvisoria(), role: "sindico",
        condominioIds: input.condominioIds, condominioId: input.condominioIds[0],
      });
      const userId = Number((result as any)?.[0]?.insertId);
      if (!Number.isInteger(userId) || userId <= 0) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Falha ao criar o acesso." });
      const envio = await enviarConvite(userId, avisos.urlBaseDoPedido(ctx.req as any));
      await logAudit(ctx, { action: "create", entity: "user", entityId: String(userId), afterData: { role: "sindico", convite: envio.sucesso, condominioIds: input.condominioIds } });
      return { userId, conviteEnviado: envio.sucesso, erro: envio.erro };
    }),

  reenviarConvite: adminProcedure
    .input(z.object({ userId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const envio = await enviarConvite(input.userId, avisos.urlBaseDoPedido(ctx.req as any));
      await logAudit(ctx, { action: "password_reset_request", entity: "user", entityId: String(input.userId), afterData: { convite: envio.sucesso } });
      if (!envio.sucesso) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `Não foi possível enviar o convite: ${envio.erro}` });
      return { ok: true };
    }),
});

async function enviarConvite(userId: number, baseUrl: string) {
  const u = await svc.usuarioSindicoParaConvite(userId);
  const url = await svc.gerarLinkConvite(u.id, baseUrl);
  const nomes = await svc.nomesCondominiosDoUsuario(u.id);
  const { enviarEmailSistema } = await import("../email-service");
  return enviarEmailSistema({
    para: [u.email],
    assunto: "Seu acesso ao portal do condomínio — Gomes & Silva",
    corpoHtml: avisos.htmlConvite(u.name ?? "síndico(a)", nomes, url, svc.VALIDADE_CONVITE_HORAS),
  });
}
