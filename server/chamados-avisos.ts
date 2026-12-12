/**
 * Avisos por e-mail da Central de Chamados (Microsoft 365).
 * Cada envio fica registrado como nota interna no próprio chamado.
 * Os avisos nunca bloqueiam a ação do usuário: falhas são só registradas.
 */
import { AREAS_CHAMADO, STATUS_CHAMADO, rotuloAssunto, type StatusChamado } from "../shared/chamados";
import { emailDoUsuario, emailsDoCondominio, registrarEnvioAviso } from "./chamados";
import { emailTriagemChamados, enviarEmailSistema } from "./email-service";
import { escaparHtml } from "./regua-motor";

export type ChamadoResumo = {
  id: number;
  protocolo: string | null;
  condominioId: number;
  condominioNome?: string;
  area: string;
  assunto: string;
  titulo: string;
  prioridade: string;
  responsavelId: number | null;
};

/** URL pública do sistema: variável de ambiente ou a origem do próprio pedido. */
export function urlBaseDoPedido(req: { headers: Record<string, string | string[] | undefined>; protocol?: string }): string {
  const env = process.env.PUBLIC_URL?.trim() || process.env.VITE_APP_URL?.trim();
  if (env) return env.replace(/\/+$/, "");
  const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.split(",")[0]?.trim();
  const proto = primeiro(req.headers["x-forwarded-proto"]) || req.protocol || "https";
  const host = primeiro(req.headers["x-forwarded-host"]) || primeiro(req.headers.host) || "localhost";
  return `${proto}://${host}`;
}

/** URL pública sem pedido HTTP (avisos disparados por outras telas); vazio = e-mail sem botão. */
export function urlBasePadrao(): string {
  return (process.env.PUBLIC_URL?.trim() || process.env.VITE_APP_URL?.trim() || "").replace(/\/+$/, "");
}

