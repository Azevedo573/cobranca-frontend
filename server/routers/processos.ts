import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import {
  getProcessos,
  getProcessoById,
  createProcesso,
  updateProcesso,
  deleteProcesso,
  getResumoProcessos,
  getPartes,
  addParte,
  removeParte,
  getParteById,
  getMovimentacoes,
  addMovimentacao,
  deleteMovimentacao,
  getMovimentacaoById,
  getFinanceiro,
  addFinanceiro,
  updateFinanceiro,
  deleteFinanceiro,
  getFinanceiroById,
  getResumoFinanceiro,
  updateParteAdvogados,
} from "../db-processos";
import {
  getPrazos,
  getPrazoById,
  createPrazo,
  updatePrazo,
  concluirPrazo,
  deletePrazo,
  getResumoPrazos,
  calcularUrgencia,
} from "../db-prazos";
import {
  buscarProcessoPorNumero,
  detectarTribunalPorCNJ,
  listarTribunais,
  buscarProcessosPorNomeAdvogado,
  buscarProcessosPorNomeAdvogadoMultiTribunal,
  TRIBUNAIS_ALIASES,
} from "../datajud";
import { encontrarProcessoPorCNJ } from "../processos-cnj";
import { criarTarefaPreparo, garantirDemandaDoProcesso, sincronizarTarefasDoPrazo } from "../juridico-processo-tarefas";

const diaInput = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD).");
const calculoInput = {
  dataPublicacao: diaInput.optional(),
  diasPrazo: z.number().int().min(1).max(365).optional(),
  contagemPrazo: z.enum(["uteis", "corridos"]).optional(),
  disponibilizacao: z.boolean().optional(),
};
const papelJuridico = (role: string) => ["admin", "advogado", "colaborador"].includes(role);

/** Se o prazo veio com publicação + dias, o servidor recalcula a data fatal (fonte da verdade). */
async function dataLimiteCalculada(input: { dataPublicacao?: string; diasPrazo?: number; contagemPrazo?: "uteis" | "corridos"; disponibilizacao?: boolean }) {
  if (!input.dataPublicacao || !input.diasPrazo) return null;
  const { calcularPrazo, diaParaDate } = await import("../../shared/dias-uteis");
  const { listarSuspensoes } = await import("../db-prazos");
  const calculo = calcularPrazo({ data: input.dataPublicacao, dias: input.diasPrazo, contagem: input.contagemPrazo ?? "uteis",
    disponibilizacao: input.disponibilizacao, suspensoes: await listarSuspensoes() });
  return diaParaDate(calculo.vencimento);
}

const tarefaPreparoInput = z.object({
  antecedenciaDias: z.number().int().min(0).max(90).default(2),
  titulo: z.string().trim().max(255).optional(),
});

async function resolverProcessoAcessivel(ctx: any, processoId: number) {
  const processo = await getProcessoById(processoId);
  if (!processo) throw new TRPCError({ code: "NOT_FOUND", message: "Processo não encontrado" });
  if (!processo.condominioId) {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "NOT_FOUND", message: "Processo não encontrado" });
    }
    return processo;
  }
  const { assertCondominioAccess } = await import("../tenant-guard");
  try {
    await assertCondominioAccess(ctx.user, processo.condominioId);
  } catch {
    // Não revela a existência de um processo de condomínio não autorizado.
    throw new TRPCError({ code: "NOT_FOUND", message: "Processo não encontrado" });
  }
  return processo;
}

async function resolverPrazoAcessivel(ctx: any, prazoId: number) {
  const prazo = await getPrazoById(prazoId);
  if (!prazo) throw new TRPCError({ code: "NOT_FOUND", message: "Prazo não encontrado" });
  if (!prazo.condominioId) {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "NOT_FOUND", message: "Prazo não encontrado" });
    return prazo;
  }
  try {
    await (await import("../tenant-guard")).assertCondominioAccess(ctx.user, prazo.condominioId);
  } catch {
    throw new TRPCError({ code: "NOT_FOUND", message: "Prazo não encontrado" });
  }
  return prazo;
}

// ─── Funções auxiliares ─────────────────────────────────────────────────────────

/** Mapeia código CNJ de movimento para o tipo interno */
function resolverTipoMovimentacao(codigo: number, nome: string): "distribuicao" | "citacao" | "contestacao" | "audiencia" | "sentenca" | "recurso" | "despacho" | "decisao" | "peticao" | "transito_julgado" | "execucao" | "outro" {
  const n = nome.toLowerCase();
  if (n.includes("distribuição") || n.includes("distribuicao") || codigo === 26) return "distribuicao";
  if (n.includes("citação") || n.includes("citacao") || codigo === 7) return "citacao";
  if (n.includes("contestação") || n.includes("contestacao")) return "contestacao";
  if (n.includes("audiência") || n.includes("audiencia")) return "audiencia";
  if (n.includes("sentença") || n.includes("sentenca")) return "sentenca";
  if (n.includes("recurso") || n.includes("apelação") || n.includes("apelacao") || n.includes("agravo")) return "recurso";
  if (n.includes("despacho")) return "despacho";
  if (n.includes("decisão") || n.includes("decisao")) return "decisao";
  if (n.includes("petição") || n.includes("peticao")) return "peticao";
  if (n.includes("trânsito") || n.includes("transito em julgado")) return "transito_julgado";
  if (n.includes("execução") || n.includes("execucao") || n.includes("cumprimento de sentença")) return "execucao";
  return "outro";
}

