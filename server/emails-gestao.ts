/**
 * Gestão dos e-mails enviados pelo sistema (régua, envios manuais e testes) e comprovante de envio.
 *
 * O comprovante reúne o que pode ser verificado de forma independente:
 * - data/hora, remetente (caixa do Microsoft 365), destinatários, assunto e o texto enviado;
 * - Message-ID (quando o Microsoft 365 o devolve) e o identificador X-Luminus-Envio-Id do cabeçalho,
 *   ambos localizáveis no rastreamento de mensagens do Exchange e nos Itens Enviados da caixa;
 * - hash SHA-256 do conteúdo, recalculado na emissão para mostrar que o registro não foi alterado.
 */
import PDFDocument from "pdfkit";
import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, gte, like, lt, or, sql, type SQL } from "drizzle-orm";
import { condominios, devedores, emailsEnviados, reguaPosicoes, reguasCobranca, users } from "../drizzle/schema";
import { getDb } from "./db";
import { hashConteudoEmail } from "./email-service";

export type FiltrosEmails = {
  de?: string; ate?: string; status?: "enviado" | "erro" | "pendente"; origem?: string;
  condominioId?: number; reguaId?: number; busca?: string;
};

async function banco() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  return db;
}

function condicoes(f: FiltrosEmails, incluirStatus = true): SQL[] {
  const c: SQL[] = [];
  if (f.de) c.push(gte(emailsEnviados.createdAt, new Date(`${f.de}T00:00:00`)));
  if (f.ate) { const fim = new Date(`${f.ate}T00:00:00`); fim.setDate(fim.getDate() + 1); c.push(lt(emailsEnviados.createdAt, fim)); }
  if (incluirStatus && f.status) c.push(eq(emailsEnviados.status, f.status));
  if (f.origem === "manual") c.push(or(eq(emailsEnviados.origem, "manual"), sql`${emailsEnviados.origem} IS NULL`)!);
  else if (f.origem) c.push(eq(emailsEnviados.origem, f.origem));
  if (f.condominioId) c.push(eq(emailsEnviados.condominioId, f.condominioId));
  if (f.reguaId) c.push(eq(emailsEnviados.reguaId, f.reguaId));
  const busca = f.busca?.trim();
  if (busca) {
    const termo = `%${busca.replace(/[%_\\]/g, m => `\\${m}`)}%`;
    c.push(or(like(emailsEnviados.destinatario, termo), like(emailsEnviados.assunto, termo), like(devedores.name, termo))!);
  }
  return c;
}

const colunasLista = {
  id: emailsEnviados.id, createdAt: emailsEnviados.createdAt, enviadoEm: emailsEnviados.enviadoEm, status: emailsEnviados.status,
  erro: emailsEnviados.erro, destinatario: emailsEnviados.destinatario, destinatariosExtras: emailsEnviados.destinatariosExtras,
  assunto: emailsEnviados.assunto, origem: emailsEnviados.origem, reguaId: emailsEnviados.reguaId, posicaoId: emailsEnviados.posicaoId,
  devedorId: emailsEnviados.devedorId, condominioId: emailsEnviados.condominioId, internetMessageId: emailsEnviados.internetMessageId,
  devedorNome: devedores.name, devedorUnidade: devedores.unitNumber, condominioNome: condominios.name, reguaNome: reguasCobranca.nome,
  etapaTitulo: reguaPosicoes.titulo,
};

export type EmailLinha = {
  id: number; createdAt: Date; enviadoEm: Date | null; status: "enviado" | "erro" | "pendente"; erro: string | null; destinatario: string;
  destinatariosExtras: string | null; assunto: string; origem: string | null; reguaId: number | null; posicaoId: number | null; devedorId: number;
  condominioId: number | null; internetMessageId: string | null; devedorNome: string | null; devedorUnidade: string | null;
  condominioNome: string | null; reguaNome: string | null; etapaTitulo: string | null;
};
type EmailDetalheLinha = EmailLinha & {
  corpo: string; remetente: string | null; envioId: string | null; graphMessageId: string | null; conteudoHash: string | null;
  modeloId: number | null; enviadoPorId: number | null; enviadoPorNome: string | null; devedorCpf: string | null; devedorBloco: string | null;
};

