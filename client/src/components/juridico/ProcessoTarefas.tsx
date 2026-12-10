import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { ListTodo, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AbaTarefas } from "@/components/AbaTarefas";

/**
 * Tarefas de um processo judicial. Elas ficam na demanda de acompanhamento do processo,
 * criada na primeira vez que alguém ativa as tarefas (ou gera uma tarefa de preparo de prazo).
 */
export function ProcessoTarefas({
  processoId,
  demandaId,
  onAtivado,
}: {
  processoId: number;
  demandaId: number | null | undefined;
  onAtivado: () => void;
}) {
  const ativar = trpc.processos.ativarTarefas.useMutation({
    onSuccess: () => {
      toast.success("Tarefas ativadas para este processo.");
      onAtivado();
    },
    onError: err =>
      toast.error("Não foi possível ativar as tarefas", {
        description: err.message,
      }),
  });

  if (demandaId) return <AbaTarefas demandaId={demandaId} />;

  return (
    <div className="text-center py-10 text-muted-foreground space-y-3">
      <ListTodo className="w-8 h-8 mx-auto" />
      <p className="text-sm">
        Organize o trabalho deste processo em tarefas com responsável, prazo
        interno e revisão.
      </p>
      <Button
        size="sm"
        onClick={() => ativar.mutate({ id: processoId })}
        disabled={ativar.isPending}
      >
        {ativar.isPending ? (
          <Loader2 className="w-4 h-4 mr-1 animate-spin" />
        ) : (
          <ListTodo className="w-4 h-4 mr-1" />
        )}
        Ativar tarefas do processo
      </Button>
    </div>
  );
}
