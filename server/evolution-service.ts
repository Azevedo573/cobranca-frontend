/**
 * Serviço de integração com a Evolution API v2 (WhatsApp via Baileys).
 *
 * Substitui a Z-API. As funções mantêm os mesmos nomes e formatos de retorno
 * usados pelo resto do sistema, para que as rotas, a fila e o bot não precisem
 * saber qual provedor está por trás.
 *
 * Configuração (.env do sistema):
 *   EVOLUTION_API_URL  — endereço da Evolution na VPS (padrão http://127.0.0.1:8080)
 *   EVOLUTION_API_KEY  — chave global (AUTHENTICATION_API_KEY da Evolution)
 *
 * Em cada linha de whatsappInstancias:
 *   instanceId  → nome da instância na Evolution (ex.: "luminus-3")
 *   token       → token (hash) da instância devolvido pela Evolution
 *   clientToken → segredo do webhook desta instância (vai na URL do webhook)
 */

import { resolverMidiaParaEnvio } from "./whatsapp-midia";

export interface InstanciaConfig {
  /** Nome da instância na Evolution. */
  instanceId: string;
  /** Token da instância (usado só se a chave global não estiver configurada). */
  token: string;
  clientToken?: string | null;
}

/** Mantido para compatibilidade com o código que importava o tipo da Z-API. */
export type ZApiConfig = InstanciaConfig;

export class EvolutionError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "EvolutionError";
  }
}

export function evolutionBaseUrl(): string {
  return (process.env.EVOLUTION_API_URL?.trim() || "http://127.0.0.1:8080").replace(/\/+$/, "");
}

export function evolutionConfigurada(): boolean {
  return Boolean(process.env.EVOLUTION_API_KEY?.trim());
}

/** Nome da instância na Evolution para uma linha de whatsappInstancias. */
export function nomeInstanciaEvolution(instanciaId: number): string {
  return `luminus-${instanciaId}`;
}

function chaveDeAcesso(config?: Pick<InstanciaConfig, "token"> | null): string {
  const global = process.env.EVOLUTION_API_KEY?.trim();
  if (global) return global;
  if (config?.token) return config.token;
  throw new EvolutionError(
    "Evolution API não configurada: defina EVOLUTION_API_KEY no .env do sistema.",
  );
}

function extrairMensagemErro(dados: any, status: number): string {
  const r = dados?.response?.message ?? dados?.message ?? dados?.error;
  if (Array.isArray(r)) return r.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join("; ");
  if (typeof r === "string") return r;
  if (r) return JSON.stringify(r);
  return `HTTP ${status}`;
}

const TEMPO_LIMITE_MS = 30_000;

export async function evolutionRequest<T = any>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  options: { body?: unknown; config?: Pick<InstanciaConfig, "token"> | null; query?: Record<string, string>; tempoLimiteMs?: number } = {},
): Promise<T> {
  const url = new URL(evolutionBaseUrl() + path);
  for (const [k, v] of Object.entries(options.query ?? {})) url.searchParams.set(k, v);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.tempoLimiteMs ?? TEMPO_LIMITE_MS);
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        apikey: chaveDeAcesso(options.config),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch (e: any) {
    const motivo = e?.name === "AbortError" ? "tempo esgotado" : e?.cause?.code || e?.message || "falha de rede";
    throw new EvolutionError(`Evolution API indisponível (${motivo}). Verifique se o serviço está rodando na VPS.`);
  } finally {
    clearTimeout(timer);
  }

  const texto = await response.text();
  let dados: any = null;
  if (texto) {
    try {
      dados = JSON.parse(texto);
    } catch {
      dados = texto;
    }
  }
  if (!response.ok) {
    const motivo = extrairMensagemErro(dados, response.status);
    if (/connection closed|not connected|connection failure|reading 'onwhatsapp'/i.test(motivo)) {
      throw new EvolutionError(
        "WhatsApp desconectado: conecte o número em Configurar Instâncias (botão Conectar e QR Code).",
        response.status,
      );
    }
    throw new EvolutionError(`Evolution ${method} ${path}: ${motivo}`, response.status);
  }
  return dados as T;
}

