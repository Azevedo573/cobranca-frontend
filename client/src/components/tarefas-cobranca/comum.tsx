import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { STATUS_TAREFA_COBRANCA, type StatusTarefaCobranca } from "@shared/chamados";

const STATUS_CLS: Record<StatusTarefaCobranca, string> = {
  pendente: "bg-sky-50 text-sky-700 border-sky-200",
  em_andamento: "bg-indigo-50 text-indigo-700 border-indigo-200",
  concluida: "bg-emerald-50 text-emerald-700 border-emerald-200",
  cancelada: "bg-slate-100 text-slate-600 border-slate-200",
};

export function StatusTarefaBadge({ status }: { status: StatusTarefaCobranca }) {
  return <Badge variant="outline" className={STATUS_CLS[status]}>{STATUS_TAREFA_COBRANCA[status]}</Badge>;
}

export const dataCurta = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "—";

/** "2026-12-15" → fim do expediente em Brasília, no formato aceito pelo servidor. */
export const prazoDoCampo = (dia: string) => (dia ? `${dia}T18:00:00-03:00` : null);

export function useInvalidarTarefas() {
  const utils = trpc.useUtils();
  return () => {
    void utils.tarefasCobranca.listar.invalidate();
    void utils.chamados.trabalho.invalidate();
    void utils.chamados.detalhe.invalidate();
  };
}

