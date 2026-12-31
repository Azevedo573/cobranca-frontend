import { httpBatchLink, httpLink, splitLink, type TRPCLink } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "../../../server/routers";
import { DOCUMENTO_CONDOMINIO_PROCEDURE } from "@shared/documentos-condominio";
import { criarFetchComProgresso, type CallbacksUpload } from "./uploadComProgresso";
import { observable } from "@trpc/server/observable";
import { mensagemDeErro } from "./mensagemDeErro";

/**
 * Troca mensagens técnicas (SQL, rede, JSON de validação) por orientações claras
 * antes que qualquer tela as mostre. Mensagens de negócio do servidor passam como estão.
 * O texto original fica em `mensagemOriginal`, para o console e o suporte.
 */
export const linkMensagensDeErro: TRPCLink<AppRouter> = () => ({ op, next }) =>
  observable(observer => {
    const assinatura = next(op).subscribe({
      next: valor => observer.next(valor),
      error: erro => {
        const amigavel = mensagemDeErro(erro);
        if (amigavel !== erro.message) {
          Object.defineProperty(erro, "mensagemOriginal", { value: erro.message, enumerable: false });
          erro.message = amigavel;
        }
        observer.error(erro);
      },
      complete: () => observer.complete(),
    });
    return assinatura;
  });

export function criarLinksTransporteTrpc(url = "/api/trpc") {
  const options = {
    url, transformer: superjson,
    fetch(input: RequestInfo | URL, init?: RequestInit) {
      return globalThis.fetch(input, { ...(init ?? {}), credentials: "include" });
    },
  };
  const uploadLink: TRPCLink<AppRouter> = runtime => ({ op, next }) => {
    // Contexto permanece no cliente: callbacks não entram no JSON/headers.
    const progresso = (op.context.documentoUpload ?? {}) as CallbacksUpload;
    const fetchUpload = criarFetchComProgresso(progresso);
    return httpLink<AppRouter>({ ...options,
      fetch: (input, init) => fetchUpload(input, { ...(init ?? {}), credentials: "include" }),
    })(runtime)({ op, next });
  };
  return [linkMensagensDeErro, splitLink<AppRouter>({
    condition: op => op.path === DOCUMENTO_CONDOMINIO_PROCEDURE,
    true: uploadLink,
    false: httpBatchLink<AppRouter>(options),
  })];
}
