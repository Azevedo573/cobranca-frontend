import * as React from "react";
import { Badge } from "@/components/ui/badge";
import {
  CalendarDays,
  UserRound,
  Building2,
  AlertTriangle,
  Ban,
  ChevronRight,
  CheckSquare,
} from "lucide-react";
import { etiquetasDeTexto } from "@shared/juridico-tarefas";
import {
  ESTADOS,
  STATUS_LABEL,
  STATUS_COR,
  PRIORIDADE_LABEL,
  atrasada,
  formatarPrazo,
  agruparTarefas,
  formatarDataHora,
  type TarefaTrabalho,
} from "./trabalho";

export function TarefaCard({
  tarefa: t,
  onOpen,
}: {
  tarefa: TarefaTrabalho;
  onOpen: (id: number) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(t.id)}
      aria-label={`Abrir tarefa: ${t.titulo}`}
      className="w-full rounded-xl border border-border bg-card p-3 text-left shadow-sm transition hover:border-indigo-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold leading-5 text-foreground break-words">
          {t.titulo}
        </h3>
        <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Badge
          variant="outline"
          className={`text-[11px] ${STATUS_COR[t.status]}`}
        >
          {STATUS_LABEL[t.status]}
        </Badge>
        <Badge
          variant="outline"
          className={`text-[11px] ${t.prioridade === "alta" ? "border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300" : "text-muted-foreground"}`}
        >
          Prioridade {PRIORIDADE_LABEL[t.prioridade]}
        </Badge>
        {atrasada(t) && (
          <Badge
            variant="outline"
            className="border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[11px]"
          >
            <AlertTriangle className="mr-1 h-3 w-3" />
            Atrasada
          </Badge>
        )}
        {!!t.bloqueada && (
          <Badge
            variant="outline"
            className="border-amber-300 text-amber-800 dark:text-amber-300 text-[11px]"
          >
            <Ban className="mr-1 h-3 w-3" />
            Bloqueada
          </Badge>
        )}
      </div>
      <div className="mt-3 space-y-1.5 text-xs text-muted-foreground">
        <p className="flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5 shrink-0" />
          Prazo interno: {formatarPrazo(t.prazo)}
        </p>
        {Number(t.checklistTotal ?? 0) > 0 && (
          <p className="flex items-center gap-1.5">
            <CheckSquare className="h-3.5 w-3.5 shrink-0" />
            Checklist {Number(t.checklistFeitos ?? 0)}/{Number(t.checklistTotal)}
          </p>
        )}
        {etiquetasDeTexto(t.etiquetas).length > 0 && (
          <p className="flex flex-wrap gap-1">
            {etiquetasDeTexto(t.etiquetas).map(e => (
              <span key={e} className="rounded-full bg-indigo-50 dark:bg-indigo-500/15 px-1.5 py-0.5 text-[11px] text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-200 dark:ring-indigo-500/30">
                {e}
              </span>
            ))}
          </p>
        )}
        {t.prazoFatalEm && (
          <p className="flex items-center gap-1.5 font-medium text-red-700 dark:text-red-300">
            <CalendarDays className="h-3.5 w-3.5 shrink-0" />
            Prazo fatal: {formatarPrazo(t.prazoFatalEm)}
          </p>
        )}
        <p className="flex items-center gap-1.5">
          <UserRound className="h-3.5 w-3.5 shrink-0" />
          {t.responsavelNome || "Sem responsável"}
        </p>
        <p className="flex items-start gap-1.5">
          <Building2 className="h-3.5 w-3.5 shrink-0" />
          <span className="line-clamp-2 break-words">
            {t.demandaNumero || `Demanda #${t.demandaId}`}
            {t.demandaAssunto ? ` · ${t.demandaAssunto}` : ""}
            <span className="block text-muted-foreground">
              {t.demandaCondominioNome ||
                (t.demandaCondominioId
                  ? `Condomínio #${t.demandaCondominioId}`
                  : "Contexto da demanda")}
            </span>
          </span>
        </p>
      </div>
      {t.updatedAt && (
        <p className="mt-2 border-t border-border pt-2 text-[11px] text-muted-foreground">
          Atualizada em {formatarDataHora(t.updatedAt)}
        </p>
      )}
    </button>
  );
}
export function TarefaColecao({
  tarefas,
  visao,
  onOpen,
}: {
  tarefas: TarefaTrabalho[];
  visao: "lista" | "kanban";
  onOpen: (id: number) => void;
}) {
  const grupos = agruparTarefas(tarefas);
  const canceladas = tarefas.filter(t => t.status === "cancelada");
  if (visao === "lista")
    return (
      <div className="space-y-4">
        {[...ESTADOS, "cancelada" as const].map(status => {
          const itens = status === "cancelada" ? canceladas : grupos[status];
          return itens.length > 0 ? (
            <section key={status} aria-label={STATUS_LABEL[status]}>
              <h2 className="mb-2 text-xs font-semibold text-muted-foreground">
                {STATUS_LABEL[status]} · {itens.length}
              </h2>
              <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {itens.map(t => (
                  <TarefaCard key={t.id} tarefa={t} onOpen={onOpen} />
                ))}
              </div>
            </section>
          ) : null;
        })}
      </div>
    );
  return (
    <>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {ESTADOS.map(status => (
          <section
            key={status}
            className="min-w-0 rounded-xl border border-border bg-muted/50 p-2"
            aria-label={STATUS_LABEL[status]}
          >
            <div className="mb-3 flex items-center justify-between px-1 py-2">
              <h2 className="text-sm font-semibold text-foreground">
                {STATUS_LABEL[status]}
              </h2>
              <Badge variant="outline" className="bg-card text-muted-foreground">
                {grupos[status].length}
              </Badge>
            </div>
            <div className="space-y-2">
              {grupos[status].map(t => (
                <TarefaCard key={t.id} tarefa={t} onOpen={onOpen} />
              ))}
              {!grupos[status].length && (
                <p className="rounded-lg border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
                  Nenhuma tarefa neste estado
                </p>
              )}
            </div>
          </section>
        ))}
      </div>
      {canceladas.length > 0 && (
        <section className="mt-4">
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">
            Canceladas · histórico preservado
          </h2>
          <div className="grid gap-2 md:grid-cols-2">
            {canceladas.map(t => (
              <TarefaCard key={t.id} tarefa={t} onOpen={onOpen} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
