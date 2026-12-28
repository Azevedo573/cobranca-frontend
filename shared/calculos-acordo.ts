/**
 * Funções de cálculo para acordos e parcelamentos
 */

export interface ParcelaAcordo {
  numeroParcela: number;
  valor: number;
  dataVencimento: Date;
}

export interface PlanoAcordo {
  valorTotal: number;
  valorEntrada: number;
  valorParcelado: number;
  numeroParcelas: number;
  valorParcela: number;
  parcelas: ParcelaAcordo[];
  taxaJurosAplicada: number;
}

export interface ParametrosAcordo {
  valorTotal: number;
  valorEntrada: number;
  numeroParcelas: number;
  taxaJurosMensal: number; // Percentual (ex: 1.5 para 1.5%)
  /**
   * Legado: parcela i vence em dataInicio + i meses. Prefira `primeiroVencimento`,
   * porque "data escolhida − 1 mês" estoura nos dias 29–31.
   */
  dataInicio: Date;
  /** Vencimento da 1ª parcela. Quando informado, substitui `dataInicio`. */
  primeiroVencimento?: Date;
  /** Intervalo em dias entre parcelas. Ausente = mensal (mesmo dia do mês). */
  intervaloDias?: number;
}

/**
 * Soma meses preservando o dia de referência: se o dia não existe no mês de destino,
 * usa o último dia desse mês (31/01 + 1 mês = 28/02 ou 29/02; + 2 meses = 31/03).
 * Mantém hora e fuso da data original.
 */
export function somarMesesSemEstourar(base: Date, meses: number, diaReferencia = base.getDate()): Date {
  const d = new Date(base.getTime());
  d.setDate(1);
  d.setMonth(d.getMonth() + meses);
  const ultimoDia = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(diaReferencia, ultimoDia));
  return d;
}

/** Vencimento da parcela `numero` (1 = primeira). */
export function vencimentoDaParcela(params: Pick<ParametrosAcordo, "dataInicio" | "primeiroVencimento" | "intervaloDias">, numero: number): Date {
  const intervalo = params.intervaloDias !== undefined && Number.isInteger(params.intervaloDias) && params.intervaloDias > 0
    ? params.intervaloDias : undefined;
  if (params.primeiroVencimento) {
    const primeiro = params.primeiroVencimento;
    if (intervalo) {
      const d = new Date(primeiro.getTime());
      d.setDate(d.getDate() + intervalo * (numero - 1));
      return d;
    }
    return somarMesesSemEstourar(primeiro, numero - 1);
  }
  if (intervalo) {
    const d = new Date(params.dataInicio.getTime());
    d.setDate(d.getDate() + intervalo * numero);
    return d;
  }
  return somarMesesSemEstourar(params.dataInicio, numero);
}

/**
 * Calcula o plano completo de acordo com entrada e parcelas.
 * Sem juros, a soma de entrada + parcelas é exatamente `valorTotal`
 * (a última parcela absorve a sobra de centavos da divisão).
 */
export function calcularPlanoAcordo(params: ParametrosAcordo): PlanoAcordo {
  const { valorTotal, valorEntrada, numeroParcelas, taxaJurosMensal } = params;

  // Valor que será parcelado (após entrada)
  const valorParcelado = valorTotal - valorEntrada;

  // Se não há parcelas, retorna apenas entrada
  if (numeroParcelas === 0) {
    return {
      valorTotal,
      valorEntrada,
      valorParcelado: 0,
      numeroParcelas: 0,
      valorParcela: 0,
      parcelas: [],
      taxaJurosAplicada: 0,
    };
  }

  // Valor de cada parcela (centavos inteiros).
  // Se taxaJurosMensal = 0, parcelamento simples (sem juros adicionais): o total
  // final é exatamente o valor negociado, que já inclui os encargos da dívida.
  const valores: number[] = [];
  if (taxaJurosMensal === 0) {
    const base = Math.floor(valorParcelado / numeroParcelas);
    const sobra = valorParcelado - base * numeroParcelas;
    for (let i = 1; i <= numeroParcelas; i++) valores.push(i === numeroParcelas ? base + sobra : base);
  } else {
    // Parcelamento com juros compostos (tabela Price)
    const taxaDecimal = taxaJurosMensal / 100;
    const fatorJuros = Math.pow(1 + taxaDecimal, numeroParcelas);
    const parcela = Math.round((valorParcelado * fatorJuros * taxaDecimal) / (fatorJuros - 1));
    for (let i = 1; i <= numeroParcelas; i++) valores.push(parcela);
  }

  const parcelas: ParcelaAcordo[] = valores.map((valor, indice) => ({
    numeroParcela: indice + 1,
    valor,
    dataVencimento: vencimentoDaParcela(params, indice + 1),
  }));

  return {
    valorTotal: valorEntrada + valores.reduce((soma, v) => soma + v, 0),
    valorEntrada,
    valorParcelado,
    numeroParcelas,
    valorParcela: valores[0],
    parcelas,
    taxaJurosAplicada: taxaJurosMensal,
  };
}

/**
 * Calcula desconto por pagamento à vista
 */