const inst = (config: InstanciaConfig) => encodeURIComponent(config.instanceId);

/**
 * Baixa (já descriptografada) a mídia de uma mensagem recebida.
 * `original` é o { key, message } que veio no webhook messages.upsert.
 */
export async function baixarMidiaRecebida(
  config: InstanciaConfig,
  original: { key: unknown; message: unknown },
): Promise<{ base64: string; mimetype: string | null; nomeArquivo: string | null }> {
  const dados = await evolutionRequest<any>("POST", `/chat/getBase64FromMediaMessage/${inst(config)}`, {
    config,
    body: { message: original, convertToMp4: false },
    tempoLimiteMs: 120_000,
  });
  const base64 = typeof dados?.base64 === "string" ? dados.base64 : "";
  if (!base64) throw new EvolutionError("A Evolution não devolveu o arquivo da mídia.");
  return {
    base64,
    mimetype: typeof dados?.mimetype === "string" ? dados.mimetype : null,
    nomeArquivo: typeof dados?.fileName === "string" ? dados.fileName : null,
  };
}

// ─── Telefones ────────────────────────────────────────────────────────────────

/**
 * Normaliza telefone para envio: grupos ficam como "<id>@g.us"; contatos viram
 * só dígitos com DDI 55 (ex.: 5521999999999).
 */
export function formatPhone(phone: string): string {
  const bruto = String(phone ?? "").trim();
  if (bruto.includes("@g.us")) return bruto.replace(/@g\.us.*$/, "") + "@g.us";
  if (bruto.includes("-group")) return bruto.replace("-group", "") + "@g.us";
  // JIDs de contato (5521...@s.whatsapp.net) e ":device" são reduzidos aos dígitos
  const semSufixo = bruto.replace(/@.*$/, "").replace(/:\d+$/, "");
  const digits = semSufixo.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("55") && digits.length >= 12) return digits;
  return `55${digits}`;
}

/**
 * Variações de um celular brasileiro com e sem o nono dígito. O WhatsApp às
 * vezes identifica o contato sem o 9; procurar pelas duas formas evita abrir
 * duas conversas para a mesma pessoa.
 */
export function variantesTelefone(phone: string): string[] {
  const p = formatPhone(phone);
  if (!p || p.includes("@")) return p ? [p] : [];
  const out = new Set<string>([p]);
  if (p.startsWith("55")) {
    const ddd = p.slice(2, 4);
    const resto = p.slice(4);
    if (resto.length === 9 && resto.startsWith("9")) out.add(`55${ddd}${resto.slice(1)}`);
    if (resto.length === 8 && /^[6-9]/.test(resto)) out.add(`55${ddd}9${resto}`);
  }
  return Array.from(out);
}

function jidGrupo(groupId: string): string {
  return formatPhone(groupId.includes("@") || groupId.includes("-group") ? groupId : `${groupId}@g.us`);
}

// ─── Instâncias ───────────────────────────────────────────────────────────────

export interface WebhookConfigEvolution {
  url: string;
  /** Segredo enviado no cabeçalho x-luminus-webhook (além do segredo na URL). */
  segredo: string;
}

const EVENTOS_WEBHOOK = ["MESSAGES_UPSERT", "MESSAGES_UPDATE", "CONNECTION_UPDATE"];

function corpoWebhook(webhook: WebhookConfigEvolution) {
  return {
    enabled: true,
    url: webhook.url,
    byEvents: false,
    // A mídia não vem no webhook (payload pequeno, sem esbarrar no limite do Nginx):
    // o sistema baixa o arquivo direto da Evolution local com baixarMidiaRecebida.
    base64: false,
    headers: { "x-luminus-webhook": webhook.segredo },
    events: EVENTOS_WEBHOOK,
  };
}

