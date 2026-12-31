import { useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { AlertTriangle, Check, ListTodo, Play, Plus, RotateCcw, UserCheck, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  EncerrarTarefaDialog, NovaTarefaDialog, StatusTarefaBadge, dataCurta, useInvalidarTarefas,
} from "@/components/tarefas-cobranca/comum";

type Escopo = "minhas" | "sem_responsavel" | "todas";

export default function TarefasCobranca() {
  const { user } = useAuth();
  const invalidar = useInvalidarTarefas();
  const [escopo, setEscopo] = useState<Escopo>("minhas");
  const [status, setStatus] = useState<"abertas" | "encerradas" | "todas">("abertas");
  const [nova, setNova] = useState(false);
  const [encerrar, setEncerrar] = useState<{ tarefa: { id: number; titulo: string }; acao: "concluida" | "cancelada" } | null>(null);
  const lista = trpc.tarefasCobranca.listar.useQuery({ escopo, status }, { refetchInterval: 60_000 });
  const responsaveis = trpc.tarefasCobranca.responsaveis.useQuery();
  const atualizar = trpc.tarefasCobranca.atualizar.useMutation({ onSuccess: invalidar, onError: (e) => toast.error(e.message) });
  const contagem = lista.data?.contagem;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><ListTodo className="h-6 w-6" />Tarefas da cobrança</h1>
          <p className="text-sm text-muted-foreground">Pedidos dos condomínios (Central de Chamados) e tarefas criadas pela equipe.</p>
        </div>
        <Button onClick={() => setNova(true)}><Plus className="mr-1 h-4 w-4" />Nova tarefa</Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={escopo} onValueChange={(v) => setEscopo(v as Escopo)}>
          <TabsList>
            <TabsTrigger aria-controls={undefined} value="minhas">Minhas{contagem ? ` (${contagem.minhas})` : ""}</TabsTrigger>
            <TabsTrigger aria-controls={undefined} value="sem_responsavel">Na fila{contagem ? ` (${contagem.semResponsavel})` : ""}</TabsTrigger>
            <TabsTrigger aria-controls={undefined} value="todas">Todas</TabsTrigger>
          </TabsList>
        </Tabs>
        <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="abertas">Abertas</SelectItem>
            <SelectItem value="encerradas">Encerradas</SelectItem>
            <SelectItem value="todas">Todas</SelectItem>
          </SelectContent>
        </Select>
        {!!contagem?.atrasadas && (
          <Badge variant="outline" className="gap-1 border-rose-200 bg-rose-50 text-rose-700"><AlertTriangle className="h-3 w-3" />{contagem.atrasadas} atrasada(s)</Badge>
        )}
      </div>

      <Card className="py-0">
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tarefa</TableHead>
                <TableHead>Condomínio</TableHead>
                <TableHead>Responsável</TableHead>
                <TableHead>Prazo</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead className="w-56"><span className="sr-only">Ações</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lista.isLoading ? (
                <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Carregando…</TableCell></TableRow>
              ) : !lista.data?.itens.length ? (
                <TableRow><TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  {escopo === "minhas" ? "Nenhuma tarefa com você. Veja a aba “Na fila”." : "Nenhuma tarefa aqui."}
                </TableCell></TableRow>
              ) : lista.data.itens.map((t) => {
                const aberta = t.status === "pendente" || t.status === "em_andamento";
                return (
                  <TableRow key={t.id}>
                    <TableCell className="max-w-md whitespace-normal">
                      <div className="font-medium leading-snug">{t.titulo}</div>
                      <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                        {t.chamadoId && <Link href={`/chamados/${t.chamadoId}`} className="text-primary hover:underline">Chamado {t.protocolo ?? `#${t.chamadoId}`}</Link>}
                        {t.devedor && <span>Unidade {t.devedor}</span>}
                        {t.prioridade === "urgente" && <span className="font-medium text-rose-700">Urgente</span>}
                      </div>
                      {t.conclusao && <div className="mt-0.5 text-xs text-muted-foreground">“{t.conclusao}”</div>}
                    </TableCell>
                    <TableCell className="text-sm">{t.condominioNome}</TableCell>
                    <TableCell>
                      {aberta ? (
                        <Select value={t.responsavelId ? String(t.responsavelId) : "sem"} disabled={atualizar.isPending}
                          onValueChange={(v) => atualizar.mutate({ id: t.id, responsavelId: v === "sem" ? null : Number(v) })}>
                          <SelectTrigger className="h-8 w-44 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="sem">Fila (sem responsável)</SelectItem>
                            {(responsaveis.data ?? []).map((u) => <SelectItem key={u.id} value={String(u.id)}>{u.name ?? `#${u.id}`}{u.id === user?.id ? " (eu)" : ""}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      ) : <span className="text-sm">{t.responsavelNome ?? "—"}</span>}
                    </TableCell>
                    <TableCell className={`text-sm ${t.atrasada ? "font-medium text-rose-700" : ""}`}>
                      {aberta ? dataCurta(t.prazo) : dataCurta(t.concluidaEm)}{t.atrasada && " · atrasada"}
                    </TableCell>
                    <TableCell><StatusTarefaBadge status={t.status} /></TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {aberta && t.responsavelId !== user?.id && (
                          <Button size="sm" variant="outline" className="h-8 px-2" disabled={atualizar.isPending}
                            onClick={() => atualizar.mutate({ id: t.id, responsavelId: user!.id })}><UserCheck className="mr-1 h-3.5 w-3.5" />Assumir</Button>
                        )}
                        {t.status === "pendente" && t.responsavelId === user?.id && (
                          <Button size="sm" variant="outline" className="h-8 px-2" disabled={atualizar.isPending}
                            onClick={() => atualizar.mutate({ id: t.id, status: "em_andamento" })}><Play className="mr-1 h-3.5 w-3.5" />Iniciar</Button>
                        )}
                        {aberta && (
                          <>
                            <Button size="sm" className="h-8 px-2" onClick={() => setEncerrar({ tarefa: t, acao: "concluida" })}><Check className="mr-1 h-3.5 w-3.5" />Concluir</Button>
                            <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-muted-foreground" title="Cancelar tarefa"
                              onClick={() => setEncerrar({ tarefa: t, acao: "cancelada" })}><X className="h-4 w-4" /></Button>
                          </>
                        )}
                        {!aberta && (
                          <Button size="sm" variant="ghost" className="h-8 px-2" disabled={atualizar.isPending}
                            onClick={() => atualizar.mutate({ id: t.id, status: "pendente" })}><RotateCcw className="mr-1 h-3.5 w-3.5" />Reabrir</Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <NovaTarefaDialog aberto={nova} onFechar={() => setNova(false)} />
      <EncerrarTarefaDialog tarefa={encerrar?.tarefa ?? null} acao={encerrar?.acao ?? "concluida"} onFechar={() => setEncerrar(null)} />
    </div>
  );
}
