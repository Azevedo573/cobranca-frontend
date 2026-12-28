/**
 * Crédito de acordo quebrado (valores em centavos).
 *
 * Regra de negócio: ao quebrar um acordo, as dívidas voltam com o valor original
 * + encargos. No próximo acordo dessas dívidas, o que já foi pago no acordo
 * quebrado é descontado automaticamente. O crédito é derivado dos acordos
 * quebrados (não é um saldo consumível): como cada quebra devolve as dívidas ao
 * valor original, o crédito de uma cadeia de quebras é a soma do que foi pago em
 * todas elas.
 *
 * Quando o novo acordo leva só parte das dívidas de um acordo quebrado, recebe a
 * parte proporcional ao valor original dessas dívidas naquele acordo.
 */
export interface AcordoQuebradoCredito {
  acordoId: number;
  /** Soma das parcelas pagas do acordo quebrado. */
  valorPago: number;
  /** Parte de honorários contida nas parcelas pagas. */
  honorariosRecebidos: number;
  vinculos: Array<{ cobrancaId: number; valorOriginal: number }>;
}

export interface OrigemCredito {
  acordoId: number;
  valor: number;
  honorarios: number;
  /** true quando o novo acordo leva só parte das dívidas do acordo quebrado. */
  parcial: boolean;
}

export interface CreditoAnterior {
  valor: number;
  honorarios: number;
  origens: OrigemCredito[];
}

const inteiro = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

export function calcularCreditoAnterior(cobrancaIds: number[], quebrados: AcordoQuebradoCredito[]): CreditoAnterior {
  const selecionadas = new Set(cobrancaIds);
  const origens: OrigemCredito[] = [];
  for (const q of [...quebrados].sort((a, b) => a.acordoId - b.acordoId)) {
    if (!inteiro(q.valorPago) || q.valorPago === 0) continue;
    const vinculos = q.vinculos.filter((v, i, todos) => todos.findIndex((x) => x.cobrancaId === v.cobrancaId) === i);
    const dentro = vinculos.filter((v) => selecionadas.has(v.cobrancaId));
    if (!dentro.length) continue;
    const total = vinculos.reduce((s, v) => s + (inteiro(v.valorOriginal) ? v.valorOriginal : 0), 0);
    const parte = dentro.reduce((s, v) => s + (inteiro(v.valorOriginal) ? v.valorOriginal : 0), 0);
    const integral = dentro.length === vinculos.length;
    // Sem valor original registrado, divide pelo número de dívidas.
    const [num, den] = integral ? [1, 1] : total > 0 ? [parte, total] : [dentro.length, vinculos.length];
    const valor = Math.round((q.valorPago * num) / den);
    const honorarios = Math.min(valor, Math.round(((inteiro(q.honorariosRecebidos) ? q.honorariosRecebidos : 0) * num) / den));
    if (valor > 0) origens.push({ acordoId: q.acordoId, valor, honorarios, parcial: !integral });
  }
  return {
    valor: origens.reduce((s, o) => s + o.valor, 0),
    honorarios: origens.reduce((s, o) => s + o.honorarios, 0),
    origens,
  };
}