export async function listarInstanciasEvolution(): Promise<Array<{ name: string; connectionStatus?: string }>> {
  const dados = await evolutionRequest<any[]>("GET", "/instance/fetchInstances");
  return (Array.isArray(dados) ? dados : []).map((i: any) => ({
    name: i?.name ?? i?.instance?.instanceName ?? "",
    connectionStatus: i?.connectionStatus ?? i?.instance?.status,
  }));
}

export async function instanciaExiste(nome: string): Promise<boolean> {
  const lista = await listarInstanciasEvolution();
  return lista.some((i) => i.name === nome);
}

/** Cria a instância na Evolution já com o webhook. Devolve o token (hash) da instância. */
export async function criarInstancia(nome: string, webhook: WebhookConfigEvolution): Promise<{ token: string }> {
  const dados = await evolutionRequest<any>("POST", "/instance/create", {
    body: {
      instanceName: nome,
      integration: "WHATSAPP-BAILEYS",
      qrcode: true,
      groupsIgnore: false,
      alwaysOnline: false,
      readMessages: false,
      syncFullHistory: false,
      webhook: corpoWebhook(webhook),
    },
  });
  const token = typeof dados?.hash === "string" ? dados.hash : dados?.hash?.apikey ?? "";
  return { token: String(token || "") };
}

export async function configurarWebhookInstancia(config: InstanciaConfig, webhook: WebhookConfigEvolution) {
  return evolutionRequest("POST", `/webhook/set/${inst(config)}`, {
    config,
    body: { webhook: corpoWebhook(webhook) },
  });
}

export async function apagarInstancia(config: InstanciaConfig) {
  return evolutionRequest("DELETE", `/instance/delete/${inst(config)}`, { config });
}

export async function desconectarInstancia(config: InstanciaConfig) {
  return evolutionRequest("DELETE", `/instance/logout/${inst(config)}`, { config });
}

export async function reiniciarInstancia(config: InstanciaConfig) {
  return evolutionRequest("POST", `/instance/restart/${inst(config)}`, { config });
}

export type EstadoConexao = "open" | "close" | "connecting" | "desconhecido";

export async function estadoConexao(config: InstanciaConfig): Promise<EstadoConexao> {
  const dados = await evolutionRequest<any>("GET", `/instance/connectionState/${inst(config)}`, { config });
  const estado = dados?.instance?.state ?? dados?.state;
  return estado === "open" || estado === "close" || estado === "connecting" ? estado : "desconhecido";
}

/** Formato antigo usado pela tela (Z-API): { connected, smartphoneConnected, session }. */
export async function getInstanceStatus(config: InstanciaConfig) {
  try {
    const estado = await estadoConexao(config);
    return {
      connected: estado === "open",
      smartphoneConnected: estado === "open",
      session: estado === "open" ? "connected" : estado === "connecting" ? "connecting" : "disconnected",
      estado,
    };
  } catch (e: any) {
    return {
      connected: false,
      smartphoneConnected: false,
      session: "disconnected",
      estado: "desconhecido" as EstadoConexao,
      erro: e?.status === 404 ? "Instância ainda não criada na Evolution" : e?.message ?? "Erro ao consultar",
    };
  }
}

/**
 * Pede um QR Code de conexão. Quando a instância já está conectada a Evolution
 * devolve o estado em vez do QR — nesse caso qrcode vem vazio e conectado=true.
 */
export async function getQRCode(config: InstanciaConfig): Promise<{ qrcode: string | null; pairingCode: string | null; conectado: boolean }> {
  const dados = await evolutionRequest<any>("GET", `/instance/connect/${inst(config)}`, { config });
  if (dados?.instance?.state === "open") return { qrcode: null, pairingCode: null, conectado: true };
  if (dados?.error) throw new EvolutionError(String(dados.message ?? "Erro ao gerar QR Code"));
  const base64: string | null = dados?.base64 ?? dados?.qrcode?.base64 ?? null;
  return { qrcode: base64, pairingCode: dados?.pairingCode ?? null, conectado: false };
}

// ─── Envio de mensagens ───────────────────────────────────────────────────────

