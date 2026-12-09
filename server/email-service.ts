/**
 * Serviço de envio de e-mails via Microsoft Graph API (Microsoft 365)
 * Usa Client Credentials Flow (sem interação do usuário)
 * Permissão necessária no Azure AD: Mail.Send (Application permission)
 */

import { ConfidentialClientApplication } from "@azure/msal-node";
import { getDb } from "./db";
import { emailConfig, emailsEnviados } from "../drizzle/schema";
import { eq } from "drizzle-orm";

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
}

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
  });

  const emailId = typeof (insertResult as any).insertId === "bigint"
    ? Number((insertResult as any).insertId)
    : (insertResult as any).insertId as number;

  try {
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
      },
      saveToSentItems: true,
    };

    // Enviar via Graph API (uma nova tentativa se o Microsoft 365 limitar a taxa: 429/503 com Retry-After)
    const enviar = () => fetch(
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.emailRemetente)}/sendMail`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(emailPayload),
      }
    );
    let response = await enviar();
    if (response.status === 429 || response.status === 503) {
      const espera = Math.min(Math.max(Number(response.headers.get("retry-after")) || 30, 1), 120);
      await new Promise(r => setTimeout(r, espera * 1000));
      response = await enviar();
    }

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Graph API retornou ${response.status}: ${errorBody}`);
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
