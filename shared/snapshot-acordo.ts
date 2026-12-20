export interface ValoresBaseAcordo {
  principal: number;
  juros: number;
  multa: number;
  correcao: number;
  honorarios: number;
  valorAtualizado: number;
  descricao?: string;
}

/**
 * O snapshot é memória da composição consolidada quando o acordo foi celebrado.
 * Ele não é uma composição proporcional da parcela e não altera o valor do título.
 */
export function criarSnapshotBaseAcordo(valores: ValoresBaseAcordo) {
  return {
    snapshotPrincipal: valores.principal,
    snapshotJuros: valores.juros,
    snapshotMulta: valores.multa,
    snapshotCorrecao: valores.correcao,
    snapshotHonorarios: valores.honorarios,
    snapshotValorAtualizado: valores.valorAtualizado,
    snapshotDescricao: valores.descricao,
  };
}

/** Valores de um título calculados na tela de acordo, em reais (com frações de centavo). */
export interface TituloCalculadoAcordo {
  valorOriginal: number;
  juros: number;
  multa: number;
  corMonetaria: number;
  honorario: number;
  custasJudiciais: number;
  total: number;
}

/**
 * Consolida os títulos selecionados em centavos para o snapshot.
 *
 * Arredondar cada parte separadamente fazia a soma das partes passar do total
 * arredondado em 1 ou 2 centavos (ex.: acordo #21: partes R$ 2.288,97 e total
 * R$ 2.288,96), e o boleto mostrava "Não disponível". Aqui o total é o
 * arredondamento do total exato, e os centavos são distribuídos entre as
 * partes pelo maior resto: as partes (com as custas, que não têm campo
 * próprio no snapshot) somam exatamente o total, e cada uma fica a no máximo
 * 1 centavo do seu arredondamento individual.
 */
export function valoresBaseDosTitulos(titulos: TituloCalculadoAcordo[], descricao?: string): ValoresBaseAcordo {
  // Remove ruído de ponto flutuante (ex.: 2009.99 * 100 = 200998.99999999997).
  const limpar = (v: number) => Math.round(v * 1e6) / 1e6;
  const soma = (campo: keyof TituloCalculadoAcordo) => limpar(titulos.reduce((s, t) => s + (Number(t[campo]) || 0), 0) * 100);
  const exatos = [soma("valorOriginal"), soma("juros"), soma("multa"), soma("corMonetaria"), soma("honorario"), soma("custasJudiciais")];
  const valorAtualizado = Math.round(soma("total"));
  const centavos = exatos.map(Math.floor);
  let faltam = valorAtualizado - centavos.reduce((s, v) => s + v, 0);
  const ordem = exatos.map((v, i) => ({ i, resto: v - Math.floor(v) })).sort((a, b) => b.resto - a.resto || a.i - b.i);
  const conciliavel = faltam >= 0 && faltam <= ordem.length;
  if (conciliavel) {
    for (const { i } of ordem) { if (faltam <= 0) break; centavos[i] += 1; faltam -= 1; }
  }
  // Fora do esperado (ex.: total limitado a zero em algum título), mantém o arredondamento individual.
  const partes = conciliavel ? centavos : exatos.map(Math.round);
  const [principal, juros, multa, correcao, honorarios] = partes;
  return { principal, juros, multa, correcao, honorarios, valorAtualizado, descricao };
}
