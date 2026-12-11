import { useState } from "react";
import { useLocation } from "wouter";
import {
  Plus, Search, RefreshCw, Inbox, AlertTriangle, UserX, MessageSquareReply, Hourglass, CheckCircle2, Timer, MessageCircle,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useAdminCondominio } from "@/hooks/useAdminCondominio";
import { usePermissions } from "@/hooks/usePermissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AREAS_CHAMADO, STATUS_CHAMADO, type AreaChamado, type StatusChamado } from "@shared/chamados";
import { NovoChamadoDialog } from "@/components/chamados/NovoChamadoDialog";
import { AcessosSindicos } from "@/components/chamados/AcessosSindicos";
import { AreaBadge, PrazoBadge, StatusBadge, dataHora, tempoRelativo } from "@/components/chamados/comum";

const POR_PAGINA = 50;

export default function Chamados() {
  const { user } = useAuth();
  const visaoCondominio = user?.role === "sindico";
  return visaoCondominio ? <ChamadosCondominio /> : <FilaEscritorio />;
}

// ─── Visão do síndico / condomínio ──────────────────────────────────────────

function ChamadosCondominio() {
  const [, navegar] = useLocation();
  const { condominioId, condominios } = useAdminCondominio();
  const [aba, setAba] = useState<"abertos" | "todos">("abertos");
  const [novo, setNovo] = useState(false);
  const lista = trpc.chamados.listar.useQuery({ status: aba, limit: 100 });
  const itens = lista.data?.itens ?? [];
  const aguardandoVoce = itens.filter((c) => c.status === "aguardando_condominio").length;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Chamados</h1>
          <p className="text-sm text-muted-foreground">Fale com o escritório sobre cobrança, jurídico ou assuntos administrativos. Cada pedido recebe um protocolo.</p>
        </div>
        <Button onClick={() => setNovo(true)}><Plus className="mr-1 h-4 w-4" />Abrir chamado</Button>
      </div>

      {aguardandoVoce > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
          <MessageSquareReply className="h-4 w-4" />
          {aguardandoVoce === 1 ? "1 chamado aguarda sua resposta." : `${aguardandoVoce} chamados aguardam sua resposta.`}
        </div>
      )}

      <Tabs value={aba} onValueChange={(v) => setAba(v as typeof aba)}>
        <TabsList>
          <TabsTrigger value="abertos">Em aberto</TabsTrigger>
          <TabsTrigger value="todos">Todos</TabsTrigger>
        </TabsList>
      </Tabs>

      {lista.isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : itens.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-center">
          <Inbox className="h-8 w-8 text-muted-foreground" />
          <p className="font-medium">{aba === "abertos" ? "Nenhum chamado em aberto" : "Nenhum chamado ainda"}</p>
          <p className="text-sm text-muted-foreground">Precisa de algo? Clique em “Abrir chamado”.</p>
        </CardContent></Card>
      ) : (
        <div className="space-y-2">
          {itens.map((c) => (
            <button key={c.id} type="button" onClick={() => navegar(`/chamados/${c.id}`)}
              className="w-full rounded-lg border bg-card p-4 text-left transition hover:bg-muted/40">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{c.protocolo}</span>
                <StatusBadge status={c.status} visaoCondominio />
                <AreaBadge area={c.area} />
                {c.prioridade === "urgente" && <Badge variant="outline" className="border-rose-200 bg-rose-50 text-rose-700">Urgente</Badge>}
                <span className="ml-auto text-xs text-muted-foreground">atualizado {tempoRelativo(c.ultimaInteracaoEm)}</span>
              </div>
              <div className="mt-1 font-medium">{c.titulo}</div>
              <div className="text-xs text-muted-foreground">
                {c.assuntoLabel}{c.unidade ? ` · ${c.unidade}` : ""}{(condominios?.length ?? 0) > 1 ? ` · ${c.condominioNome}` : ""}
                {c.responsavelNome ? ` · com ${c.responsavelNome}` : ""}
              </div>
            </button>
          ))}
        </div>
      )}

      <NovoChamadoDialog
        aberto={novo}
        onFechar={() => setNovo(false)}
        onCriado={(id) => { setNovo(false); navegar(`/chamados/${id}`); }}
        modoEscritorio={false}
        condominios={(condominios ?? []).map((c) => ({ id: c.id, name: c.name }))}
        condominioPadrao={condominioId}
      />
    </div>
  );
}

// ─── Fila do escritório ─────────────────────────────────────────────────────

