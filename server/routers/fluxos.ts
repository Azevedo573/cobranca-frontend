import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { router } from "../_core/trpc";
import { adminProcedure } from "../middleware";
import { getDb } from "../db";
import { botFluxos, botNos, botSessoes, whatsappInstancias } from "../../drizzle/schema";
import { remapearReferencias, saidasDoNo, validarFluxo, type ConteudoNo, type NoFluxo } from "@shared/bot-fluxo";
import { MODELO_AUTOATENDIMENTO_COBRANCA, MODELO_BOLETO_CPF } from "@shared/bot-modelos";
import { nosDoBanco } from "../bot-engine";
import { processarEntradaBot } from "../bot/motor";
import { criarServicosSimulacao } from "../bot/servicos-simulacao";

// ─── Validação do conteúdo dos nós ────────────────────────────────────────────

const texto = (max = 4000) => z.string().max(max);
const idNo = z.number().int().nullable().optional();
const posicao = z.object({ x: z.number().finite(), y: z.number().finite() }).optional();

const OpcaoSchema = z.object({
  id: z.string().min(1).max(60),
  titulo: z.string().min(1).max(80),
  descricao: texto(200).optional(),
  tipoAcao: z
    .enum(["CONTINUAR_NO", "DIRECIONAR_FILA", "DIRECIONAR_ATENDENTE", "ENCERRAR_ATENDIMENTO", "VOLTAR_MENU", "ENVIAR_MENSAGEM", "CRIAR_TAREFA"])
    .nullable()
    .optional(),
  proximoNoId: idNo,
  filaDestinoId: z.number().int().nullable().optional(),
  atendenteDestinoId: z.number().int().nullable().optional(),
  mensagemEncerramento: texto().optional(),
  mensagemPersonalizada: texto().optional(),
  tituloTarefa: texto(200).optional(),
});

export const ConteudoNoSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("inicio"), texto: texto().optional(), proximoNoId: idNo, estiloMenu: z.enum(["botoes", "numeros"]).optional(), posicao }),
  z.object({ tipo: z.literal("mensagem"), texto: texto().min(1, "Mensagem vazia"), proximoNoId: idNo, posicao }),
  z.object({
    tipo: z.literal("botoes"),
    texto: texto().min(1),
    botoes: z.array(z.object({ label: z.string().min(1).max(40), proximoNoId: z.number().int().nullable() })).min(1).max(10),
    posicao,
  }),
  z.object({
    tipo: z.literal("lista_opcoes"),
    mensagem: texto().min(1, "O menu precisa de uma pergunta"),
    titulo: z.string().max(60).optional(),
    labelBotao: z.string().max(20).optional(),
    opcoes: z.array(OpcaoSchema).min(1, "O menu precisa de opções").max(20),
    posicao,
  }),
  z.object({ tipo: z.literal("transferir"), mensagem: texto().optional(), departamentoId: z.number().int().nullable().optional(), filaId: z.number().int().nullable().optional(), posicao }),
  z.object({ tipo: z.literal("encerrar"), mensagem: texto().optional(), posicao }),
  z.object({
    tipo: z.literal("identificar_devedor"),
    usarTelefone: z.boolean().optional(),
    pedirUnidade: z.boolean().optional(),
    mensagemCpf: texto().optional(),
    mensagemUnidade: texto().optional(),
    mensagemIdentificado: texto().optional(),
    proximoNoId: idNo,
    proximoNoIdFalha: idNo,
    posicao,
  }),
  z.object({ tipo: z.literal("consultar_debitos"), mensagemSemDebitos: texto().optional(), proximoNoId: idNo, posicao }),
  z.object({ tipo: z.literal("segunda_via"), mensagemSemBoleto: texto().optional(), proximoNoId: idNo, posicao }),
  z.object({
    tipo: z.literal("pedido_acordo"),
    mensagemPergunta: texto().optional(),
    mensagemConfirmacao: texto().optional(),
    proximoNoId: idNo,
    posicao,
  }),
]);

const NoEntradaSchema = z.object({
  /** Id real (positivo) ou provisório (negativo) para nós novos */
  id: z.number().int().refine((v) => v !== 0),
  titulo: z.string().min(1).max(100),
  ordem: z.number().int().min(0).max(10_000),
  conteudo: ConteudoNoSchema,
});

type NoEntrada = z.infer<typeof NoEntradaSchema>;
type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

function paraNoFluxo(n: NoEntrada): NoFluxo {
  return { id: n.id, tipo: n.conteudo.tipo, titulo: n.titulo, ordem: n.ordem, conteudo: n.conteudo as ConteudoNo };
}

/**
 * Grava o fluxo inteiro mantendo os ids dos nós que já existiam (sessões em
 * andamento continuam válidas). Nós novos chegam com id negativo.
 * Devolve o mapa id provisório → id real.
 */
