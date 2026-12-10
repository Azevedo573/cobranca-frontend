/**
 * Peças visuais comuns do módulo jurídico: cabeçalho de página, indicadores e cores de urgência.
 * Usam os tokens do tema (claro/escuro) para que todas as telas tenham a mesma cara.
 */
import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Cores de urgência únicas para todo o módulo. */
export const URGENCIA = {
  vencido: {
    label: "Vencido",
    texto: "text-rose-700 dark:text-rose-300",
    fundo: "bg-rose-500/10",
    borda: "border-rose-500/30",
    barra: "border-l-rose-500",
    ponto: "bg-rose-500",
  },
  hoje: {
    label: "Hoje",
    texto: "text-orange-700 dark:text-orange-300",
    fundo: "bg-orange-500/10",
    borda: "border-orange-500/30",
    barra: "border-l-orange-500",
    ponto: "bg-orange-500",
  },
  semana: {
    label: "Próximos 7 dias",
    texto: "text-amber-700 dark:text-amber-300",
    fundo: "bg-amber-500/10",
    borda: "border-amber-500/30",
    barra: "border-l-amber-500",
    ponto: "bg-amber-500",
  },
  futuro: {
    label: "Em dia",
    texto: "text-emerald-700 dark:text-emerald-300",
    fundo: "bg-emerald-500/10",
    borda: "border-emerald-500/30",
    barra: "border-l-emerald-500",
    ponto: "bg-emerald-500",
  },
} as const;
export type NivelUrgencia = keyof typeof URGENCIA;

export function nivelUrgencia(dia: string, hoje: string, em7: string): NivelUrgencia {
  if (dia < hoje) return "vencido";
  if (dia === hoje) return "hoje";
  if (dia <= em7) return "semana";
  return "futuro";
}

/** Cores por tipo de item (tarefa, prazo, audiência, publicação). */
export const TIPO_ITEM = {
  tarefa: { label: "Tarefa", texto: "text-indigo-700 dark:text-indigo-300", fundo: "bg-indigo-500/10", ponto: "bg-indigo-500" },
  prazo: { label: "Prazo fatal", texto: "text-rose-700 dark:text-rose-300", fundo: "bg-rose-500/10", ponto: "bg-rose-500" },
  audiencia: { label: "Audiência", texto: "text-amber-700 dark:text-amber-300", fundo: "bg-amber-500/10", ponto: "bg-amber-500" },
  publicacao: { label: "Publicação", texto: "text-sky-700 dark:text-sky-300", fundo: "bg-sky-500/10", ponto: "bg-sky-500" },
} as const;

export function CabecalhoPagina({
  icone: Icone,
  titulo,
  subtitulo,
  acoes,
  cor = "text-primary dark:text-sky-300",
}: {
  icone: ComponentType<{ className?: string }>;
  titulo: string;
  subtitulo?: ReactNode;
  acoes?: ReactNode;
  cor?: string;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 dark:bg-primary/25">
          <Icone className={cn("h-5 w-5", cor)} />
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">{titulo}</h1>
          {subtitulo && <p className="text-sm text-muted-foreground">{subtitulo}</p>}
        </div>
      </div>
      {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
    </header>
  );
}

export function Indicador({
  rotulo,
  valor,
  icone: Icone,
  tom,
  onClick,
  ativo,
}: {
  rotulo: string;
  valor: number | string;
  icone: ComponentType<{ className?: string }>;
  tom?: { texto: string; fundo: string };
  onClick?: () => void;
  ativo?: boolean;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      onClick={onClick}
      className={cn(
        "flex items-center gap-3 rounded-xl border bg-card p-4 text-left shadow-sm transition",
        onClick && "hover:border-primary/40 hover:shadow",
        ativo && "ring-2 ring-primary/50"
      )}
    >
      <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", tom?.fundo ?? "bg-muted")}>
        <Icone className={cn("h-5 w-5", tom?.texto ?? "text-muted-foreground")} />
      </div>
      <div className="min-w-0">
        <p className="text-2xl font-semibold leading-none text-foreground">{valor}</p>
        <p className="mt-1 truncate text-xs text-muted-foreground">{rotulo}</p>
      </div>
    </Comp>
  );
}

export function Secao({
  titulo,
  icone: Icone,
  acao,
  children,
  className,
}: {
  titulo: string;
  icone?: ComponentType<{ className?: string }>;
  acao?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-xl border bg-card shadow-sm", className)}>
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          {Icone && <Icone className="h-4 w-4 text-muted-foreground" />}
          {titulo}
        </h2>
        {acao}
      </div>
      <div className="p-2">{children}</div>
    </section>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  return <p className="px-3 py-6 text-center text-sm text-muted-foreground">{children}</p>;
}