/** Normaliza o tipo de parte do DataJud para o enum interno */
function normalizarTipoParte(tipo?: string): "autor" | "reu" | "terceiro" | "outro" {
  if (!tipo) return "outro";
  const t = tipo.toLowerCase();
  if (t.includes("ativo") || t.includes("autor") || t.includes("requerente") || t.includes("exequente") || t.includes("reclamante") || t.includes("apelante")) return "autor";
  if (t.includes("passivo") || t.includes("réu") || t.includes("reu") || t.includes("requerido") || t.includes("executado") || t.includes("reclamado") || t.includes("apelado")) return "reu";
  if (t.includes("terceiro") || t.includes("interveniente") || t.includes("amicus")) return "terceiro";
  return "outro";
}

// ─── Processos ────────────────────────────────────────────────────────────────

export const processosRouter = router({
  // Listar processos com filtros
  listar: protectedProcedure
    .input(z.object({
      condominioId: z.number().int().positive().optional(),
      status: z.enum(["ativo", "suspenso", "arquivado", "encerrado"]).optional(),
      tipo: z.enum(["civel", "trabalhista", "previdenciario", "criminal", "tributario", "administrativo", "outro"]).optional(),
      faseProcessual: z.string().optional(),
      advogadoId: z.number().int().positive().optional(),
      busca: z.string().optional(),
      demandaId: z.number().int().positive().optional(),
      buscaParte: z.string().optional(),
    }).optional())
    .query(async ({ input, ctx }) => {
      const carteira = await (await import("../escopo-explicito")).getCarteiraExplicita(ctx.user);
      if (carteira) {
        if (input?.condominioId) await (await import("../tenant-guard")).assertCondominioAccess(carteira.actor, input.condominioId);
        return getProcessos({ ...(input ?? {}), condominioIds: input?.condominioId ? [input.condominioId] : carteira.ids });
      }
      const { resolveCondominioEfetivo } = await import("../tenant-guard");
      const condominioId = await resolveCondominioEfetivo(ctx.user, input?.condominioId);
      return getProcessos({ ...(input ?? {}), condominioId });
    }),

  // Buscar processo por ID com partes, movimentações e financeiro
  getById: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const processo = await resolverProcessoAcessivel(ctx, input.id);
      const [partes, movimentacoes, financeiro, resumoFinanceiro] = await Promise.all([
        getPartes(input.id),
        getMovimentacoes(input.id),
        getFinanceiro(input.id),
        getResumoFinanceiro(input.id),
      ]);
      return { ...processo, partes, movimentacoes, financeiro, resumoFinanceiro };
    }),

  // Ativa as tarefas do processo: devolve (ou cria) a demanda de acompanhamento onde elas ficam
  ativarTarefas: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      await resolverProcessoAcessivel(ctx, input.id);
      return garantirDemandaDoProcesso(ctx.user, input.id);
    }),

  // Resumo de processos (para dashboard)
  resumo: protectedProcedure
    .input(z.object({ condominioId: z.number().int().positive().optional() }).optional())
    .query(async ({ input, ctx }) => {
      const carteira = await (await import("../escopo-explicito")).getCarteiraExplicita(ctx.user);
      if (carteira) {
        if (input?.condominioId) await (await import("../tenant-guard")).assertCondominioAccess(carteira.actor, input.condominioId);
        return getResumoProcessos(undefined, { condominioIds: input?.condominioId ? [input.condominioId] : carteira.ids });
      }
      const { resolveCondominioEfetivo } = await import("../tenant-guard");
      const condominioId = await resolveCondominioEfetivo(ctx.user, input?.condominioId);
      return getResumoProcessos(condominioId);
    }),

  // Criar processo
  create: protectedProcedure
    .input(z.object({
      numeroCNJ: z.string().min(1).max(30),
      tribunal: z.string().min(1).max(20),
      tribunalAlias: z.string().optional(),
      comarca: z.string().optional(),
      vara: z.string().optional(),
      classe: z.string().optional(),
      assunto: z.string().optional(),
      tipo: z.enum(["civel", "trabalhista", "previdenciario", "criminal", "tributario", "administrativo", "outro"]).default("civel"),
      faseProcessual: z.enum(["distribuicao", "citacao", "contestacao", "instrucao", "audiencia", "sentenca", "recurso", "transito_julgado", "execucao", "arquivado", "outro"]).default("distribuicao"),
      status: z.enum(["ativo", "suspenso", "arquivado", "encerrado"]).default("ativo"),
      dataAjuizamento: z.date().optional(),
      condominioId: z.number().int().positive().optional(),
      condominioNome: z.string().optional(),
      demandaId: z.number().int().positive().optional(),
      advogadoId: z.number().int().positive().optional(),
      advogadoNome: z.string().optional(),
      valorCausa: z.number().int().min(0).optional(),
      valorCondenacao: z.number().int().min(0).optional(),
      observacoes: z.string().optional(),
      datajudId: z.string().optional(),
      datajudSincronizadoEm: z.date().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { resolveCondominioEfetivo } = await import("../tenant-guard");
      const condominioId = await resolveCondominioEfetivo(ctx.user, input.condominioId);
      if (!condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o condomínio do processo." });
      return createProcesso({ ...input, condominioId, criadoPorId: ctx.user.id });
    }),

  // Cria ou localiza por CNJ, evitando duplicidade em integrações como publicações PJe.
  criarOuLocalizarPorCNJ: protectedProcedure
    .input(z.object({
      numeroCNJ: z.string().min(5).max(30),
      tribunal: z.string().min(1).max(20),
      tribunalAlias: z.string().optional(),
      vara: z.string().optional(),
      classe: z.string().optional(),
      assunto: z.string().optional(),
      dataAjuizamento: z.date().optional(),
      observacoes: z.string().max(5000).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const carteira = await (await import("../escopo-explicito")).getCarteiraExplicita(ctx.user);
      if (carteira && !carteira.ids.length) throw new TRPCError({ code: "FORBIDDEN", message: "Nenhum condomínio ativo autorizado." });
      const candidatos = await getProcessos({ busca: input.numeroCNJ, ...(carteira ? { condominioIds: carteira.ids } : {}) });
      const existente = encontrarProcessoPorCNJ(candidatos, input.numeroCNJ);

      if (existente) return { processo: existente, criado: false };

      const condominioId = carteira ? await (await import("../tenant-guard")).resolveCondominioEfetivo(carteira.actor) : undefined;
      if (carteira && !condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o condomínio do processo." });
      const processo = await createProcesso({
        ...input,
        ...(carteira ? { condominioId } : {}),
        tipo: "civel",
        faseProcessual: "distribuicao",
        status: "ativo",
        criadoPorId: ctx.user.id,
      });
      if (!processo) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível criar o processo" });
      }
      return { processo, criado: true };
    }),

  // Atualizar processo
  update: protectedProcedure
    .input(z.object({
      id: z.number().int().positive(),
      numeroCNJ: z.string().min(1).max(30).optional(),
      tribunal: z.string().min(1).max(20).optional(),
      tribunalAlias: z.string().optional(),
      comarca: z.string().optional(),
      vara: z.string().optional(),
      classe: z.string().optional(),
      assunto: z.string().optional(),
      tipo: z.enum(["civel", "trabalhista", "previdenciario", "criminal", "tributario", "administrativo", "outro"]).optional(),
      faseProcessual: z.enum(["distribuicao", "citacao", "contestacao", "instrucao", "audiencia", "sentenca", "recurso", "transito_julgado", "execucao", "arquivado", "outro"]).optional(),
      status: z.enum(["ativo", "suspenso", "arquivado", "encerrado"]).optional(),
      dataAjuizamento: z.date().optional(),
      condominioId: z.number().int().positive().optional(),
      condominioNome: z.string().optional(),
      demandaId: z.number().int().positive().optional(),
      advogadoId: z.number().int().positive().optional(),
      advogadoNome: z.string().optional(),
      valorCausa: z.number().int().min(0).optional(),
      valorCondenacao: z.number().int().min(0).optional(),
      observacoes: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { id, ...data } = input;
      await resolverProcessoAcessivel(ctx, id);
      if (data.condominioId) {
        const { assertCondominioAccess } = await import("../tenant-guard");
        await assertCondominioAccess(ctx.user, data.condominioId);
      }
      const processo = await updateProcesso(id, data);
      if (!processo) throw new TRPCError({ code: "NOT_FOUND", message: "Processo não encontrado" });
      return processo;
    }),

  // Excluir processo
  delete: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      await resolverProcessoAcessivel(ctx, input.id);
      await deleteProcesso(input.id);
      return { success: true };
    }),

  // ─── Partes ────────────────────────────────────────────────────────────────

  getPartes: protectedProcedure
    .input(z.object({ processoId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      await resolverProcessoAcessivel(ctx, input.processoId);
      return getPartes(input.processoId);
    }),

  addParte: protectedProcedure
    .input(z.object({
      processoId: z.number().int().positive(),
      tipo: z.enum(["autor", "reu", "terceiro", "outro"]).default("autor"),
      nome: z.string().min(1).max(255),
      cpfCnpj: z.string().optional(),
      representante: z.string().optional(),
      observacoes: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      await resolverProcessoAcessivel(ctx, input.processoId);
      return addParte(input);
    }),

  removeParte: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const parte = await getParteById(input.id);
      if (!parte) throw new TRPCError({ code: "NOT_FOUND", message: "Parte não encontrada" });
      await resolverProcessoAcessivel(ctx, parte.processoId);
      await removeParte(input.id);
      return { success: true };
    }),

  // ─── Movimentações ─────────────────────────────────────────────────────────

  getMovimentacoes: protectedProcedure
    .input(z.object({ processoId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      await resolverProcessoAcessivel(ctx, input.processoId);
      return getMovimentacoes(input.processoId);
    }),

  addMovimentacao: protectedProcedure
    .input(z.object({
      processoId: z.number().int().positive(),
      data: z.date(),
      descricao: z.string().min(1),
      tipo: z.enum(["distribuicao", "citacao", "contestacao", "audiencia", "sentenca", "recurso", "despacho", "decisao", "peticao", "transito_julgado", "execucao", "outro"]).default("outro"),
    }))
    .mutation(async ({ input, ctx }) => {
      await resolverProcessoAcessivel(ctx, input.processoId);
      return addMovimentacao({
        ...input,
        origem: "manual",
        usuarioId: ctx.user.id,
        usuarioNome: ctx.user.name ?? undefined,
      });
    }),

  deleteMovimentacao: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const movimentacao = await getMovimentacaoById(input.id);
      if (!movimentacao) throw new TRPCError({ code: "NOT_FOUND", message: "Movimentação não encontrada" });
      await resolverProcessoAcessivel(ctx, movimentacao.processoId);
      await deleteMovimentacao(input.id);
      return { success: true };
    }),

  // ─── Financeiro ────────────────────────────────────────────────────────────

  getFinanceiro: protectedProcedure
    .input(z.object({ processoId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      await resolverProcessoAcessivel(ctx, input.processoId);
      return getFinanceiro(input.processoId);
    }),

  addFinanceiro: protectedProcedure
    .input(z.object({
      processoId: z.number().int().positive(),
      tipo: z.enum(["custas", "honorarios", "despesas", "deposito", "condenacao", "reembolso", "outro"]).default("custas"),
      descricao: z.string().min(1).max(500),
      valor: z.number().int().min(1),
      data: z.date(),
      pago: z.boolean().default(false),
      dataPagamento: z.date().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      await resolverProcessoAcessivel(ctx, input.processoId);
      return addFinanceiro({ ...input, criadoPorId: ctx.user.id });
    }),

  updateFinanceiro: protectedProcedure
    .input(z.object({
      id: z.number().int().positive(),
      pago: z.boolean().optional(),
      dataPagamento: z.date().optional(),
      descricao: z.string().optional(),
      valor: z.number().int().min(1).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { id, ...data } = input;
      const financeiro = await getFinanceiroById(id);
      if (!financeiro) throw new TRPCError({ code: "NOT_FOUND", message: "Lançamento financeiro não encontrado" });
      await resolverProcessoAcessivel(ctx, financeiro.processoId);
      return updateFinanceiro(id, data);
    }),

  deleteFinanceiro: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const financeiro = await getFinanceiroById(input.id);
      if (!financeiro) throw new TRPCError({ code: "NOT_FOUND", message: "Lançamento financeiro não encontrado" });
      await resolverProcessoAcessivel(ctx, financeiro.processoId);
      await deleteFinanceiro(input.id);
      return { success: true };
    }),

  // ─── DataJud ───────────────────────────────────────────────────────────────

  // Listar tribunais disponíveis
  listarTribunais: protectedProcedure
    .query(() => listarTribunais()),

  // Buscar processo no DataJud pelo número CNJ
  buscarDataJud: protectedProcedure
    .input(z.object({
      numeroCNJ: z.string().min(1),
      tribunalAlias: z.string().optional(), // se não informado, detecta automaticamente
    }))
    .mutation(async ({ input }) => {
      // Detectar tribunal automaticamente se não informado
      let alias = input.tribunalAlias;
      let tribunalSigla: string | undefined;

      if (!alias) {
        const detectado = detectarTribunalPorCNJ(input.numeroCNJ);
        if (!detectado) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Não foi possível detectar o tribunal pelo número CNJ. Informe o tribunal manualmente.",
          });
        }
        alias = detectado.alias;
        tribunalSigla = detectado.tribunal;
      }

      const resultado = await buscarProcessoPorNumero(input.numeroCNJ, alias);

      if (resultado.error) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: resultado.error,
        });
      }

      if (resultado.total === 0) {
        return { encontrado: false, processo: null, tribunal: tribunalSigla };
      }

      // Pegar o primeiro resultado
      const hit = resultado.processos[0];
      const src = hit._source;

      return {
        encontrado: true,
        tribunal: tribunalSigla ?? src.tribunal,
        processo: {
          datajudId: hit._id,
          numeroCNJ: src.numeroProcesso,
          tribunal: src.tribunal,
          classe: src.classe?.nome ?? null,
          assunto: src.assuntos?.[0]?.nome ?? null,
          vara: src.orgaoJulgador?.nome ?? null,
          dataAjuizamento: src.dataAjuizamento ? new Date(src.dataAjuizamento) : null,
          dataUltimaMovimentacao: src.dataHoraUltimaAtualizacao
            ? new Date(src.dataHoraUltimaAtualizacao)
            : null,
          movimentos: (src.movimentos ?? []).map((m) => ({
            codigo: m.codigo,
            nome: m.nome,
            dataHora: m.dataHora,
          })),
          partes: src.partes ?? [],
        },
      };
    }),

  // Buscar processos no DataJud pelo nome do advogado
  buscarPorNomeAdvogado: protectedProcedure
    .input(z.object({
      nomeAdvogado: z.string().min(3, "Informe ao menos 3 caracteres"),
      tribunaisAliases: z.array(z.string()).optional(), // se vazio, busca nos principais tribunais
      pagina: z.number().int().min(0).default(0),
      tamanho: z.number().int().min(1).max(50).default(20),
    }))
    .mutation(async ({ input }) => {
      const { nomeAdvogado, tribunaisAliases, pagina, tamanho } = input;

      // Se tribunais específicos foram informados, busca neles
      if (tribunaisAliases && tribunaisAliases.length > 0) {
        if (tribunaisAliases.length === 1) {
          // Busca em um único tribunal com paginação
          const resultado = await buscarProcessosPorNomeAdvogado(
            nomeAdvogado,
            tribunaisAliases[0],
            pagina,
            tamanho
          );
          if (resultado.error) {
            throw new TRPCError({
              code: "INTERNAL_SERVER_ERROR",
              message: resultado.error,
            });
          }
          return {
            multiTribunal: false,
            total: resultado.total,
            processos: resultado.processos.map((hit) => ({
              id: hit._id,
              tribunal: hit._source.tribunal,
              numeroProcesso: hit._source.numeroProcesso,
              classe: hit._source.classe?.nome ?? null,
              assunto: hit._source.assuntos?.[0]?.nome ?? null,
              vara: hit._source.orgaoJulgador?.nome ?? null,
              dataAjuizamento: hit._source.dataAjuizamento ?? null,
              partes: (hit._source.partes ?? []).map((p) => ({
                nome: p.nome,
                tipo: p.tipo ?? null,
                advogados: p.advogados ?? [],
              })),
            })),
          };
        } else {
          // Busca em múltiplos tribunais (sem paginação)
          const resultados = await buscarProcessosPorNomeAdvogadoMultiTribunal(
            nomeAdvogado,
            tribunaisAliases,
            tamanho
          );
          const processos = resultados.flatMap((r) =>
            r.resultado.processos.map((hit) => ({
              id: hit._id,
              tribunal: hit._source.tribunal,
              numeroProcesso: hit._source.numeroProcesso,
              classe: hit._source.classe?.nome ?? null,
              assunto: hit._source.assuntos?.[0]?.nome ?? null,
              vara: hit._source.orgaoJulgador?.nome ?? null,
              dataAjuizamento: hit._source.dataAjuizamento ?? null,
              partes: (hit._source.partes ?? []).map((p) => ({
                nome: p.nome,
                tipo: p.tipo ?? null,
                advogados: p.advogados ?? [],
              })),
            }))
          );
          return {
            multiTribunal: true,
            total: processos.length,
            processos,
          };
        }
      }

      // Sem tribunal específico: busca nos principais tribunais em paralelo
      const principaisTribunais = [
        TRIBUNAIS_ALIASES["TJSP"],
        TRIBUNAIS_ALIASES["TJRJ"],
        TRIBUNAIS_ALIASES["TJMG"],
        TRIBUNAIS_ALIASES["TJRS"],
        TRIBUNAIS_ALIASES["TJPR"],
        TRIBUNAIS_ALIASES["STJ"],
        TRIBUNAIS_ALIASES["TST"],
        TRIBUNAIS_ALIASES["TRT2"],
        TRIBUNAIS_ALIASES["TRT15"],
      ].filter(Boolean) as string[];

      const resultados = await buscarProcessosPorNomeAdvogadoMultiTribunal(
        nomeAdvogado,
        principaisTribunais,
        10
      );

      const processos = resultados.flatMap((r) =>
        r.resultado.processos.map((hit) => ({
          id: hit._id,
          tribunal: hit._source.tribunal,
          numeroProcesso: hit._source.numeroProcesso,
          classe: hit._source.classe?.nome ?? null,
          assunto: hit._source.assuntos?.[0]?.nome ?? null,
          vara: hit._source.orgaoJulgador?.nome ?? null,
          dataAjuizamento: hit._source.dataAjuizamento ?? null,
          partes: (hit._source.partes ?? []).map((p) => ({
            nome: p.nome,
            tipo: p.tipo ?? null,
            advogados: p.advogados ?? [],
          })),
        }))
      );

      return {
        multiTribunal: true,
        total: processos.length,
        processos,
        tribunaisConsultados: principaisTribunais.length,
      };
    }),

  // Sincronizar movimentações do DataJud para um processo existente
  sincronizarDataJud: protectedProcedure
    .input(z.object({ processoId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const processo = await resolverProcessoAcessivel(ctx, input.processoId);
      if (!processo.tribunalAlias) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Processo não tem alias de tribunal configurado" });
      }

      const resultado = await buscarProcessoPorNumero(processo.numeroCNJ, processo.tribunalAlias);
      if (resultado.error || resultado.total === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: resultado.error ?? "Processo não encontrado no DataJud",
        });
      }

      const src = resultado.processos[0]._source;
      const movimentosExistentes = await getMovimentacoes(input.processoId);
      const codigosExistentes = new Set(
        movimentosExistentes
          .filter((m) => m.codigoDatajud != null)
          .map((m) => m.codigoDatajud)
      );

      let novas = 0;
      for (const mov of src.movimentos ?? []) {
        if (codigosExistentes.has(mov.codigo)) continue;

        // Montar complementos (tabelados + textuais) em JSON
        const todosComplementos: Array<{ nome: string; valor: string }> = [];
        for (const c of mov.complementosTabelados ?? []) {
          todosComplementos.push({ nome: c.nome, valor: String(c.valor ?? c.descricao ?? "") });
        }
        for (const c of mov.complementosTextuais ?? []) {
          todosComplementos.push({ nome: c.nome, valor: c.valor });
        }

        // Determinar tipo de movimentação pelo código CNJ
        const tipoMovimentacao = resolverTipoMovimentacao(mov.codigo, mov.nome);

        await addMovimentacao({
          processoId: input.processoId,
          data: new Date(mov.dataHora),
          descricao: mov.nome,
          tipo: tipoMovimentacao,
          origem: "datajud",
          codigoDatajud: mov.codigo,
          complementosJson: todosComplementos.length > 0 ? JSON.stringify(todosComplementos) : null,
          nomeOrgao: mov.nomeOrgao ?? null,
          tipoComunicacao: mov.tipoComunicacao ?? null,
          meioPublicacao: mov.meioPublicacao ?? null,
          usuarioId: ctx.user.id,
          usuarioNome: ctx.user.name ?? undefined,
        });
        novas++;
      }

      // Sincronizar partes com advogados e OAB
      const partesExistentes = await getPartes(input.processoId);
      const nomesExistentes = new Set(partesExistentes.map((p) => p.nome.toLowerCase()));
      let novasPartes = 0;
      for (const parte of src.partes ?? []) {
        if (nomesExistentes.has(parte.nome.toLowerCase())) {
          // Atualizar advogados se ainda não tem
          const existente = partesExistentes.find((p) => p.nome.toLowerCase() === parte.nome.toLowerCase());
          if (existente && !existente.advogadosJson && parte.advogados && parte.advogados.length > 0) {
            await updateParteAdvogados(existente.id, JSON.stringify(
              parte.advogados.map((a) => ({ nome: a.nome, oab: a.documento ?? a.codigoOAB ?? null }))
            ));
          }
          continue;
        }
        const tipoParteNorm = normalizarTipoParte(parte.tipo);
        await addParte({
          processoId: input.processoId,
          tipo: tipoParteNorm,
          nome: parte.nome,
          cpfCnpj: parte.documento ?? null,
          representante: null,
          advogadosJson: parte.advogados && parte.advogados.length > 0
            ? JSON.stringify(parte.advogados.map((a) => ({ nome: a.nome, oab: a.documento ?? a.codigoOAB ?? null })))
            : null,
        });
        nomesExistentes.add(parte.nome.toLowerCase());
        novasPartes++;
      }

      // Atualizar metadados do processo
      await updateProcesso(input.processoId, {
        datajudId: resultado.processos[0]._id,
        datajudSincronizadoEm: new Date(),
        dataUltimaMovimentacao: src.dataHoraUltimaAtualizacao
          ? new Date(src.dataHoraUltimaAtualizacao)
          : undefined,
      });

      return { sincronizado: true, novasMovimentacoes: novas, novasPartes };
    }),
});