export interface ResultadoEnvio {
  zaapId: string;
  messageId: string;
}

function resultadoEnvio(dados: any): ResultadoEnvio {
  const id = String(dados?.key?.id ?? dados?.messageId ?? "");
  return { zaapId: id, messageId: id };
}

export async function sendText(config: InstanciaConfig, phone: string, message: string): Promise<ResultadoEnvio> {
  const dados = await evolutionRequest("POST", `/message/sendText/${inst(config)}`, {
    config,
    body: { number: formatPhone(phone), text: message, linkPreview: true },
  });
  return resultadoEnvio(dados);
}

async function enviarMidia(
  config: InstanciaConfig,
  phone: string,
  mediatype: "image" | "document" | "video",
  url: string,
  extras: { caption?: string; fileName?: string },
): Promise<ResultadoEnvio> {
  const midia = await resolverMidiaParaEnvio(url, extras.fileName);
  const dados = await evolutionRequest("POST", `/message/sendMedia/${inst(config)}`, {
    config,
    body: {
      number: formatPhone(phone),
      mediatype,
      media: midia.media,
      mimetype: midia.mimetype ?? undefined,
      fileName: extras.fileName ?? midia.fileName ?? undefined,
      caption: extras.caption || undefined,
    },
  });
  return resultadoEnvio(dados);
}

export async function sendDocument(config: InstanciaConfig, phone: string, documentUrl: string, fileName: string, caption?: string) {
  return enviarMidia(config, phone, "document", documentUrl, { fileName, caption });
}

export async function sendImage(config: InstanciaConfig, phone: string, imageUrl: string, caption?: string) {
  return enviarMidia(config, phone, "image", imageUrl, { caption });
}

export async function sendVideo(config: InstanciaConfig, phone: string, videoUrl: string, caption?: string) {
  return enviarMidia(config, phone, "video", videoUrl, { caption });
}

export async function sendAudio(config: InstanciaConfig, phone: string, audioUrl: string): Promise<ResultadoEnvio> {
  const midia = await resolverMidiaParaEnvio(audioUrl);
  const dados = await evolutionRequest("POST", `/message/sendWhatsAppAudio/${inst(config)}`, {
    config,
    body: { number: formatPhone(phone), audio: midia.media },
  });
  return resultadoEnvio(dados);
}

/**
 * Separa o texto em título (1ª linha, em negrito no WhatsApp) e descrição.
 * A Evolution monta o corpo como "*título*\n\ndescrição".
 */
export function corpoDosBotoes(texto: string): { title: string; description?: string } {
  const linhas = String(texto ?? "").trim().split("\n");
  const primeira = (linhas.shift() ?? "").trim().replace(/^\*+|\*+$/g, "").trim() || "Escolha uma opção";
  const resto = linhas.join("\n").trim();
  return resto ? { title: primeira, description: resto } : { title: primeira };
}

/** Mensagem com até 3 botões de resposta. O id de cada botão volta no webhook quando o cliente toca. */
export async function sendReplyButtons(
  config: InstanciaConfig,
  phone: string,
  texto: string,
  botoes: Array<{ id: string; titulo: string }>,
  rodape?: string,
): Promise<ResultadoEnvio> {
  if (botoes.length === 0 || botoes.length > 3) throw new EvolutionError("Botões de resposta: de 1 a 3 opções.");
  const dados = await evolutionRequest("POST", `/message/sendButtons/${inst(config)}`, {
    config,
    body: {
      number: formatPhone(phone),
      ...corpoDosBotoes(texto),
      ...(rodape ? { footer: rodape } : {}),
      buttons: botoes.map((b) => ({ type: "reply", displayText: b.titulo, id: b.id })),
    },
  });
  return resultadoEnvio(dados);
}

