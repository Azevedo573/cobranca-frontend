/**
 * Serviço de envio de e-mails via Microsoft Graph API (Microsoft 365)
 * Usa Client Credentials Flow (sem interação do usuário)
 * Permissão necessária no Azure AD: Mail.Send (Application permission)
 */

import { ConfidentialClientApplication } from "@azure/msal-node";
import { getDb } from "./db";
import { emailConfig, emailsEnviados } from "../drizzle/schema";
import { eq } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";

// ─── Tipos ────────────────────────────────────────────────────────────────────

export interface AnexoEmail {
  nome: string;        // nome do arquivo, ex: "boleto-jan-2025.pdf"
  conteudoBase64: string; // conteúdo do arquivo em base64
  mimeType: string;    // ex: "application/pdf"
}

export interface EnviarEmailParams {
  destinatario: string;
  nomeDestinatario?: string;
  assunto: string;
  corpoHtml: string;
  devedorId: number;
  condominioId?: number;
  enviadoPorId?: number;
  modeloId?: number;
  anexos?: AnexoEmail[]; // lista de anexos (opcional)
  /** Destinatários adicionais (ex.: segundo e-mail do devedor). */
  destinatariosExtras?: string[];
  /** De onde veio o envio (aparece na gestão e no comprovante). */
  origem?: "manual" | "regua" | "teste" | "reenvio";
  reguaId?: number;
  posicaoId?: number;
}

/**
 * Hash do conteúdo enviado, gravado junto ao registro: permite provar depois que o texto guardado
 * é o mesmo que saiu (qualquer alteração no banco muda o hash).
 */
export function hashConteudoEmail(dados: { remetente: string; destinatarios: string[]; assunto: string; corpoHtml: string; envioId: string }): string {
  const canonico = JSON.stringify([dados.remetente.toLowerCase(), dados.destinatarios.map(d => d.toLowerCase()), dados.assunto, dados.corpoHtml, dados.envioId]);
  return createHash("sha256").update(canonico, "utf8").digest("hex");
}

// Criar a mensagem antes de enviar (rascunho → envio) devolve o Message-ID, mas exige a permissão
// Mail.ReadWrite no Azure. Sem ela, usa sendMail direto (só Mail.Send) e o comprovante fica sem Message-ID.
let rascunhoDisponivel = true;

export interface ResultadoEnvio {
  sucesso: boolean;
  erro?: string;
  emailEnviadoId?: number;
}

// ─── Buscar configuração ativa ────────────────────────────────────────────────

export async function getEmailConfig() {
  const db = await getDb();
  if (!db) return null;
  const [config] = await db
    .select()
    .from(emailConfig)
    .where(eq(emailConfig.ativo, 1))
    .limit(1);
  return config ?? null;
}

// ─── Obter token de acesso via MSAL ──────────────────────────────────────────

// Cache do token por credencial: a régua envia muitos e-mails seguidos e o token vale ~1h.
const tokenCache = new Map<string, { token: string; expiraEm: number }>();

async function getAccessToken(tenantId: string, clientId: string, clientSecret: string): Promise<string> {
  const chave = `${tenantId}|${clientId}|${clientSecret.slice(-6)}`;
  const emCache = tokenCache.get(chave);
  if (emCache && emCache.expiraEm - 120_000 > Date.now()) return emCache.token;
  const msalApp = new ConfidentialClientApplication({
    auth: {
      clientId,
      clientSecret,
      authority: `https://login.microsoftonline.com/${tenantId}`,
    },
  });

  const result = await msalApp.acquireTokenByClientCredential({
    scopes: ["https://graph.microsoft.com/.default"],
  });

  if (!result?.accessToken) {
    throw new Error("Não foi possível obter o token de acesso do Microsoft 365. Verifique as credenciais.");
  }

  tokenCache.set(chave, { token: result.accessToken, expiraEm: result.expiresOn?.getTime() ?? Date.now() + 50 * 60_000 });
  return result.accessToken;
}

// ─── Buscar arquivo de URL pública e converter para base64 ───────────────────

