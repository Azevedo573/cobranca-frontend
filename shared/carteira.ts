/**
 * Carteira em aberto por tempo de atraso.
 *
 * Usado no painel (servidor agrega) e na lista de cobranças (filtro por faixa),
 * para que os dois contem a mesma cobrança na mesma faixa.
 */

export type FaixaCarteiraId = "a_vencer" | "ate_30" | "ate_90" | "ate_180" | "mais_180" | "juridico";

export const FAIXAS_CARTEIRA: ReadonlyArray<{ id: FaixaCarteiraId; label: string }> = [
  { id: "a_vencer", label: "A vencer" },
  { id: "ate_30", label: "1 a 30 dias" },
  { id: "ate_90", label: "31 a 90 dias" },
  { id: "ate_180", label: "91 a 180 dias" },
  { id: "mais_180", label: "Mais de 180 dias" },
  { id: "juridico", label: "No jurídico" },
];

/**
 * Status que contam como dívida em aberto. Fora da carteira: pago, cancelado,
 * suspenso e cobranças cobertas por acordo em dia (acordo, em_acordo).
 * Acordo atrasado volta para a carteira pelo tempo de atraso da cobrança original.
 */
export const STATUS_CARTEIRA = ["pendente", "em_cobranca", "em_negociacao", "acordo_atrasado", "judicial"] as const;

const DIA_MS = 86_400_000;

/** Dias desde o vencimento, com a mesma conta da coluna Atraso (ReguaAtraso). */
export function diasDeAtraso(vencimento: Date | string, agora: number = Date.now()): number {
  return Math.floor((agora - new Date(vencimento).getTime()) / DIA_MS);
}

/**
 * Faixa da cobrança, ou null se ela não entra na carteira
 * (status fora da lista, ou sem vencimento e fora do jurídico).
 */
export function faixaDaCobranca(
  cobranca: { status: string; dueDate: Date | string | null },
  agora: number = Date.now(),
): FaixaCarteiraId | null {
  if (!(STATUS_CARTEIRA as readonly string[]).includes(cobranca.status)) return null;
  if (cobranca.status === "judicial") return "juridico";
  if (!cobranca.dueDate) return null;
  const dias = diasDeAtraso(cobranca.dueDate, agora);
  if (dias <= 0) return "a_vencer";
  if (dias <= 30) return "ate_30";
  if (dias <= 90) return "ate_90";
  if (dias <= 180) return "ate_180";
  return "mais_180";
}

export function ehFaixaCarteira(valor: string | null | undefined): valor is FaixaCarteiraId {
  return !!valor && FAIXAS_CARTEIRA.some((f) => f.id === valor);
}

export interface LinhaCarteira {
  devedorId: number;
  condominioId: number;
  amount: number;
  status: string;
  dueDate: Date | string | null;
}

export interface ResumoFaixa {
  id: FaixaCarteiraId;
  label: string;
  valor: number;
  cobrancas: number;
  unidades: number;
  /** Condomínios com mais dívida nesta faixa, do maior para o menor. */
  condominios: Array<{ condominioId: number; nome: string; valor: number; unidades: number }>;
}

export interface ResumoCarteira {
  total: number;
  unidades: number;
  condominios: number;
  faixas: ResumoFaixa[];
  /** Cobranças em aberto sem data de vencimento (ficam fora das faixas). */
  semVencimento: { valor: number; cobrancas: number };
}

/** Soma as cobranças por faixa. Valores em centavos, sem juros nem correção. */
export function agregarCarteira(
  linhas: LinhaCarteira[],
  nomesCondominio: Map<number, string>,
  agora: number = Date.now(),
  maxCondominiosPorFaixa = 8,
): ResumoCarteira {
  type Acc = { valor: number; cobrancas: number; unidades: Set<number>; porCond: Map<number, { valor: number; unidades: Set<number> }> };
  const acc = new Map<FaixaCarteiraId, Acc>();
  for (const f of FAIXAS_CARTEIRA) acc.set(f.id, { valor: 0, cobrancas: 0, unidades: new Set(), porCond: new Map() });

  const unidades = new Set<number>();
  const condominios = new Set<number>();
  const semVencimento = { valor: 0, cobrancas: 0 };
  let total = 0;

  for (const l of linhas) {
    const faixa = faixaDaCobranca(l, agora);
    if (!faixa) {
      if ((STATUS_CARTEIRA as readonly string[]).includes(l.status) && !l.dueDate) {
        semVencimento.valor += l.amount;
        semVencimento.cobrancas += 1;
      }
      continue;
    }
    const a = acc.get(faixa)!;
    a.valor += l.amount;
    a.cobrancas += 1;
    a.unidades.add(l.devedorId);
    const c = a.porCond.get(l.condominioId) ?? { valor: 0, unidades: new Set<number>() };
    c.valor += l.amount;
    c.unidades.add(l.devedorId);
    a.porCond.set(l.condominioId, c);
    total += l.amount;
    unidades.add(l.devedorId);
    condominios.add(l.condominioId);
  }

  return {
    total,
    unidades: unidades.size,
    condominios: condominios.size,
    semVencimento,
    faixas: FAIXAS_CARTEIRA.map((f) => {
      const a = acc.get(f.id)!;
      return {
        id: f.id,
        label: f.label,
        valor: a.valor,
        cobrancas: a.cobrancas,
        unidades: a.unidades.size,
        condominios: Array.from(a.porCond.entries())
          .map(([condominioId, c]) => ({
            condominioId,
            nome: nomesCondominio.get(condominioId) ?? `Condomínio ${condominioId}`,
            valor: c.valor,
            unidades: c.unidades.size,
          }))
          .sort((x, y) => y.valor - x.valor)
          .slice(0, maxCondominiosPorFaixa),
      };
    }),
  };
}