function consulta(db: Awaited<ReturnType<typeof banco>>, selecao: Record<string, any>) {
  return db.select(selecao).from(emailsEnviados)
    .leftJoin(devedores, eq(emailsEnviados.devedorId, devedores.id))
    .leftJoin(condominios, eq(emailsEnviados.condominioId, condominios.id))
    .leftJoin(reguasCobranca, eq(emailsEnviados.reguaId, reguasCobranca.id))
    .leftJoin(reguaPosicoes, eq(emailsEnviados.posicaoId, reguaPosicoes.id));
}

/** Título da etapa sem as variáveis do modelo (ex.: "Aviso - {{condominio}}" vira "Aviso"). */
export const tituloEtapaLimpo = (t: string | null) =>
  t ? t.replace(/\s*[-–:·]?\s*\{\{\s*[a-z_]+\s*\}\}/gi, "").trim() || t : t;

export async function listarEmails(f: FiltrosEmails & { limit?: number; offset?: number }) {
  const db = await banco();
  const where = and(...condicoes(f));
  const rows = await consulta(db, colunasLista).where(where).orderBy(desc(emailsEnviados.id)).limit(f.limit ?? 50).offset(f.offset ?? 0);
  const [linhaTotal] = await consulta(db, { total: count() }).where(where) as unknown as Array<{ total: number }>;
  return { rows: (rows as unknown as EmailLinha[]).map(x => ({ ...x, etapaTitulo: tituloEtapaLimpo(x.etapaTitulo) })), total: Number(linhaTotal?.total ?? 0) };
}

export async function resumoEmails(f: FiltrosEmails) {
  const db = await banco();
  const rows = await consulta(db, { status: emailsEnviados.status, n: count() }).where(and(...condicoes(f, false))).groupBy(emailsEnviados.status);
  const por = Object.fromEntries((rows as unknown as Array<{ status: string; n: number }>).map(r => [r.status, Number(r.n)]));
  return { enviado: por.enviado ?? 0, erro: por.erro ?? 0, pendente: por.pendente ?? 0, total: Object.values(por).reduce((a, b) => a + (b as number), 0) };
}

export function destinatariosDoRegistro(r: { destinatario: string; destinatariosExtras: string | null }): string[] {
  let extras: string[] = [];
  try { const v = JSON.parse(r.destinatariosExtras ?? "[]"); if (Array.isArray(v)) extras = v.map(String); } catch { /* registro antigo */ }
  return [r.destinatario, ...extras.filter(e => e.toLowerCase() !== r.destinatario.toLowerCase())];
}

/** "integro" quando o hash recalculado bate; "sem_hash" para registros anteriores ao comprovante. */
export function verificarIntegridade(r: { remetente: string | null; destinatario: string; destinatariosExtras: string | null; assunto: string; corpo: string; envioId: string | null; conteudoHash: string | null }) {
  if (!r.conteudoHash || !r.envioId || !r.remetente) return "sem_hash" as const;
  const atual = hashConteudoEmail({ remetente: r.remetente, destinatarios: destinatariosDoRegistro(r), assunto: r.assunto, corpoHtml: r.corpo, envioId: r.envioId });
  return atual === r.conteudoHash ? "integro" as const : "divergente" as const;
}

export async function detalheEmail(id: number) {
  const db = await banco();
  const [r] = await consulta(db, {
    ...colunasLista, corpo: emailsEnviados.corpo, remetente: emailsEnviados.remetente, envioId: emailsEnviados.envioId,
    graphMessageId: emailsEnviados.graphMessageId, conteudoHash: emailsEnviados.conteudoHash, modeloId: emailsEnviados.modeloId,
    enviadoPorId: emailsEnviados.enviadoPorId, enviadoPorNome: users.name, devedorCpf: devedores.cpfCnpj, devedorBloco: devedores.bloco,
  }).leftJoin(users, eq(emailsEnviados.enviadoPorId, users.id)).where(eq(emailsEnviados.id, id)).limit(1) as unknown as EmailDetalheLinha[];
  if (!r) throw new TRPCError({ code: "NOT_FOUND", message: "Registro de e-mail não encontrado." });
  return { ...r, etapaTitulo: tituloEtapaLimpo(r.etapaTitulo), destinatarios: destinatariosDoRegistro(r), integridade: verificarIntegridade(r) };
}

