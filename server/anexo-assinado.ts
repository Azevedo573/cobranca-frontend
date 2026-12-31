import { createHmac, timingSafeEqual } from "node:crypto";
import { ENV } from "./_core/env";

// Anexo de e-mail por URL: o servidor só baixa endereços que ele mesmo gerou
// (PDF de modelo salvo no storage) e entregou a este usuário. Sem a assinatura,
// qualquer usuário logado poderia fazer o servidor buscar um endereço interno.
const VALIDADE_MS = 24 * 60 * 60 * 1000;
const LIMITE_BYTES = 20 * 1024 * 1024;
const TEMPO_LIMITE_MS = 30_000;

function assinatura(segredo: string, userId: number, url: string, expira: number): Buffer {
  return createHmac("sha256", segredo).update(`anexo-email\n${userId}\n${expira}\n${url}`).digest();
}

/** Sem JWT_SECRET não há assinatura: o PDF continua sendo gerado, mas não vira anexo. */
export function assinarAnexo(userId: number, url: string, agora = Date.now()): string | null {
  if (!ENV.cookieSecret) return null;
  const expira = agora + VALIDADE_MS;
  return `${expira}.${assinatura(ENV.cookieSecret, userId, url, expira).toString("base64url")}`;
}

export function anexoAssinadoValido(userId: number, url: string, token: string | undefined, agora = Date.now()): boolean {
  if (!token || !ENV.cookieSecret) return false;
  const [expiraTxt, sig, ...resto] = token.split(".");
  if (resto.length || !expiraTxt || !sig || !/^\d{1,15}$/.test(expiraTxt)) return false;
  const expira = Number(expiraTxt);
  if (expira < agora || expira > agora + VALIDADE_MS) return false;
  let recebida: Buffer;
  try { recebida = Buffer.from(sig, "base64url"); } catch { return false; }
  const esperada = assinatura(ENV.cookieSecret, userId, url, expira);
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}

/** Baixa um anexo já validado, com tempo e tamanho limitados. */
export async function baixarAnexo(url: string, fetchImpl: typeof fetch = fetch): Promise<{ base64: string; mimeType: string; nome: string }> {
  const destino = new URL(url);
  if (destino.protocol !== "https:" && destino.protocol !== "http:") throw new Error("Endereço de anexo inválido.");
  const response = await fetchImpl(destino, { signal: AbortSignal.timeout(TEMPO_LIMITE_MS) });
  if (!response.ok) throw new Error(`Não foi possível baixar o anexo (HTTP ${response.status}). Gere o documento de novo.`);
  const declarado = Number(response.headers.get("content-length") ?? "0");
  if (declarado > LIMITE_BYTES) throw new Error("Anexo maior que 20 MB.");
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > LIMITE_BYTES) throw new Error("Anexo maior que 20 MB.");
  const mimeType = (response.headers.get("content-type") ?? "application/octet-stream").split(";")[0].trim();
  const nome = destino.pathname.split("/").pop() || "documento.pdf";
  return { base64: buffer.toString("base64"), mimeType, nome };
}
