/**
 * Regras puras do motor da Régua de Cobrança (sem banco), usadas por executarRegua.
 *
 * Princípios:
 * - Cada cobrança recebe no máximo UMA etapa por execução: a mais avançada já alcançada.
 *   Etapas anteriores ainda não disparadas são marcadas como "superadas" (ignoradas), para
 *   que uma dívida antiga não receba todas as etapas de uma vez quando a régua é ativada.
 * - Envio por e-mail é agrupado por devedor + etapa: uma mensagem lista todos os débitos.
 * - Falhas de envio podem ser tentadas de novo até MAX_TENTATIVAS_ERRO vezes.
 */

export const MAX_TENTATIVAS_ERRO = 3;
export const STATUS_CONCLUIDOS = ["enviado", "ignorado", "pendente"] as const;

export type PosicaoMotor = {
  id: number;
  diasInadimplencia: number;
  tipoAcao: string;
  titulo: string;
  template: string | null;
  ordem?: number | null;
};

export type DisparoAnterior = { posicaoId: number; cobrancaId: number; status: string };

export type EstadoDisparo = { concluido: boolean; erros: number };

const chave = (posicaoId: number, cobrancaId: number) => `${posicaoId}-${cobrancaId}`;

export function estadoDisparos(anteriores: readonly DisparoAnterior[]): Map<string, EstadoDisparo> {
  const mapa = new Map<string, EstadoDisparo>();
  for (const d of anteriores) {
    const k = chave(d.posicaoId, d.cobrancaId);
    const atual = mapa.get(k) ?? { concluido: false, erros: 0 };
    if ((STATUS_CONCLUIDOS as readonly string[]).includes(d.status)) atual.concluido = true;
    if (d.status === "erro") atual.erros++;
    if (atual.erros >= MAX_TENTATIVAS_ERRO) atual.concluido = true;
    mapa.set(k, atual);
  }
  return mapa;
}

export function diasDeAtraso(vencimento: Date, hoje = new Date()): number {
  const v = new Date(vencimento); v.setHours(0, 0, 0, 0);
  const h = new Date(hoje); h.setHours(0, 0, 0, 0);
  return Math.round((h.getTime() - v.getTime()) / 86_400_000);
}

/**
 * Decide o que fazer com uma cobrança: disparar só a etapa mais avançada alcançada
 * (se ainda não concluída) e marcar como superadas as etapas anteriores nunca registradas.
 */
export function planejarCobranca(
  posicoes: readonly PosicaoMotor[], diasAtraso: number, cobrancaId: number, estado: Map<string, EstadoDisparo>,
): { disparar: PosicaoMotor | null; superadas: PosicaoMotor[] } {
  const alcancadas = posicoes
    .filter(p => p.diasInadimplencia <= diasAtraso)
    .sort((a, b) => b.diasInadimplencia - a.diasInadimplencia || (b.ordem ?? 0) - (a.ordem ?? 0) || b.id - a.id);
  if (!alcancadas.length) return { disparar: null, superadas: [] };
  const [topo, ...anteriores] = alcancadas;
  const disparar = estado.get(chave(topo.id, cobrancaId))?.concluido ? null : topo;
  const superadas = anteriores.filter(p => !estado.has(chave(p.id, cobrancaId)));
  return { disparar, superadas };
}

/**
 * Chave de agrupamento do envio. No e-mail, um devedor recebe uma mensagem por "situação":
 * débitos já vencidos (dias de atraso > 0) e débitos a vencer ou vencendo hoje saem em mensagens
 * separadas, para que um débito ainda não vencido nunca apareça numa notificação de atraso.
 * Nos demais canais o envio continua por etapa.
 */
export function chaveGrupoEnvio(devedorId: number, posicao: Pick<PosicaoMotor, "id" | "tipoAcao">, diasAtraso: number): string {
  if (posicao.tipoAcao !== "email") return `${devedorId}|${posicao.id}`;
  return `${devedorId}|email|${diasAtraso > 0 ? "vencido" : "a_vencer"}`;
}

// ─── Situação do boleto ──────────────────────────────────────────────────────

