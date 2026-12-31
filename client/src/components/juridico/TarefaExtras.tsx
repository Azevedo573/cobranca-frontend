import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CheckSquare, Loader2, Plus, Tag, X } from "lucide-react";
import { toast } from "sonner";
import { etiquetasDeTexto } from "@shared/juridico-tarefas";
import { useTrabalhoCache } from "./useTrabalhoCache";
import type { TarefaTrabalho } from "./trabalho";

/** Etiquetas e checklist de uma tarefa, no painel de detalhes. */
export function TarefaExtras({ tarefa, podeEditar }: { tarefa: TarefaTrabalho; podeEditar: boolean }) {
  const invalidar = useTrabalhoCache();
  const etiquetas = etiquetasDeTexto(tarefa.etiquetas);
  const [novaEtiqueta, setNovaEtiqueta] = useState("");
  const [novoItem, setNovoItem] = useState("");
  const checklist = trpc.juridicoDemandas.tarefas.checklist.useQuery({ tarefaId: tarefa.id });
  const aoErrar = async (e: { message: string }) => {
    toast.error(e.message);
    await invalidar();
  };
  const definirEtiquetas = trpc.juridicoDemandas.tarefas.definirEtiquetas.useMutation({
    onSuccess: async () => { setNovaEtiqueta(""); await invalidar(); },
    onError: aoErrar,
  });
  const adicionar = trpc.juridicoDemandas.tarefas.checklistAdicionar.useMutation({
    onSuccess: async () => { setNovoItem(""); await invalidar(); },
    onError: aoErrar,
  });
  const marcar = trpc.juridicoDemandas.tarefas.checklistMarcar.useMutation({ onSuccess: invalidar, onError: aoErrar });
  const remover = trpc.juridicoDemandas.tarefas.checklistRemover.useMutation({ onSuccess: invalidar, onError: aoErrar });
  const ocupado = definirEtiquetas.isPending || adicionar.isPending || marcar.isPending || remover.isPending;
  const itens = checklist.data ?? [];
  const feitos = itens.filter(i => i.feito === 1).length;
  const checklistEditavel = podeEditar && tarefa.status !== "concluida";

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h3 className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
          <Tag className="h-3.5 w-3.5" /> Etiquetas
        </h3>
        <div className="flex flex-wrap items-center gap-1.5">
          {etiquetas.length === 0 && !podeEditar && <span className="text-xs text-muted-foreground">Sem etiquetas</span>}
          {etiquetas.map(e => (
            <span key={e} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-500/15 px-2 py-0.5 text-xs text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-200 dark:ring-indigo-500/30">
              {e}
              {podeEditar && (
                <button
                  aria-label={`Remover etiqueta ${e}`}
                  disabled={ocupado}
                  onClick={() => definirEtiquetas.mutate({ id: tarefa.id, versao: tarefa.versao, etiquetas: etiquetas.filter(x => x !== e) })}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
          {podeEditar && etiquetas.length < 8 && (
            <form
              className="flex items-center gap-1"
              onSubmit={ev => {
                ev.preventDefault();
                if (novaEtiqueta.trim()) definirEtiquetas.mutate({ id: tarefa.id, versao: tarefa.versao, etiquetas: [...etiquetas, novaEtiqueta] });
              }}
            >
              <Input
                className="h-7 w-32 text-xs"
                placeholder="nova etiqueta"
                value={novaEtiqueta}
                maxLength={30}
                onChange={e => setNovaEtiqueta(e.target.value)}
              />
              <Button aria-label="Adicionar" type="submit" size="sm" variant="ghost" className="h-7 w-7 p-0" disabled={ocupado || !novaEtiqueta.trim()}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </form>
          )}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
          <span className="flex items-center gap-1">
            <CheckSquare className="h-3.5 w-3.5" /> Checklist
          </span>
          {itens.length > 0 && <span className="font-normal text-muted-foreground">{feitos}/{itens.length}</span>}
        </h3>
        {itens.length > 0 && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(feitos / itens.length) * 100}%` }} />
          </div>
        )}
        <ul className="space-y-1">
          {itens.map(item => (
            <li key={item.id} className="group flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-emerald-600"
                checked={item.feito === 1}
                disabled={!podeEditar || ocupado}
                onChange={e => marcar.mutate({ itemId: item.id, feito: e.target.checked, versao: tarefa.versao })}
              />
              <span className={item.feito === 1 ? "text-muted-foreground line-through" : "text-foreground"}>{item.texto}</span>
              {checklistEditavel && (
                <button
                  aria-label="Remover item"
                  className="ml-auto opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-rose-600"
                  disabled={ocupado}
                  onClick={() => remover.mutate({ itemId: item.id, versao: tarefa.versao })}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {checklistEditavel && (
          <form
            className="flex items-center gap-1"
            onSubmit={ev => {
              ev.preventDefault();
              if (novoItem.trim()) adicionar.mutate({ tarefaId: tarefa.id, texto: novoItem, versao: tarefa.versao });
            }}
          >
            <Input className="h-8 text-sm" placeholder="Adicionar item…" value={novoItem} maxLength={500} onChange={e => setNovoItem(e.target.value)} />
            <Button type="submit" size="sm" variant="outline" className="h-8" disabled={ocupado || !novoItem.trim()}>
              {adicionar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            </Button>
          </form>
        )}
      </section>
    </div>
  );
}
