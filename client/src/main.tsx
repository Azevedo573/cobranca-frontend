import { trpc } from "@/lib/trpc";
import { criarLinksTransporteTrpc } from "@/lib/trpcTransport";
import { UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import App from "./App";
import { getLoginUrl } from "./const";
import "./index.css";

// Repetir só falhas de rede/servidor. Recusas (sem permissão, não encontrado,
// integração não configurada, dados inválidos) não mudam ao repetir e só atrasam
// a mensagem na tela.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (tentativas, erro) => {
        const status = (erro as { data?: { httpStatus?: number } } | null)?.data?.httpStatus;
        if (status && status >= 400 && status < 500) return false;
        return tentativas < 3;
      },
    },
  },
});

// Após um deploy, uma aba aberta com a versão anterior pode pedir um arquivo
// de tela que não existe mais. Recarrega uma vez para pegar a versão nova;
// se falhar de novo em seguida, deixa a tela de erro aparecer (sem laço).
window.addEventListener("vite:preloadError", (evento) => {
  const CHAVE = "recarga-versao-nova";
  const ultima = Number(sessionStorage.getItem(CHAVE) ?? 0);
  if (Date.now() - ultima < 30_000) return;
  sessionStorage.setItem(CHAVE, String(Date.now()));
  evento.preventDefault();
  window.location.reload();
});

const redirectToLoginIfUnauthorized = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  if (typeof window === "undefined") return;

  const isUnauthorized = error.message === UNAUTHED_ERR_MSG;

  if (!isUnauthorized) return;

  // Evita recarregar em loop quando já estamos na tela de login.
  if (window.location.pathname === getLoginUrl()) return;

  window.location.href = getLoginUrl();
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Query Error]", error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Mutation Error]", error);
  }
});

const trpcClient = trpc.createClient({
  links: criarLinksTransporteTrpc(),
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);
