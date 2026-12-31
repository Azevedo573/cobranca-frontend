import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CalendarOff, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

const dataBR = (dia: string) => dia.split("-").reverse().join("/");

/**
 * Feriados nacionais, do RJ, Carnaval e o recesso de 20/12 a 20/01 já entram na conta.
 * Aqui o escritório cadastra o resto: suspensões do tribunal, pontos facultativos, sistema fora do ar.
 */
export function SuspensoesPrazoDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const lista = trpc.prazos.suspensoes.listar.useQuery(undefined, { enabled: open });
  const [form, setForm] = useState({ inicio: "", fim: "", descricao: "" });
  const invalidar = () => {
    utils.prazos.suspensoes.listar.invalidate();
    utils.prazos.calcular.invalidate();
  };
  const criar = trpc.prazos.suspensoes.criar.useMutation({
    onSuccess: () => {
      toast.success("Suspensão cadastrada.");
      setForm({ inicio: "", fim: "", descricao: "" });
      invalidar();
    },
    onError: err => toast.error("Erro", { description: err.message }),
  });
  const remover = trpc.prazos.suspensoes.remover.useMutation({
    onSuccess: invalidar,
    onError: err => toast.error("Erro", { description: err.message }),
  });

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarOff className="w-5 h-5" />
            Feriados e suspensões de prazo
          </DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          Já são considerados automaticamente: fins de semana, feriados
          nacionais, Carnaval, Sexta-feira Santa, Corpus Christi, São Jorge
          (23/04) e o recesso forense de 20/12 a 20/01. Cadastre aqui
          suspensões do tribunal, pontos facultativos e indisponibilidades.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="campo-de" className="text-xs">De</Label>
            <Input id="campo-de"
              type="date"
              value={form.inicio}
              onChange={e =>
                setForm(p => ({ ...p, inicio: e.target.value, fim: p.fim || e.target.value }))
              }
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="campo-ate" className="text-xs">Até</Label>
            <Input id="campo-ate"
              type="date"
              value={form.fim}
              onChange={e => setForm(p => ({ ...p, fim: e.target.value }))}
            />
          </div>
          <div className="col-span-2 flex gap-2">
            <Input
              placeholder="Motivo (ex.: Ato Normativo TJRJ, PJe fora do ar)"
              value={form.descricao}
              onChange={e => setForm(p => ({ ...p, descricao: e.target.value }))}
            />
            <Button
              onClick={() => criar.mutate(form)}
              disabled={!form.inicio || !form.fim || !form.descricao.trim() || criar.isPending}
            >
              {criar.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
            </Button>
          </div>
        </div>
        <div className="max-h-64 overflow-y-auto divide-y rounded-md border">
          {(lista.data ?? []).length === 0 && (
            <p className="p-3 text-sm text-muted-foreground">
              Nenhuma suspensão cadastrada.
            </p>
          )}
          {(lista.data ?? []).map(s => (
            <div key={s.id} className="flex items-center justify-between p-2 text-sm">
              <div>
                <p className="font-medium">
                  {s.inicio === s.fim
                    ? dataBR(s.inicio)
                    : `${dataBR(s.inicio)} a ${dataBR(s.fim)}`}
                </p>
                <p className="text-xs text-muted-foreground">{s.descricao}</p>
              </div>
              <Button aria-label="Excluir"
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-destructive"
                onClick={() => remover.mutate({ id: s.id })}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