/**
 * Situação do boleto de uma cobrança, a partir de tudo o que o sistema sabe sobre ele:
 * emissão BTG v2 (revisão mais recente), campos BTG legados, remessa CNAB e PDF anexado.
 * - pago: o banco ou a baixa confirmaram o pagamento; a régua nunca envia.
 * - cancelado: cobrança cancelada ou boleto baixado sem outro boleto válido; a régua nunca envia.
 * - emitido: existe um boleto registrado que pode ser pago.
 * - expirado: o boleto existiu mas não pode mais ser pago (precisa de 2ª via).
 * - sem_boleto: nenhum boleto emitido para a cobrança.
 */
export type SituacaoBoleto = "pago" | "cancelado" | "emitido" | "expirado" | "sem_boleto";

export type EntradaSituacaoBoleto = {
  statusCobranca: string;
  /** Emissão BTG v2 mais recente (maior revisão) da cobrança. */
  emissao?: { status: string } | null;
  btgStatus?: string | null;
  btgCollectionId?: string | null;
  statusRemessa?: string | null;
  nossoNumero?: string | null;
  temPdfAnexado?: boolean;
};

const BTG_LEGADO_PAGO = new Set(["PAID", "PAYED", "SETTLED", "LIQUIDATED", "PAGO"]);
const BTG_LEGADO_CANCELADO = new Set(["CANCELED", "CANCELLED", "CANCELADO", "WRITTEN_OFF"]);
const BTG_LEGADO_EXPIRADO = new Set(["EXPIRED", "EXPIRADO"]);

export function situacaoDoBoleto(e: EntradaSituacaoBoleto): SituacaoBoleto {
  const legado = String(e.btgStatus ?? "").trim().toUpperCase();
  if (e.statusCobranca === "pago" || e.emissao?.status === "paga" || BTG_LEGADO_PAGO.has(legado)) return "pago";
  if (e.statusCobranca === "cancelado") return "cancelado";
  const cnabRegistrado = (e.statusRemessa === "enviado" || e.statusRemessa === "retorno_recebido") && !!e.nossoNumero?.trim();
  if (e.emissao?.status === "emitida" || cnabRegistrado || e.temPdfAnexado) return "emitido";
  if (e.btgCollectionId && legado && !BTG_LEGADO_CANCELADO.has(legado) && !BTG_LEGADO_EXPIRADO.has(legado)) return "emitido";
  if (e.emissao?.status === "expirada" || BTG_LEGADO_EXPIRADO.has(legado)) return "expirado";
  if (e.emissao?.status === "cancelada" || BTG_LEGADO_CANCELADO.has(legado)) return "cancelado";
  return "sem_boleto";
}

/** A régua pode falar desta cobrança? Pago e cancelado param tudo; "exige boleto" pede um boleto que existiu. */
export function boletoPermiteDisparo(situacao: SituacaoBoleto, exigeBoleto: boolean): { ok: boolean; motivo?: "pago" | "cancelado" | "sem_boleto" } {
  if (situacao === "pago" || situacao === "cancelado") return { ok: false, motivo: situacao };
  if (exigeBoleto && situacao === "sem_boleto") return { ok: false, motivo: "sem_boleto" };
  return { ok: true };
}

export const SITUACAO_BOLETO_LABEL: Record<SituacaoBoleto, string> = {
  pago: "Boleto pago", cancelado: "Boleto cancelado", emitido: "Boleto emitido", expirado: "Boleto expirado (precisa de 2ª via)", sem_boleto: "Sem boleto emitido",
};

// ─── Configuração da régua ───────────────────────────────────────────────────

function lerJson<T>(texto: string | null | undefined, padrao: T): T {
  if (!texto) return padrao;
  try { const v = JSON.parse(texto); return v ?? padrao; } catch { return padrao; }
}

/** null = todos os condomínios; lista vazia = nenhum. */
export function condominiosDaRegua(regua: {
  condominioId: number | null; abrangenciaCondominio?: string | null; condominiosSelecionados?: string | null;
}): number[] | null {
  if (regua.condominioId) return [regua.condominioId];
  if (regua.abrangenciaCondominio === "selecionados") {
    const ids = lerJson<unknown[]>(regua.condominiosSelecionados, []);
    return Array.isArray(ids) ? ids.map(Number).filter(n => Number.isInteger(n) && n > 0) : [];
  }
  return null;
}