/** Criar tarefa de cobrança: a partir de um chamado (chamadoId) ou avulsa (escolhe o condomínio). */
export function NovaTarefaDialog({ aberto, onFechar, chamadoId, condominioId: condominioFixo }: {
  aberto: boolean; onFechar: () => void; chamadoId?: number; condominioId?: number;
}) {
  const { user } = useAuth();
  const invalidar = useInvalidarTarefas();
  const responsaveis = trpc.tarefasCobranca.responsaveis.useQuery(undefined, { enabled: aberto });
  const condominios = trpc.condominios.list.useQuery(undefined, { enabled: aberto && !condominioFixo });
  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");
  const [responsavel, setResponsavel] = useState<string>("sem");
  const [prazo, setPrazo] = useState("");
  const [prioridade, setPrioridade] = useState<"normal" | "urgente">("normal");
  const [condominio, setCondominio] = useState<string>("");
  const [busca, setBusca] = useState("");
  const [devedor, setDevedor] = useState<string>("sem");
  const condominioId = condominioFixo ?? (condominio ? Number(condominio) : undefined);
  const devedores = trpc.tarefasCobranca.devedores.useQuery({ condominioId: condominioId ?? 0, busca }, { enabled: aberto && !!condominioId });

  const limpar = () => { setTitulo(""); setDescricao(""); setResponsavel("sem"); setPrazo(""); setPrioridade("normal"); setCondominio(""); setBusca(""); setDevedor("sem"); };
  const fechar = () => { limpar(); onFechar(); };
  const sucesso = () => { toast.success("Tarefa de cobrança criada."); invalidar(); fechar(); };
  const peloChamado = trpc.chamados.criarTarefaCobranca.useMutation({ onSuccess: sucesso, onError: (e) => toast.error(e.message) });
  const avulsa = trpc.tarefasCobranca.criar.useMutation({ onSuccess: sucesso, onError: (e) => toast.error(e.message) });
  const pendente = peloChamado.isPending || avulsa.isPending;

  const salvar = () => {
    const comum = {
      titulo: titulo.trim(), descricao: descricao.trim() || null, prioridade,
      responsavelId: responsavel === "sem" ? null : Number(responsavel),
      devedorId: devedor === "sem" ? null : Number(devedor), prazo: prazoDoCampo(prazo),
    };
    if (chamadoId) peloChamado.mutate({ chamadoId, ...comum });
    else if (condominioId) avulsa.mutate({ condominioId, ...comum });
  };

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && !pendente && fechar()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Nova tarefa de cobrança</DialogTitle>
          <DialogDescription>{chamadoId ? "A tarefa fica ligada a este chamado e aparece na fila da cobrança." : "A tarefa aparece na fila da cobrança."}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {!condominioFixo && (
            <div className="space-y-1.5">
              <Label htmlFor="campo-condominio">Condomínio</Label>
              <Select value={condominio} onValueChange={(v) => { setCondominio(v); setDevedor("sem"); }}>
                <SelectTrigger id="campo-condominio" className="w-full"><SelectValue placeholder="Escolha o condomínio" /></SelectTrigger>
                <SelectContent>{(condominios.data ?? []).map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5"><Label htmlFor="campo-o-que-precisa-ser-feito">O que precisa ser feito</Label><Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Emitir 2ª via do acordo do 1104" /></div>
          <div className="space-y-1.5"><Label>Detalhes (opcional)</Label><Textarea id="campo-o-que-precisa-ser-feito" rows={3} value={descricao} onChange={(e) => setDescricao(e.target.value)} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="campo-responsavel">Responsável</Label>
              <Select value={responsavel} onValueChange={setResponsavel}>
                <SelectTrigger id="campo-responsavel" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="sem">Fila (sem responsável)</SelectItem>
                  {(responsaveis.data ?? []).map((u) => <SelectItem key={u.id} value={String(u.id)}>{u.name ?? `#${u.id}`}{u.id === user?.id ? " (eu)" : ""}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5"><Label>Prazo</Label><Input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} /></div>
            <div className="space-y-1.5">
              <Label htmlFor="campo-prioridade">Prioridade</Label>
              <Select value={prioridade} onValueChange={(v) => setPrioridade(v as "normal" | "urgente")}>
                <SelectTrigger id="campo-prioridade" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="normal">Normal</SelectItem><SelectItem value="urgente">Urgente</SelectItem></SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="campo-devedor-opcional">Devedor (opcional)</Label>
              <Select value={devedor} onValueChange={setDevedor} disabled={!condominioId}>
                <SelectTrigger id="campo-devedor-opcional" className="w-full"><SelectValue placeholder="Nenhum" /></SelectTrigger>
                <SelectContent>
                  <div className="p-1"><Input className="h-8" placeholder="Buscar unidade ou nome" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => e.stopPropagation()} /></div>
                  <SelectItem value="sem">Nenhum</SelectItem>
                  {(devedores.data ?? []).map((d) => (
                    <SelectItem key={d.id} value={String(d.id)}>{[d.bloco, d.unitNumber].filter(Boolean).join(" ")}{d.name ? ` — ${d.name}` : ""}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={fechar} disabled={pendente}>Cancelar</Button>
          <Button onClick={salvar} disabled={pendente || titulo.trim().length < 3 || !condominioId}>
            {pendente && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Criar tarefa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Concluir (com observação opcional) ou cancelar uma tarefa. */
export function EncerrarTarefaDialog({ tarefa, acao, onFechar }: {
  tarefa: { id: number; titulo: string } | null; acao: "concluida" | "cancelada"; onFechar: () => void;
}) {
  const invalidar = useInvalidarTarefas();
  const [texto, setTexto] = useState("");
  const atualizar = trpc.tarefasCobranca.atualizar.useMutation({
    onSuccess: () => { toast.success(acao === "concluida" ? "Tarefa concluída." : "Tarefa cancelada."); setTexto(""); invalidar(); onFechar(); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open={!!tarefa} onOpenChange={(v) => !v && !atualizar.isPending && onFechar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{acao === "concluida" ? "Concluir tarefa" : "Cancelar tarefa"}</DialogTitle>
          <DialogDescription>{tarefa?.titulo}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label>{acao === "concluida" ? "O que foi feito (vai para a nota interna do chamado)" : "Motivo"}</Label>
          <Textarea rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={acao === "concluida" ? "Ex.: 2ª via enviada ao morador por e-mail." : ""} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar} disabled={atualizar.isPending}>Voltar</Button>
          <Button variant={acao === "cancelada" ? "destructive" : "default"} disabled={atualizar.isPending}
            onClick={() => tarefa && atualizar.mutate({ id: tarefa.id, status: acao, conclusao: texto.trim() || null })}>
            {atualizar.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{acao === "concluida" ? "Concluir" : "Cancelar tarefa"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