export function calcularDescontoAVista(valorTotal: number, percentualDesconto: number): number {
  return Math.round(valorTotal * (1 - percentualDesconto / 100));
}

/**
 * Calcula valor total com juros (sem entrada)
 */
export function calcularValorTotalComJuros(
  valorBase: number,
  numeroParcelas: number,
  taxaJurosMensal: number
): number {
  if (numeroParcelas === 0) return valorBase;

  const taxaDecimal = taxaJurosMensal / 100;
  const fatorJuros = Math.pow(1 + taxaDecimal, numeroParcelas);
  const valorParcela = (valorBase * fatorJuros * taxaDecimal) / (fatorJuros - 1);

  return Math.round(valorParcela * numeroParcelas);
}

/**
 * Formata valor em reais para exibição
 */
export function formatarMoedaAcordo(valor: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor / 100);
}

/**
 * Formata data para exibição
 */
export function formatarDataVencimento(data: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(data);
}

/**
 * Gera texto formatado do plano de acordo para compartilhar
 */
export function gerarTextoAcordo(plano: PlanoAcordo, nomeDevedor: string, condominio: string): string {
  const linhas: string[] = [];

  linhas.push("═══════════════════════════════════════");
  linhas.push("   PROPOSTA DE ACORDO DE PAGAMENTO");
  linhas.push("═══════════════════════════════════════");
  linhas.push("");
  linhas.push(`Devedor: ${nomeDevedor}`);
  linhas.push(`Condomínio: ${condominio}`);
  linhas.push(`Data: ${formatarDataVencimento(new Date())}`);
  linhas.push("");
  linhas.push("───────────────────────────────────────");
  linhas.push("RESUMO DO ACORDO");
  linhas.push("───────────────────────────────────────");
  linhas.push("");

  if (plano.valorEntrada > 0) {
    linhas.push(`💰 Entrada: ${formatarMoedaAcordo(plano.valorEntrada)}`);
  }

  if (plano.numeroParcelas > 0) {
    linhas.push(`📅 Parcelas: ${plano.numeroParcelas}x de ${formatarMoedaAcordo(plano.valorParcela)}`);
    linhas.push(`📊 Taxa de juros: ${plano.taxaJurosAplicada}% ao mês`);
  }

  linhas.push("");
  linhas.push(`💵 VALOR TOTAL: ${formatarMoedaAcordo(plano.valorTotal)}`);
  linhas.push("");

  if (plano.parcelas.length > 0) {
    linhas.push("───────────────────────────────────────");
    linhas.push("PLANO DE PAGAMENTO");
    linhas.push("───────────────────────────────────────");
    linhas.push("");

    if (plano.valorEntrada > 0) {
      linhas.push(`Entrada: ${formatarMoedaAcordo(plano.valorEntrada)} - Pagamento imediato`);
      linhas.push("");
    }

    plano.parcelas.forEach((parcela) => {
      linhas.push(
        `Parcela ${parcela.numeroParcela}/${plano.numeroParcelas}: ${formatarMoedaAcordo(parcela.valor)} - Vencimento: ${formatarDataVencimento(parcela.dataVencimento)}`
      );
    });
  }

  linhas.push("");
  linhas.push("═══════════════════════════════════════");
  linhas.push("");
  linhas.push("⚠️ Esta proposta tem validade de 7 dias.");
  linhas.push("📞 Entre em contato para formalizar o acordo.");
  linhas.push("");

  return linhas.join("\n");
}

/** Entrada em centavos: só conta com a opção "Entrada" marcada e valor positivo. */
export function entradaEmCentavos(temEntrada: boolean, valorDigitado: string): number {
  if (!temEntrada) return 0;
  const valor = parseFloat((valorDigitado || "0").replace(",", "."));
  return Number.isFinite(valor) && valor > 0 ? Math.round(Math.round(valor * 1e6) / 1e4) : 0;
}

/**
 * Frequência gravada no acordo. O banco só conhece mensal/quinzenal/semanal:
 * outros intervalos ficam como "mensal" e são descritos nas observações.
 */
export function frequenciaDoPlano(intervaloDias?: number): { frequencia: "mensal" | "quinzenal" | "semanal"; observacao: string | null } {
  if (!intervaloDias) return { frequencia: "mensal", observacao: null };
  if (intervaloDias === 7) return { frequencia: "semanal", observacao: null };
  if (intervaloDias === 15) return { frequencia: "quinzenal", observacao: null };
  return { frequencia: "mensal", observacao: `Parcelas a cada ${intervaloDias} dias.` };
}

/** Problema que impede gravar o plano (null = plano válido). */
export function problemaDoPlano(plano: PlanoAcordo): string | null {
  if (plano.valorEntrada < 0 || plano.valorEntrada >= plano.valorTotal) {
    return "A entrada precisa ser menor que o total do acordo.";
  }
  if (!plano.parcelas.length || plano.parcelas.some((p) => !Number.isSafeInteger(p.valor) || p.valor <= 0)) {
    return "Cada parcela precisa ter valor maior que zero. Reduza a entrada ou o número de parcelas.";
  }
  if (plano.parcelas.some((p) => Number.isNaN(p.dataVencimento.getTime()))) {
    return "Informe uma data de pagamento válida.";
  }
  return null;
}
