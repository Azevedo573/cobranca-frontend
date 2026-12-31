import { useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import type { FaixaCarteiraId } from "@shared/carteira";

/** Cor de cada faixa (tokens --carteira-* em index.css, com versão para o modo escuro). */
const COR_FAIXA: Record<FaixaCarteiraId, string> = {
  a_vencer: "var(--carteira-a-vencer)",
  ate_30: "var(--carteira-30)",
  ate_90: "var(--carteira-90)",
  ate_180: "var(--carteira-180)",
  mais_180: "var(--carteira-mais-180)",
  juridico: "var(--carteira-juridico)",
};

const fmtBRL = (centavos: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(centavos / 100);

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

/**
 * Carteira em aberto dividida por tempo de atraso. Clicar numa faixa mostra os
 * condomínios com mais dívida nela, com atalho para a lista de cobranças filtrada.
 */
export function CarteiraEmAberto() {
  const { data, isLoading, isError } = trpc.executivo.carteiraEmAberto.useQuery();
  const [selecionada, setSelecionada] = useState<FaixaCarteiraId | null>(null);

  const alternar = (id: FaixaCarteiraId) => setSelecionada((atual) => (atual === id ? null : id));
  const faixaAberta = data?.faixas.find((f) => f.id === selecionada) ?? null;

  return (
    <section aria-labelledby="titulo-carteira" className="rounded-xl border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="titulo-carteira" className="text-base font-semibold">Carteira em aberto, por tempo de atraso</h2>
          {isLoading ? (
            <div className="mt-2 h-9 w-56 animate-pulse rounded bg-muted" />
          ) : isError || !data ? (
            <p className="mt-1 text-sm text-muted-foreground">Não foi possível carregar a carteira. Recarregue a página para tentar de novo.</p>
          ) : (
            <>
              <p className="text-3xl sm:text-4xl font-bold tabular-nums tracking-tight text-primary">{fmtBRL(data.total)}</p>
              <p className="text-sm text-muted-foreground">
                {plural(data.unidades, "unidade", "unidades")} em {plural(data.condominios, "condomínio", "condomínios")}.
                {" "}Valor original das cobranças, sem juros e correção.
              </p>
            </>
          )}
        </div>
        {data && data.total > 0 && (
          <p className="text-xs text-muted-foreground">
            {selecionada ? "Clique de novo na faixa para fechar." : "Clique numa faixa para ver os condomínios dela."}
          </p>
        )}
      </div>

      {data && data.total > 0 && (
        <>
          <div className="flex h-9 gap-[3px] overflow-hidden rounded-lg" aria-hidden="true">
            {data.faixas
              .filter((f) => f.valor > 0)
              .map((f) => (
                <div
                  key={f.id}
                  onClick={() => alternar(f.id)}
                  title={`${f.label}: ${fmtBRL(f.valor)}`}
                  className={cn("cursor-pointer transition-opacity", selecionada && selecionada !== f.id && "opacity-30")}
                  style={{ flex: `${f.valor} 1 0`, minWidth: 6, background: COR_FAIXA[f.id] }}
                />
              ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-4 gap-y-2">
            {data.faixas.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => alternar(f.id)}
                aria-pressed={selecionada === f.id}
                aria-controls={faixaAberta ? "carteira-detalhe" : undefined}
                disabled={f.valor === 0}
                className={cn(
                  "rounded-md border-t-[3px] border-transparent px-1 pt-1.5 pb-1 text-left transition-colors hover:bg-muted/60 disabled:cursor-default disabled:hover:bg-transparent",
                  selecionada && selecionada !== f.id && "opacity-60",
                )}
                style={selecionada === f.id ? { borderTopColor: COR_FAIXA[f.id] } : undefined}
              >
                <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: COR_FAIXA[f.id] }} />
                  {f.label}
                </span>
                <span className="block text-base font-semibold tabular-nums text-foreground">{fmtBRL(f.valor)}</span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {plural(f.unidades, "unidade", "unidades")}
                </span>
              </button>
            ))}
          </div>

          {faixaAberta && (
            <div id="carteira-detalhe" className="rounded-lg border bg-muted/30 p-3">
              <p className="mb-2 text-sm font-medium">
                Condomínios com mais dívida em {faixaAberta.label.toLowerCase()}
              </p>
              <ul className="divide-y divide-border">
                {faixaAberta.condominios.map((c) => (
                  <li key={c.condominioId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm">
                    <span className="font-medium">{c.nome}</span>
                    <span className="flex items-center gap-4">
                      <span className="text-muted-foreground tabular-nums">{plural(c.unidades, "unidade", "unidades")}</span>
                      <span className="w-28 text-right font-semibold tabular-nums">{fmtBRL(c.valor)}</span>
                      <Link
                        href={`/devedores?visao=cobrancas&condominio=${c.condominioId}&faixa=${faixaAberta.id}`}
                        className="text-primary hover:underline"
                      >
                        Ver cobranças
                      </Link>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.semVencimento.cobrancas > 0 && (
            <p className="text-xs text-muted-foreground">
              {plural(data.semVencimento.cobrancas, "cobrança em aberto está", "cobranças em aberto estão")} sem data de vencimento
              ({fmtBRL(data.semVencimento.valor)}) e {data.semVencimento.cobrancas === 1 ? "fica" : "ficam"} fora das faixas.
            </p>
          )}
        </>
      )}

      {data && data.total === 0 && (
        <p className="text-sm text-muted-foreground">Nenhuma cobrança em aberto no momento.</p>
      )}
    </section>
  );
}