function Kpi({ icone: Icone, titulo, valor, destaque, onClick }: {
  icone: React.ComponentType<{ className?: string }>; titulo: string; valor: React.ReactNode; destaque?: string; onClick?: () => void;
}) {
  return (
    <Card className={`py-0 ${onClick ? "cursor-pointer transition hover:bg-muted/40" : ""}`} onClick={onClick}>
      <CardContent className="flex items-center gap-3 p-3">
        <Icone className={`h-5 w-5 shrink-0 ${destaque ?? "text-muted-foreground"}`} />
        <div className="min-w-0">
          <div className="text-xs leading-tight text-muted-foreground">{titulo}</div>
          <div className="text-xl font-semibold">{valor}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function FilaEscritorio() {
  const { user } = useAuth();
  const { can } = usePermissions();
  const [, navegar] = useLocation();
  const [aba, setAba] = useState("fila");
  const [status, setStatus] = useState<string>("abertos");
  const [area, setArea] = useState<string>("todas");
  const [responsavel, setResponsavel] = useState<string>("todos");
  const [condominioId, setCondominioId] = useState<string>("todos");
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [offset, setOffset] = useState(0);
  const [novo, setNovo] = useState(false);
  const podeCriar = user?.role === "admin" || user?.role === "cobrador" || can("chamados", "criar");

  const { data: condominios } = trpc.condominios.list.useQuery(undefined);
  const responsaveis = trpc.chamados.responsaveis.useQuery();
  const resumo = trpc.chamados.resumo.useQuery(undefined, { refetchInterval: 60_000 });
  const lista = trpc.chamados.listar.useQuery({
    status: status as StatusChamado | "abertos" | "todos",
    area: area === "todas" ? undefined : (area as AreaChamado),
    responsavelId: responsavel === "todos" ? undefined : responsavel === "sem" || responsavel === "eu" ? responsavel : Number(responsavel),
    condominioId: condominioId === "todos" ? undefined : Number(condominioId),
    busca: buscaAplicada || undefined,
    limit: POR_PAGINA,
    offset,
  }, { refetchInterval: 60_000 });
  const r = resumo.data;
  const filtrar = (f: () => void) => { f(); setOffset(0); };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Central de Chamados</h1>
          <p className="text-sm text-muted-foreground">Pedidos dos síndicos e condomínios para cobrança, jurídico e administrativo.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" onClick={() => { void lista.refetch(); void resumo.refetch(); }} aria-label="Atualizar">
            <RefreshCw className="h-4 w-4" />
          </Button>
          {podeCriar && <Button onClick={() => setNovo(true)}><Plus className="mr-1 h-4 w-4" />Registrar chamado</Button>}
        </div>
      </div>

      <Tabs value={aba} onValueChange={setAba}>
        {user?.role === "admin" && (
          <TabsList>
            <TabsTrigger value="fila">Fila</TabsTrigger>
            <TabsTrigger value="acessos">Acessos dos síndicos</TabsTrigger>
          </TabsList>
        )}

        <TabsContent value="fila" className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            <Kpi icone={Inbox} titulo="Em aberto" valor={r?.abertos ?? "—"} onClick={() => filtrar(() => { setStatus("abertos"); setResponsavel("todos"); })} />
            <Kpi icone={UserX} titulo="Sem responsável" valor={r?.semResponsavel ?? "—"} destaque={r?.semResponsavel ? "text-amber-600" : undefined}
              onClick={() => filtrar(() => { setStatus("abertos"); setResponsavel("sem"); })} />
            <Kpi icone={AlertTriangle} titulo="Atrasados" valor={r?.atrasados ?? "—"} destaque={r?.atrasados ? "text-rose-600" : undefined} />
            <Kpi icone={MessageSquareReply} titulo="Aguardam o escritório" valor={r?.aguardandoEscritorio ?? "—"} />
            <Kpi icone={Hourglass} titulo="Aguardam o condomínio" valor={r?.aguardandoCondominio ?? "—"}
              onClick={() => filtrar(() => setStatus("aguardando_condominio"))} />
            <Kpi icone={CheckCircle2} titulo="Resolvidos (30 dias)" valor={r?.resolvidos30d ?? "—"} destaque="text-emerald-600" />
            <Kpi icone={Timer} titulo="1ª resposta (média)" valor={r?.mediaPrimeiraRespostaHoras != null
              ? <span title={`${r.noPrazoPct}% respondidos no prazo nos últimos 30 dias`}>{r.mediaPrimeiraRespostaHoras} h<span className="block text-xs font-normal text-muted-foreground">{r.noPrazoPct}% no prazo</span></span>
              : "—"} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={status} onValueChange={(v) => filtrar(() => setStatus(v))}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="abertos">Em aberto (todos)</SelectItem>
                {(Object.keys(STATUS_CHAMADO) as StatusChamado[]).map((s) => <SelectItem key={s} value={s}>{STATUS_CHAMADO[s].label}</SelectItem>)}
                <SelectItem value="todos">Todos os status</SelectItem>
              </SelectContent>
            </Select>
            <Select value={area} onValueChange={(v) => filtrar(() => setArea(v))}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as áreas</SelectItem>
                {(Object.keys(AREAS_CHAMADO) as AreaChamado[]).map((a) => <SelectItem key={a} value={a}>{AREAS_CHAMADO[a].label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={responsavel} onValueChange={(v) => filtrar(() => setResponsavel(v))}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os responsáveis</SelectItem>
                <SelectItem value="eu">Comigo</SelectItem>
                <SelectItem value="sem">Sem responsável</SelectItem>
                {(responsaveis.data ?? []).map((u) => <SelectItem key={u.id} value={String(u.id)}>{u.name ?? `#${u.id}`}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={condominioId} onValueChange={(v) => filtrar(() => setCondominioId(v))}>
              <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os condomínios</SelectItem>
                {(condominios ?? []).map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); filtrar(() => setBuscaAplicada(busca.trim())); }}>
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Protocolo, assunto, unidade ou condomínio" className="min-w-52" />
              <Button type="submit" variant="outline" size="icon" aria-label="Buscar"><Search className="h-4 w-4" /></Button>
            </form>
          </div>

          <Card className="overflow-x-auto py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Protocolo</TableHead>
                  <TableHead>Chamado</TableHead>
                  <TableHead>Condomínio</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Responsável</TableHead>
                  <TableHead>1ª resposta</TableHead>
                  <TableHead>Última interação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lista.isLoading ? (
                  <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">Carregando…</TableCell></TableRow>
                ) : !lista.data?.itens.length ? (
                  <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">Nenhum chamado com esses filtros.</TableCell></TableRow>
                ) : lista.data.itens.map((c) => (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => navegar(`/chamados/${c.id}`)}>
                    <TableCell className="font-mono text-xs">{c.protocolo}</TableCell>
                    <TableCell className="whitespace-normal">
                      <div className="flex items-center gap-2 font-medium">
                        {c.prioridade === "urgente" && <Badge variant="outline" className="border-rose-200 bg-rose-50 text-rose-700">Urgente</Badge>}
                        {c.titulo}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                        <AreaBadge area={c.area} />{c.assuntoLabel}{c.unidade ? ` · ${c.unidade}` : ""}
                        {c.canal !== "portal" && <span className="inline-flex items-center gap-0.5"><MessageCircle className="h-3 w-3" />{c.canal}</span>}
                      </div>
                    </TableCell>
                    <TableCell className="min-w-36 whitespace-normal text-sm">{c.condominioNome}</TableCell>
                    <TableCell><StatusBadge status={c.status} /></TableCell>
                    <TableCell className="text-sm">{c.responsavelNome ?? <span className="text-amber-700">Triagem</span>}</TableCell>
                    <TableCell><PrazoBadge situacao={c.situacaoPrazo} prazo={c.prazoResposta} /></TableCell>
                    <TableCell className="text-xs">
                      <div title={dataHora(c.ultimaInteracaoEm)}>{tempoRelativo(c.ultimaInteracaoEm)}</div>
                      {c.aguardandoEscritorio && <div className="font-medium text-indigo-700">aguarda escritório</div>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          {(lista.data?.total ?? 0) > POR_PAGINA && (
            <div className="flex items-center justify-end gap-2 text-sm">
              <span className="text-muted-foreground">{offset + 1}–{Math.min(offset + POR_PAGINA, lista.data!.total)} de {lista.data!.total}</span>
              <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - POR_PAGINA))}>Anterior</Button>
              <Button variant="outline" size="sm" disabled={offset + POR_PAGINA >= lista.data!.total} onClick={() => setOffset(offset + POR_PAGINA)}>Próxima</Button>
            </div>
          )}
        </TabsContent>

        {user?.role === "admin" && (
          <TabsContent value="acessos" className="mt-4">
            <AcessosSindicos condominios={(condominios ?? []).map((c) => ({ id: c.id, name: c.name }))} />
          </TabsContent>
        )}
      </Tabs>

      <NovoChamadoDialog
        aberto={novo}
        onFechar={() => setNovo(false)}
        onCriado={(id) => { setNovo(false); navegar(`/chamados/${id}`); }}
        modoEscritorio
        condominios={(condominios ?? []).map((c) => ({ id: c.id, name: c.name }))}
      />
    </div>
  );
}
