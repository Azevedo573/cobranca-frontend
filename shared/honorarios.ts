/**
 * Honorários contidos em uma parcela de acordo (valores em centavos).
 *
 * Regra proporcional: cada parcela carrega a mesma proporção de honorários
 * que a dívida tinha na formalização (snapshotHonorarios / snapshotValorAtualizado).
 * Assim o desconto do acordo reduz os honorários na mesma proporção.
 *
 * A proporção vale tanto para snapshots agregados (o mesmo valor repetido em
 * todas as parcelas) quanto para os antigos rateados por parcela.
 * Devolve null quando a parcela não tem composição utilizável.
 */
export function honorariosDaParcela(parcela: {
  amount: number | null | undefined;
  snapshotHonorarios: number | null | undefined;
  snapshotValorAtualizado: number | null | undefined;
}): number | null {
  const { amount, snapshotHonorarios: h, snapshotValorAtualizado: total } = parcela;
  if (
    typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 ||
    typeof h !== "number" || !Number.isFinite(h) || h < 0 ||
    typeof total !== "number" || !Number.isFinite(total) || total <= 0 ||
    h > total
  ) {
    return null;
  }
  return Math.round((amount * h) / total);
}

export interface ResumoHonorarios {
  /** Soma dos honorários das parcelas com composição. */
  honorarios: number;
  /** Soma do valor das parcelas consideradas (com ou sem composição). */
  valor: number;
  /** Parcelas sem composição: entram em `valor`, mas não em `honorarios`. */
  semComposicao: number;
}

export function somarHonorarios(
  parcelas: Array<Parameters<typeof honorariosDaParcela>[0]>
): ResumoHonorarios {
  let honorarios = 0;
  let valor = 0;
  let semComposicao = 0;
  for (const p of parcelas) {
    valor += Number(p.amount ?? 0);
    const h = honorariosDaParcela(p);
    if (h === null) semComposicao += 1;
    else honorarios += h;
  }
  return { honorarios, valor, semComposicao };
}