export async function urlParaBase64(url: string): Promise<{ base64: string; mimeType: string; nome: string }> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Não foi possível baixar o arquivo: ${response.status} ${response.statusText}`);
  }

  const contentType = response.headers.get("content-type") ?? "application/octet-stream";
  const mimeType = contentType.split(";")[0].trim();

  const buffer = await response.arrayBuffer();
  const base64 = Buffer.from(buffer).toString("base64");

  // Extrair nome do arquivo da URL
  const urlPath = new URL(url).pathname;
  const nomeArquivo = urlPath.split("/").pop() ?? "documento.pdf";

  return { base64, mimeType, nome: nomeArquivo };
}

// ─── Enviar e-mail via Microsoft Graph ───────────────────────────────────────

export async function enviarEmailMicrosoft365(params: EnviarEmailParams): Promise<ResultadoEnvio> {
  const db = await getDb();
  if (!db) return { sucesso: false, erro: "Banco de dados indisponível" };

  // Registrar tentativa no banco
  const [insertResult] = await db.insert(emailsEnviados).values({
    devedorId: params.devedorId,
    condominioId: params.condominioId,
    enviadoPorId: params.enviadoPorId,
    destinatario: params.destinatario,
    assunto: params.assunto,
    corpo: params.corpoHtml,
    modeloId: params.modeloId,
    status: "pendente",
    origem: params.origem ?? "manual",
    reguaId: params.reguaId,
    posicaoId: params.posicaoId,
    destinatariosExtras: params.destinatariosExtras?.length ? JSON.stringify(params.destinatariosExtras) : null,
  });

  const emailId = typeof (insertResult as any).insertId === "bigint"
    ? Number((insertResult as any).insertId)
    : (insertResult as any).insertId as number;

  try {
    const envioId = randomUUID();
    // Buscar configuração
    const config = await getEmailConfig();
    if (!config) {
      throw new Error("Configuração de e-mail não encontrada. Configure o Microsoft 365 em Configurações → E-mail.");
    }

    // Obter token
    const accessToken = await getAccessToken(config.tenantId, config.clientId, config.clientSecret);

    // Montar anexos no formato Graph API
    const attachments: object[] = [];
    if (params.anexos && params.anexos.length > 0) {
      for (const anexo of params.anexos) {
        attachments.push({
          "@odata.type": "#microsoft.graph.fileAttachment",
          name: anexo.nome,
          contentType: anexo.mimeType,
          contentBytes: anexo.conteudoBase64,
        });
      }
    }

    // Montar payload do Graph API
    const emailPayload: Record<string, unknown> = {
      message: {
        subject: params.assunto,
        body: {
          contentType: "HTML",
          content: params.corpoHtml,
        },
        toRecipients: [
          {
            emailAddress: {
              address: params.destinatario,
              name: params.nomeDestinatario ?? params.destinatario,
            },
          },
          ...(params.destinatariosExtras ?? [])
            .filter(e => e && e.toLowerCase() !== params.destinatario.toLowerCase())
            .map(address => ({ emailAddress: { address, name: params.nomeDestinatario ?? address } })),
        ],
        from: {
          emailAddress: {
            address: config.emailRemetente,
            name: config.nomeRemetente,
          },
        },
        ...(attachments.length > 0 ? { attachments } : {}),
        // Identificador próprio no cabeçalho: localizável no rastreamento de mensagens do Exchange
        internetMessageHeaders: [{ name: "X-Luminus-Envio-Id", value: envioId }],
      },
      saveToSentItems: true,
    };
    const destinatariosFinais = [params.destinatario, ...(params.destinatariosExtras ?? [])
      .filter(e => e && e.toLowerCase() !== params.destinatario.toLowerCase())];
    await db.update(emailsEnviados).set({
      remetente: config.emailRemetente, envioId,
      conteudoHash: hashConteudoEmail({ remetente: config.emailRemetente, destinatarios: destinatariosFinais, assunto: params.assunto, corpoHtml: params.corpoHtml, envioId }),
    }).where(eq(emailsEnviados.id, emailId));

    const base = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.emailRemetente)}`;
    const graph = (caminho: string, corpo: unknown) => fetch(`${base}${caminho}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    // Uma nova tentativa se o Microsoft 365 limitar a taxa (429/503 com Retry-After)
    const comRetry = async (fn: () => Promise<Response>) => {
      let resp = await fn();
      if (resp.status === 429 || resp.status === 503) {
        const espera = Math.min(Math.max(Number(resp.headers.get("retry-after")) || 30, 1), 120);
        await new Promise(r => setTimeout(r, espera * 1000));
        resp = await fn();
      }
      return resp;
    };

    let graphMessageId: string | null = null;
    let internetMessageId: string | null = null;
    let enviado = false;
    if (rascunhoDisponivel) {
      const criado = await comRetry(() => graph("/messages", (emailPayload as any).message));
      if (criado.ok) {
        const msg = await criado.json() as { id?: string; internetMessageId?: string };
        graphMessageId = msg.id ?? null;
        internetMessageId = msg.internetMessageId ?? null;
        await db.update(emailsEnviados).set({ graphMessageId, internetMessageId }).where(eq(emailsEnviados.id, emailId));
        if (!graphMessageId) throw new Error("Microsoft 365 não devolveu o id da mensagem criada.");
        const resp = await comRetry(() => fetch(`${base}/messages/${encodeURIComponent(graphMessageId!)}/send`, {
          method: "POST", headers: { Authorization: `Bearer ${accessToken}` },
        }));
        if (!resp.ok) throw new Error(`Graph API retornou ${resp.status}: ${await resp.text()}`);
        enviado = true;
      } else if (criado.status === 401 || criado.status === 403) {
        rascunhoDisponivel = false; // sem Mail.ReadWrite: segue com sendMail
        console.warn("[Email] Sem permissão para criar mensagens (Mail.ReadWrite); usando sendMail sem Message-ID.");
      } else {
        throw new Error(`Graph API retornou ${criado.status}: ${await criado.text()}`);
      }
    }
    if (!enviado) {
      const response = await comRetry(() => graph("/sendMail", emailPayload));
      if (!response.ok) {
        const errorBody = await response.text();
        throw new Error(`Graph API retornou ${response.status}: ${errorBody}`);
      }
    }

    // Atualizar status para enviado
    if (db) await db
      .update(emailsEnviados)
      .set({ status: "enviado", enviadoEm: new Date() })
      .where(eq(emailsEnviados.id, emailId));

    return { sucesso: true, emailEnviadoId: emailId };
  } catch (err: any) {
    const mensagemErro = err?.message ?? "Erro desconhecido";

    // Atualizar status para erro
    if (db) await db
      .update(emailsEnviados)
      .set({ status: "erro", erro: mensagemErro })
      .where(eq(emailsEnviados.id, emailId));

    return { sucesso: false, erro: mensagemErro, emailEnviadoId: emailId };
  }
}

// ─── E-mail de sistema (avisos de chamados, convites) ────────────────────────

/**
 * Envia um aviso do sistema pelo Microsoft 365 sem registrar em emailsEnviados
 * (aquele histórico é dos e-mails de cobrança, ligados a devedor). Quem chama
 * guarda o próprio registro do envio (ex.: nota interna no chamado).
 */
export async function enviarEmailSistema(params: {
  para: string[];
  assunto: string;
  corpoHtml: string;
  responderPara?: string;
}): Promise<{ sucesso: boolean; erro?: string }> {
  const para = Array.from(new Set(params.para.map(e => e.trim().toLowerCase()).filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))));
  if (!para.length) return { sucesso: false, erro: "Sem destinatário válido" };
  try {
    const config = await getEmailConfig();
    if (!config) return { sucesso: false, erro: "Configuração de e-mail não encontrada" };
    const accessToken = await getAccessToken(config.tenantId, config.clientId, config.clientSecret);
    const payload = {
      message: {
        subject: params.assunto,
        body: { contentType: "HTML", content: params.corpoHtml },
        toRecipients: para.map(address => ({ emailAddress: { address } })),
        from: { emailAddress: { address: config.emailRemetente, name: config.nomeRemetente } },
        ...(params.responderPara ? { replyTo: [{ emailAddress: { address: params.responderPara } }] } : {}),
      },
      saveToSentItems: true,
    };
    const url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.emailRemetente)}/sendMail`;
    const enviar = () => fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    let resp = await enviar();
    if (resp.status === 429 || resp.status === 503) {
      const espera = Math.min(Math.max(Number(resp.headers.get("retry-after")) || 30, 1), 120);
      await new Promise(r => setTimeout(r, espera * 1000));
      resp = await enviar();
    }
    if (!resp.ok) return { sucesso: false, erro: `Graph API retornou ${resp.status}: ${(await resp.text()).slice(0, 300)}` };
    return { sucesso: true };
  } catch (err: any) {
    return { sucesso: false, erro: err?.message ?? "Erro desconhecido" };
  }
}

/** Caixa que recebe os avisos de novos chamados (CHAMADOS_EMAIL_TRIAGEM ou o remetente configurado). */
export async function emailTriagemChamados(): Promise<string | null> {
  const env = process.env.CHAMADOS_EMAIL_TRIAGEM?.trim();
  if (env) return env;
  const config = await getEmailConfig();
  return config?.emailRemetente ?? null;
}

// ─── Testar conexão ───────────────────────────────────────────────────────────

export async function testarConexaoEmail(): Promise<{ sucesso: boolean; erro?: string }> {
  try {
    const config = await getEmailConfig();
    if (!config) {
      return { sucesso: false, erro: "Nenhuma configuração de e-mail encontrada." };
    }
    await getAccessToken(config.tenantId, config.clientId, config.clientSecret);
    return { sucesso: true };
  } catch (err: any) {
    return { sucesso: false, erro: err?.message ?? "Erro ao conectar" };
  }
}