/** Mensagem com botões de ação: copiar um código (linha digitável, Pix) ou abrir um link. */
export async function sendActionButtons(
  config: InstanciaConfig,
  phone: string,
  texto: string,
  acoes: Array<{ tipo: "copiar" | "link"; titulo: string; valor: string }>,
): Promise<ResultadoEnvio> {
  if (acoes.length === 0) throw new EvolutionError("Informe ao menos uma ação.");
  const dados = await evolutionRequest("POST", `/message/sendButtons/${inst(config)}`, {
    config,
    body: {
      number: formatPhone(phone),
      ...corpoDosBotoes(texto),
      buttons: acoes.slice(0, 3).map((a) =>
        a.tipo === "copiar"
          ? { type: "copy", displayText: a.titulo, copyCode: a.valor }
          : { type: "url", displayText: a.titulo, url: a.valor },
      ),
    },
  });
  return resultadoEnvio(dados);
}

/**
 * Lista de opções. Listas interativas são instáveis no WhatsApp via Baileys,
 * então enviamos um menu numerado em texto — funciona em qualquer aparelho.
 */
export async function sendOptionList(
  config: InstanciaConfig,
  phone: string,
  message: string,
  optionList: { title: string; buttonLabel: string; options: Array<{ id: string; title: string; description?: string }> },
): Promise<ResultadoEnvio> {
  return sendText(config, phone, montarMenuNumerado(message, optionList.options.map((o) => ({ titulo: o.title, descricao: o.description }))));
}

export function montarMenuNumerado(texto: string, opcoes: Array<{ titulo: string; descricao?: string | null }>): string {
  const linhas = opcoes.map((o, i) => {
    const desc = o.descricao?.trim() ? ` — ${o.descricao.trim()}` : "";
    return `*${i + 1}* - ${o.titulo}${desc}`;
  });
  return [texto.trim(), "", ...linhas, "", "_Responda com o número da opção._"].join("\n").trim();
}

// ─── Grupos ───────────────────────────────────────────────────────────────────

export interface GrupoResumo {
  phone: string;
  name: string;
  isGroup: true;
  unread: number;
  lastMessageTime: number | null;
  size?: number;
  description?: string | null;
}

export async function getGroups(config: InstanciaConfig, page = 1, pageSize = 50): Promise<GrupoResumo[]> {
  const dados = await evolutionRequest<any[]>("GET", `/group/fetchAllGroups/${inst(config)}`, {
    config,
    query: { getParticipants: "false" },
  });
  const lista = (Array.isArray(dados) ? dados : []).map((g: any) => ({
    phone: String(g?.id ?? ""),
    name: String(g?.subject ?? g?.id ?? "Grupo"),
    isGroup: true as const,
    unread: 0,
    lastMessageTime: g?.subjectTime ? Number(g.subjectTime) * 1000 : g?.creation ? Number(g.creation) * 1000 : null,
    size: g?.size ?? undefined,
    description: g?.desc ?? null,
  }));
  lista.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const inicio = Math.max(0, (page - 1) * pageSize);
  return lista.slice(inicio, inicio + pageSize);
}

export interface ParticipanteGrupo {
  phone: string;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  name: string | null;
  short: string | null;
}

function participanteParaFormato(p: any): ParticipanteGrupo {
  const id = String(p?.phoneNumber ?? p?.id ?? "");
  const phone = formatPhone(id);
  return {
    phone,
    isAdmin: p?.admin === "admin" || p?.admin === "superadmin",
    isSuperAdmin: p?.admin === "superadmin",
    name: p?.name ?? p?.notify ?? null,
    short: null,
  };
}

export async function getGroupMetadata(config: InstanciaConfig, groupId: string) {
  const groupJid = jidGrupo(groupId);
  const dados = await evolutionRequest<any>("GET", `/group/findGroupInfos/${inst(config)}`, {
    config,
    query: { groupJid },
  });
  let invitationLink: string | null = null;
  try {
    invitationLink = (await getGroupInviteLink(config, groupJid)).invitationLink;
  } catch {
    invitationLink = null; // só administradores conseguem o link
  }
  const participants: ParticipanteGrupo[] = (Array.isArray(dados?.participants) ? dados.participants : []).map(participanteParaFormato);
  return {
    phone: groupJid,
    description: (dados?.desc ?? null) as string | null,
    owner: dados?.owner ? formatPhone(String(dados.owner)) : null,
    subject: String(dados?.subject ?? ""),
    creation: dados?.creation ? Number(dados.creation) * 1000 : null,
    invitationLink,
    /** Só administradores enviam mensagens */
    adminOnlyMessage: Boolean(dados?.announce),
    /** Só administradores editam os dados do grupo */
    adminOnlySettings: Boolean(dados?.restrict),
    /** Entrada pelo link precisa de aprovação */
    requireAdminApproval: Boolean(dados?.joinApprovalMode),
    participants,
  };
}

