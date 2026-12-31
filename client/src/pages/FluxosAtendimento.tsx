import { useState } from "react";
import { useConfirmar } from "@/components/ConfirmarProvider";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Bot, GitBranch, Pencil, Plus, Settings2, Sparkles, Trash2 } from "lucide-react";
import { EditorFluxoVisual } from "@/components/fluxos/EditorFluxoVisual";

type Fluxo = {
  id: number;
  nome: string;
  descricao: string | null;
  ativo: boolean;
  instanciaId: number | null;
  gatilho: string;
  palavraChave: string | null;
  totalNos: number;
  sessoesAtivas: number;
};

type Form = {
  id?: number;
  nome: string;
  descricao: string;
  instanciaId: string;
  gatilho: "primeira_mensagem" | "palavra_chave";
  palavraChave: string;
  modelo: Modelo;
};

type Modelo = "vazio" | "autoatendimento_cobranca" | "boleto_cpf";
const NOME_MODELO: Record<Modelo, string> = {
  boleto_cpf: "Boleto com CPF",
  autoatendimento_cobranca: "Autoatendimento de cobrança",
  vazio: "",
};

const formVazio: Form = { nome: NOME_MODELO.boleto_cpf, descricao: "", instanciaId: "todas", gatilho: "primeira_mensagem", palavraChave: "", modelo: "boleto_cpf" };

