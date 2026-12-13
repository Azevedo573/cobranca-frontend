/**
 * Painel do atendente: dados de cobrança do devedor ao lado da conversa e
 * ações rápidas (2ª via, lista de débitos, tarefa, ligar devedor à conversa).
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import { router } from "../_core/trpc";
import { escritorioProcedure } from "../middleware";
import { getDb } from "../db";
import { atendimentos, condominios, devedores, tarefasCobranca, whatsappConversas } from "../../drizzle/schema";
import { criarServicosCobranca, rotuloUnidade } from "../bot/servicos-cobranca";
import { textoDebitos } from "../bot/motor";
import { ultimaSessaoBot } from "../bot-engine";
import { boletosDasCobrancas } from "../regua-boletos";
import { urlSegura } from "../regua-motor";
import { enviarTextoRegistrado, instanciaPorId } from "../whatsapp-envio";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

async function conversaOuErro(db: Db, conversaId: number) {
  const [conversa] = await db.select().from(whatsappConversas).where(eq(whatsappConversas.id, conversaId));
  if (!conversa) throw new TRPCError({ code: "NOT_FOUND", message: "Conversa não encontrada" });
  return conversa;
}

/** Devedores da conversa: o ligado à conversa e os que o bot identificou. */
async function devedoresDaConversa(db: Db, conversa: { id: number; devedorId: number | null }) {
  const ids = new Set<number>();
  if (conversa.devedorId) ids.add(conversa.devedorId);
  const bot = await ultimaSessaoBot(conversa.id);
  for (const id of bot?.devedorIds ?? []) if (id > 0) ids.add(id);
  return { ids: Array.from(ids), bot };
}

function mascararCpf(cpf: string | null): string | null {
  const d = (cpf ?? "").replace(/\D/g, "");
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  return null;
}

