/**
 * Regra do desconto no acordo (valores em centavos):
 * - honorários nunca recebem desconto;
 * - o desconto (percentual ou em R$) só abate juros, multa e correção monetária;
 * - desconto sobre o valor original só quando a assembleia aprovou (data + ata).
 * O percentual incide sobre a mesma base que limita o desconto.
 */
export interface EncargosDoAcordo {
  principal: number;
  juros: number;
  multa: number;
  correcao: number;
}

export function baseDoDesconto(e: EncargosDoAcordo, aprovadoEmAssembleia: boolean): number {
  const encargos = Math.max(0, e.juros) + Math.max(0, e.multa) + Math.max(0, e.correcao);
  return encargos + (aprovadoEmAssembleia ? Math.max(0, e.principal) : 0);
}

/** Desconto pedido (percentual sobre a base + valor em R$), em centavos, sem limitar. */
export function descontoPedido(base: number, percentual: number, valorCentavos: number): number {
  const pct = Number.isFinite(percentual) && percentual > 0 ? percentual : 0;
  const valor = Number.isFinite(valorCentavos) && valorCentavos > 0 ? valorCentavos : 0;
  return Math.round((pct / 100) * base) + Math.round(valor);
}

export function problemaDoDesconto(desconto: number, e: EncargosDoAcordo, aprovadoEmAssembleia: boolean): string | null {
  if (desconto <= 0) return null;
  const limite = baseDoDesconto(e, aprovadoEmAssembleia);
  if (desconto <= limite) return null;
  const reais = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;
  return aprovadoEmAssembleia
    ? `O desconto (${reais(desconto)}) passa do valor original + juros, multa e correção (${reais(limite)}). Honorários não têm desconto.`
    : `O desconto (${reais(desconto)}) passa de juros, multa e correção (${reais(limite)}). Honorários não têm desconto; desconto no valor original só com aprovação da assembleia.`;
}

/** Status de cobrança que podem entrar num acordo novo. */
export const STATUS_COBRANCA_ACORDAVEL = ["pendente", "em_cobranca", "em_negociacao", "suspenso", "judicial"] as const;

/** Etiqueta "Judicial": dívida ajuizada (status atual ou marcada ao entrar em acordo). */
export function dividaAjuizada(c: { status: string; ajuizada?: boolean | number | null }): boolean {
  return c.status === "judicial" || !!c.ajuizada;
}
