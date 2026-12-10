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

export type DebitoEmail = { valor: number; vencimento: Date | null; referencia?: string | null; diasAtraso: number };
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
  };
}

/** Texto puro (WhatsApp, histórico). {{lista_debitos}} vira uma lista em linhas. */
export function renderizarTexto(template: string, d: DadosMensagem): string {
  const v = variaveis(d);
  const lista = d.debitos.map(x => `• ${x.referencia || formatarData(x.vencimento)}: ${formatarMoeda(x.valor)}`).join("\n");
  return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (m, nome: string) =>
    nome.toLowerCase() === "lista_debitos" ? lista : v[nome.toLowerCase()] ?? m);
}

function tabelaDebitosHtml(d: DadosMensagem): string {
  const linhas = d.debitos
    .slice().sort((a, b) => (a.vencimento?.getTime() ?? 0) - (b.vencimento?.getTime() ?? 0))
    .map(x => `<tr><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb">${escaparHtml(x.referencia || "-")}</td>`
      + `<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb">${formatarData(x.vencimento)}</td>`
      + `<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:right">${formatarMoeda(x.valor)}</td></tr>`).join("");
  const total = formatarMoeda(d.debitos.reduce((s, x) => s + x.valor, 0));
  return `<table style="border-collapse:collapse;width:100%;max-width:560px;font-size:14px;margin:16px 0">`
    + `<thead><tr style="background:#f3f4f6"><th style="padding:6px 10px;text-align:left">Referência</th><th style="padding:6px 10px;text-align:left">Vencimento</th><th style="padding:6px 10px;text-align:right">Valor</th></tr></thead>`
    + `<tbody>${linhas}</tbody><tfoot><tr><td colspan="2" style="padding:6px 10px;font-weight:bold">Total</td><td style="padding:6px 10px;text-align:right;font-weight:bold">${total}</td></tr></tfoot></table>`;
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
