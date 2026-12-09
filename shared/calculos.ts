/**
 * Funções utilitárias para cálculo de valores devidos
 * Incluindo juros, multa e honorários
 */

export interface TaxasCondominio {
  taxaJurosMensal: number; // Percentual de juros por mês (ex: 1.0 = 1%)
  taxaMulta: number; // Percentual de multa (ex: 2.0 = 2%)
  taxaHonorarios: number; // Percentual de honorários (ex: 10.0 = 10%)
  correcaoMonetaria: number; // Percentual de correção monetária ao mês (ex: 0.5 = 0.5%)
}

export interface BreakdownValor {
  valorOriginal: number;
  juros: number;
  multa: number;
  honorarios: number;
  custasJudiciais: number;
  correcaoMonetaria: number;
  valorTotal: number;
  mesesAtraso: number;
}

/**
 * Calcula o número de meses de atraso entre a data de vencimento e hoje
 */
export function calcularMesesAtraso(dataVencimento: Date): number {
  const hoje = new Date();
  const vencimento = new Date(dataVencimento);
  
  // Se ainda não venceu, retorna 0
  if (vencimento >= hoje) {
    return 0;
  }
  
  // Calcula diferença em meses
  const anos = hoje.getFullYear() - vencimento.getFullYear();
  const meses = hoje.getMonth() - vencimento.getMonth();
  const dias = hoje.getDate() - vencimento.getDate();
  
  let totalMeses = anos * 12 + meses;
  
  // Se passou do dia do mês, conta mais um mês
  if (dias > 0) {
    totalMeses += 1;
  }
  
  return Math.max(0, totalMeses);
}

/**
 * Calcula o valor total devido incluindo juros, multa, honorários, custas judiciais e correção monetária
 */
export function calcularValorDevido(
  valorOriginal: number,
  dataVencimento: Date,
  taxas: TaxasCondominio,
  custasJudiciais: number = 0
): BreakdownValor {
  const mesesAtraso = calcularMesesAtraso(dataVencimento);
  
  // Calcula juros (percentual mensal * meses de atraso)
  const juros = (valorOriginal * (taxas.taxaJurosMensal / 100)) * mesesAtraso;
  
  // Calcula multa (percentual fixo, aplicado apenas se houver atraso)
  const multa = mesesAtraso > 0 ? (valorOriginal * (taxas.taxaMulta / 100)) : 0;
  
  // Calcula correção monetária (percentual mensal * meses de atraso sobre valor original)
  const correcaoMonetaria = (valorOriginal * (taxas.correcaoMonetaria / 100)) * mesesAtraso;
  
  // Calcula honorários sobre o valor atualizado (valor original + juros + multa + correção)
  // Aplicado apenas se houver atraso
  const baseHonorarios = valorOriginal + juros + multa + correcaoMonetaria;
  const honorarios = mesesAtraso > 0 ? (baseHonorarios * (taxas.taxaHonorarios / 100)) : 0;
  
  // Valor total
  const valorTotal = valorOriginal + juros + multa + honorarios + custasJudiciais + correcaoMonetaria;
  
  return {
    valorOriginal,
    juros,
    multa,
    honorarios,
    custasJudiciais,
    correcaoMonetaria,
    valorTotal,
    mesesAtraso,
  };
}

/**
 * Formata valor monetário para exibição (R$ 1.234,56)
 */
export function formatarMoeda(valor: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(valor);
}

/**
 * Calcula o total devido de múltiplas cobranças
 */
export function calcularTotalMultiplasCobrancas(
  cobrancas: Array<{ amount: number; dueDate: Date; custasJudiciais?: number }>,
  taxas: TaxasCondominio
): BreakdownValor {
  const resultado: BreakdownValor = {
    valorOriginal: 0,
    juros: 0,
    multa: 0,
    honorarios: 0,
    custasJudiciais: 0,
    correcaoMonetaria: 0,
    valorTotal: 0,
    mesesAtraso: 0,
  };
  
  for (const cobranca of cobrancas) {
    const breakdown = calcularValorDevido(cobranca.amount, cobranca.dueDate, taxas, cobranca.custasJudiciais || 0);
    resultado.valorOriginal += breakdown.valorOriginal;
    resultado.juros += breakdown.juros;
    resultado.multa += breakdown.multa;
    resultado.honorarios += breakdown.honorarios;
    resultado.custasJudiciais += breakdown.custasJudiciais;
    resultado.correcaoMonetaria += breakdown.correcaoMonetaria;
    resultado.valorTotal += breakdown.valorTotal;
    resultado.mesesAtraso = Math.max(resultado.mesesAtraso, breakdown.mesesAtraso);
  }
  
  return resultado;
}

