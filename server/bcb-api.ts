/**
 * Compatibilidade: correção monetária de um valor pelo índice local (indicesBCB).
 * A sincronização com o Banco Central e a leitura das séries ficam em ./indices-bcb.
 * Para muitas cobranças, prefira carregarSeriesIndices() + calcularValorDevidoComIndice().
 */

import { calcularCorrecaoPorIndice, INDICES_CORRECAO, type IndiceCorrecao } from "../shared/calculos";
import { carregarSeriesIndices } from "./indices-bcb";

export async function calcularCorrecaoBCB(
  valorOriginal: number,
  dataVencimento: Date,
  indice: string
): Promise<number> {
  if (!INDICES_CORRECAO.includes(indice as IndiceCorrecao)) return 0;
  try {
    const series = await carregarSeriesIndices();
    const serie = series[indice as IndiceCorrecao] ?? [];
    if (serie.length === 0) console.warn(`[Indices] Nenhum índice ${indice} na tabela indicesBCB; correção = 0.`);
    return calcularCorrecaoPorIndice(valorOriginal, dataVencimento, serie);
  } catch (error) {
    console.error("Erro ao calcular correção BCB, usando 0:", error);
    return 0;
  }
}
