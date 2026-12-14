import type { Request, Response } from "express";
import crypto from "node:crypto";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { atendimentos, whatsappConversas, whatsappInstancias, whatsappMensagens } from "../drizzle/schema";
import { getDb } from "./db";
import { processarMensagemBot } from "./bot-engine";
import { baixarMidiaRecebida, getGroupMetadata, variantesTelefone } from "./evolution-service";
import { lerMensagemEvolution, lerStatusEvolution, nomeEvento, type MensagemRecebida } from "./whatsapp-entrada";
import { configDaInstancia, enviarSaidaRegistrada, enviarTextoRegistrado } from "./whatsapp-envio";
import type { SaidaBot } from "@shared/bot-fluxo";
import { salvarMidiaBase64 } from "./whatsapp-midia";

/**
 * Webhook da Evolution API — recebe mensagens e atualizações de status.
 * URL: POST /api/webhook/whatsapp/:instanciaId/:segredo
 *
 * O segredo é gerado pelo sistema ao conectar a instância (coluna clientToken) e
 * também vai no cabeçalho x-luminus-webhook. Sem segredo válido, nada é gravado.
 *
 * Ao receber uma mensagem de um contato:
 *  1. Busca ou cria a conversa e grava a mensagem (mídia vai para o disco da VPS)
 *  2. Grupos: só grava (bot e fila não atuam em grupos)
 *  3. Conversa com atendente ou na fila: só grava (o bot não recomeça o menu)
 *  4. Senão, o bot responde (a qualquer hora). Quando transfere — ou não há fluxo
 *     ativo — a conversa entra na fila; fora do horário de atendimento humano o
 *     cliente recebe a mensagem de fora do horário.
 */

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Instancia = typeof whatsappInstancias.$inferSelect;
type Conversa = typeof whatsappConversas.$inferSelect;

export function gerarProtocolo(): string {
  const ano = new Date().getFullYear();
  const rand = crypto.randomInt(0, 100000).toString().padStart(5, "0");
  return `ATD-${ano}-${rand}`;
}

export function segredoConfere(esperado: string | null | undefined, recebido: string | null | undefined): boolean {
  if (!esperado || !recebido || esperado.length < 16) return false;
  const a = Buffer.from(esperado);
  const b = Buffer.from(recebido);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ─── Deduplicação e fila por conversa ─────────────────────────────────────────

/** Mídias maiores que isto não são baixadas (o atendente vê no celular). */
const LIMITE_MIDIA_BYTES = 40 * 1024 * 1024;

const idsRecentes = new Set<string>();
const ordemIds: string[] = [];
export function jaProcessada(id: string): boolean {
  if (!id) return false;
  if (idsRecentes.has(id)) return true;
  idsRecentes.add(id);
  ordemIds.push(id);
  if (ordemIds.length > 5000) idsRecentes.delete(ordemIds.shift()!);
  return false;
}

const filas = new Map<string, Promise<unknown>>();
/** Processa uma mensagem por vez em cada conversa (evita respostas cruzadas do bot). */
export function emSequencia<T>(chave: string, fn: () => Promise<T>): Promise<T> {
  const anterior = filas.get(chave) ?? Promise.resolve();
  const atual = anterior.catch(() => undefined).then(fn);
  const marcador = atual.catch(() => undefined);
  filas.set(chave, marcador);
  marcador.then(() => {
    if (filas.get(chave) === marcador) filas.delete(chave);
  });
  return atual;
}

// ─── Horário ──────────────────────────────────────────────────────────────────

export function dentroDoHorario(
  inst: Pick<Instancia, "horarioAtendimentoInicio" | "horarioAtendimentoFim" | "diasAtendimento">,
  agora = new Date(),
): boolean {
  const inicio = inst.horarioAtendimentoInicio || "00:00";
  const fim = inst.horarioAtendimentoFim || "23:59";
  const dias = (inst.diasAtendimento || "0,1,2,3,4,5,6").split(",").map((d) => d.trim());
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  }).formatToParts(agora);
  const get = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  const hora = `${get("hour").replace("24", "00")}:${get("minute")}`;
  const dia = String(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")));
  return dias.includes(dia) && hora >= inicio && hora <= fim;
}