// ─── Correção monetária por índice oficial (BCB) ─────────────────────────────

export type IndiceCorrecao = "IPCA" | "IGP-M" | "INPC" | "IGP-DI";
export const INDICES_CORRECAO: IndiceCorrecao[] = ["IPCA", "IGP-M", "INPC", "IGP-DI"];

/** Variação mensal (%) de um índice. mesReferencia no formato YYYY-MM-01. */
export interface IndiceMensal {
  mesReferencia: string;
  valor: number;
}

/** Séries mensais por índice, como devolvidas pelo servidor. */
export type SeriesIndices = Partial<Record<IndiceCorrecao, IndiceMensal[]>>;

/** Campos do condomínio que decidem a correção. */
export interface ConfigCorrecaoCondominio {
  indiceCorrecao?: string | null;
  aplicarCorrecaoAuto?: number | boolean | null;
}

function mesReferenciaDe(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

/**
 * Índice que deve corrigir as cobranças do condomínio, ou null quando a
 * correção automática está desligada (vale então o percentual fixo).
 */
export function indiceAutomaticoDoCondominio(cfg: ConfigCorrecaoCondominio | null | undefined): IndiceCorrecao | null {
  if (!cfg || !cfg.aplicarCorrecaoAuto) return null;
  const indice = cfg.indiceCorrecao;
  return INDICES_CORRECAO.includes(indice as IndiceCorrecao) ? (indice as IndiceCorrecao) : null;
}

/**
 * Correção acumulada (produto dos fatores mensais) do mês do vencimento até o
 * mês corrente, usando somente os meses existentes na série. Mesmo critério
 * histórico de server/bcb-api.ts.
 */
export function calcularCorrecaoPorIndice(
  valorOriginal: number,
  dataVencimento: Date,
  serie: IndiceMensal[],
  hoje: Date = new Date()
): number {
  const vencimento = new Date(dataVencimento);
  if (!Number.isFinite(vencimento.getTime()) || vencimento >= hoje) return 0;
  const inicio = mesReferenciaDe(vencimento);
  const fim = mesReferenciaDe(hoje);
  let fator = 1;
  for (const ponto of serie) {
    if (ponto.mesReferencia >= inicio && ponto.mesReferencia <= fim) {
      fator *= 1 + Number(ponto.valor) / 100;
    }
  }
  return Math.max(0, valorOriginal * (fator - 1));
}

/**
 * Igual a calcularValorDevido, mas quando o condomínio usa correção automática
 * substitui o percentual fixo pela correção do índice e recalcula os honorários
 * sobre a base corrigida (regra já aplicada em server/db-cobrancas.ts).
 */
export function calcularValorDevidoComIndice(
  valorOriginal: number,
  dataVencimento: Date,
  taxas: TaxasCondominio,
  custasJudiciais: number,
  condominio: ConfigCorrecaoCondominio | null | undefined,
  series: SeriesIndices | null | undefined,
  hoje: Date = new Date()
): BreakdownValor {
  const breakdown = calcularValorDevido(valorOriginal, dataVencimento, taxas, custasJudiciais);
  const indice = indiceAutomaticoDoCondominio(condominio);
  if (!indice) return breakdown;
  const correcao = calcularCorrecaoPorIndice(valorOriginal, dataVencimento, series?.[indice] ?? [], hoje);
  const base = valorOriginal + breakdown.juros + breakdown.multa + correcao;
  const honorarios = breakdown.mesesAtraso > 0 ? base * (taxas.taxaHonorarios / 100) : 0;
  return {
    ...breakdown,
    honorarios,
    correcaoMonetaria: correcao,
    valorTotal: valorOriginal + breakdown.juros + breakdown.multa + honorarios + custasJudiciais + correcao,
  };
}

/** Situação da série: vazia, desatualizada (último mês mais de 2 meses atrás) ou ok. */
export function situacaoSerieIndice(serie: IndiceMensal[] | undefined, hoje: Date = new Date()): {
  situacao: "vazia" | "desatualizada" | "ok";
  ultimoMes: string | null;
} {
  if (!serie || serie.length === 0) return { situacao: "vazia", ultimoMes: null };
  const ultimoMes = serie.reduce((max, p) => (p.mesReferencia > max ? p.mesReferencia : max), serie[0].mesReferencia);
  const limite = mesReferenciaDe(new Date(hoje.getFullYear(), hoje.getMonth() - 2, 1));
  return { situacao: ultimoMes < limite ? "desatualizada" : "ok", ultimoMes };
}