export async function salvarGrafoFluxo(db: Db, fluxoId: number, nos: NoEntrada[]): Promise<Map<number, number>> {
  if (nos.filter((n) => n.conteudo.tipo === "inicio").length !== 1) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "O fluxo precisa ter exatamente um passo de Início." });
  }
  const ids = nos.map((n) => n.id);
  if (new Set(ids).size !== ids.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Passos repetidos no fluxo." });

  return db.transaction(async (tx) => {
    const existentes = await tx.select({ id: botNos.id }).from(botNos).where(eq(botNos.fluxoId, fluxoId));
    const idsExistentes = new Set(existentes.map((e) => e.id));
    for (const n of nos) {
      if (n.id > 0 && !idsExistentes.has(n.id)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `O passo ${n.id} não pertence a este fluxo. Recarregue a página.` });
      }
    }

    const mapa = new Map<number, number | null>();
    for (const n of nos) {
      if (n.id < 0) {
        const [r] = await tx.insert(botNos).values({ fluxoId, tipo: n.conteudo.tipo, titulo: n.titulo, conteudo: { tipo: n.conteudo.tipo }, ordem: n.ordem });
        mapa.set(n.id, Number((r as any).insertId));
      } else {
        mapa.set(n.id, n.id);
      }
    }
    // Referências a passos que não existem mais viram "sem ligação"
    const finais = new Set(Array.from(mapa.values()));
    for (const n of nos) {
      for (const l of saidasDoNo(n.conteudo as ConteudoNo)) {
        if (l.destinoId != null && !mapa.has(l.destinoId)) mapa.set(l.destinoId, null);
      }
    }

    for (const n of nos) {
      const id = mapa.get(n.id)!;
      const conteudo = remapearReferencias(n.conteudo as ConteudoNo, mapa);
      await tx.update(botNos).set({ tipo: n.conteudo.tipo, titulo: n.titulo, conteudo, ordem: n.ordem }).where(eq(botNos.id, id));
    }

    const remover = existentes.map((e) => e.id).filter((id) => !finais.has(id));
    if (remover.length) {
      await tx.delete(botNos).where(inArray(botNos.id, remover));
      await tx
        .update(botSessoes)
        .set({ status: "encerrada", noAtualId: null })
        .where(and(eq(botSessoes.fluxoId, fluxoId), eq(botSessoes.status, "ativa"), inArray(botSessoes.noAtualId, remover)));
    }
    await tx.update(botFluxos).set({ updatedAt: new Date() }).where(eq(botFluxos.id, fluxoId));
    const resultado = new Map<number, number>();
    for (const [k, v] of Array.from(mapa.entries())) if (v != null && k < 0) resultado.set(k, v);
    return resultado;
  });
}

// ─── Router ───────────────────────────────────────────────────────────────────

const MODELOS: Record<string, { descricao: string; nos: NoFluxo[] } | undefined> = {
  autoatendimento_cobranca: MODELO_AUTOATENDIMENTO_COBRANCA,
  boleto_cpf: MODELO_BOLETO_CPF,
};

