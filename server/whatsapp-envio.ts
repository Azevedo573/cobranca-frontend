/**
 * Envio de texto pelo WhatsApp já gravando no histórico da conversa, para que o
 * atendente veja tudo o que o bot (ou o sistema) mandou.
 */

import { eq } from "drizzle-orm";
import { whatsappConversas, whatsappInstancias, whatsappMensagens } from "../drizzle/schema";
import type { getDb } from "./db";
import { sendText, type InstanciaConfig } from "./evolution-service";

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

export async function instanciaPorId(db: Db, id: number) {
  const [inst] = await db.select().from(whatsappInstancias).where(eq(whatsappInstancias.id, id));
  return inst ?? null;
}
