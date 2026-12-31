import { useState } from "react";
import { useConfirmar } from "@/components/ConfirmarProvider";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { ArrowDown, ArrowUp, Loader2, Plus, Save, Trash2, Workflow } from "lucide-react";
import { toast } from "sonner";
import { CabecalhoPagina } from "@/components/juridico/ui";
import { FLUXOS_SUGERIDOS, type EtapaFluxoForm } from "@/components/juridico/fluxosSugeridos";

type FluxoForm = { id?: number; nome: string; descricao: string; ativo: boolean; etapas: EtapaFluxoForm[] };

const etapaVazia = (): EtapaFluxoForm => ({ titulo: "", descricao: "", diasUteis: 0, prioridade: "media", exigeRevisao: false });
const novoFluxo = (): FluxoForm => ({ nome: "", descricao: "", ativo: true, etapas: [etapaVazia()] });

export default function FluxosTarefas() {
  const confirmar = useConfirmar();
  const utils = trpc.useUtils();
  const lista = trpc.juridicoFluxos.listar.useQuery({ incluirInativos: true });
  const permissoes = trpc.juridicoEquipes.minhas.useQuery();
  const podeEditar = !!permissoes.data?.canManage;
  const [form, setForm] = useState<FluxoForm | null>(null);

  const salvar = trpc.juridicoFluxos.salvar.useMutation({
    onSuccess: r => {
      toast.success("Fluxo salvo.");
      utils.juridicoFluxos.listar.invalidate();
      setForm(f => (f ? { ...f, id: r.id } : f));
    },
    onError: err => toast.error("Não foi possível salvar", { description: err.message }),
  });
  const excluir = trpc.juridicoFluxos.excluir.useMutation({
    onSuccess: () => {
      toast.success("Fluxo excluído.");
      utils.juridicoFluxos.listar.invalidate();
      setForm(null);
    },
    onError: err => toast.error("Não foi possível excluir", { description: err.message }),
  });

  const setEtapa = (i: number, patch: Partial<EtapaFluxoForm>) =>
    setForm(f => f && { ...f, etapas: f.etapas.map((e, j) => (j === i ? { ...e, ...patch } : e)) });
  const mover = (i: number, d: -1 | 1) =>
    setForm(f => {
      if (!f) return f;
      const etapas = [...f.etapas];
      const j = i + d;
      if (j < 0 || j >= etapas.length) return f;
      [etapas[i], etapas[j]] = [etapas[j], etapas[i]];
      return { ...f, etapas };
    });

  const handleSalvar = () => {
    if (!form) return;
    if (!form.nome.trim() || form.etapas.some(e => !e.titulo.trim())) {
      toast.error("Dê um nome ao fluxo e um título a cada tarefa.");
      return;
    }
    salvar.mutate({
      id: form.id,
      nome: form.nome,
      descricao: form.descricao || null,
      ativo: form.ativo,
      etapas: form.etapas.map(e => ({ ...e, descricao: e.descricao || null })),
    });
  };

  return (
    <div className="min-h-screen bg-background text-foreground p-6 space-y-6">
      <CabecalhoPagina
        icone={Workflow}
        titulo="Fluxos de tarefas"
        subtitulo="Sequências padrão de tarefas para aplicar de uma vez em uma demanda ou processo."
        acoes={<>
        {podeEditar && (
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Começar de um modelo de fluxo"
              className="h-9 rounded-md border bg-background px-2 text-sm"
              value=""
              onChange={e => {
                const modelo = FLUXOS_SUGERIDOS[Number(e.target.value)];
                if (modelo) setForm({ ...modelo, ativo: true, etapas: modelo.etapas.map(x => ({ ...x })) });
              }}
            >
              <option value="">Começar de um modelo…</option>
              {FLUXOS_SUGERIDOS.map((m, i) => (
                <option key={m.nome} value={i}>
                  {m.nome}
                </option>
              ))}
            </select>
            <Button onClick={() => setForm(novoFluxo())}>
              <Plus className="w-4 h-4 mr-1" />
              Novo fluxo
            </Button>
          </div>
        )}
        </>}
      />

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <div className="space-y-2">
          {lista.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
          {lista.isError && <p className="text-sm text-destructive">{lista.error.message}</p>}
          {lista.data?.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum fluxo cadastrado ainda.</p>
          )}
          {lista.data?.map(f => (
            <Card
              key={f.id}
              className={`cursor-pointer transition ${form?.id === f.id ? "border-indigo-500" : "hover:border-muted-foreground/40"}`}
              onClick={() =>
                setForm({
                  id: f.id,
                  nome: f.nome,
                  descricao: f.descricao ?? "",
                  ativo: f.ativo === 1,
                  etapas: f.etapas.map(e => ({
                    titulo: e.titulo,
                    descricao: e.descricao ?? "",
                    diasUteis: e.diasUteis,
                    prioridade: e.prioridade,
                    exigeRevisao: e.exigeRevisao === 1,
                  })),
                })
              }
            >
              <CardContent className="p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">{f.nome}</p>
                  {f.ativo !== 1 && <Badge variant="outline">Inativo</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">{f.etapas.length} tarefa(s)</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {form ? (
          <Card>
            <CardContent className="p-4 space-y-4">
              <div className="grid gap-3 md:grid-cols-[1fr_auto]">
                <div className="space-y-1">
                  <Label htmlFor="campo-nome">Nome</Label>
                  <Input id="campo-nome"
                    value={form.nome}
                    disabled={!podeEditar}
                    onChange={e => setForm({ ...form, nome: e.target.value })}
                  />
                </div>
                <label className="flex items-end gap-2 pb-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.ativo}
                    disabled={!podeEditar}
                    onChange={e => setForm({ ...form, ativo: e.target.checked })}
                  />
                  Ativo
                </label>
              </div>
              <div className="space-y-1">
                <Label htmlFor="campo-descricao">Descrição</Label>
                <Textarea id="campo-descricao"
                  rows={2}
                  className="resize-none"
                  value={form.descricao}
                  disabled={!podeEditar}
                  onChange={e => setForm({ ...form, descricao: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label>Tarefas, na ordem</Label>
                {form.etapas.map((e, i) => (
                  <div key={i} className="rounded-md border p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-muted-foreground w-5">{i + 1}.</span>
                      <Input
                        placeholder="Título da tarefa"
                        value={e.titulo}
                        disabled={!podeEditar}
                        onChange={ev => setEtapa(i, { titulo: ev.target.value })}
                      />
                      {podeEditar && (
                        <div className="flex shrink-0">
                          <Button aria-label="Mover para cima" variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => mover(i, -1)}>
                            <ArrowUp className="w-3.5 h-3.5" />
                          </Button>
                          <Button aria-label="Mover para baixo" variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => mover(i, 1)}>
                            <ArrowDown className="w-3.5 h-3.5" />
                          </Button>
                          <Button aria-label="Excluir"
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 text-destructive"
                            disabled={form.etapas.length === 1}
                            onClick={() => setForm({ ...form, etapas: form.etapas.filter((_, j) => j !== i) })}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pl-7 text-sm">
                      <label className="flex items-center gap-1">
                        Prazo:
                        <Input
                          type="number"
                          min={0}
                          max={365}
                          className="h-8 w-16"
                          value={e.diasUteis}
                          disabled={!podeEditar}
                          onChange={ev => setEtapa(i, { diasUteis: Math.max(0, Number(ev.target.value) || 0) })}
                        />
                        dias úteis após o início
                      </label>
                      <select
                        className="h-8 rounded-md border bg-background px-2"
                        value={e.prioridade}
                        disabled={!podeEditar}
                        onChange={ev => setEtapa(i, { prioridade: ev.target.value as EtapaFluxoForm["prioridade"] })}
                      >
                        <option value="baixa">Prioridade baixa</option>
                        <option value="media">Prioridade média</option>
                        <option value="alta">Prioridade alta</option>
                      </select>
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={e.exigeRevisao}
                          disabled={!podeEditar}
                          onChange={ev => setEtapa(i, { exigeRevisao: ev.target.checked })}
                        />
                        Exige revisão
                      </label>
                    </div>
                    <Textarea
                      rows={1}
                      placeholder="Orientações (opcional)"
                      className="ml-7 w-[calc(100%-1.75rem)] resize-none text-sm"
                      value={e.descricao}
                      disabled={!podeEditar}
                      onChange={ev => setEtapa(i, { descricao: ev.target.value })}
                    />
                  </div>
                ))}
                {podeEditar && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setForm({ ...form, etapas: [...form.etapas, etapaVazia()] })}
                  >
                    <Plus className="w-4 h-4 mr-1" />
                    Adicionar tarefa
                  </Button>
                )}
              </div>

              {podeEditar && (
                <div className="flex justify-between gap-2 border-t pt-4">
                  {form.id ? (
                    <Button
                      variant="ghost"
                      className="text-destructive"
                      disabled={excluir.isPending}
                      onClick={async () => {
                        if (await confirmar({ titulo: "Excluir este fluxo?", descricao: "As tarefas já criadas por ele continuam.", acao: "Excluir", destrutivo: true })) excluir.mutate({ id: form.id! });
                      }}
                    >
                      <Trash2 className="w-4 h-4 mr-1" />
                      Excluir
                    </Button>
                  ) : (
                    <span />
                  )}
                  <Button onClick={handleSalvar} disabled={salvar.isPending}>
                    {salvar.isPending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />}
                    Salvar fluxo
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
            Escolha um fluxo para ver ou editar
            {podeEditar ? ", ou crie um novo a partir de um modelo." : "."}
            <p className="mt-2">
              Para usar um fluxo, abra a aba Tarefas de uma demanda ou processo e clique em “Aplicar fluxo”.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
