/**
 * Honorários recebidos em parcelas de acordo (valores em centavos).
 *
 * Regra: honorários não têm desconto (o desconto incide só sobre juros e
 * correção). O honorário integral do acordo é distribuído pelas parcelas na
 * proporção do valor de cada uma; quitado o acordo, a soma dá o honorário cheio.
 */

/**
 * Acordos gravados antes desta data dividiam o snapshot igualmente pelas
 * parcelas (valor / número de parcelas, sem contar a entrada); depois,
 * cada parcela passou a guardar o valor integral do acordo.
 */
export const INICIO_SNAPSHOT_INTEGRAL = new Date("2026-10-29T00:00:00Z");

const inteiroValido = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0;

export interface DadosHonorariosAcordo {
  /** snapshotHonorarios das parcelas do acordo (null onde não há snapshot). */
  snapshotsHonorarios: Array<number | null | undefined>;
  /** snapshotPrincipal de uma parcela com snapshot. */
  snapshotPrincipal: number | null | undefined;
  /** acordos.installments (parcelas sem contar a entrada). */
  installments: number | null | undefined;
  /** Soma de acordoCobrancas.valorOriginal (0 ou null quando indisponível). */
  principalVinculos: number | null | undefined;
  criadoEm: Date | null | undefined;
}

/** Honorário integral do acordo, ou null quando não há snapshot utilizável. */
export function honorariosTotaisDoAcordo(d: DadosHonorariosAcordo): number | null {
  const snaps = d.snapshotsHonorarios.filter(inteiroValido);
  if (!snaps.length) return null;
  // Snapshots divergentes entre parcelas só ocorrem em rateios antigos: somar.
  if (snaps.some(s => s !== snaps[0])) return snaps.reduce((a, b) => a + b, 0);
  const s = snaps[0];
  const n = Number.isSafeInteger(d.installments) && Number(d.installments) > 0 ? Number(d.installments) : 1;
  if (n === 1) return s;
  const principal = d.snapshotPrincipal;
  const vinculos = d.principalVinculos;
  if (inteiroValido(principal) && inteiroValido(vinculos) && vinculos > 0) {
    // Integral: snapshotPrincipal = principal dos títulos; antigo: principal / n.
    return Math.abs(principal - vinculos) <= Math.abs(principal * n - vinculos) ? s : s * n;
  }
  const criado = d.criadoEm instanceof Date ? d.criadoEm.getTime() : NaN;
  return Number.isFinite(criado) && criado < INICIO_SNAPSHOT_INTEGRAL.getTime() ? s * n : s;
}

export interface AcordoHonorarios {
  /** Honorário integral do acordo (null: sem composição). */
  honorarios: number | null;
  /** Soma do valor de todas as parcelas do acordo, em qualquer situação. */
  valorParcelas: number;
}

/** Parte dos honorários contida em uma parcela, ou null sem composição. */
export function honorariosDaParcela(amount: number | null | undefined, acordo: AcordoHonorarios | undefined): number | null {
  if (!acordo || acordo.honorarios === null || !inteiroValido(amount) || !(acordo.valorParcelas > 0)) return null;
  const h = Math.min(acordo.honorarios, acordo.valorParcelas);
  return Math.round((amount * h) / acordo.valorParcelas);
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
  parcelas: Array<{ acordoId: number; amount: number | null | undefined }>,
  acordos: Map<number, AcordoHonorarios>
): ResumoHonorarios {
  let honorarios = 0;
  let valor = 0;
  let semComposicao = 0;
  for (const p of parcelas) {
    valor += Number(p.amount ?? 0);
    const h = honorariosDaParcela(p.amount, acordos.get(p.acordoId));
    if (h === null) semComposicao += 1;
    else honorarios += h;
  }
  return { honorarios, valor, semComposicao };
}

/**
 * Honorários que este acordo ainda deve gerar: o integral menos a parte já
 * recebida em acordo quebrado das mesmas dívidas (gravada em
 * acordos.creditoAnteriorHonorarios). Evita contar o mesmo honorário duas vezes.
 */
export function honorariosLiquidosDoAcordo(total: number | null, creditoAnteriorHonorarios: number | null | undefined): number | null {
  if (total === null) return null;
  const credito = inteiroValido(creditoAnteriorHonorarios) ? creditoAnteriorHonorarios : 0;
  return Math.max(0, total - credito);
}