export function layoutEmail(titulo: string, corpo: string, botao?: { texto: string; url: string }): string {
  const ano = new Date().getFullYear();
  const cta = botao
    ? `<p style="margin:24px 0;text-align:center"><a href="${escaparHtml(botao.url)}" style="display:inline-block;background:#0f2d5e;color:#fff;text-decoration:none;font-weight:600;padding:12px 28px;border-radius:8px">${escaparHtml(botao.texto)}</a></p>`
    : "";
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>${escaparHtml(titulo)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:'Segoe UI',Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 12px"><tr><td align="center">
<table width="100%" style="max-width:600px;background:#fff;border-radius:10px;overflow:hidden">
<tr><td style="background:#0f2d5e;padding:20px 32px"><div style="color:#fff;font-size:20px;font-weight:700">Gomes &amp; Silva</div>
<div style="color:#93c5fd;font-size:12px;text-transform:uppercase;letter-spacing:.5px">Central de Chamados</div></td></tr>
<tr><td style="padding:28px 32px;color:#1f2937;font-size:15px;line-height:1.6">
<h2 style="margin:0 0 16px;font-size:18px;color:#111827">${escaparHtml(titulo)}</h2>${corpo}${cta}</td></tr>
<tr><td style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:14px 32px;color:#9ca3af;font-size:12px;text-align:center">
© ${ano} Gomes &amp; Silva — mensagem automática. Para responder, use o link do chamado.</td></tr>
</table></td></tr></table></body></html>`;
}

function blocoChamado(c: ChamadoResumo): string {
  const area = (AREAS_CHAMADO as Record<string, { label: string }>)[c.area]?.label ?? c.area;
  const linha = (k: string, v: string) => `<tr><td style="padding:4px 12px 4px 0;color:#6b7280;white-space:nowrap">${k}</td><td style="padding:4px 0"><strong>${escaparHtml(v)}</strong></td></tr>`;
  return `<table cellpadding="0" cellspacing="0" style="margin:0 0 16px;font-size:14px">
${linha("Protocolo", c.protocolo ?? `#${c.id}`)}
${c.condominioNome ? linha("Condomínio", c.condominioNome) : ""}
${linha("Área", `${area} › ${rotuloAssunto(c.area, c.assunto)}`)}
${linha("Assunto", c.titulo)}
${c.prioridade === "urgente" ? linha("Prioridade", "URGENTE") : ""}
</table>`;
}

function citacao(texto: string): string {
  const t = texto.length > 2000 ? `${texto.slice(0, 2000)}…` : texto;
  return `<div style="border-left:3px solid #1a4a8a;background:#f8fafc;padding:10px 14px;margin:0 0 8px;white-space:pre-wrap">${escaparHtml(t)}</div>`;
}

const link = (base: string, id: number) => `${base}/chamados/${id}`;
const rotulo = (c: ChamadoResumo) => c.protocolo ?? `#${c.id}`;

async function enviar(c: ChamadoResumo, descricao: string, para: (string | null | undefined)[], assunto: string, html: string) {
  const destinos = Array.from(new Set(para.filter((e): e is string => !!e).map((e) => e.toLowerCase())));
  if (!destinos.length) {
    await registrarEnvioAviso(c.id, descricao, [], { sucesso: false, erro: "nenhum destinatário com e-mail cadastrado" });
    return;
  }
  const r = await enviarEmailSistema({ para: destinos, assunto, corpoHtml: html });
  await registrarEnvioAviso(c.id, descricao, destinos, r);
}

/** Executa o aviso sem bloquear a resposta ao usuário. */
export function emSegundoPlano(nome: string, fn: () => Promise<void>) {
  setImmediate(() => {
    fn().catch((e) => console.error(`[Chamados] Falha no aviso "${nome}":`, e?.message ?? e));
  });
}

export async function avisarNovoChamado(c: ChamadoResumo, descricao: string, baseUrl: string) {
  const html = layoutEmail("Novo chamado recebido", `${blocoChamado(c)}${citacao(descricao)}`, { texto: "Abrir chamado", url: link(baseUrl, c.id) });
  const prefixo = c.prioridade === "urgente" ? "[URGENTE] " : "";
  await enviar(c, "novo chamado", [await emailTriagemChamados(), await emailDoUsuario(c.responsavelId)],
    `${prefixo}Novo chamado ${rotulo(c)} — ${c.condominioNome ?? ""}: ${c.titulo}`, html);
}

export async function avisarRespostaDoEscritorio(c: ChamadoResumo, conteudo: string, baseUrl: string) {
  const html = layoutEmail("Seu chamado foi respondido", `${blocoChamado(c)}<p>O escritório escreveu:</p>${citacao(conteudo)}`,
    { texto: "Ver e responder", url: link(baseUrl, c.id) });
  await enviar(c, "resposta ao condomínio", await emailsDoCondominio(c.condominioId), `Chamado ${rotulo(c)} respondido: ${c.titulo}`, html);
}

export async function avisarRespostaDoCondominio(c: ChamadoResumo, conteudo: string, baseUrl: string, reaberto: boolean) {
  const titulo = reaberto ? "Chamado reaberto pelo condomínio" : "Nova mensagem do condomínio";
  const html = layoutEmail(titulo, `${blocoChamado(c)}${citacao(conteudo)}`, { texto: "Abrir chamado", url: link(baseUrl, c.id) });
  const para = c.responsavelId ? [await emailDoUsuario(c.responsavelId)] : [await emailTriagemChamados()];
  await enviar(c, reaberto ? "reabertura" : "mensagem do condomínio", para, `${titulo} — ${rotulo(c)}: ${c.titulo}`, html);
}

export async function avisarMudancaStatus(c: ChamadoResumo, status: StatusChamado, baseUrl: string) {
  if (status !== "aguardando_condominio" && status !== "resolvido" && status !== "cancelado") return;
  const textos: Record<string, string> = {
    aguardando_condominio: "O escritório precisa de uma informação ou documento seu para continuar. Acesse o chamado para responder.",
    resolvido: "O escritório marcou este chamado como resolvido. Se ainda precisar de algo, responda no próprio chamado que ele será reaberto.",
    cancelado: "Este chamado foi cancelado pelo escritório.",
  };
  const html = layoutEmail(`Chamado ${STATUS_CHAMADO[status].labelCondominio.toLowerCase()}`, `${blocoChamado(c)}<p>${textos[status]}</p>`,
    { texto: "Ver chamado", url: link(baseUrl, c.id) });
  await enviar(c, `status: ${STATUS_CHAMADO[status].label}`, await emailsDoCondominio(c.condominioId),
    `Chamado ${rotulo(c)} — ${STATUS_CHAMADO[status].labelCondominio}: ${c.titulo}`, html);
}

export async function avisarAtribuicao(c: ChamadoResumo, responsavelEmail: string | null, baseUrl: string) {
  const html = layoutEmail("Chamado atribuído a você", blocoChamado(c), { texto: "Abrir chamado", url: link(baseUrl, c.id) });
  await enviar(c, "atribuição", [responsavelEmail], `Chamado ${rotulo(c)} atribuído a você: ${c.titulo}`, html);
}

export function htmlConvite(nome: string, condominios: string[], url: string, horas: number): string {
  const lista = condominios.length
    ? `<p>Condomínio${condominios.length > 1 ? "s" : ""}: <strong>${condominios.map(escaparHtml).join(", ")}</strong></p>`
    : "";
  return layoutEmail("Seu acesso ao portal do condomínio", `
<p>Olá, <strong>${escaparHtml(nome)}</strong>!</p>
<p>O escritório Gomes &amp; Silva liberou seu acesso ao portal. Por ele você pode abrir chamados de cobrança,
jurídico ou administrativo, enviar documentos e acompanhar cada resposta, além de ver a situação da inadimplência.</p>
${lista}
<p>Clique no botão para criar sua senha. O link vale por <strong>${horas} horas</strong> e só pode ser usado uma vez.
Depois, entre com este e-mail e a senha criada.</p>`, { texto: "Criar minha senha", url });
}

/** Tarefas de cobrança ou demanda jurídica concluídas: o escritório responde ao condomínio e resolve o chamado. */
export async function avisarTrabalhoConcluido(c: ChamadoResumo, texto: string, baseUrl: string) {
  const html = layoutEmail("Trabalho do chamado concluído", `${blocoChamado(c)}${citacao(texto)}
<p>Responda ao condomínio e marque o chamado como resolvido.</p>`, baseUrl ? { texto: "Abrir chamado", url: link(baseUrl, c.id) } : undefined);
  const para = c.responsavelId ? [await emailDoUsuario(c.responsavelId)] : [await emailTriagemChamados()];
  await enviar(c, "trabalho concluído", para, `Pronto para responder — ${rotulo(c)}: ${c.titulo}`, html);
}
