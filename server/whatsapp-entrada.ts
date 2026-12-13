/**
 * Tradução dos eventos da Evolution API para um formato único do sistema.
 * Funções puras (sem banco), cobertas por testes.
 */

import { formatPhone } from "./evolution-service";

export type TipoMensagem = "text" | "image" | "document" | "audio" | "video" | "sticker";

export interface MensagemRecebida {
  messageId: string;
  /** Telefone do contato (só dígitos) ou "<id>@g.us" para grupos */
  telefone: string;
  isGroup: boolean;
  fromMe: boolean;
  /** Quem escreveu, em grupos */
  participante: string | null;
  nomeRemetente: string | null;
  tipo: TipoMensagem;
  /** Texto exibido na conversa */
  conteudo: string | null;
  /** Texto entregue ao bot (em respostas de lista, o id da opção) */
  textoBot: string | null;
  mediaBase64: string | null;
  /** { key, message } para baixar a mídia na Evolution quando ela não veio no webhook */
  midiaOriginal: { key: unknown; message: unknown } | null;
  /** Tamanho informado pelo WhatsApp (bytes), quando houver */
  tamanhoMidia: number | null;
  mimetype: string | null;
  nomeArquivo: string | null;
  timestamp: Date | null;
}

export type StatusMensagem = "entregue" | "lida" | "erro";

function texto(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : null;
}

/** Desembrulha mensagens efêmeras / de visualização única / editadas. */
function corpoDaMensagem(message: any): any {
  let m = message ?? {};
  for (let i = 0; i < 4; i++) {
    const interno =
      m?.ephemeralMessage?.message ??
      m?.viewOnceMessage?.message ??
      m?.viewOnceMessageV2?.message ??
      m?.documentWithCaptionMessage?.message ??
      m?.editedMessage?.message;
    if (!interno) break;
    m = interno;
  }
  return m;
}

/** data de "messages.upsert" → mensagem; null se não for algo que guardamos. */
export function lerMensagemEvolution(data: any): MensagemRecebida | null {
  const key = data?.key;
  if (!key?.remoteJid) return null;
  const jid: string = String(key.remoteJidAlt && String(key.remoteJid).endsWith("@lid") ? key.remoteJidAlt : key.remoteJid);
  if (jid === "status@broadcast" || jid.endsWith("@broadcast") || jid.endsWith("@newsletter")) return null;
  const isGroup = jid.endsWith("@g.us");
  const telefone = formatPhone(jid);
  if (!telefone) return null;

  const m = corpoDaMensagem(data.message);
  const base = {
    messageId: String(key.id ?? ""),
    telefone,
    isGroup,
    fromMe: Boolean(key.fromMe),
    participante: isGroup ? texto(key.participantAlt) ?? texto(key.participant) ?? texto(data.participant) : null,
    nomeRemetente: texto(data.pushName),
    mediaBase64: texto(data.message?.base64) ?? texto(data.base64),
    midiaOriginal: null as { key: unknown; message: unknown } | null,
    tamanhoMidia: null as number | null,
    mimetype: null as string | null,
    nomeArquivo: null as string | null,
    timestamp: data.messageTimestamp ? new Date(Number(data.messageTimestamp) * 1000) : null,
  };

  const conversa = texto(m.conversation) ?? texto(m.extendedTextMessage?.text);
  if (conversa) return { ...base, tipo: "text", conteudo: conversa, textoBot: conversa };

  const lista = m.listResponseMessage;
  if (lista) {
    const id = texto(lista.singleSelectReply?.selectedRowId);
    const titulo = texto(lista.title) ?? id;
    return { ...base, tipo: "text", conteudo: titulo, textoBot: id ?? titulo };
  }
  const botao = m.buttonsResponseMessage ?? m.templateButtonReplyMessage;
  if (botao) {
    const id = texto(botao.selectedButtonId) ?? texto(botao.selectedId);
    const titulo = texto(botao.selectedDisplayText) ?? id;
    return { ...base, tipo: "text", conteudo: titulo, textoBot: id ?? titulo };
  }
  const interativo = m.interactiveResponseMessage;
  if (interativo) {
    // Toque num botão de resposta: o id vai para o bot; o texto do botão fica na conversa
    let id: string | null = null;
    try {
      id = texto(JSON.parse(interativo.nativeFlowResponseMessage?.paramsJson ?? "{}")?.id);
    } catch {
      id = null;
    }
    const titulo = texto(interativo.body?.text) ?? id;
    if (id || titulo) return { ...base, tipo: "text", conteudo: titulo, textoBot: id ?? titulo };
  }

  const original = { key, message: data.message };
  const comMidia = (no: any) => {
    const tamanho = Number(no?.fileLength?.low ?? no?.fileLength ?? NaN);
    return { midiaOriginal: original, tamanhoMidia: Number.isFinite(tamanho) && tamanho > 0 ? tamanho : null };
  };

  if (m.imageMessage) {
    const caption = texto(m.imageMessage.caption);
    return { ...base, ...comMidia(m.imageMessage), tipo: "image", conteudo: caption, textoBot: caption, mimetype: texto(m.imageMessage.mimetype) ?? "image/jpeg" };
  }
  if (m.documentMessage) {
    const caption = texto(m.documentMessage.caption);
    return {
      ...base,
      ...comMidia(m.documentMessage),
      tipo: "document",
      conteudo: caption,
      textoBot: caption,
      mimetype: texto(m.documentMessage.mimetype),
      nomeArquivo: texto(m.documentMessage.fileName) ?? texto(m.documentMessage.title) ?? "documento",
    };
  }
  if (m.audioMessage) return { ...base, ...comMidia(m.audioMessage), tipo: "audio", conteudo: null, textoBot: null, mimetype: texto(m.audioMessage.mimetype) ?? "audio/ogg" };
  if (m.videoMessage) {
    const caption = texto(m.videoMessage.caption);
    return { ...base, ...comMidia(m.videoMessage), tipo: "video", conteudo: caption, textoBot: caption, mimetype: texto(m.videoMessage.mimetype) ?? "video/mp4" };
  }
  if (m.stickerMessage) return { ...base, ...comMidia(m.stickerMessage), tipo: "sticker", conteudo: null, textoBot: null, mimetype: "image/webp" };
  if (m.contactMessage) {
    const nome = texto(m.contactMessage.displayName) ?? "contato";
    return { ...base, tipo: "text", conteudo: `[Contato compartilhado: ${nome}]`, textoBot: null };
  }
  if (m.locationMessage) {
    const { degreesLatitude: lat, degreesLongitude: lng } = m.locationMessage;
    return { ...base, tipo: "text", conteudo: `[Localização: https://maps.google.com/?q=${lat},${lng}]`, textoBot: null };
  }
  return null; // reações, protocolos, etc.
}

/** data de "messages.update" → id + status novo. */
export function lerStatusEvolution(data: any): { messageId: string; status: StatusMensagem } | null {
  const id = texto(data?.keyId) ?? texto(data?.key?.id);
  const s = String(data?.status ?? "").toUpperCase();
  if (!id) return null;
  if (s === "DELIVERY_ACK") return { messageId: id, status: "entregue" };
  if (s === "READ" || s === "PLAYED") return { messageId: id, status: "lida" };
  if (s === "ERROR") return { messageId: id, status: "erro" };
  return null;
}

/** Nome do evento normalizado ("MESSAGES_UPSERT" e "messages.upsert" → "messages.upsert"). */
export function nomeEvento(evento: unknown): string {
  return String(evento ?? "").toLowerCase().replace(/_/g, ".");
}
