/**
 * Composição do valor de um acordo a partir da base dos títulos, em centavos.
 *
 * total antes do parcelamento = base dos títulos − desconto − crédito de acordo anterior
 *                               + custas avulsas + outras despesas + taxa de cobrança
 *
 * Crédito de acordo anterior: o que o devedor já pagou em acordo quebrado das
 * mesmas dívidas (elas voltam com o valor original; ver shared/credito-acordo.ts).
 *
 * Cada parcela é arredondada para centavos uma única vez e o total é a soma
 * dessas parcelas inteiras: o que fica gravado sempre fecha com o que é cobrado.
 */
export interface ComposicaoAcordoCentavos {
  baseTitulos: number;
  desconto: number;
  custasAvulsas: number;
  outrasDespesas: number;
  taxaCobranca: number;
  creditoAnterior: number;
  totalAntesDoParcelamento: number;
}

/** Converte reais (com frações de centavo) em centavos; valor inválido ou negativo vira 0. */
export function reaisParaCentavos(valor: number): number {
  if (!Number.isFinite(valor) || valor <= 0) return 0;
  // Remove o ruído de ponto flutuante antes de arredondar (ex.: 0.1 + 0.2).
  return Math.round(Math.round(valor * 1e6) / 1e4);
}

export function calcularComposicaoAcordo(input: {
  baseTitulosCentavos: number;
  descontoReais: number;
  custasAvulsasReais: number;
  outrasDespesasReais: number;
  taxaCobrancaReais: number;
  /** Já em centavos (vem do servidor). */
  creditoAnteriorCentavos?: number;
}): ComposicaoAcordoCentavos {
  const baseTitulos = Number.isSafeInteger(input.baseTitulosCentavos) && input.baseTitulosCentavos > 0
    ? input.baseTitulosCentavos
    : 0;
  // O desconto nunca passa da base dos títulos (mesma regra de antes: total dos títulos não fica negativo).
  const desconto = Math.min(reaisParaCentavos(input.descontoReais), baseTitulos);
  const custasAvulsas = reaisParaCentavos(input.custasAvulsasReais);
  const outrasDespesas = reaisParaCentavos(input.outrasDespesasReais);
  const taxaCobranca = reaisParaCentavos(input.taxaCobrancaReais);
  const antesDoCredito = baseTitulos - desconto + custasAvulsas + outrasDespesas + taxaCobranca;
  const creditoInformado = Number.isSafeInteger(input.creditoAnteriorCentavos) && (input.creditoAnteriorCentavos as number) > 0
    ? (input.creditoAnteriorCentavos as number) : 0;
  // O crédito nunca deixa o total negativo (a tela e o servidor recusam total zerado).
  const creditoAnterior = Math.min(creditoInformado, antesDoCredito);
  return {
    baseTitulos,
    desconto,
    custasAvulsas,
    outrasDespesas,
    taxaCobranca,
    creditoAnterior,
    totalAntesDoParcelamento: antesDoCredito - creditoAnterior,
  };
}

/** Campos da composição gravados no acordo (centavos). `null` = acordo anterior ao registro. */
export interface ComposicaoAcordoRegistrada {
  descontoValor: number | null;
  descontoPercentual: string | number | null;
  custasAvulsasValor: number | null;
  outrasDespesasValor: number | null;
  taxaCobrancaValor: number | null;
  /** Valor já pago em acordo quebrado das mesmas dívidas (null/0 = nenhum). */
  creditoAnteriorValor?: number | null;
}

/**
 * Explica a diferença entre a base dos títulos e o total negociado.
 * Com a composição gravada, separa desconto, acréscimos e o que sobra (juros do
 * parcelamento ou arredondamento das parcelas). Sem ela, informa só a diferença.
 */
export function explicarDiferencaAcordo(input: {
  baseTitulos: number | null;
  totalNegociado: number;
  composicao?: Partial<ComposicaoAcordoRegistrada> | null;
}): {
  registrada: boolean;
  diferenca: number | null;
  desconto: number | null;
  creditoAnterior: number | null;
  acrescimos: number | null;
  ajusteParcelamento: number | null;
} {
  const c = input.composicao;
  const registrada = !!c && Number.isSafeInteger(c.descontoValor) && (c.descontoValor as number) >= 0;
  if (input.baseTitulos == null) {
    return { registrada, diferenca: null, desconto: registrada ? (c!.descontoValor as number) : null, creditoAnterior: null, acrescimos: null, ajusteParcelamento: null };
  }
  const diferenca = input.totalNegociado - input.baseTitulos;
  if (!registrada) return { registrada, diferenca, desconto: null, creditoAnterior: null, acrescimos: null, ajusteParcelamento: null };
  const desconto = c!.descontoValor as number;
  const creditoAnterior = Number.isSafeInteger(c!.creditoAnteriorValor) && (c!.creditoAnteriorValor as number) > 0 ? (c!.creditoAnteriorValor as number) : 0;
  const acrescimos = (c!.custasAvulsasValor ?? 0) + (c!.outrasDespesasValor ?? 0) + (c!.taxaCobrancaValor ?? 0);
  return {
    registrada,
    diferenca,
    desconto,
    creditoAnterior,
    acrescimos,
    ajusteParcelamento: input.totalNegociado - (input.baseTitulos - desconto - creditoAnterior + acrescimos),
  };
}

function reais(centavos: number): string {
  const negativo = centavos < 0;
  const abs = Math.abs(Math.round(centavos));
  const inteiro = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negativo ? "-" : ""}R$ ${inteiro},${String(abs % 100).padStart(2, "0")}`;
}

/**
 * Frase que explica, no boleto e no demonstrativo, como a base dos títulos virou o total negociado.
 * Retorna null quando não há o que explicar (sem base ou sem diferença e sem composição).
 */
export function textoComposicaoAcordo(input: {
  baseTitulos: number | null;
  totalNegociado: number;
  composicao?: Partial<ComposicaoAcordoRegistrada> | null;
}): string | null {
  const e = explicarDiferencaAcordo(input);
  if (input.baseTitulos == null || e.diferenca == null) return null;
  if (!e.registrada) {
    if (e.diferenca === 0) return null;
    return `Diferença entre a base dos títulos e o total negociado: ${e.diferenca > 0 ? "+" : ""}${reais(e.diferenca)} ` +
      "(desconto ou acréscimos não discriminados neste acordo).";
  }
  const partes = [`Base dos títulos ${reais(input.baseTitulos)}`];
  if (e.desconto! > 0) partes.push(`- desconto concedido ${reais(e.desconto!)}`);
  if (e.creditoAnterior! > 0) partes.push(`- valor já pago em acordo anterior ${reais(e.creditoAnterior!)}`);
  if (e.acrescimos! > 0) partes.push(`+ custas, despesas e taxa ${reais(e.acrescimos!)}`);
  if (e.ajusteParcelamento !== 0) {
    partes.push(`${e.ajusteParcelamento! > 0 ? "+" : "-"} juros/arredondamento do parcelamento ${reais(Math.abs(e.ajusteParcelamento!))}`);
  }
  if (partes.length === 1) return null;
  return `Composição: ${partes.join(" ")} = total negociado ${reais(input.totalNegociado)}.`;
}