export default function FluxosAtendimento() {
  const confirmar = useConfirmar();
  const utils = trpc.useUtils();
  const { data: fluxos = [], isLoading } = trpc.fluxos.listar.useQuery();
  const { data: instancias = [] } = trpc.fluxos.listarInstancias.useQuery();
  const [editando, setEditando] = useState<Fluxo | null>(null);
  const [form, setForm] = useState<Form | null>(null);

  const criar = trpc.fluxos.criar.useMutation();
  const atualizar = trpc.fluxos.atualizar.useMutation({
    onSuccess: () => utils.fluxos.listar.invalidate(),
    onError: (e) => toast.error(e.message),
  });
  const excluir = trpc.fluxos.excluir.useMutation({
    onSuccess: () => {
      toast.success("Fluxo excluído.");
      utils.fluxos.listar.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  if (editando) {
    return <EditorFluxoVisual fluxo={editando} onVoltar={() => { setEditando(null); utils.fluxos.listar.invalidate(); }} />;
  }

  const lista = fluxos as Fluxo[];
  const nomeInstancia = (id: number | null) => (id == null ? "Todas as instâncias" : (instancias as any[]).find((i) => i.id === id)?.nome ?? `Instância ${id}`);

  const salvarForm = async () => {
    if (!form) return;
    if (!form.nome.trim()) return toast.error("Informe o nome do fluxo.");
    if (form.gatilho === "palavra_chave" && !form.palavraChave.trim()) return toast.error("Informe a palavra-chave.");
    const base = {
      nome: form.nome.trim(),
      descricao: form.descricao.trim() || undefined,
      instanciaId: form.instanciaId === "todas" ? null : Number(form.instanciaId),
      gatilho: form.gatilho,
      palavraChave: form.gatilho === "palavra_chave" ? form.palavraChave.trim() : undefined,
    };
    try {
      if (form.id) {
        await atualizar.mutateAsync({ id: form.id, ...base });
        toast.success("Fluxo atualizado.");
        setForm(null);
      } else {
        const r = await criar.mutateAsync({ ...base, modelo: form.modelo });
        await utils.fluxos.listar.invalidate();
        setForm(null);
        toast.success("Fluxo criado (desligado). Teste no simulador e ligue quando estiver pronto.");
        setEditando({ id: r.id, nome: base.nome, descricao: null, ativo: false, instanciaId: base.instanciaId, gatilho: base.gatilho, palavraChave: null, totalNos: 0, sessoesAtivas: 0 });
      }
    } catch (e: any) {
      toast.error(e?.message ?? "Erro ao salvar");
    }
  };

  const ativosGlobais = lista.filter((f) => f.ativo && f.gatilho === "primeira_mensagem");

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Bot className="h-6 w-6 text-violet-600" /> Fluxos de atendimento</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            O bot responde no WhatsApp a qualquer hora: mostra os débitos, envia a 2ª via, registra pedidos de acordo e passa para um atendente quando preciso.
          </p>
        </div>
        <Button className="gap-2" onClick={() => setForm({ ...formVazio })}>
          <Plus className="h-4 w-4" /> Novo fluxo
        </Button>
      </div>

      {ativosGlobais.length > 1 && (
        <p className="text-xs rounded-md border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2">
          Há {ativosGlobais.length} fluxos ligados que começam na primeira mensagem. Vale o da instância; entre os gerais, o mais recente.
        </p>
      )}

      {isLoading ? (
        <div className="space-y-3">{[1, 2].map((i) => <div key={i} className="h-24 rounded-lg bg-muted animate-pulse" />)}</div>
      ) : lista.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center py-12 text-center gap-3">
            <Sparkles className="h-8 w-8 text-violet-500" />
            <div>
              <p className="font-medium">Nenhum fluxo ainda</p>
              <p className="text-sm text-muted-foreground">Comece pelo modelo pronto do boleto com CPF (em botões) e ajuste os textos.</p>
            </div>
            <Button onClick={() => setForm({ ...formVazio })} className="gap-2">
              <Plus className="h-4 w-4" /> Criar com o modelo
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {lista.map((f) => (
            <Card key={f.id} className={f.ativo ? "border-green-300" : ""}>
              <CardContent className="flex flex-wrap items-center gap-4 p-4">
                <div className={`h-10 w-10 rounded-full flex items-center justify-center ${f.ativo ? "bg-green-100 text-green-700" : "bg-muted text-muted-foreground"}`}>
                  <GitBranch className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-[220px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{f.nome}</h3>
                    <Badge variant={f.ativo ? "default" : "secondary"} className={f.ativo ? "bg-green-700" : ""}>{f.ativo ? "Ligado" : "Desligado"}</Badge>
                    {f.sessoesAtivas > 0 && <Badge variant="outline">{f.sessoesAtivas} conversa(s) em andamento</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {nomeInstancia(f.instanciaId)} · {f.gatilho === "palavra_chave" ? `Começa com a palavra “${f.palavraChave}”` : "Começa na primeira mensagem"} · {f.totalNos} passo(s)
                  </p>
                  {f.descricao && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{f.descricao}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 text-xs mr-2">
                    <Switch checked={f.ativo} onCheckedChange={(v) => atualizar.mutate({ id: f.id, ativo: v })} aria-label={`Ligar ${f.nome}`} />
                  </label>
                  <Button size="sm" className="gap-1" onClick={() => setEditando(f)}>
                    <Pencil className="h-3.5 w-3.5" /> Editar fluxo
                  </Button>
                  <Button
                    variant="ghost" size="icon" className="h-8 w-8" aria-label="Configurações do fluxo"
                    onClick={() => setForm({ id: f.id, nome: f.nome, descricao: f.descricao ?? "", instanciaId: f.instanciaId == null ? "todas" : String(f.instanciaId), gatilho: f.gatilho === "palavra_chave" ? "palavra_chave" : "primeira_mensagem", palavraChave: f.palavraChave ?? "", modelo: "vazio" })}
                  >
                    <Settings2 className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label="Excluir fluxo"
                    onClick={async () => { if (await confirmar({ titulo: `Excluir o fluxo "${f.nome}"?`, descricao: "Conversas em andamento com este fluxo serão encerradas.", acao: "Excluir", destrutivo: true })) excluir.mutate({ id: f.id }); }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!form} onOpenChange={(o) => { if (!o) setForm(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Configurações do fluxo" : "Novo fluxo"}</DialogTitle>
            <DialogDescription>{form?.id ? "Nome, instância e quando o fluxo começa." : "O fluxo é criado desligado para você testar antes."}</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-4">
              {!form.id && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {([
                    ["boleto_cpf", "Boleto com CPF", "Em botões: CPF, 2ª via com copiar código/Pix, já paguei, negociar"],
                    ["autoatendimento_cobranca", "Autoatendimento de cobrança", "Débitos, 2ª via, acordo e atendente; reconhece pelo telefone"],
                    ["vazio", "Em branco", "Só o passo de Início"],
                  ] as const).map(([v, t, d]) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        // Troca o nome sugerido junto com o modelo, sem apagar um nome digitado
                        const sugerido = Object.values(NOME_MODELO).includes(form.nome) || !form.nome.trim();
                        setForm({ ...form, modelo: v, nome: sugerido ? NOME_MODELO[v] : form.nome });
                      }}
                      className={`rounded-lg border-2 p-3 text-left transition-colors ${form.modelo === v ? "border-violet-500 bg-violet-50 dark:bg-violet-950/30" : "border-border hover:border-violet-300"}`}
                    >
                      <span className="block text-sm font-medium">{t}</span>
                      <span className="block text-xs text-muted-foreground">{d}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="campo-nome">Nome</Label>
                <Input id="campo-nome" value={form.nome} maxLength={100} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="campo-descricao-opcional">Descrição (opcional)</Label>
                <Textarea id="campo-descricao-opcional" rows={2} value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="campo-instancia-de-whatsapp">Instância de WhatsApp</Label>
                <Select value={form.instanciaId} onValueChange={(v) => setForm({ ...form, instanciaId: v })}>
                  <SelectTrigger id="campo-instancia-de-whatsapp"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">Todas as instâncias</SelectItem>
                    {(instancias as any[]).map((i) => <SelectItem key={i.id} value={String(i.id)}>{i.nome}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="campo-quando-comeca">Quando começa</Label>
                <Select value={form.gatilho} onValueChange={(v) => setForm({ ...form, gatilho: v as Form["gatilho"] })}>
                  <SelectTrigger id="campo-quando-comeca"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="primeira_mensagem">Em qualquer mensagem nova</SelectItem>
                    <SelectItem value="palavra_chave">Só quando a mensagem tiver uma palavra</SelectItem>
                  </SelectContent>
                </Select>
                {form.gatilho === "palavra_chave" && (
                  <Input placeholder="ex.: boleto" value={form.palavraChave} maxLength={100} onChange={(e) => setForm({ ...form, palavraChave: e.target.value })} />
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={salvarForm} disabled={criar.isPending || atualizar.isPending}>{form?.id ? "Salvar" : "Criar e abrir editor"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