export async function createGroup(config: InstanciaConfig, groupName: string, phones: string[], _autoInvite = true) {
  const dados = await evolutionRequest<any>("POST", `/group/create/${inst(config)}`, {
    config,
    body: { subject: groupName, participants: phones.map(formatPhone) },
  });
  const jid = String(dados?.id ?? "");
  let invitationLink: string | null = null;
  if (jid) {
    try {
      invitationLink = (await getGroupInviteLink(config, jid)).invitationLink;
    } catch {
      invitationLink = null;
    }
  }
  const adicionados = new Set(
    (Array.isArray(dados?.participants) ? dados.participants : []).map((p: any) => formatPhone(String(p?.phoneNumber ?? p?.id ?? ""))),
  );
  const phonesNotAdded = adicionados.size ? phones.map(formatPhone).filter((p) => !adicionados.has(p)) : [];
  return { phone: jid, invitationLink, phonesNotAdded };
}

export async function sendTextToGroup(config: InstanciaConfig, groupId: string, message: string) {
  return sendText(config, jidGrupo(groupId), message);
}

async function atualizarParticipantes(
  config: InstanciaConfig,
  groupId: string,
  action: "add" | "remove" | "promote" | "demote",
  phones: string[],
) {
  await evolutionRequest("POST", `/group/updateParticipant/${inst(config)}`, {
    config,
    body: { groupJid: jidGrupo(groupId), action, participants: phones.map(formatPhone) },
  });
  return { value: true };
}

export const addParticipants = (c: InstanciaConfig, g: string, phones: string[], _autoInvite = true) =>
  atualizarParticipantes(c, g, "add", phones);
export const removeParticipants = (c: InstanciaConfig, g: string, phones: string[]) => atualizarParticipantes(c, g, "remove", phones);
export const promoteToAdmin = (c: InstanciaConfig, g: string, phones: string[]) => atualizarParticipantes(c, g, "promote", phones);
export const removeAdmin = (c: InstanciaConfig, g: string, phones: string[]) => atualizarParticipantes(c, g, "demote", phones);

export async function updateGroupName(config: InstanciaConfig, groupId: string, groupName: string) {
  await evolutionRequest("POST", `/group/updateGroupSubject/${inst(config)}`, {
    config,
    body: { groupJid: jidGrupo(groupId), subject: groupName },
  });
  return { value: true };
}

export async function updateGroupDescription(config: InstanciaConfig, groupId: string, description: string) {
  await evolutionRequest("POST", `/group/updateGroupDescription/${inst(config)}`, {
    config,
    body: { groupJid: jidGrupo(groupId), description },
  });
  return { value: true };
}

export async function getGroupInviteLink(config: InstanciaConfig, groupId: string): Promise<{ invitationLink: string | null }> {
  const dados = await evolutionRequest<any>("GET", `/group/inviteCode/${inst(config)}`, {
    config,
    query: { groupJid: jidGrupo(groupId) },
  });
  return { invitationLink: dados?.inviteUrl ?? (dados?.inviteCode ? `https://chat.whatsapp.com/${dados.inviteCode}` : null) };
}

export async function leaveGroup(config: InstanciaConfig, groupId: string) {
  await evolutionRequest("DELETE", `/group/leaveGroup/${inst(config)}`, {
    config,
    query: { groupJid: jidGrupo(groupId) },
  });
  return { value: true };
}
