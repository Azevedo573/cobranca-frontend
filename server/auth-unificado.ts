import { and, eq } from "drizzle-orm";
import { users } from "../drizzle/schema";
import { getDb } from "./db";

/**
 * Login único: uma só tela para admin, síndico e colaboradores.
 *
 * O perfil é descoberto pelo usuário encontrado no banco e a autenticação é
 * delegada à rotina já existente daquele perfil, para que o token gerado e
 * todas as validações (usuário ativo, condomínio ativo, vínculo) continuem
 * exatamente as mesmas dos logins separados.
 */

export type TipoLogin = "admin" | "condominio" | "colaborador";

export const MENSAGEM_LOGIN_INVALIDO = "Usuário ou senha inválidos";

/** Regra pura de escolha do tipo de login, compartilhada com os testes. */
export function escolherTipoLogin(user: {
  role: string;
  condominioId: number | null;
  isPrimaryAdmin?: number | null;
}): TipoLogin {
  if (user.role === "admin") return "admin";
  // Login do próprio condomínio (conta "admin principal", uma por condomínio):
  // sessão presa àquele condomínio, validando condomínio ativo e vínculo.
  if (user.role === "sindico" && user.isPrimaryAdmin === 1 && user.condominioId != null) return "condominio";
  // Síndico profissional e demais perfis: sessão individual que enxerga
  // todos os condomínios vinculados ao usuário (tabela userCondominios).
  return "colaborador";
}

/** Candidatos de e-mail para o identificador digitado (e-mail ou usuário legado). */
export function emailsCandidatos(identificador: string): string[] {
  const id = identificador.trim().toLowerCase();
  if (!id) return [];
  if (id.includes("@")) return [id];
  return [id, `${id}@condominio.local`];
}

export interface LoginUnificadoResult {
  success: boolean;
  token?: string;
  tipo?: TipoLogin;
  condominioId?: number | null;
  condominioNome?: string;
  /** Mensagem exibida ao usuário (sempre genérica em caso de falha). */
  message?: string;
  /** Motivo real da falha, apenas para auditoria. */
  motivo?: string;
}

export async function authenticateUnificado(
  identificador: string,
  password: string,
): Promise<LoginUnificadoResult> {
  try {
    const db = await getDb();
    if (!db) return { success: false, message: "Banco de dados indisponível", motivo: "Banco de dados indisponível" };

    let encontrado:
      | { email: string | null; role: string; condominioId: number | null; isPrimaryAdmin: number }
      | undefined;
    for (const email of emailsCandidatos(identificador)) {
      const [row] = await db
        .select({
          email: users.email,
          role: users.role,
          condominioId: users.condominioId,
          isPrimaryAdmin: users.isPrimaryAdmin,
        })
        .from(users)
        .where(and(eq(users.email, email), eq(users.isDeleted, 0)))
        .limit(1);
      if (row) {
        encontrado = row;
        break;
      }
    }

    if (!encontrado || !encontrado.email) {
      return { success: false, message: MENSAGEM_LOGIN_INVALIDO, motivo: "Usuário não encontrado" };
    }

    const tipo = escolherTipoLogin(encontrado);
    const email = encontrado.email;

    if (tipo === "admin") {
      const { authenticateAdmin } = await import("./auth-admin");
      const r = await authenticateAdmin(email, password);
      if (!r.success || !("token" in r) || !r.token) {
        return { success: false, tipo, message: MENSAGEM_LOGIN_INVALIDO, motivo: r.message };
      }
      return { success: true, tipo, token: r.token };
    }

    if (tipo === "condominio") {
      const { authenticateCondominio } = await import("./auth-custom");
      const r = await authenticateCondominio(email, password);
      if (!r.success || !r.token) {
        return { success: false, tipo, message: MENSAGEM_LOGIN_INVALIDO, motivo: r.error };
      }
      return {
        success: true,
        tipo,
        token: r.token,
        condominioId: r.user?.condominioId,
        condominioNome: r.user?.condominioName,
      };
    }

    const { authenticateColaborador } = await import("./auth-colaborador");
    const r = await authenticateColaborador(email, password);
    if (!r.success || !r.token) {
      return { success: false, tipo, message: MENSAGEM_LOGIN_INVALIDO, motivo: r.message };
    }
    return { success: true, tipo, token: r.token, condominioId: r.user?.condominioId ?? null };
  } catch (error) {
    console.error("[Login Unificado] Error:", error);
    return { success: false, message: "Erro ao processar login", motivo: "Erro interno" };
  }
}
