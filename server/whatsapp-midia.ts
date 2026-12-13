/**
 * Mídias do WhatsApp guardadas no disco da VPS.
 *
 * A Evolution entrega fotos, áudios e documentos recebidos em base64 no webhook
 * (não há URL pública como na Z-API). Guardamos o arquivo em disco e o sistema
 * serve por uma rota que exige login: /api/whatsapp/midia/<arquivo>.
 *
 * Pasta: WHATSAPP_MIDIA_DIR ou /var/lib/luminus/whatsapp-midia (fora da pasta do
 * sistema, para não se perder em deploys). Se não der para criar, usa
 * ./storage/whatsapp-midia.
 */

import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { Request, Response } from "express";

export const PREFIXO_URL_MIDIA = "/api/whatsapp/midia/";
const TAMANHO_MAXIMO = 64 * 1024 * 1024;

const EXTENSOES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/webm": "webm",
  "video/mp4": "mp4",
  "video/3gpp": "3gp",
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/zip": "zip",
};

const MIMES: Record<string, string> = Object.fromEntries(Object.entries(EXTENSOES).map(([m, e]) => [e, m]));
MIMES.jpeg = "image/jpeg";
MIMES.opus = "audio/ogg";

let pastaResolvida: string | null = null;

export async function pastaMidia(): Promise<string> {
  if (pastaResolvida) return pastaResolvida;
  const candidatas = [
    process.env.WHATSAPP_MIDIA_DIR?.trim(),
    "/var/lib/luminus/whatsapp-midia",
    path.resolve(process.cwd(), "storage/whatsapp-midia"),
  ].filter(Boolean) as string[];
  for (const pasta of candidatas) {
    try {
      await fs.mkdir(pasta, { recursive: true, mode: 0o750 });
      await fs.access(pasta, (await import("node:fs")).constants.W_OK);
      pastaResolvida = pasta;
      return pasta;
    } catch {
      // tenta a próxima
    }
  }
  throw new Error("Não foi possível criar a pasta de mídias do WhatsApp");
}

/** Só aceita nomes gerados por nós (sem barras nem "..") */
export function nomeArquivoSeguro(arquivo: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/.test(arquivo) && !arquivo.includes("..");
}

export function extensaoPara(mimetype?: string | null, nomeOriginal?: string | null): string {
  const mime = (mimetype ?? "").split(";")[0].trim().toLowerCase();
  if (EXTENSOES[mime]) return EXTENSOES[mime];
  const ext = (nomeOriginal ?? "").split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
  if (ext && ext.length <= 5 && ext !== (nomeOriginal ?? "").toLowerCase()) return ext;
  if (mime.startsWith("image/")) return "jpg";
  if (mime.startsWith("audio/")) return "ogg";
  if (mime.startsWith("video/")) return "mp4";
  return "bin";
}

export function mimetypePorArquivo(arquivo: string): string {
  const ext = arquivo.split(".").pop()?.toLowerCase() ?? "";
  return MIMES[ext] ?? "application/octet-stream";
}

export async function salvarMidia(
  conteudo: Buffer,
  mimetype?: string | null,
  nomeOriginal?: string | null,
): Promise<{ url: string; arquivo: string }> {
  if (conteudo.length > TAMANHO_MAXIMO) throw new Error("Arquivo maior que 64 MB");
  const pasta = await pastaMidia();
  const arquivo = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}.${extensaoPara(mimetype, nomeOriginal)}`;
  await fs.writeFile(path.join(pasta, arquivo), conteudo, { mode: 0o640 });
  return { url: PREFIXO_URL_MIDIA + arquivo, arquivo };
}

export async function salvarMidiaBase64(base64: string, mimetype?: string | null, nomeOriginal?: string | null) {
  const limpo = base64.replace(/^data:[^,]*,/, "");
  return salvarMidia(Buffer.from(limpo, "base64"), mimetype, nomeOriginal);
}

/** Devolve o nome do arquivo se a URL apontar para uma mídia guardada por nós. */
export function arquivoLocalDaUrl(url: string): string | null {
  let caminho = url;
  if (/^https?:\/\//i.test(url)) {
    try {
      caminho = new URL(url).pathname;
    } catch {
      return null;
    }
  }
  if (!caminho.startsWith(PREFIXO_URL_MIDIA)) return null;
  const arquivo = decodeURIComponent(caminho.slice(PREFIXO_URL_MIDIA.length));
  return nomeArquivoSeguro(arquivo) ? arquivo : null;
}

export function urlMidiaValida(url: string): boolean {
  return arquivoLocalDaUrl(url) !== null || /^https:\/\//i.test(url);
}

/**
 * Prepara a mídia para a Evolution: arquivos guardados por nós vão em base64
 * (a Evolution não tem login no sistema); URLs públicas vão como estão.
 */
export async function resolverMidiaParaEnvio(
  url: string,
  fileName?: string | null,
): Promise<{ media: string; mimetype: string | null; fileName: string | null }> {
  if (url.startsWith("data:")) {
    const mime = url.slice(5, url.indexOf(";")) || null;
    return { media: url.replace(/^data:[^,]*,/, ""), mimetype: mime, fileName: fileName ?? null };
  }
  const arquivo = arquivoLocalDaUrl(url);
  if (!arquivo) return { media: url, mimetype: null, fileName: fileName ?? null };
  const pasta = await pastaMidia();
  const conteudo = await fs.readFile(path.join(pasta, arquivo));
  return { media: conteudo.toString("base64"), mimetype: mimetypePorArquivo(arquivo), fileName: fileName ?? arquivo };
}

/** GET /api/whatsapp/midia/:arquivo — só para usuários logados do escritório. */
export async function midiaWhatsappHandler(req: Request, res: Response) {
  try {
    const { createContext } = await import("./_core/context");
    const ctx = await createContext({ req, res } as any);
    if (!ctx.user) return res.status(401).end();
    if (ctx.user.role === "sindico") return res.status(403).end();

    const arquivo = String(req.params.arquivo ?? "");
    if (!nomeArquivoSeguro(arquivo)) return res.status(404).end();
    const pasta = await pastaMidia();
    const caminho = path.join(pasta, arquivo);
    try {
      await fs.access(caminho);
    } catch {
      return res.status(404).end();
    }
    res.setHeader("Content-Type", mimetypePorArquivo(arquivo));
    res.setHeader("Cache-Control", "private, max-age=86400");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `inline; filename="${arquivo}"`);
    return res.sendFile(caminho);
  } catch (e) {
    console.error("[WhatsApp mídia] Erro:", e);
    if (!res.headersSent) res.status(500).end();
  }
}
