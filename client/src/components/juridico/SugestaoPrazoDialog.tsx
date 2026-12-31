import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, Sparkles, Trash2, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  CalculadoraPrazo,
  calculoParaEnvio,
  type CalculoPrazoForm,
} from "@/components/juridico/CalculadoraPrazo";

type TarefaForm = { titulo: string; antecedenciaDias: number; incluir: boolean };

/**
 * Lê a publicação, sugere o prazo e as tarefas, e deixa o advogado revisar tudo antes de criar.
 * Nada é gravado até clicar em "Criar prazo".
 */
export function SugestaoPrazoDialog({
  publicacaoId,
  processo,
  open,
  onClose,
}: {
  publicacaoId: number;
  processo: { id: number; condominioId?: number | null; condominioNome?: string | null } | null;
  open: boolean;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const sugerir = trpc.prazos.sugerirDaPublicacao.useMutation();
  const criar = trpc.prazos.create.useMutation();
  const [titulo, setTitulo] = useState("");
  const [calculo, setCalculo] = useState<CalculoPrazoForm>({
    ativo: true,
    dataPublicacao: "",
    diasPrazo: "",
    contagem: "uteis",
    disponibilizacao: true,
  });
  const [tarefas, setTarefas] = useState<TarefaForm[]>([]);

  useEffect(() => {
    if (!open) return;
    sugerir.mutate(
      { publicacaoId },
      {
        onSuccess: s => {
          setTitulo(s.titulo);
          setCalculo({
            ativo: true,
            dataPublicacao: s.dataDisponibilizacao ?? "",
            diasPrazo: s.dias ? String(s.dias) : "",
            contagem: s.contagem,
            disponibilizacao: true,
          });
          setTarefas(s.tarefas.map(t => ({ ...t, incluir: true })));
        },
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, publicacaoId]);

  const s = sugerir.data;
  const envio = calculoParaEnvio(calculo);
  const selecionadas = tarefas.filter(t => t.incluir && t.titulo.trim());

  const confirmar = async () => {
    if (!titulo.trim() || !envio) {
      toast.error("Confira o título, a data da publicação e os dias do prazo.");
      return;
    }
    try {
      const [primeira, ...outras] = processo ? selecionadas : [];
      const r = await criar.mutateAsync({
        titulo: titulo.trim(),
        tipo: "processual",
        processoId: processo?.id,
        condominioId: processo?.condominioId ?? undefined,
        condominioNome: processo?.condominioNome ?? undefined,
        ...envio,
        alertas: JSON.stringify([7, 3, 1]),
        observacoes: s?.trecho ? `Trecho da publicação: "${s.trecho}"` : undefined,
        tarefaPreparo: primeira
          ? { titulo: primeira.titulo, antecedenciaDias: primeira.antecedenciaDias }
          : undefined,
        tarefasAdicionais: outras.map(t => ({ titulo: t.titulo, antecedenciaDias: t.antecedenciaDias })),
      });
      const preparo = r && "tarefaPreparo" in r ? r.tarefaPreparo : null;
      if (preparo?.erro) toast.warning("Prazo criado, mas nem todas as tarefas", { description: preparo.erro });
      else toast.success(`Prazo criado${preparo?.ids?.length ? ` com ${preparo.ids.length} tarefa(s)` : ""}.`);
      await utils.prazos.listar.invalidate();
      onClose();
    } catch (err: any) {
      toast.error("Não foi possível criar o prazo", { description: err?.message });
    }
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-violet-500" />
            Sugerir prazo a partir da publicação
          </DialogTitle>
        </DialogHeader>
        {sugerir.isPending ? (
          <p className="flex items-center gap-2 py-8 justify-center text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Lendo a publicação…
          </p>
        ) : sugerir.isError ? (
          <p className="text-sm text-destructive">{sugerir.error.message}</p>
        ) : s ? (
          <div className="space-y-4">
            <div className="rounded-md bg-violet-500/5 border border-violet-500/20 p-3 text-sm space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="outline">{s.fonte === "ia" ? "Lido pela IA" : "Lido por regras"}</Badge>
                {s.ato && <Badge variant="secondary">{s.ato}</Badge>}
              </div>
              <p className="text-muted-foreground">{s.justificativa}</p>
              {s.trecho && <p className="text-xs italic">“{s.trecho}”</p>}
              {s.audiencia && (
                <p className="text-xs">
                  Audiência no texto: {s.audiencia.data.split("-").reverse().join("/")}
                  {s.audiencia.hora ? ` às ${s.audiencia.hora}` : ""} (cadastre em “Adicionar audiência”).
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="campo-titulo-do-prazo">Título do prazo</Label>
              <Input id="campo-titulo-do-prazo" value={titulo} onChange={e => setTitulo(e.target.value)} />
            </div>
            <CalculadoraPrazo value={calculo} onChange={setCalculo} />
            <div className="space-y-2">
              <Label>Tarefas de preparo</Label>
              {!processo && (
                <p className="text-xs rounded border border-amber-500/30 bg-amber-500/10 p-2 text-amber-700 dark:text-amber-300">
                  Vincule a publicação a um processo cadastrado para criar as tarefas. Sem processo, só o prazo é criado.
                </p>
              )}
              {tarefas.map((t, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={t.incluir}
                    disabled={!processo}
                    onChange={e => setTarefas(ts => ts.map((x, j) => (j === i ? { ...x, incluir: e.target.checked } : x)))}
                  />
                  <Input
                    className="h-8"
                    value={t.titulo}
                    onChange={e => setTarefas(ts => ts.map((x, j) => (j === i ? { ...x, titulo: e.target.value } : x)))}
                  />
                  <Input
                    type="number"
                    min={0}
                    max={90}
                    className="h-8 w-16"
                    value={t.antecedenciaDias}
                    title="Dias úteis antes do prazo fatal"
                    onChange={e =>
                      setTarefas(ts => ts.map((x, j) => (j === i ? { ...x, antecedenciaDias: Math.max(0, Number(e.target.value) || 0) } : x)))
                    }
                  />
                  <Button aria-label="Excluir"
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0"
                    onClick={() => setTarefas(ts => ts.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
              <div className="flex items-center justify-between">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setTarefas(ts => [...ts, { titulo: "", antecedenciaDias: 1, incluir: true }])}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Tarefa
                </Button>
                <span className="text-xs text-muted-foreground">Número = dias úteis antes do prazo fatal</span>
              </div>
            </div>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={confirmar} disabled={!s || !envio || criar.isPending}>
            {criar.isPending && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
            Criar prazo{processo && selecionadas.length ? ` e ${selecionadas.length} tarefa(s)` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