// ─── Comprovante em PDF ──────────────────────────────────────────────────────

export function htmlParaTexto(html: string): string {
  return html
    .replace(/<\s*br\s*\/?>/gi, "\n").replace(/<table[^>]*>/gi, "\n").replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, "\n").replace(/<\/t[dh]>/gi, "    ")
    .replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

const dataHora = (d: Date | string | null | undefined) => d
  ? `${new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (horário de Brasília) · ${new Date(d).toISOString()}`
  : "—";

const ORIGEM: Record<string, string> = { regua: "Régua de cobrança (automático)", manual: "Envio manual", teste: "E-mail de teste", reenvio: "Reenvio manual" };
const STATUS: Record<string, string> = { enviado: "ENVIADO — aceito pelo Microsoft 365", erro: "ERRO NO ENVIO", pendente: "PENDENTE" };

export async function gerarComprovanteEmailPdf(id: number, emitidoPor: string): Promise<{ pdf: Buffer; nomeArquivo: string }> {
  const r = await detalheEmail(id);
  const pdf = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margins: { top: 40, bottom: 40, left: 40, right: 40 }, bufferPages: true });
    const partes: Buffer[] = [];
    doc.on("data", (b: Buffer) => partes.push(b)); doc.on("end", () => resolve(Buffer.concat(partes))); doc.on("error", reject);
    const W = 595.28 - 80;
    doc.save().rect(0, 0, 595.28, 70).fill("#1a3a5c").restore();
    doc.fontSize(18).font("Helvetica-Bold").fillColor("#fff").text("Gomes & Silva", 40, 16);
    doc.fontSize(9).font("Helvetica").fillColor("#a8c4d8").text("Sociedade de Advogados", 40, 38);
    doc.fontSize(11).font("Helvetica-Bold").fillColor("#fff").text("COMPROVANTE DE ENVIO DE E-MAIL", 40, 16, { width: W, align: "right" });
    doc.fontSize(8).font("Helvetica").fillColor("#a8c4d8").text(`Registro nº ${r.id}`, 40, 38, { width: W, align: "right" });
    doc.y = 90;

    const campo = (rotulo: string, valor: string) => {
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#6b7280").text(rotulo.toUpperCase(), 40, doc.y, { width: W });
      doc.font("Helvetica").fontSize(10).fillColor("#111827").text(valor || "—", { width: W });
      doc.moveDown(0.5);
    };
    const cor = r.status === "enviado" ? "#166534" : r.status === "erro" ? "#b91c1c" : "#92400e";
    doc.font("Helvetica-Bold").fontSize(12).fillColor(cor).text(STATUS[r.status] ?? r.status, 40, doc.y, { width: W });
    doc.moveDown(0.6);
    campo("Data e hora do envio", dataHora(r.enviadoEm ?? r.createdAt));
    campo("Remetente", r.remetente ?? "(não registrado — envio anterior ao comprovante)");
    campo("Destinatário(s)", r.destinatarios.join(", "));
    campo("Assunto", r.assunto);
    campo("Devedor / unidade", [r.devedorNome, r.devedorBloco ? `Bloco ${r.devedorBloco}` : null, r.devedorUnidade ? `Unidade ${r.devedorUnidade}` : null, r.devedorCpf].filter(Boolean).join(" · "));
    campo("Condomínio", r.condominioNome ?? "—");
    campo("Origem", [ORIGEM[r.origem ?? "manual"] ?? r.origem, r.reguaNome ? `Régua: ${r.reguaNome}` : null, r.etapaTitulo ? `Etapa: ${r.etapaTitulo}` : null,
      r.enviadoPorNome ? `Operador: ${r.enviadoPorNome}` : null].filter(Boolean).join(" · "));
    if (r.status === "erro") campo("Erro informado pelo provedor", String(r.erro ?? "").slice(0, 800));

    doc.moveDown(0.3);
    doc.save().rect(40, doc.y, W, 0.5).fill("#c8d0d8").restore(); doc.moveDown(0.6);
    doc.font("Helvetica-Bold").fontSize(10).fillColor("#1a3a5c").text("Identificação técnica (para verificação)", 40, doc.y, { width: W }); doc.moveDown(0.4);
    campo("Message-ID (Microsoft 365)", r.internetMessageId ?? "Não disponível: o aplicativo do Azure não tem a permissão Mail.ReadWrite; use o identificador abaixo.");
    campo("Identificador do envio (cabeçalho X-Luminus-Envio-Id)", r.envioId ?? "— (envio anterior ao comprovante)");
    campo("Hash SHA-256 do conteúdo", r.conteudoHash ?? "—");
    campo("Integridade do registro na emissão",
      r.integridade === "integro" ? "Conferida: o conteúdo guardado corresponde ao hash gravado no momento do envio."
        : r.integridade === "divergente" ? "ATENÇÃO: o conteúdo guardado NÃO corresponde ao hash gravado no envio."
          : "Sem hash (envio anterior a este recurso).");

    doc.save().rect(40, doc.y, W, 0.5).fill("#c8d0d8").restore(); doc.moveDown(0.6);
    doc.font("Helvetica-Bold").fontSize(10).fillColor("#1a3a5c").text("Conteúdo enviado", 40, doc.y, { width: W }); doc.moveDown(0.4);
    doc.font("Helvetica").fontSize(9.5).fillColor("#111827").text(htmlParaTexto(r.corpo ?? ""), { width: W, lineGap: 1.5 });

    doc.moveDown(1);
    doc.font("Helvetica").fontSize(7.5).fillColor("#6b7280").text(
      "Como verificar: a mensagem fica nos Itens Enviados da caixa remetente e pode ser localizada no rastreamento de mensagens do " +
      "Exchange (Centro de administração do Exchange > Fluxo de e-mail > Rastreamento de mensagens) pelo Message-ID, remetente, destinatário e data. " +
      "O status \"enviado\" significa que o Microsoft 365 aceitou a mensagem para entrega; a entrega na caixa do destinatário é confirmada pelo rastreamento.",
      40, doc.y, { width: W });
    doc.moveDown(0.5);
    doc.text(`Comprovante emitido em ${dataHora(new Date())} por ${emitidoPor}.`, { width: W });

    const paginas = doc.bufferedPageRange();
    for (let i = 0; i < paginas.count; i++) {
      doc.switchToPage(i);
      const margemInferior = doc.page.margins.bottom;
      doc.page.margins.bottom = 0; // escrever no rodapé sem abrir página nova
      doc.font("Helvetica").fontSize(7.5).fillColor("#9ca3af")
        .text(`Registro nº ${r.id} · página ${i + 1} de ${paginas.count}`, 40, 841.89 - 28, { width: W, align: "right", lineBreak: false });
      doc.page.margins.bottom = margemInferior;
    }
    doc.end();
  });
  return { pdf, nomeArquivo: `comprovante-email-${r.id}.pdf` };
}

/** Reenvia um e-mail com falha (mesmo conteúdo, novo registro). E-mails da régua são re-tentados pela própria régua. */
export async function reenviarEmail(id: number, operadorId: number) {
  const r = await detalheEmail(id);
  if (r.status !== "erro") throw new TRPCError({ code: "BAD_REQUEST", message: "Só é possível reenviar e-mails com erro." });
  if (r.origem === "regua") throw new TRPCError({ code: "BAD_REQUEST", message: "E-mails da régua são tentados de novo automaticamente (até 3 vezes) pela própria régua." });
  const { enviarEmailMicrosoft365 } = await import("./email-service");
  const [primeiro, ...extras] = r.destinatarios;
  return enviarEmailMicrosoft365({
    destinatario: primeiro, destinatariosExtras: extras, nomeDestinatario: r.devedorNome ?? undefined, assunto: r.assunto, corpoHtml: r.corpo,
    devedorId: r.devedorId, condominioId: r.condominioId ?? undefined, enviadoPorId: operadorId, modeloId: r.modeloId ?? undefined, origem: "reenvio",
  });
}
