/**
 * Envio de texto pelo WhatsApp já gravando no histórico da conversa, para que o
 * atendente veja tudo o que o bot (ou o sistema) mandou.
 */

import { eq } from "drizzle-orm";
import { whatsappConversas, whatsappInstancias, whatsappMensagens } from "../drizzle/schema";
import type { getDb } from "./db";
import { textoDaSaida, type SaidaBot } from "@shared/bot-fluxo";
import { sendActionButtons, sendReplyButtons, sendText, type InstanciaConfig } from "./evolution-service";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export function configDaInstancia(inst: { instanceId: string; token: string; clientToken?: string | null }): InstanciaConfig {
  return { instanceId: inst.instanceId, token: inst.token, clientToken: inst.clientToken ?? null };
}

export async function enviarTextoRegistrado(
  db: Db,
  params: {
    instancia: { id: number; instanceId: string; token: string; clientToken?: string | null };
    conversa: { id: number; telefone: string };
    texto: string;
    enviadoPorId?: number | null;
  },
): Promise<{ messageId: string }> {
  let messageId = "";
  let erro: unknown = null;
  try {
    messageId = (await sendText(configDaInstancia(params.instancia), params.conversa.telefone, params.texto)).messageId;
  } catch (e) {
    erro = e;
  }
  await db.insert(whatsappMensagens).values({
    conversaId: params.conversa.id,
    instanciaId: params.instancia.id,
    direction: "out",
    tipo: "text",
    conteudo: params.texto,
    status: erro ? "erro" : "enviada",
    zApiMessageId: messageId || null,
    enviadoPorId: params.enviadoPorId ?? null,
  });
  await db
    .update(whatsappConversas)
    .set({ ultimaMensagem: params.texto.slice(0, 500), ultimaMensagemEm: new Date() })
    .where(eq(whatsappConversas.id, params.conversa.id));
  if (erro) throw erro;
  return { messageId };
}

/**
 * Envia uma mensagem do bot (texto, botões de resposta ou boleto com botões).
 * Se o envio com botões falhar, manda a mesma mensagem em texto numerado.
 * No histórico fica sempre a versão em texto.
 */
export async function enviarSaidaRegistrada(
  db: Db,
  params: {
    instancia: { id: number; instanceId: string; token: string; clientToken?: string | null };
    conversa: { id: number; telefone: string };
    saida: SaidaBot;
  },
): Promise<{ messageId: string }> {
  const { saida } = params;
  const texto = textoDaSaida(saida);
  if (saida.tipo === "texto") return enviarTextoRegistrado(db, { ...params, texto });

  const config = configDaInstancia(params.instancia);
  let messageId = "";
  try {
    messageId =
      saida.tipo === "botoes"
        ? (await sendReplyButtons(config, params.conversa.telefone, saida.texto, saida.botoes)).messageId
        : (await sendActionButtons(config, params.conversa.telefone, saida.texto, saida.acoes)).messageId;
  } catch (e) {
    console.warn("[WhatsApp] Botões não enviados; indo em texto:", (e as Error)?.message ?? e);
    return enviarTextoRegistrado(db, { ...params, texto });
  }
  await db.insert(whatsappMensagens).values({
    conversaId: params.conversa.id,
    instanciaId: params.instancia.id,
    direction: "out",
    tipo: "text",
    conteudo: texto,
    status: "enviada",
    zApiMessageId: messageId || null,
  });
  await db
    .update(whatsappConversas)
    .set({ ultimaMensagem: texto.slice(0, 500), ultimaMensagemEm: new Date() })
    .where(eq(whatsappConversas.id, params.conversa.id));
  return { messageId };
}

export async function instanciaPorId(db: Db, id: number) {
  const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, id));
  return inst ?? null;
}