export const fluxosRouter = router({
  listar: adminProcedure.query(async () => {
    const db = (await getDb())!;
    const fluxos = await db.select().from(botFluxos).orderBy(desc(botFluxos.createdAt));
    const contagens = await db
      .select({ fluxoId: botNos.fluxoId, total: sql<number>`COUNT(*)` })
      .from(botNos)
      .groupBy(botNos.fluxoId);
    const porFluxo = new Map(contagens.map((c) => [c.fluxoId, Number(c.total)]));
    const sessoes = await db
      .select({ fluxoId: botSessoes.fluxoId, total: sql<number>`COUNT(*)` })
      .from(botSessoes)
      .where(eq(botSessoes.status, "ativa"))
      .groupBy(botSessoes.fluxoId);
    const ativasPorFluxo = new Map(sessoes.map((c) => [c.fluxoId, Number(c.total)]));
    return fluxos.map((f) => ({ ...f, ativo: Boolean(f.ativo), totalNos: porFluxo.get(f.id) ?? 0, sessoesAtivas: ativasPorFluxo.get(f.id) ?? 0 }));
  }),

  buscar: adminProcedure.input(z.object({ id: z.number().int() })).query(async ({ input }) => {
    const db = (await getDb())!;
    const [fluxo] = await db.select().from(botFluxos).where(eq(botFluxos.id, input.id));
    if (!fluxo) throw new TRPCError({ code: "NOT_FOUND", message: "Fluxo não encontrado" });
    const linhas = await db.select().from(botNos).where(eq(botNos.fluxoId, input.id)).orderBy(botNos.ordem);
    const nos = nosDoBanco(linhas);
    return { ...fluxo, ativo: Boolean(fluxo.ativo), nos, avisos: validarFluxo(nos) };
  }),

  criar: adminProcedure
    .input(
      z.object({
        nome: z.string().min(1).max(100),
        descricao: z.string().max(2000).optional(),
        instanciaId: z.number().int().nullable().optional(),
        gatilho: z.enum(["primeira_mensagem", "palavra_chave"]).default("primeira_mensagem"),
        palavraChave: z.string().max(100).optional(),
        modelo: z.enum(["vazio", "autoatendimento_cobranca", "boleto_cpf"]).default("vazio"),
      }),
    )
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      const [result] = await db.insert(botFluxos).values({
        nome: input.nome,
        descricao: input.descricao || (MODELOS[input.modelo]?.descricao ?? null),
        instanciaId: input.instanciaId || null,
        gatilho: input.gatilho,
        palavraChave: input.palavraChave || null,
        // Fluxo novo começa desligado: o administrador testa no simulador e liga quando quiser
        ativo: false,
      });
      const fluxoId = Number((result as any).insertId);
      const nos: NoFluxo[] =
        MODELOS[input.modelo]?.nos ?? [{ id: -1, tipo: "inicio", titulo: "Início", ordem: 0, conteudo: { tipo: "inicio", texto: "", posicao: { x: 60, y: 160 } } }];
      await salvarGrafoFluxo(db, fluxoId, nos.map((n) => ({ id: n.id, titulo: n.titulo, ordem: n.ordem, conteudo: n.conteudo as any })));
      return { id: fluxoId };
    }),

  atualizar: adminProcedure
    .input(
      z.object({
        id: z.number().int(),
        nome: z.string().min(1).max(100).optional(),
        descricao: z.string().max(2000).optional(),
        ativo: z.boolean().optional(),
        instanciaId: z.number().int().nullable().optional(),
        gatilho: z.enum(["primeira_mensagem", "palavra_chave"]).optional(),
        palavraChave: z.string().max(100).optional(),
      }),
    )
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      const { id, ...data } = input;
      if (data.ativo === true) {
        const linhas = await db.select().from(botNos).where(eq(botNos.fluxoId, id));
        if (!nosDoBanco(linhas).some((n) => n.conteudo.tipo === "inicio")) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "O fluxo não tem passo de Início." });
        }
      }
      await db.update(botFluxos).set({ ...data, updatedAt: new Date() }).where(eq(botFluxos.id, id));
      if (data.ativo === false) {
        await db.update(botSessoes).set({ status: "encerrada", noAtualId: null }).where(and(eq(botSessoes.fluxoId, id), eq(botSessoes.status, "ativa")));
      }
      return { ok: true };
    }),

  excluir: adminProcedure.input(z.object({ id: z.number().int() })).mutation(async ({ input }) => {
    const db = (await getDb())!;
    await db.delete(botNos).where(eq(botNos.fluxoId, input.id));
    await db.delete(botSessoes).where(eq(botSessoes.fluxoId, input.id));
    await db.delete(botFluxos).where(eq(botFluxos.id, input.id));
    return { ok: true };
  }),

  /** Grava todos os passos do editor visual de uma vez. */
  salvarGrafo: adminProcedure
    .input(z.object({ fluxoId: z.number().int(), nos: z.array(NoEntradaSchema).min(1).max(200) }))
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      const [fluxo] = await db.select({ id: botFluxos.id }).from(botFluxos).where(eq(botFluxos.id, input.fluxoId));
      if (!fluxo) throw new TRPCError({ code: "NOT_FOUND", message: "Fluxo não encontrado" });
      const mapa = await salvarGrafoFluxo(db, input.fluxoId, input.nos);
      const linhas = await db.select().from(botNos).where(eq(botNos.fluxoId, input.fluxoId)).orderBy(botNos.ordem);
      const nos = nosDoBanco(linhas);
      return { ok: true, nos, avisos: validarFluxo(nos), ids: Object.fromEntries(Array.from(mapa.entries())) as Record<string, number> };
    }),

  /**
   * Simulador: roda o motor real com o fluxo do editor (mesmo sem salvar), sem
   * enviar mensagens nem gravar nada. O estado vai e volta pela tela.
   */
  simular: adminProcedure
    .input(
      z.object({
        nos: z.array(NoEntradaSchema).min(1).max(200),
        estado: z.any().nullable(),
        texto: z.string().max(2000),
        reconhecerPeloTelefone: z.boolean().default(false),
        nomeContato: z.string().max(100).optional(),
      }),
    )
    .mutation(async ({ input }) => {
      const efeitos: string[] = [];
      const r = await processarEntradaBot({
        nos: input.nos.map(paraNoFluxo),
        estado: input.estado ?? null,
        texto: input.texto,
        servicos: criarServicosSimulacao({ reconhecerPeloTelefone: input.reconhecerPeloTelefone }, efeitos),
        nomeContato: input.nomeContato ?? "Cliente Teste",
      });
      return { saidas: r.saidas, estado: r.estado, resultado: r.resultado, efeitos };
    }),

  listarInstancias: adminProcedure.query(async () => {
    const db = (await getDb())!;
    return db
      .select({ id: whatsappInstancias.id, nome: whatsappInstancias.nome, setor: whatsappInstancias.setor, ativo: whatsappInstancias.ativo })
      .from(whatsappInstancias)
      .orderBy(whatsappInstancias.nome);
  }),
});
