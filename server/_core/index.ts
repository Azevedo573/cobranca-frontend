import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { cancelamentoAutoHandler } from "../job-cancelamento-auto";
import { alertasInadimplenciaHandler } from "../job-alertas-inadimplencia";
import { alertasPrazosHandler } from "../job-alertas-prazos";
import { doerjHandler, doerjTermosHandler } from "../job-doerj";
import { registrarJobPJe } from "../job-pje";
import { registrarParserDocumentosCondominio } from "../condominio-documentos-http";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  const { aplicarSegurancaHttp } = await import("./seguranca-http");
  aplicarSegurancaHttp(app);
  // Rotas de agendamento exigem chave antes de qualquer parser ou handler.
  const { criarProtecaoRotasAgendadas } = await import("../rotas-agendadas-auth");
  app.use("/api/scheduled", criarProtecaoRotasAgendadas());
  // Webhook BTG v2 usa os bytes originais para hash/deduplicação e autentica
  // pelo segredo Bearer. Deve vir antes dos parsers JSON globais.
  const { webhookBtgV2Handler } = await import("../btg-v2/webhook");
  app.post(
    "/api/webhooks/btg/v2/:ambiente",
    express.raw({ type: "application/json", limit: "1mb" }),
    webhookBtgV2Handler,
  );
  // Até 200 MB binários (~267 MB base64), somente nesta mutation administrativa.
  registrarParserDocumentosCondominio(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  // OAuth callback under /api/oauth/callback
  registerOAuthRoutes(app);
  // OAuth Authorization Code da integração Banking/Collections do BTG
  const { registerBtgOAuthRoutes } = await import("../routes/btg-oauth");
  registerBtgOAuthRoutes(app);
  // Job de cancelamento automático de acordos (Heartbeat cron)
  app.post("/api/scheduled/cancelamento-auto", cancelamentoAutoHandler);
  // Job de alertas progressivos de inadimplência de parcelas de acordo (Heartbeat cron)
  app.post("/api/scheduled/alertas-inadimplencia", alertasInadimplenciaHandler);
  // Job de alertas automáticos de prazos jurídicos (Heartbeat cron — diário 08:00 UTC)
  app.post("/api/scheduled/alertas-prazos", alertasPrazosHandler);
  // Agenda jurídica para assinar no Outlook / Microsoft 365 (link pessoal e secreto)
  const { agendaIcsHandler } = await import("../agenda-ics");
  app.get("/api/agenda/:token", agendaIcsHandler);
  // Job de monitoramento do DOERJ — recebe publicações do AGENT cron
  app.get("/api/scheduled/doerj/termos", doerjTermosHandler);
  app.post("/api/scheduled/doerj", doerjHandler);
  registrarJobPJe(app);
  // Webhook da Evolution API — recebe mensagens WhatsApp (segredo por instância na URL)
  const { webhookWhatsappHandler, webhookWhatsappLegadoHandler } = await import("../webhook-whatsapp");
  app.post("/api/webhook/whatsapp/:instanciaId/:segredo", webhookWhatsappHandler);
  app.post("/api/webhook/whatsapp/:instanciaId", webhookWhatsappLegadoHandler);
  // Mídias do WhatsApp guardadas na VPS (exige login)
  const { midiaWhatsappHandler } = await import("../whatsapp-midia");
  app.get("/api/whatsapp/midia/:arquivo", midiaWhatsappHandler);
  // Webhook BTG Pactual — recebe eventos de cobrança (paid, expired, cancelled)
  const { webhookBtgHandler } = await import("../webhook-btg");
  app.post("/api/webhook/btg/:condominioId", webhookBtgHandler);

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
      onError({ error, path }) {
        // A tela recebe uma mensagem genérica para erros técnicos; o detalhe fica aqui.
        if (error.code === "INTERNAL_SERVER_ERROR") console.error(`[tRPC] ${path ?? "?"}: ${error.message.slice(0, 500)}`);
      },
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
    console.log("[Jobs] Execuções automáticas desabilitadas no processo web. Use os timers da VPS.");
  });
}

startServer().catch(console.error);
