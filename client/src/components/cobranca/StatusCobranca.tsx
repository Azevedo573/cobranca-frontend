import { cn } from "@/lib/utils";

/**
 * Cores de status da cobrança: uma cor por etapa, igual em todas as telas.
 * As cores vêm dos tokens --st-* em index.css (claro e escuro).
 */
export type EtapaCobranca =
  | "vencendo"
  | "atraso"
  | "critico"
  | "acordo"
  | "juridico"
  | "pago"
  | "neutro";

const ETAPA_CLASSES: Record<EtapaCobranca, { badge: string; bar: string; text: string }> = {
  vencendo: { badge: "bg-st-vencendo/12 text-st-vencendo border-st-vencendo/30", bar: "bg-st-vencendo", text: "text-st-vencendo" },
  atraso: { badge: "bg-st-atraso/12 text-st-atraso border-st-atraso/30", bar: "bg-st-atraso", text: "text-st-atraso" },
  critico: { badge: "bg-st-critico/12 text-st-critico border-st-critico/30", bar: "bg-st-critico", text: "text-st-critico" },
  acordo: { badge: "bg-st-acordo/12 text-st-acordo border-st-acordo/30", bar: "bg-st-acordo", text: "text-st-acordo" },
  juridico: { badge: "bg-st-juridico/10 text-st-juridico border-st-juridico/30", bar: "bg-st-juridico", text: "text-st-juridico" },
  pago: { badge: "bg-st-pago/12 text-st-pago border-st-pago/30", bar: "bg-st-pago", text: "text-st-pago" },
  neutro: { badge: "bg-st-neutro/10 text-st-neutro border-st-neutro/30", bar: "bg-st-neutro", text: "text-st-neutro" },
};

export function classesEtapa(etapa: EtapaCobranca) {
  return ETAPA_CLASSES[etapa];
}

/** Etapa pelo número de dias em atraso. */
export function etapaPorDias(dias: number): EtapaCobranca {
  if (dias <= 30) return "vencendo";
  if (dias <= 90) return "atraso";
  return "critico";
}

/** Status gravados no banco (cobranças, devedores, acordos, parcelas, boletos) → rótulo e etapa. */
const STATUS: Record<string, { label: string; etapa: EtapaCobranca }> = {
  // cobranças
  pendente: { label: "Pendente", etapa: "atraso" },
  em_cobranca: { label: "Em cobrança", etapa: "atraso" },
  em_negociacao: { label: "Em negociação", etapa: "vencendo" },
  acordo: { label: "Acordo", etapa: "acordo" },
  em_acordo: { label: "Em acordo", etapa: "acordo" },
  acordo_atrasado: { label: "Acordo atrasado", etapa: "critico" },
  judicial: { label: "Jurídico", etapa: "juridico" },
  suspenso: { label: "Suspenso", etapa: "neutro" },
  cancelado: { label: "Cancelado", etapa: "neutro" },
  pago: { label: "Pago", etapa: "pago" },
  // devedores e acordos
  ativo: { label: "Ativo", etapa: "atraso" },
  inadimplente: { label: "Inadimplente", etapa: "critico" },
  // parcelas
  atrasado: { label: "Atrasado", etapa: "critico" },
};

export function infoStatus(status: string | null | undefined) {
  if (!status) return { label: "-", etapa: "neutro" as EtapaCobranca };
  return STATUS[status] ?? { label: status.replace(/_/g, " "), etapa: "neutro" as EtapaCobranca };
}

interface StatusCobrancaProps {
  status: string | null | undefined;
  /** Troca o rótulo padrão (ex.: "Ativo" num acordo é "Em dia"). */
  label?: string;
  /** Força a etapa de cor quando o mesmo status significa coisas diferentes por tela. */
  etapa?: EtapaCobranca;
  className?: string;
}

export function StatusCobranca({ status, label, etapa, className }: StatusCobrancaProps) {
  const info = infoStatus(status);
  const e = etapa ?? info.etapa;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium",
        ETAPA_CLASSES[e].badge,
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", ETAPA_CLASSES[e].bar)} aria-hidden />
      {label ?? info.label}
    </span>
  );
}

interface ReguaAtrasoProps {
  /** Data de vencimento mais antiga em aberto. */
  vencimento?: Date | string | null;
  /** Ou os dias de atraso já calculados. */
  dias?: number;
  /** Quando a dívida está em acordo ou no jurídico, a régua mostra essa etapa. */
  etapa?: EtapaCobranca;
  /** Dias que enchem a régua. Padrão: 180. */
  limite?: number;
  className?: string;
}

/**
 * Régua de atraso: barra que mostra quanto tempo a dívida já andou desde o vencimento.
 * Até 30 dias âmbar, 31 a 90 laranja, mais de 90 vermelho.
 */
export function ReguaAtraso({ vencimento, dias, etapa, limite = 180, className }: ReguaAtrasoProps) {
  const d =
    dias ??
    (vencimento ? Math.max(0, Math.floor((Date.now() - new Date(vencimento).getTime()) / 86400000)) : 0);
  if (d <= 0 && !etapa) {
    return <span className={cn("text-xs text-muted-foreground", className)}>Em dia</span>;
  }
  const e = etapa ?? etapaPorDias(d);
  const pct = Math.min(100, Math.max(4, (d / limite) * 100));
  const texto = d === 1 ? "1 dia" : `${d} dias`;
  return (
    <div className={cn("flex min-w-[7.5rem] items-center gap-2", className)} title={`${texto} desde o vencimento`}>
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        <div className={cn("absolute inset-y-0 left-0 rounded-full", ETAPA_CLASSES[e].bar)} style={{ width: `${pct}%` }} />
      </div>
      <span className={cn("w-14 text-right text-xs font-medium tabular-nums", ETAPA_CLASSES[e].text)}>{texto}</span>
    </div>
  );
}
