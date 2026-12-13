import { useMemo, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";

type Grupo = "cobranca" | "acordo" | "pagamento" | "juridico";
type Filtro = "tudo" | Grupo;

const FILTROS: Array<{ id: Filtro; label: string }> = [
  { id: "tudo", label: "Tudo" },
  { id: "cobranca", label: "Cobrança" },
  { id: "acordo", label: "Acordos" },
  { id: "pagamento", label: "Pagamentos" },
  { id: "juridico", label: "Jurídico" },
];

/** Cor do ponto e da etiqueta de cada grupo, a partir dos tokens de status. */
const GRUPO: Record<Grupo, { label: string; ponto: string; etiqueta: string }> = {
  cobranca: { label: "Cobrança", ponto: "bg-st-atraso", etiqueta: "bg-st-atraso/12 text-st-atraso" },
  acordo: { label: "Acordo", ponto: "bg-st-pago", etiqueta: "bg-st-pago/12 text-st-pago" },
  pagamento: { label: "Pagamento", ponto: "bg-st-acordo", etiqueta: "bg-st-acordo/12 text-st-acordo" },
  juridico: { label: "Jurídico", ponto: "bg-st-juridico", etiqueta: "bg-st-juridico/10 text-st-juridico" },
};

const fmtData = (d: Date | string) =>
  new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });

interface HistoricoDevedorProps {
  devedorId: number;
  /** Quantos eventos mostrar antes do botão "Mostrar mais". */
  passo?: number;
  className?: string;
}

/**
 * Linha do tempo única do devedor: contatos, acordos, pagamentos e jurídico.
 */
export function HistoricoDevedor({ devedorId, passo = 25, className }: HistoricoDevedorProps) {
  const { data, isLoading, isError } = trpc.devedores.historico.useQuery({ id: devedorId });
  const [filtro, setFiltro] = useState<Filtro>("tudo");
  const [limite, setLimite] = useState(passo);

  const filtrados = useMemo(
    () => (data ?? []).filter((e) => filtro === "tudo" || e.grupo === filtro),
    [data, filtro],
  );
  const contagem = useMemo(() => {
    const c: Record<Filtro, number> = { tudo: 0, cobranca: 0, acordo: 0, pagamento: 0, juridico: 0 };
    for (const e of data ?? []) {
      c.tudo++;
      c[e.grupo as Grupo]++;
    }
    return c;
  }, [data]);
  const visiveis = filtrados.slice(0, limite);

  return (
    <section aria-labelledby={`historico-${devedorId}`} className={cn("rounded-xl border bg-card p-5", className)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id={`historico-${devedorId}`} className="text-base font-semibold">Histórico</h2>
        <div role="group" aria-label="Filtrar histórico" className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
            {FILTROS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filtro === f.id}
                onClick={() => {
                  setFiltro(f.id);
                  setLimite(passo);
                }}
                className={cn(
                  "h-8 rounded-md px-3 text-sm transition-colors",
                  filtro === f.id ? "bg-card font-semibold text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f.label}
                {contagem[f.id] > 0 && <span className="ml-1 text-xs tabular-nums text-muted-foreground">{contagem[f.id]}</span>}
              </button>
            ))}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : isError ? (
        <p className="text-sm text-muted-foreground">Não foi possível carregar o histórico. Recarregue a página para tentar de novo.</p>
      ) : visiveis.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {filtro === "tudo"
            ? "Nada registrado ainda. Contatos, acordos, pagamentos e andamentos do jurídico aparecem aqui."
            : "Nada deste tipo registrado para este devedor."}
        </p>
      ) : (
        <ol className="list-none">
          {visiveis.map((e, i) => {
            const g = GRUPO[e.grupo as Grupo];
            const ultimo = i === visiveis.length - 1;
            return (
              <li key={e.id} className="grid grid-cols-[4.5rem_1.25rem_minmax(0,1fr)] gap-x-2.5">
                <time dateTime={new Date(e.data).toISOString()} className="pt-px text-right text-xs tabular-nums text-muted-foreground">
                  {fmtData(e.data)}
                </time>
                <div className="flex flex-col items-center" aria-hidden="true">
                  <span className={cn("mt-1 h-3 w-3 shrink-0 rounded-full ring-[3px] ring-card", g.ponto)} />
                  {!ultimo && <span className="w-0.5 flex-1 bg-border" />}
                </div>
                <div className={cn(!ultimo && "pb-4")}>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    {e.link ? (
                      <Link href={e.link} className="text-sm font-semibold hover:underline">{e.titulo}</Link>
                    ) : (
                      <span className="text-sm font-semibold">{e.titulo}</span>
                    )}
                    <span className={cn("rounded-full px-2 py-px text-[11px] font-medium", g.etiqueta)}>{g.label}</span>
                  </div>
                  {e.descricao && <p className="mt-0.5 line-clamp-3 text-sm text-muted-foreground">{e.descricao}</p>}
                  {e.contexto && <p className="mt-0.5 text-xs text-muted-foreground">{e.contexto}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {filtrados.length > limite && (
        <button
          type="button"
          onClick={() => setLimite((l) => l + passo)}
          className="mt-3 text-sm font-medium text-primary hover:underline"
        >
          Mostrar mais ({filtrados.length - limite} restantes)
        </button>
      )}
    </section>
  );
}
