import { useCallback } from "react";
import { trpc } from "@/lib/trpc";
import {
  calcularValorDevidoComIndice,
  indiceAutomaticoDoCondominio,
  situacaoSerieIndice,
  type BreakdownValor,
  type ConfigCorrecaoCondominio,
  type TaxasCondominio,
} from "../../../shared/calculos";

/**
 * Cálculo do valor devido igual ao do servidor: quando o condomínio usa correção
 * automática, aplica o índice oficial (IPCA, IGP-M…) em vez do percentual fixo.
 */
export function useCalculoValorDevido(condominio: ConfigCorrecaoCondominio | null | undefined) {
  const indice = indiceAutomaticoDoCondominio(condominio);
  const { data: series } = trpc.indices.series.useQuery(undefined, {
    enabled: indice !== null,
    staleTime: 10 * 60 * 1000,
  });

  const calcular = useCallback(
    (valorOriginal: number, dataVencimento: Date, taxas: TaxasCondominio, custasJudiciais = 0): BreakdownValor =>
      calcularValorDevidoComIndice(valorOriginal, dataVencimento, taxas, custasJudiciais, condominio, series),
    [condominio, series],
  );

  const situacao = indice ? situacaoSerieIndice(series?.[indice]) : null;
  return {
    calcular,
    indice,
    /** Só informa quando a série já foi carregada (evita aviso falso no carregamento). */
    situacaoIndice: indice && series ? situacao : null,
  };
}
