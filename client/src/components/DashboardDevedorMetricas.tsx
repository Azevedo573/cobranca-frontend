import { cn } from "@/lib/utils";
import { formatarMoeda } from "../../../shared/calculos";

interface MetricaProps {
  titulo: string;
  valor: string | number;
  subtitulo?: string;
  /** Cor do número, só quando ela diz algo (atenção ou alerta). */
  tom?: "normal" | "destaque" | "atencao" | "alerta" | "bom";
}

const COR_TOM: Record<NonNullable<MetricaProps["tom"]>, string> = {
  normal: "text-foreground",
  destaque: "text-primary",
  atencao: "text-st-vencendo",
  alerta: "text-st-critico",
  bom: "text-st-acordo",
};

function CardMetrica({ titulo, valor, subtitulo, tom = "normal" }: MetricaProps) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <p className="text-sm text-muted-foreground">{titulo}</p>
      <p className={cn("mt-0.5 text-2xl font-bold tabular-nums tracking-tight", COR_TOM[tom])}>{valor}</p>
      {subtitulo && <p className="mt-0.5 text-xs text-muted-foreground">{subtitulo}</p>}
    </div>
  );
}

interface DashboardDevedorMetricasProps {
  valorTotalDevido: number;
  valorOriginal: number;
  numeroCobrancas: number;
  cobrancasPendentes: number;
  /** Cobranças não pagas e não canceladas (inclui "em cobrança"). */
  cobrancasEmAberto?: number;
  cobrancasEmAcordo: number;
  cobrancasPagas: number;
  tentativasTotal: number;
  tentativasUltimos30Dias: number;
  diasDesdeUltimaTentativa: number | null;
  taxaRecuperacao: number;
}

export function DashboardDevedorMetricas({
  valorTotalDevido,
  valorOriginal,
  numeroCobrancas,
  cobrancasPendentes,
  cobrancasEmAberto,
  cobrancasEmAcordo,
  cobrancasPagas,
  tentativasTotal,
  tentativasUltimos30Dias,
  diasDesdeUltimaTentativa,
  taxaRecuperacao,
}: DashboardDevedorMetricasProps) {
  const jurosAcumulados = valorTotalDevido - valorOriginal;
  const percentualJuros = valorOriginal > 0 ? ((jurosAcumulados / valorOriginal) * 100).toFixed(1) : "0.0";

  const ultima =
    diasDesdeUltimaTentativa === null
      ? "Nunca"
      : diasDesdeUltimaTentativa === 0
      ? "Hoje"
      : `Há ${diasDesdeUltimaTentativa} ${diasDesdeUltimaTentativa === 1 ? "dia" : "dias"}`;

  return (
    <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
      <CardMetrica
        titulo="Valor total devido"
        valor={formatarMoeda(valorTotalDevido)}
        subtitulo={`${formatarMoeda(jurosAcumulados)} em encargos (+${percentualJuros}%)`}
        tom="destaque"
      />
      <CardMetrica
        titulo="Cobranças ativas"
        valor={`${cobrancasEmAberto ?? cobrancasPendentes} de ${numeroCobrancas}`}
        subtitulo={cobrancasEmAcordo > 0 ? `Mais ${cobrancasEmAcordo} parcela(s) de acordo em aberto` : "Nenhum acordo em andamento"}
      />
      <CardMetrica
        titulo="Taxa de recuperação"
        valor={`${taxaRecuperacao.toFixed(1)}%`}
        subtitulo={`${cobrancasPagas} de ${numeroCobrancas} cobranças pagas`}
        tom={taxaRecuperacao >= 50 ? "bom" : "normal"}
      />
      <CardMetrica
        titulo="Última tentativa"
        valor={ultima}
        subtitulo={`${tentativasUltimos30Dias} tentativas nos últimos 30 dias`}
        tom={diasDesdeUltimaTentativa === null || diasDesdeUltimaTentativa > 30 ? "alerta" : diasDesdeUltimaTentativa > 7 ? "atencao" : "normal"}
      />
    </div>
  );
}