/** "ajuizada" alcança somente cobranças judiciais; "todos"/"padrao", as em aberto fora do judicial. */
export function statusAlvoDaRegua(categoria: string | null | undefined): Array<"pendente" | "em_cobranca" | "judicial"> {
  return categoria === "ajuizada" ? ["judicial"] : ["pendente", "em_cobranca"];
}

export function faixaDiasDaRegua(criteriosJson: string | null | undefined): { min: number | null; max: number | null } {
  const c = lerJson<Record<string, unknown>>(criteriosJson, {});
  const n = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  return { min: n(c.diasAtrasoMin), max: n(c.diasAtrasoMax) };
}

/** Critério "Exige boleto emitido" da régua. */
export function exigeBoletoDaRegua(criteriosJson: string | null | undefined): boolean {
  return lerJson<Record<string, unknown>>(criteriosJson, {}).exigeBoletoEmitido === true;
}

export function dentroDaFaixa(dias: number, faixa: { min: number | null; max: number | null }) {
  return (faixa.min === null || dias >= faixa.min) && (faixa.max === null || dias <= faixa.max);
}

/** Dias sem novo contato exigidos pela régua (0 = sem bloqueio). */
export function diasBloqueioContato(regua: { intervaloMinimoContatos?: number | null; regrasBloqueio?: string | null }): number {
  const r = lerJson<Record<string, unknown>>(regua.regrasBloqueio, {});
  const porRegra = r.naoDisparar_seContatoRecente ? Number(r.diasIntervaloBloqueio) || 0 : 0;
  return Math.max(0, Number(regua.intervaloMinimoContatos) || 0, porRegra);
}

// ─── Mensagens ───────────────────────────────────────────────────────────────

export function escaparHtml(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export const formatarMoeda = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const formatarData = (d: Date | null | undefined) => (d ? new Date(d).toLocaleDateString("pt-BR") : "N/A");

export const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function destinatariosDoDevedor(dev: { email?: string | null; email2?: string | null }): string[] {
  const lista = [dev.email, dev.email2].map(e => (e ?? "").trim()).filter(e => EMAIL_VALIDO.test(e));
  return lista.filter((e, i) => lista.findIndex(x => x.toLowerCase() === e.toLowerCase()) === i);
}

export type DebitoEmail = {
  valor: number; vencimento: Date | null; referencia?: string | null; diasAtraso: number;
  /** Só para boleto que ainda pode ser pago (situação "emitido"). */
  boletoUrl?: string | null; linhaDigitavel?: string | null; pixCopiaCola?: string | null;
};
export type DadosMensagem = {
  nome: string; cpfCnpj?: string | null; unidade: string; bloco?: string | null; condominio: string; debitos: DebitoEmail[];
};

function variaveis(d: DadosMensagem): Record<string, string> {
  const total = d.debitos.reduce((s, x) => s + x.valor, 0);
  const maisAntigo = d.debitos.reduce<DebitoEmail | null>((a, x) =>
    !a || (x.vencimento && (!a.vencimento || x.vencimento < a.vencimento)) ? x : a, null);
  return {
    nome: d.nome, cpf_cnpj: d.cpfCnpj ?? "", unidade: d.unidade, bloco: d.bloco ?? "",
    valor: formatarMoeda(total), vencimento: formatarData(maisAntigo?.vencimento ?? null),
    dias_atraso: String(Math.max(0, ...d.debitos.map(x => x.diasAtraso))),
    condominio: d.condominio, quantidade_debitos: String(d.debitos.length),
    dias_para_vencer: String(Math.max(0, -Math.max(...d.debitos.map(x => x.diasAtraso)))),
    link_boleto: d.debitos.map(x => urlSegura(x.boletoUrl)).find(Boolean) ?? "",
    linha_digitavel: d.debitos.find(x => x.linhaDigitavel)?.linhaDigitavel ?? "",
    pix_copia_cola: d.debitos.find(x => x.pixCopiaCola)?.pixCopiaCola ?? "",
  };
}

/** Texto puro (WhatsApp, histórico). {{lista_debitos}} vira uma lista em linhas. */
export function renderizarTexto(template: string, d: DadosMensagem): string {
  const v = variaveis(d);
  const lista = d.debitos.map(x => `• ${x.referencia || formatarData(x.vencimento)}: ${formatarMoeda(x.valor)}`
    + (x.linhaDigitavel ? `\n  Linha digitável: ${x.linhaDigitavel}` : "") + (x.boletoUrl ? `\n  Boleto: ${x.boletoUrl}` : "")).join("\n");
  return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (m, nome: string) =>
    nome.toLowerCase() === "lista_debitos" ? lista : v[nome.toLowerCase()] ?? m);
}

