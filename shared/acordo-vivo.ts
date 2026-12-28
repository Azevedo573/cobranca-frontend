/**
 * Acordo "vivo": ainda pode receber pagamento e prende suas dívidas.
 *
 * Regra de negócio: acordo quebrado (dataQuebra preenchida) é histórico. As
 * dívidas voltam com o valor original + encargos e o que já foi pago vira
 * crédito no próximo acordo (ver shared/credito-acordo.ts). "inadimplente" sem
 * dataQuebra é legado e continua vivo.
 */
export const STATUS_ACORDO_VIVO = ["ativo", "inadimplente"] as const;

export function acordoVivo(a: { status: string; dataQuebra?: Date | string | null }): boolean {
  return a.status === "ativo" || (a.status === "inadimplente" && a.dataQuebra == null);
}

export function acordoQuebrado(a: { dataQuebra?: Date | string | null }): boolean {
  return a.dataQuebra != null;
}