export const atendimentoCobrancaRouter = router({
  painel: escritorioProcedure.input(z.object({ conversaId: z.number().int().positive() })).query(async ({ input }) => {
    const db = (await getDb())!;
    const conversa = await conversaOuErro(db, input.conversaId);
    const { ids, bot } = await devedoresDaConversa(db, conversa);

    const devs = ids.length
      ? await db
          .select({
            id: devedores.id,
            nome: devedores.name,
            cpfCnpj: devedores.cpfCnpj,
            unitNumber: devedores.unitNumber,
            bloco: devedores.bloco,
            phone: devedores.phone,
            email: devedores.email,
            status: devedores.status,
            condominioId: devedores.condominioId,
            condominio: condominios.name,
          })
          .from(devedores)
          .leftJoin(condominios, eq(devedores.condominioId, condominios.id))
          .where(inArray(devedores.id, ids))
      : [];

    const servicos = criarServicosCobranca({ db, conversaId: conversa.id, telefone: conversa.telefone });
    const debitos = await servicos.listarDebitos(ids);
    const boletos = await boletosDasCobrancas(db, debitos.map((d) => d.cobrancaId));
    const tarefas = ids.length
      ? await db
          .select({ id: tarefasCobranca.id, titulo: tarefasCobranca.titulo, status: tarefasCobranca.status, prazo: tarefasCobranca.prazo, createdAt: tarefasCobranca.createdAt })
          .from(tarefasCobranca)
          .where(and(inArray(tarefasCobranca.devedorId, ids), inArray(tarefasCobranca.status, ["pendente", "em_andamento"])))
          .orderBy(desc(tarefasCobranca.id))
          .limit(5)
      : [];

    return {
      devedores: devs.map((d) => ({
        id: d.id,
        nome: d.nome,
        cpf: mascararCpf(d.cpfCnpj),
        unidade: rotuloUnidade(d),
        condominio: d.condominio,
        telefone: d.phone,
        email: d.email,
        status: d.status,
        ligadoAConversa: d.id === conversa.devedorId,
      })),
      debitos: debitos.map((d) => {
        const b = boletos.get(d.cobrancaId);
        return {
          ...d,
          temBoleto: Boolean(b && b.situacao === "emitido" && (urlSegura(b.boletoUrl) || b.linhaDigitavel || b.pixCopiaCola)),
          boletoUrl: b && b.situacao === "emitido" ? urlSegura(b.boletoUrl) : null,
        };
      }),
      totalCentavos: debitos.reduce((s, d) => s + d.valorCentavos, 0),
      tarefas,
      bot: bot
        ? {
            status: bot.status,
            atualizadoEm: bot.atualizadoEm,
            proposta: bot.coletado?.proposta ?? null,
            tarefa: bot.coletado?.tarefa ?? null,
          }
        : null,
    };
  }),

  buscarDevedores: escritorioProcedure.input(z.object({ q: z.string().trim().min(2).max(100) })).query(async ({ input }) => {
    const db = (await getDb())!;
    const digitos = input.q.replace(/\D/g, "");
    const termo = `%${input.q.replace(/[%_]/g, "")}%`;
    const condicoes = [like(devedores.name, termo), like(devedores.unitNumber, termo)];
    if (digitos.length >= 4) {
      condicoes.push(sql`REGEXP_REPLACE(${devedores.cpfCnpj}, '[^0-9]', '') LIKE ${`%${digitos}%`}`);
      condicoes.push(sql`REGEXP_REPLACE(${devedores.phone}, '[^0-9]', '') LIKE ${`%${digitos}%`}`);
    }
    const rows = await db
      .select({ id: devedores.id, nome: devedores.name, unitNumber: devedores.unitNumber, bloco: devedores.bloco, condominio: condominios.name })
      .from(devedores)
      .leftJoin(condominios, eq(devedores.condominioId, condominios.id))
      .where(or(...condicoes))
      .limit(10);
    return rows.map((r) => ({ id: r.id, nome: r.nome, unidade: rotuloUnidade(r), condominio: r.condominio }));
  }),

  vincularDevedor: escritorioProcedure
    .input(z.object({ conversaId: z.number().int().positive(), devedorId: z.number().int().positive().nullable() }))
    .mutation(async ({ input }) => {
      const db = (await getDb())!;
      await conversaOuErro(db, input.conversaId);
      await db.update(whatsappConversas).set({ devedorId: input.devedorId }).where(eq(whatsappConversas.id, input.conversaId));
      await db
        .update(atendimentos)
        .set({ devedorId: input.devedorId })
        .where(and(eq(atendimentos.conversaId, input.conversaId), inArray(atendimentos.status, ["automatico", "aguardando", "transferido", "em_atendimento"])));
      return { ok: true };
    }),

  /** Envia pelo WhatsApp a lista de débitos ou a 2ª via (link, linha digitável, Pix). */
  enviar: escritorioProcedure
    .input(z.object({ conversaId: z.number().int().positive(), oque: z.enum(["debitos", "segunda_via"]), cobrancaIds: z.array(z.number().int()).max(50).optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = (await getDb())!;
      const conversa = await conversaOuErro(db, input.conversaId);
      const instancia = await instanciaPorId(db, conversa.instanciaId);
      if (!instancia) throw new TRPCError({ code: "NOT_FOUND", message: "Instância não encontrada" });
      const { ids } = await devedoresDaConversa(db, conversa);
      if (ids.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Ligue a conversa a um devedor primeiro." });
      const servicos = criarServicosCobranca({ db, conversaId: conversa.id, telefone: conversa.telefone });
      const enviar = (texto: string) => enviarTextoRegistrado(db, { instancia, conversa, texto, enviadoPorId: ctx.user.id });

      if (input.oque === "debitos") {
        const debitos = (await servicos.listarDebitos(ids)).filter((d) => !input.cobrancaIds || input.cobrancaIds.includes(d.cobrancaId));
        if (debitos.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Não há débitos em aberto." });
        await enviar(textoDebitos(debitos));
        return { enviadas: 1, semBoleto: 0 };
      }

      const r = await servicos.segundaVia(ids);
      const escolhidos = input.cobrancaIds ? new Set(input.cobrancaIds) : null;
      const mensagens = (r.porCobranca ?? []).filter((m) => !escolhidos || escolhidos.has(m.cobrancaId)).map((m) => m.mensagem);
      const semBoleto = r.semBoleto.filter((d) => !escolhidos || escolhidos.has(d.cobrancaId));
      if (mensagens.length === 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Nenhum boleto emitido disponível para enviar. Emita a 2ª via antes." });
      }
      for (const m of mensagens) await enviar(m);
      return { enviadas: mensagens.length, semBoleto: semBoleto.length };
    }),

  criarTarefa: escritorioProcedure
    .input(
      z.object({
        conversaId: z.number().int().positive(),
        devedorId: z.number().int().positive(),
        titulo: z.string().trim().min(3).max(255),
        descricao: z.string().max(5000).optional(),
        urgente: z.boolean().default(false),
        prazo: z.date().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const db = (await getDb())!;
      const conversa = await conversaOuErro(db, input.conversaId);
      const [dev] = await db.select({ id: devedores.id, condominioId: devedores.condominioId }).from(devedores).where(eq(devedores.id, input.devedorId));
      if (!dev) throw new TRPCError({ code: "NOT_FOUND", message: "Devedor não encontrado" });
      const [r] = await db.insert(tarefasCobranca).values({
        condominioId: dev.condominioId,
        devedorId: dev.id,
        titulo: input.titulo,
        descricao: [input.descricao?.trim(), `Aberta pelo atendimento do WhatsApp (${conversa.telefone}).`].filter(Boolean).join("\n\n"),
        prioridade: input.urgente ? "urgente" : "normal",
        status: "pendente",
        origem: "manual",
        prazo: input.prazo ?? new Date(Date.now() + 2 * 86_400_000),
        responsavelId: ctx.user.id,
        criadoPorId: ctx.user.id,
      });
      return { id: Number((r as any).insertId) };
    }),
});