// ─── Prazos ───────────────────────────────────────────────────────────────────

export const prazosRouter = router({
  // Listar prazos com filtros e urgência calculada
  listar: protectedProcedure
    .input(z.object({
      condominioId: z.number().int().positive().optional(),
      processoId: z.number().int().positive().optional(),
      demandaId: z.number().int().positive().optional(),
      responsavelId: z.number().int().positive().optional(),
      status: z.enum(["pendente", "concluido", "cancelado", "atrasado"]).optional(),
      urgencia: z.enum(["atrasado", "hoje", "7dias", "15dias", "30dias", "futuro"]).optional(),
    }).optional())
    .query(async ({ input, ctx }) => {
      const carteira = await (await import("../escopo-explicito")).getCarteiraExplicita(ctx.user);
      if (carteira && input?.condominioId) await (await import("../tenant-guard")).assertCondominioAccess(carteira.actor, input.condominioId);
      const { resolveCondominioEfetivo } = await import("../tenant-guard");
      const filtro = carteira ? { condominioIds: input?.condominioId ? [input.condominioId] : carteira.ids }
        : { condominioId: await resolveCondominioEfetivo(ctx.user, input?.condominioId) };
      const prazos = await getPrazos({ ...(input ?? {}), ...filtro });
      const { contarTarefasPreparo } = await import("../juridico-processo-tarefas");
      const preparo = await contarTarefasPreparo(prazos.map(p => p.id));
      return prazos.map((p) => ({
        ...p,
        urgencia: p.status === "pendente" ? calcularUrgencia(p.dataLimite) : null,
        tarefasPreparo: preparo.get(p.id) ?? 0,
      }));
    }),

  // Resumo de prazos para dashboard
  resumo: protectedProcedure
    .input(z.object({ condominioId: z.number().int().positive().optional() }).optional())
    .query(async ({ input, ctx }) => {
      const carteira = await (await import("../escopo-explicito")).getCarteiraExplicita(ctx.user);
      if (carteira) {
        if (input?.condominioId) await (await import("../tenant-guard")).assertCondominioAccess(carteira.actor, input.condominioId);
        return getResumoPrazos(undefined, { condominioIds: input?.condominioId ? [input.condominioId] : carteira.ids });
      }
      const condominioId = await (await import("../tenant-guard")).resolveCondominioEfetivo(ctx.user, input?.condominioId);
      return getResumoPrazos(condominioId);
    }),

  // Calcula o prazo fatal a partir da publicação (dias úteis, feriados, recesso e suspensões)
  calcular: protectedProcedure
    .input(z.object({ data: diaInput, dias: z.number().int().min(1).max(365),
      contagem: z.enum(["uteis", "corridos"]).default("uteis"), disponibilizacao: z.boolean().default(false) }))
    .query(async ({ input }) => {
      const { calcularPrazo } = await import("../../shared/dias-uteis");
      const { listarSuspensoes } = await import("../db-prazos");
      return calcularPrazo({ ...input, suspensoes: await listarSuspensoes() });
    }),

  suspensoes: router({
    listar: protectedProcedure.query(async () => (await import("../db-prazos")).listarSuspensoes()),
    criar: protectedProcedure
      .input(z.object({ inicio: diaInput, fim: diaInput, descricao: z.string().trim().min(1).max(255) }))
      .mutation(async ({ input, ctx }) => {
        if (!papelJuridico(ctx.user.role)) throw new TRPCError({ code: "FORBIDDEN", message: "Somente a equipe jurídica cadastra suspensões." });
        if (input.fim < input.inicio) throw new TRPCError({ code: "BAD_REQUEST", message: "O fim não pode ser antes do início." });
        return (await import("../db-prazos")).criarSuspensao({ ...input, criadoPorId: ctx.user.id });
      }),
    remover: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        if (!papelJuridico(ctx.user.role)) throw new TRPCError({ code: "FORBIDDEN", message: "Somente a equipe jurídica remove suspensões." });
        return (await import("../db-prazos")).removerSuspensao(input.id);
      }),
  }),

  // Criar prazo
  create: protectedProcedure
    .input(z.object({
      titulo: z.string().min(1).max(255),
      tipo: z.enum(["processual", "contratual", "administrativo", "audiencia", "recurso", "interno", "outro"]).default("processual"),
      processoId: z.number().int().positive().optional(),
      demandaId: z.number().int().positive().optional(),
      condominioId: z.number().int().positive().optional(),
      condominioNome: z.string().optional(),
      responsavelId: z.number().int().positive().optional(),
      responsavelNome: z.string().optional(),
      dataLimite: z.date().optional(),
      ...calculoInput,
      alertas: z.string().optional(), // JSON: "[30,15,7,1]"
      observacoes: z.string().optional(),
      // Gera junto uma tarefa de preparo com data interna antes do prazo fatal
      tarefaPreparo: tarefaPreparoInput.optional(),
      // Outras tarefas ligadas ao mesmo prazo (ex.: sugeridas a partir da publicação)
      tarefasAdicionais: z.array(tarefaPreparoInput.extend({ titulo: z.string().trim().min(1).max(255) })).max(10).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { tarefaPreparo, tarefasAdicionais = [], disponibilizacao: _disp, ...resto } = input;
      const calculada = await dataLimiteCalculada(input);
      const dataLimite = calculada ?? resto.dataLimite;
      if (!dataLimite) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe a data limite ou a publicação e os dias do prazo." });
      const dados = { ...resto, dataLimite, contagemPrazo: calculada ? resto.contagemPrazo ?? "uteis" : undefined,
        dataPublicacao: calculada ? resto.dataPublicacao : undefined, diasPrazo: calculada ? resto.diasPrazo : undefined };
      // Prazo de um processo herda o condomínio do processo quando a tela não informa.
      const processo = dados.processoId ? await resolverProcessoAcessivel(ctx, dados.processoId) : null;
      const condominioId = await (await import("../tenant-guard")).resolveCondominioEfetivo(ctx.user, dados.condominioId ?? processo?.condominioId ?? undefined);
      if (!condominioId) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o condomínio do prazo." });
      if (processo && !dados.condominioNome && processo.condominioNome) dados.condominioNome = processo.condominioNome;
      const pedidas = [...(tarefaPreparo ? [tarefaPreparo] : []), ...tarefasAdicionais];
      if (pedidas.length && !dados.processoId && !dados.demandaId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Vincule o prazo a um processo ou demanda para gerar a tarefa." });
      }
      // Ativa as tarefas do processo antes de gravar o prazo: sem permissão, nada é criado pela metade.
      if (pedidas.length && dados.processoId && !dados.demandaId) await garantirDemandaDoProcesso(ctx.user, dados.processoId);
      const prazo = await createPrazo({ ...dados, condominioId, criadoPorId: ctx.user.id });
      if (!prazo || !pedidas.length) return prazo;
      const ids: number[] = [];
      let erro: string | null = null;
      for (const pedida of pedidas) {
        try {
          ids.push((await criarTarefaPreparo(ctx.user, prazo, pedida)).id);
        } catch (error) {
          erro = error instanceof TRPCError ? error.message : "Não foi possível criar a tarefa de preparo.";
          break;
        }
      }
      return { ...prazo, tarefaPreparo: { id: (ids[0] ?? null) as number | null, ids, erro } };
    }),

  // Lê a publicação e sugere prazo, ato e tarefas (regras + IA quando configurada). Não grava nada.
  sugerirDaPublicacao: protectedProcedure
    .input(z.object({ publicacaoId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      if (!papelJuridico(ctx.user.role)) throw new TRPCError({ code: "FORBIDDEN", message: "Acesso exclusivo da equipe jurídica." });
      const { getDb } = await import("../db");
      const { pjePublicacoes } = await import("../../drizzle/schema");
      const { eq } = await import("drizzle-orm");
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
      const [pub] = await db.select({ texto: pjePublicacoes.texto, tipo: pjePublicacoes.tipoComunicacao,
        dataDisponibilizacao: pjePublicacoes.dataDisponibilizacao }).from(pjePublicacoes).where(eq(pjePublicacoes.id, input.publicacaoId)).limit(1);
      if (!pub) throw new TRPCError({ code: "NOT_FOUND", message: "Publicação não encontrada." });
      const { sugerirPrazo } = await import("../juridico-sugestao-prazo");
      const sugestao = await sugerirPrazo(pub.texto ?? "", pub.tipo);
      const disponibilizacao = pub.dataDisponibilizacao ? String(pub.dataDisponibilizacao).slice(0, 10) : null;
      return { ...sugestao, dataDisponibilizacao: disponibilizacao };
    }),

  // Gera a tarefa de preparo de um prazo já existente
  criarTarefaPreparo: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }).merge(tarefaPreparoInput))
    .mutation(async ({ input, ctx }) => {
      const prazo = await resolverPrazoAcessivel(ctx, input.id);
      if (prazo.status === "cancelado" || prazo.status === "concluido") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "O prazo já foi encerrado." });
      }
      if (prazo.processoId) await resolverProcessoAcessivel(ctx, prazo.processoId);
      return criarTarefaPreparo(ctx.user, prazo, input);
    }),

  // Atualizar prazo
  update: protectedProcedure
    .input(z.object({
      id: z.number().int().positive(),
      titulo: z.string().min(1).max(255).optional(),
      tipo: z.enum(["processual", "contratual", "administrativo", "audiencia", "recurso", "interno", "outro"]).optional(),
      processoId: z.number().int().positive().optional(),
      condominioId: z.number().int().positive().optional(),
      condominioNome: z.string().optional(),
      responsavelId: z.number().int().positive().optional(),
      responsavelNome: z.string().optional(),
      dataLimite: z.date().optional(),
      ...calculoInput,
      alertas: z.string().optional(),
      observacoes: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { id, disponibilizacao: _disp, ...data } = input;
      const calculada = await dataLimiteCalculada(input);
      if (calculada) { data.dataLimite = calculada; data.contagemPrazo = data.contagemPrazo ?? "uteis"; }
      await resolverPrazoAcessivel(ctx, id);
      if (data.condominioId) await (await import("../tenant-guard")).assertCondominioAccess(ctx.user, data.condominioId);
      if (data.processoId) await resolverProcessoAcessivel(ctx, data.processoId);
      const prazo = await updatePrazo(id, data);
      if (!prazo) throw new TRPCError({ code: "NOT_FOUND", message: "Prazo não encontrado" });
      if (data.dataLimite) await sincronizarTarefasDoPrazo(ctx.user, id, { tipo: "data", dataLimite: prazo.dataLimite });
      return prazo;
    }),

  // Concluir prazo
  concluir: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      await resolverPrazoAcessivel(ctx, input.id);
      const prazo = await concluirPrazo(input.id);
      if (!prazo) throw new TRPCError({ code: "NOT_FOUND", message: "Prazo não encontrado" });
      return prazo;
    }),

  // Cancelar prazo
  cancelar: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      await resolverPrazoAcessivel(ctx, input.id);
      const prazo = await updatePrazo(input.id, { status: "cancelado" });
      if (!prazo) throw new TRPCError({ code: "NOT_FOUND", message: "Prazo não encontrado" });
      await sincronizarTarefasDoPrazo(ctx.user, input.id, { tipo: "cancelado" });
      return prazo;
    }),

  // Excluir prazo
  delete: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      await resolverPrazoAcessivel(ctx, input.id);
      await sincronizarTarefasDoPrazo(ctx.user, input.id, { tipo: "excluido" });
      await deletePrazo(input.id);
      return { success: true };
    }),
});