// ─── Handler ─────────────────────────────────────────────────────────────────

/** Rota antiga (Z-API, sem segredo): desativada. */
export function webhookWhatsappLegadoHandler(_req: Request, res: Response) {
  res.status(410).json({ ok: false, erro: "Webhook antigo desativado. Reconecte a instância em Configurações > WhatsApp." });
}

export async function webhookWhatsappHandler(req: Request, res: Response) {
  const instanciaId = Number.parseInt(String(req.params.instanciaId), 10);
  const db = await getDb();
  if (!db || !Number.isFinite(instanciaId)) return res.status(404).end();

  const [instancia] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, instanciaId));
  const segredo = String(req.params.segredo ?? req.header("x-luminus-webhook") ?? "");
  if (!instancia || !segredoConfere(instancia.clientToken, segredo)) return res.status(401).end();

  const payload = req.body ?? {};
  if (payload.instance && payload.instance !== instancia.instanceId) return res.status(401).end();

  res.status(200).json({ ok: true });

  try {
    const evento = nomeEvento(payload.event);
    if (evento === "messages.update") {
      const itens = Array.isArray(payload.data) ? payload.data : [payload.data];
      for (const item of itens) await atualizarStatus(db, item);
      return;
    }
    if (evento === "connection.update") {
      console.log(`[WhatsApp] Instância ${instancia.nome}: conexão ${payload.data?.state ?? "?"}`);
      return;
    }
    if (evento !== "messages.upsert") return;

    const itens = Array.isArray(payload.data) ? payload.data : [payload.data];
    for (const item of itens) {
      const msg = lerMensagemEvolution(item);
      if (!msg || msg.fromMe) continue;
      if (jaProcessada(`${instanciaId}:${msg.messageId}`)) continue;
      await emSequencia(`${instanciaId}:${msg.telefone}`, () => processarRecebida(db, instancia, msg));
    }
  } catch (err) {
    console.error("[Webhook WhatsApp] Erro:", err);
  }
}

async function atualizarStatus(db: Db, data: unknown) {
  const st = lerStatusEvolution(data);
  if (!st) return;
  const permitidosAntes = st.status === "entregue" ? ["enviada"] : st.status === "lida" ? ["enviada", "entregue"] : ["enviada"];
  await db
    .update(whatsappMensagens)
    .set({ status: st.status })
    .where(and(eq(whatsappMensagens.zApiMessageId, st.messageId), inArray(whatsappMensagens.status, permitidosAntes as any)));
}

async function buscarOuCriarConversa(db: Db, instancia: Instancia, msg: MensagemRecebida): Promise<Conversa | null> {
  const telefones = msg.isGroup ? [msg.telefone] : variantesTelefone(msg.telefone);
  const [existente] = await db
    .select()
    .from(whatsappConversas)
    .where(and(eq(whatsappConversas.instanciaId, instancia.id), inArray(whatsappConversas.telefone, telefones)))
    .orderBy(desc(whatsappConversas.ultimaMensagemEm))
    .limit(1);
  if (existente) {
    await db
      .update(whatsappConversas)
      .set({
        nomeContato: msg.isGroup ? existente.nomeContato : msg.nomeRemetente || existente.nomeContato,
        naoLidas: (existente.naoLidas ?? 0) + 1,
        ultimaMensagemEm: new Date(),
        status: existente.status === "fechada" ? "aberta" : existente.status,
      })
      .where(eq(whatsappConversas.id, existente.id));
    return existente;
  }

  let nomeGrupo: string | null = null;
  if (msg.isGroup) {
    try {
      nomeGrupo = (await getGroupMetadata(configDaInstancia(instancia), msg.telefone)).subject || null;
    } catch {
      nomeGrupo = null;
    }
  }
  const [r] = await db.insert(whatsappConversas).values({
    instanciaId: instancia.id,
    telefone: msg.telefone,
    nomeContato: msg.isGroup ? null : msg.nomeRemetente,
    nomeGrupo,
    isGroup: msg.isGroup ? 1 : 0,
    status: "aberta",
    naoLidas: 1,
    ultimaMensagemEm: new Date(),
  });
  const [nova] = await db.select().from(whatsappConversas).where(eq(whatsappConversas.id, (r as any).insertId));
  return nova ?? null;
}

