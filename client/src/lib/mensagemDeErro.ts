/**
 * Mensagens de erro para quem usa o sistema.
 *
 * O servidor responde quase sempre com mensagens de negócio em português
 * ("O desconto passa de juros, multa e correção…"), que devem chegar como estão.
 * O que não pode chegar à tela é o texto técnico: SQL, erro de rede, JSON de
 * validação ou códigos em inglês. Este módulo troca só esses casos por uma
 * orientação clara, e o link do tRPC aplica a troca em todas as chamadas, de
 * modo que os `toast.error(e.message)` espalhados pelas telas já recebem o texto certo.
 */
import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";

export const MENSAGEM_ERRO_GENERICA =
  "Não foi possível concluir a operação. Tente de novo; se o erro continuar, avise o suporte.";
export const MENSAGEM_SEM_ACESSO = "Você não tem acesso a esta ação.";
export const MENSAGEM_SEM_CONEXAO = "Sem conexão com o servidor. Confira a internet e tente de novo.";
export const MENSAGEM_SERVIDOR_INDISPONIVEL = "O servidor não respondeu. Tente de novo em instantes.";
export const MENSAGEM_DADOS_INVALIDOS = "Alguns dados não estão no formato esperado. Confira os campos e tente de novo.";

export interface DadosErro {
  message: string;
  code?: string;
  httpStatus?: number;
  /** Presente quando a validação de entrada (zod) recusou o pedido. */
  zodError?: unknown;
  /** Erro sem resposta do servidor (rede caiu, CORS, aba offline). */
  semResposta?: boolean;
}

const TECNICO = new RegExp(
  [
    "Failed query", "\\bER_[A-Z_]+", "\\bE(CONNREFUSED|CONNRESET|TIMEDOUT|NOTFOUND|AI_AGAIN|PIPE)\\b",
    "getaddrinfo", "socket hang up", "Cannot read propert", "is not a function", "is not defined",
    "Unexpected token", "Unexpected end of JSON", "JSON\\.parse", "\\b(Type|Reference|Syntax|Range)Error\\b",
    "fetch failed", "Request failed with status", "status code \\d{3}", "No procedure found",
    "\\bselect\\s.+\\sfrom\\s", "\\binsert into\\b", "\\bupdate\\s+`", "\\bundefined\\b", "\\bnull\\b",
    "\\[object Object\\]", "stack", "at \\S+ \\(.+:\\d+:\\d+\\)",
  ].join("|"),
  "i",
);

const REDE = /^(Failed to fetch|NetworkError when attempting to fetch resource\.?|Load failed|Network request failed|fetch failed)$/i;
/** Mensagens padrão do zod (em inglês) — as personalizadas, em português, passam. */
const ZOD_PADRAO = /^(Expected |Required$|Invalid |String must|Number must|Too (small|big)|Array must|Unrecognized key|Date must)/i;
/** Códigos combinados entre servidor e tela (ex.: TOKEN_EXPIRED na redefinição de senha). */
const CODIGO_COMBINADO = /^[A-Z][A-Z0-9_]{2,}$/;

function primeiraMensagemZod(message: string): string | null {
  try {
    const lista = JSON.parse(message);
    if (Array.isArray(lista) && typeof lista[0]?.message === "string") return lista[0].message;
  } catch { /* não é a lista do zod */ }
  return null;
}

export function traduzirErro(erro: DadosErro): string {
  const message = String(erro.message ?? "").trim();
  if (message === UNAUTHED_ERR_MSG) return message; // o app redireciona ao login com base neste texto
  if (message === NOT_ADMIN_ERR_MSG) return `${MENSAGEM_SEM_ACESSO} Ela é restrita ao administrador.`;
  if (erro.semResposta || REDE.test(message)) return MENSAGEM_SEM_CONEXAO;
  if (CODIGO_COMBINADO.test(message)) return message;

  if (erro.zodError || message.startsWith("[")) {
    const primeira = primeiraMensagemZod(message);
    if (primeira && !ZOD_PADRAO.test(primeira) && !TECNICO.test(primeira)) return primeira;
    if (erro.zodError || primeira) return MENSAGEM_DADOS_INVALIDOS;
  }

  if (erro.httpStatus === 413 || erro.code === "PAYLOAD_TOO_LARGE") return "O arquivo ou os dados enviados são grandes demais.";
  if (erro.httpStatus === 502 || erro.httpStatus === 503 || erro.httpStatus === 504 || erro.code === "TIMEOUT") {
    return TECNICO.test(message) || !message ? MENSAGEM_SERVIDOR_INDISPONIVEL : message;
  }
  if (!message || TECNICO.test(message)) {
    if (erro.code === "FORBIDDEN" || erro.httpStatus === 403) return MENSAGEM_SEM_ACESSO;
    if (erro.code === "TOO_MANY_REQUESTS") return "Muitas tentativas em pouco tempo. Aguarde um pouco e tente de novo.";
    return MENSAGEM_ERRO_GENERICA;
  }
  return message;
}

/** Extrai os dados de um erro qualquer (TRPCClientError, Error ou texto). */
export function dadosDoErro(err: unknown): DadosErro {
  if (typeof err === "string") return { message: err };
  const e = (err ?? {}) as { message?: unknown; data?: { code?: string; httpStatus?: number; zodError?: unknown } | null; cause?: unknown; shape?: unknown };
  const data = e.data ?? undefined;
  return {
    message: typeof e.message === "string" ? e.message : "",
    code: data?.code,
    httpStatus: data?.httpStatus,
    zodError: data?.zodError ?? undefined,
    // TRPCClientError sem `shape` não recebeu resposta JSON do servidor.
    semResposta: err instanceof Error && "shape" in e && !e.shape && !data && REDE.test(String(e.message)),
  };
}

/** Texto pronto para toast/tela a partir de qualquer erro. */
export function mensagemDeErro(err: unknown, padrao = MENSAGEM_ERRO_GENERICA): string {
  const texto = traduzirErro(dadosDoErro(err));
  return texto || padrao;
}

/** O erro veio de uma ação que o perfil do usuário não permite? */
export function ehSemPermissao(err: unknown): boolean {
  const d = dadosDoErro(err);
  return d.code === "FORBIDDEN" || d.httpStatus === 403;
}