/** Só links http(s) entram no e-mail como link clicável. */
export function urlSegura(url: string | null | undefined): string | null {
  const u = (url ?? "").trim();
  return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : null;
}

function celulaBoleto(x: DebitoEmail): string {
  const partes: string[] = [];
  const url = urlSegura(x.boletoUrl);
  if (url) partes.push(`<a href="${escaparHtml(url)}" style="color:#1d4ed8">Abrir boleto</a>`);
  if (x.linhaDigitavel) partes.push(`<span style="font-family:monospace;font-size:12px">${escaparHtml(x.linhaDigitavel)}</span>`);
  return partes.join("<br>") || "-";
}

function tabelaDebitosHtml(d: DadosMensagem): string {
  const comBoleto = d.debitos.some(x => urlSegura(x.boletoUrl) || x.linhaDigitavel);
  const td = 'style="padding:6px 10px;border-bottom:1px solid #e5e7eb"';
  const linhas = d.debitos
    .slice().sort((a, b) => (a.vencimento?.getTime() ?? 0) - (b.vencimento?.getTime() ?? 0))
    .map(x => `<tr><td ${td}>${escaparHtml(x.referencia || "-")}</td>`
      + `<td ${td}>${formatarData(x.vencimento)}</td>`
      + `<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:right">${formatarMoeda(x.valor)}</td>`
      + (comBoleto ? `<td ${td}>${celulaBoleto(x)}</td>` : "") + `</tr>`).join("");
  const total = formatarMoeda(d.debitos.reduce((s, x) => s + x.valor, 0));
  return `<table style="border-collapse:collapse;width:100%;max-width:${comBoleto ? 720 : 560}px;font-size:14px;margin:16px 0">`
    + `<thead><tr style="background:#f3f4f6"><th style="padding:6px 10px;text-align:left">Referência</th><th style="padding:6px 10px;text-align:left">Vencimento</th><th style="padding:6px 10px;text-align:right">Valor</th>`
    + (comBoleto ? `<th style="padding:6px 10px;text-align:left">Boleto</th>` : "") + `</tr></thead>`
    + `<tbody>${linhas}</tbody><tfoot><tr><td colspan="2" style="padding:6px 10px;font-weight:bold">Total</td><td style="padding:6px 10px;text-align:right;font-weight:bold">${total}</td>`
    + (comBoleto ? "<td></td>" : "") + `</tr></tfoot></table>`;
}

/**
 * Monta assunto e corpo HTML do e-mail da etapa. Variáveis são escapadas; a tabela de débitos
 * entra onde estiver {{lista_debitos}} ou, se o modelo não usar a variável, ao final da mensagem.
 */
export function montarEmailRegua(posicao: Pick<PosicaoMotor, "titulo" | "template">, d: DadosMensagem): { assunto: string; html: string; texto: string } {
  const v = variaveis(d);
  const modelo = posicao.template?.trim() || `Prezado(a) {{nome}},\n\n${posicao.titulo}.\n\n{{lista_debitos}}`;
  const usaLista = /\{\{\s*lista_debitos\s*\}\}/i.test(modelo);
  const tabela = tabelaDebitosHtml(d);
  const corpo = escaparHtml(modelo)
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (m, nome: string) =>
      nome.toLowerCase() === "lista_debitos" ? "\u0000LISTA\u0000" : (v[nome.toLowerCase()] !== undefined ? escaparHtml(v[nome.toLowerCase()]) : m))
    .replace(/\r?\n/g, "<br>")
    .replace(/(<br>)?\u0000LISTA\u0000(<br>)?/g, tabela);
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#111827">${corpo}${usaLista ? "" : tabela}</div>`;
  const assunto = renderizarTexto(posicao.titulo, d).replace(/\s+/g, " ").trim().slice(0, 450);
  return { assunto, html, texto: renderizarTexto(modelo, d) };
}