async function processarRecebida(db: Db, instancia: Instancia, msg: MensagemRecebida) {
  const conversa = await buscarOuCriarConversa(db, instancia, msg);
  if (!conversa) return;

  let mediaUrl: string | null = null;
  let avisoMidia: string | null = null;
  if (msg.mediaBase64) {
    try {
      mediaUrl = (await salvarMidiaBase64(msg.mediaBase64, msg.mimetype, msg.nomeArquivo)).url;
    } catch (e) {
      console.error("[Webhook WhatsApp] Não foi possível salvar a mídia:", (e as Error).message);
    }
  } else if (msg.midiaOriginal) {
    if (msg.tamanhoMidia && msg.tamanhoMidia > LIMITE_MIDIA_BYTES) {
      avisoMidia = `[Arquivo de ${Math.round(msg.tamanhoMidia / 1048576)} MB não baixado: veja no celular]`;
    } else {
      try {
        const midia = await baixarMidiaRecebida(configDaInstancia(instancia), msg.midiaOriginal);
        mediaUrl = (await salvarMidiaBase64(midia.base64, midia.mimetype ?? msg.mimetype, msg.nomeArquivo ?? midia.nomeArquivo)).url;
      } catch (e) {
        console.error("[Webhook WhatsApp] Não foi possível baixar a mídia:", (e as Error).message);
        avisoMidia = "[Mídia não disponível: veja no celular]";
      }
    }
  }

  const autorGrupo = msg.isGroup && msg.nomeRemetente ? `${msg.nomeRemetente}: ` : "";
  const conteudoMsg = [msg.conteudo, avisoMidia].filter(Boolean).join("\n") || null;
  await db.insert(whatsappMensagens).values({
    conversaId: conversa.id,
    instanciaId: instancia.id,
    direction: "in",
    tipo: msg.tipo,
    conteudo: conteudoMsg ? autorGrupo + conteudoMsg : msg.isGroup && autorGrupo ? autorGrupo.trim() : null,
    mediaUrl,
    nomeArquivo: msg.nomeArquivo,
    status: "entregue",
    zApiMessageId: msg.messageId || null,
  });
  await db
    .update(whatsappConversas)
    .set({ ultimaMensagem: (autorGrupo + (msg.conteudo ?? msg.nomeArquivo ?? `[${msg.tipo}]`)).slice(0, 500), ultimaMensagemEm: new Date() })
    .where(eq(whatsappConversas.id, conversa.id));

  // Grupos: só histórico
  if (msg.isGroup) return;

  // Já com atendente ou na fila: o bot não interfere
  const [atendAberto] = await db
    .select()
    .from(atendimentos)
    .where(and(eq(atendimentos.conversaId, conversa.id), inArray(atendimentos.status, ["em_atendimento", "aguardando", "transferido"])))
    .orderBy(desc(atendimentos.id))
    .limit(1);
  if (atendAberto) return;

  const canal = {
    enviarTexto: (texto: string) => enviarTextoRegistrado(db, { instancia, conversa, texto }).then(() => undefined),
    enviarSaida: (saida: SaidaBot) => enviarSaidaRegistrada(db, { instancia, conversa, saida }).then(() => undefined),
  };

  const textoBot = msg.textoBot ?? msg.conteudo ?? (msg.tipo !== "text" ? `[${msg.tipo}]` : "");
  const resultado = await processarMensagemBot({
    conversaId: conversa.id,
    instanciaId: instancia.id,
    telefone: msg.telefone,
    texto: textoBot,
    nomeContato: msg.nomeRemetente ?? conversa.nomeContato,
    canal,
  });

  // conversa.devedorId pode ter sido preenchido pelo bot agora
  const [convAtual] = await db.select({ devedorId: whatsappConversas.devedorId }).from(whatsappConversas).where(eq(whatsappConversas.id, conversa.id));
  const devedorId = convAtual?.devedorId ?? null;

  const [automatico] = await db
    .select()
    .from(atendimentos)
    .where(and(eq(atendimentos.conversaId, conversa.id), eq(atendimentos.status, "automatico")))
    .orderBy(desc(atendimentos.id))
    .limit(1);

  if (resultado === "automatico") {
    if (!automatico) {
      await db.insert(atendimentos).values({
        conversaId: conversa.id,
        protocolo: gerarProtocolo(),
        status: "automatico",
        prioridade: "normal",
        devedorId: devedorId ?? undefined,
        iniciadoEm: new Date(),
      });
    }
    return;
  }

  if (typeof resultado === "object" && resultado.tipo === "encerrado") {
    const fim = { status: "resolvido" as const, resolvidoEm: new Date(), motivoFechamento: `Encerrado pelo bot: ${resultado.motivo}`.slice(0, 500) };
    if (automatico) await db.update(atendimentos).set(fim).where(eq(atendimentos.id, automatico.id));
    else
      await db.insert(atendimentos).values({
        conversaId: conversa.id,
        protocolo: gerarProtocolo(),
        prioridade: "normal",
        devedorId: devedorId ?? undefined,
        iniciadoEm: new Date(),
        ...fim,
      });
    return;
  }

  // Transferência do bot ou sem fluxo: vai para a fila
  const departamentoId = typeof resultado === "object" && resultado.tipo === "transferir" ? resultado.departamentoId : null;
  const operadorId = typeof resultado === "object" && resultado.tipo === "transferir" ? resultado.atendenteId : null;
  const slaLimite = new Date(Date.now() + 60 * 60_000);
  if (automatico) {
    await db
      .update(atendimentos)
      .set({
        status: "aguardando",
        departamentoId: departamentoId ?? undefined,
        operadorId: operadorId ?? undefined,
        devedorId: automatico.devedorId ?? devedorId ?? undefined,
        slaLimite,
      })
      .where(eq(atendimentos.id, automatico.id));
  } else {
    await db.insert(atendimentos).values({
      conversaId: conversa.id,
      protocolo: gerarProtocolo(),
      status: "aguardando",
      prioridade: "normal",
      slaLimite,
      iniciadoEm: new Date(),
      departamentoId: departamentoId ?? undefined,
      operadorId: operadorId ?? undefined,
      devedorId: devedorId ?? undefined,
    });
  }

  if (!dentroDoHorario(instancia)) await avisarForaDoHorario(db, instancia, conversa);
}

/** Mensagem de fora do horário, no máximo uma vez a cada 8 horas por conversa. */
async function avisarForaDoHorario(db: Db, instancia: Instancia, conversa: Conversa) {
  const texto = instancia.mensagemForaHorario?.trim();
  if (!texto) return;
  const [recente] = await db
    .select({ id: whatsappMensagens.id })
    .from(whatsappMensagens)
    .where(
      and(
        eq(whatsappMensagens.conversaId, conversa.id),
        eq(whatsappMensagens.direction, "out"),
        eq(whatsappMensagens.conteudo, texto),
        // Conta no próprio banco: createdAt é gravado no fuso do MariaDB
        gt(whatsappMensagens.createdAt, sql`NOW() - INTERVAL 8 HOUR`),
      ),
    )
    .limit(1);
  if (recente) return;
  try {
    await enviarTextoRegistrado(db, { instancia, conversa, texto });
  } catch (e) {
    console.error("[Webhook WhatsApp] Erro ao enviar mensagem de fora do horário:", (e as Error).message);
  }
}
