import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

/**
 * Proteção das rotas `/api/scheduled/*` (cancelamento automático de acordos, alertas,
 * DOERJ, PJe). Elas foram feitas para um agendador externo que, na plataforma original,
 * ficava atrás de um gateway restrito. Na VPS não há esse gateway: sem esta checagem,
 * qualquer pessoa na internet poderia disparar a rotina que cancela acordos ou gravar
 * publicações falsas.
 *
 * Regra: a chamada precisa trazer a chave de `SCHEDULED_JOBS_SECRET` (mínimo de 32
 * caracteres) em `Authorization: Bearer <chave>` ou no cabeçalho `X-Chave-Agendamento`.
 * Sem a variável configurada, todas as rotas ficam desligadas (falha fechada).
 */
export const TAMANHO_MINIMO_CHAVE = 32;

function resumo(valor: string): Buffer {
  return createHash("sha256").update(valor, "utf8").digest();
}

export function chaveConfigurada(env: NodeJS.ProcessEnv = process.env): string | null {
  const chave = env.SCHEDULED_JOBS_SECRET?.trim() ?? "";
  return chave.length >= TAMANHO_MINIMO_CHAVE ? chave : null;
}

export function chaveRecebida(req: Pick<Request, "headers">): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === "string") {
    const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (m) return m[1].trim();
  }
  const alternativa = req.headers["x-chave-agendamento"];
  return typeof alternativa === "string" && alternativa.trim() ? alternativa.trim() : null;
}

export function chaveConfere(recebida: string | null, esperada: string): boolean {
  if (!recebida) return false;
  // Compara resumos de tamanho fixo: tempo constante e sem vazar o tamanho da chave.
  return timingSafeEqual(resumo(recebida), resumo(esperada));
}

export function criarProtecaoRotasAgendadas(env: NodeJS.ProcessEnv = process.env) {
  return function exigirChaveRotasAgendadas(req: Request, res: Response, next: NextFunction) {
    const esperada = chaveConfigurada(env);
    if (!esperada) {
      res.status(503).json({ error: "Rotas automáticas desativadas neste servidor." });
      return;
    }
    if (!chaveConfere(chaveRecebida(req), esperada)) {
      console.warn(`[RotasAgendadas] Chamada recusada: ${req.method} ${req.originalUrl.split("?")[0]} de ${req.ip}`);
      res.status(401).json({ error: "Não autorizado." });
      return;
    }
    next();
  };
}
