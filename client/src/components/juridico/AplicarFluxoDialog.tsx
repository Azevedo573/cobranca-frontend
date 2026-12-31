import { useMemo, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, Workflow } from "lucide-react";
import { toast } from "sonner";
import { somarUteis } from "@shared/dias-uteis";

const hoje = () => new Date().toLocaleDateString("sv-SE");
const dataBR = (dia: string) => dia.split("-").reverse().join("/");

/** Aplica um fluxo de tarefas a uma demanda: cria todas as tarefas com as datas calculadas. */
export function AplicarFluxoDialog({
  demandaId,
  open,
  onClose,
  onAplicado,
}: {
  demandaId: number;
  open: boolean;
  onClose: () => void;
  onAplicado?: () => void;
}) {
  const fluxos = trpc.juridicoFluxos.listar.useQuery(undefined, { enabled: open });
  const suspensoes = trpc.prazos.suspensoes.listar.useQuery(undefined, { enabled: open });
  const [fluxoId, setFluxoId] = useState<number | null>(null);
  const [inicio, setInicio] = useState(hoje());
  const fluxo = (fluxos.data ?? []).find(f => f.id === fluxoId) ?? null;
  const plano = useMemo(
    () =>
      fluxo && /^\d{4}-\d{2}-\d{2}$/.test(inicio)
        ? fluxo.etapas.map(e => ({ ...e, data: somarUteis(inicio, e.diasUteis, suspensoes.data ?? []) }))
        : [],
    [fluxo, inicio, suspensoes.data]
  );
  const utils = trpc.useUtils();
  const aplicar = trpc.juridicoFluxos.aplicar.useMutation({
    onSuccess: r => {
      toast.success(`${r.criadas} tarefa(s) criada(s) pelo fluxo.`);
      utils.juridicoDemandas.tarefas.invalidate();
      onAplicado?.();
      onClose();
    },
    onError: err => toast.error("Não foi possível aplicar o fluxo", { description: err.message }),
  });

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Workflow className="w-5 h-5" />
            Aplicar fluxo de tarefas
          </DialogTitle>
        </DialogHeader>
        {fluxos.isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando fluxos…</p>
        ) : (fluxos.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhum fluxo cadastrado.{" "}
            <Link href="/admin/juridico/fluxos-tarefas" className="underline">
              Criar um fluxo
            </Link>
          </p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2 space-y-1">
                <Label htmlFor="campo-fluxo" className="text-xs">Fluxo</Label>
                <select id="campo-fluxo"
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                  value={fluxoId ?? ""}
                  onChange={e => setFluxoId(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">Selecione…</option>
                  {(fluxos.data ?? []).map(f => (
                    <option key={f.id} value={f.id}>
                      {f.nome} ({f.etapas.length} tarefas)
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="campo-inicio" className="text-xs">Início</Label>
                <Input id="campo-inicio" type="date" value={inicio} onChange={e => setInicio(e.target.value)} />
              </div>
            </div>
            {plano.length > 0 && (
              <ol className="max-h-64 overflow-y-auto divide-y rounded-md border text-sm">
                {plano.map((e, i) => (
                  <li key={e.id} className="flex items-center justify-between gap-2 p-2">
                    <span>
                      {i + 1}. {e.titulo}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{dataBR(e.data)}</span>
                  </li>
                ))}
              </ol>
            )}
            <p className="text-xs text-muted-foreground">
              As datas contam dias úteis a partir do início. Quem não gerencia a
              equipe recebe as tarefas em seu nome e sem revisão obrigatória.
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!fluxo || !plano.length || aplicar.isPending}
            onClick={() => fluxo && aplicar.mutate({ fluxoId: fluxo.id, demandaId, inicio })}
          >
            {aplicar.isPending && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
            Criar {plano.length || ""} tarefa(s)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
