import { useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { Check, ExternalLink, Gavel, ListTodo, Loader2, Play, Plus, UserCheck } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  EncerrarTarefaDialog, NovaTarefaDialog, StatusTarefaBadge, dataCurta, useInvalidarTarefas,
} from "@/components/tarefas-cobranca/comum";

const ROTULO_DEMANDA: Record<string, string> = { aberta: "Aberta", em_andamento: "Em andamento", concluida: "Concluída", cancelada: "Cancelada" };

/** Painel "Tarefas e demandas" do chamado (somente escritório). */
export function TrabalhoDoChamado({ chamadoId, condominioId, encerrado }: { chamadoId: number; condominioId: number; encerrado: boolean }) {
  const { user } = useAuth();
  const invalidar = useInvalidarTarefas();
  const trabalho = trpc.chamados.trabalho.useQuery({ id: chamadoId }, { refetchInterval: 30_000 });
  const [nova, setNova] = useState(false);
  const [encerrar, setEncerrar] = useState<{ id: number; titulo: string } | null>(null);
  const atualizar = trpc.tarefasCobranca.atualizar.useMutation({ onSuccess: invalidar, onError: (e) => toast.error(e.message) });
  const gerar = trpc.chamados.gerarDemanda.useMutation({
    onSuccess: (r) => { toast.success(`Demanda jurídica ${r.numero} criada.`); invalidar(); },
    onError: (e) => toast.error(e.message),
  });
  const podeJuridico = user?.role === "admin" || user?.role === "advogado" || user?.role === "colaborador";

  const tarefas = trabalho.data?.tarefasCobranca ?? [];
  const demandas = trabalho.data?.demandas ?? [];

  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-sm">Tarefas e demandas</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {trabalho.isLoading ? <p className="text-xs text-muted-foreground">Carregando…</p> : (
          <>
            {!tarefas.length && !demandas.length && (
              <p className="text-xs text-muted-foreground">Nenhuma tarefa ligada a este chamado.</p>
            )}
            {tarefas.map((t) => {
              const aberta = t.status === "pendente" || t.status === "em_andamento";
              return (
                <div key={t.id} className="space-y-1.5 rounded-md border p-2.5">
                  <div className="flex items-start gap-2">
                    <ListTodo className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                    <span className="flex-1 leading-snug">{t.titulo}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <StatusTarefaBadge status={t.status} />
                    <span>{t.responsavelNome ?? "Na fila"}</span>
                    {t.prazo && aberta && <span>· até {dataCurta(t.prazo)}</span>}
                  </div>
                  {t.conclusao && <p className="text-xs text-muted-foreground">“{t.conclusao}”</p>}
                  {aberta && (
                    <div className="flex flex-wrap gap-1.5">
                      {t.responsavelId !== user?.id && (
                        <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={atualizar.isPending}
                          onClick={() => atualizar.mutate({ id: t.id, responsavelId: user!.id })}>
                          <UserCheck className="mr-1 h-3 w-3" />Assumir
                        </Button>
                      )}
                      {t.status === "pendente" && (
                        <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={atualizar.isPending}
                          onClick={() => atualizar.mutate({ id: t.id, status: "em_andamento", ...(t.responsavelId ? {} : { responsavelId: user!.id }) })}>
                          <Play className="mr-1 h-3 w-3" />Iniciar
                        </Button>
                      )}
                      <Button size="sm" className="h-7 px-2 text-xs" onClick={() => setEncerrar({ id: t.id, titulo: t.titulo })}>
                        <Check className="mr-1 h-3 w-3" />Concluir
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
            {demandas.map((d) => (
              <div key={d.id} className="space-y-1 rounded-md border p-2.5">
                <div className="flex items-center gap-2">
                  <Gavel className="h-3.5 w-3.5 shrink-0 text-purple-600" />
                  <span className="flex-1">Demanda jurídica {d.numero}</span>
                  {podeJuridico && (
                    <Link href={`/admin/juridico/demanda/${d.id}`} className="text-xs text-primary hover:underline inline-flex items-center gap-0.5">
                      Abrir<ExternalLink className="h-3 w-3" />
                    </Link>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <Badge variant="outline" className={d.status === "concluida" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-purple-200 bg-purple-50 text-purple-700"}>
                    {d.colunaNome ?? ROTULO_DEMANDA[d.status] ?? d.status}
                  </Badge>
                  <span>{d.responsavelNome ?? (d.equipeId ? "Aguardando distribuição" : "Sem equipe")}</span>
                  {d.tarefasTotal > 0 && <span>· {d.tarefasTotal - d.tarefasAbertas}/{d.tarefasTotal} tarefas</span>}
                </div>
              </div>
            ))}
          </>
        )}
        {!encerrado && (
          <div className="grid gap-1.5 pt-1">
            <Button size="sm" variant="outline" onClick={() => setNova(true)}><Plus className="mr-1 h-4 w-4" />Tarefa de cobrança</Button>
            {!demandas.length && podeJuridico && (
              <Button size="sm" variant="outline" disabled={gerar.isPending} onClick={() => gerar.mutate({ chamadoId })}>
                {gerar.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Gavel className="mr-1 h-4 w-4" />}Gerar demanda jurídica
              </Button>
            )}
          </div>
        )}
        <p className="text-xs text-muted-foreground">Quando tudo for concluído, você recebe um aviso para responder ao condomínio.</p>
      </CardContent>
      <NovaTarefaDialog aberto={nova} onFechar={() => setNova(false)} chamadoId={chamadoId} condominioId={condominioId} />
      <EncerrarTarefaDialog tarefa={encerrar} acao="concluida" onFechar={() => setEncerrar(null)} />
    </Card>
  );
}
