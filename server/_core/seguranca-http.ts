import fs from "node:fs";
import path from "node:path";
import type { Express, NextFunction, Request, Response } from "express";
import { isSecureRequest } from "./cookies";

/**
 * Cabeçalhos de segurança aplicados a todas as respostas.
 * - frame-ancestors/X-Frame-Options: impede que outro site exiba o sistema
 *   dentro de um iframe (clickjacking em telas financeiras);
 * - nosniff: o navegador não "adivinha" o tipo de arquivo;
 * - Referrer-Policy: endereços internos não vazam para sites externos;
 * - HSTS só quando a requisição chegou por HTTPS (atrás do nginx).
 */
export function cabecalhosSeguranca(req: Request, res: Response, next: NextFunction) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Content-Security-Policy", "frame-ancestors 'self'");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  if (isSecureRequest(req)) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000");
  }
  next();
}

export function aplicarSegurancaHttp(app: Express) {
  app.disable("x-powered-by");
  app.use(cabecalhosSeguranca);
}

const TIPOS: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

/** Arquivos de /assets têm hash no nome: podem ficar em cache por um ano. */
export const CACHE_ASSETS = "public, max-age=31536000, immutable";

/**
 * Entrega a versão .br ou .gz gerada no build quando o navegador aceita.
 * Sem arquivo comprimido (ou sem suporte), segue para o express.static.
 */
export function assetsComprimidos(distPath: string) {
  const pastaAssets = path.resolve(distPath, "assets");
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    const tipo = TIPOS[path.extname(req.path)];
    if (!tipo) return next();

    const arquivo = path.resolve(pastaAssets, "." + path.posix.normalize("/" + req.path));
    if (!arquivo.startsWith(pastaAssets + path.sep)) return next();

    const aceita = String(req.headers["accept-encoding"] ?? "");
    const opcoes: Array<[string, string]> = [["br", ".br"], ["gzip", ".gz"]];
    for (const [codificacao, extensao] of opcoes) {
      if (!new RegExp(`\\b${codificacao}\\b`).test(aceita)) continue;
      const comprimido = arquivo + extensao;
      if (!fs.existsSync(comprimido)) continue;
      res.setHeader("Content-Type", tipo);
      res.setHeader("Content-Encoding", codificacao);
      res.setHeader("Vary", "Accept-Encoding");
      res.setHeader("Cache-Control", CACHE_ASSETS);
      return res.sendFile(comprimido, { headers: { "Content-Type": tipo } });
    }
    return next();
  };
}
