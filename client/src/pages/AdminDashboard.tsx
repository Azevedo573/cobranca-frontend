import { useState, useMemo } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CarteiraEmAberto } from "@/components/cobranca/CarteiraEmAberto";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { trpc } from "@/lib/trpc";
import {
  Building2, Users, FileText, TrendingUp, Plus, Phone, Clock,
  BarChart3, CalendarIcon, Filter, X,
} from "lucide-react";
import { Link } from "wouter";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn } from "@/lib/utils";

export default function AdminDashboard() {
  const { user, logout } = useAuth();

  // Filtros
  const [dataInicio, setDataInicio] = useState<Date | undefined>(undefined);
  const [dataFim, setDataFim] = useState<Date | undefined>(undefined);
  const [colaboradorId, setColaboradorId] = useState<number | undefined>(undefined);
  const [condominioFiltroId, setCondominioFiltroId] = useState<number | undefined>(undefined);
  const [calendarAberto, setCalendarAberto] = useState<"inicio" | "fim" | null>(null);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);

  const { data: condominios, isLoading } = trpc.condominios.list.useQuery();
  const { data: colaboradores } = trpc.tentativas.listarColaboradores.useQuery();
  const { data: kpisMes, isLoading: loadingKpisMes } = trpc.executivo.kpisEstrategicos.useQuery({ periodo: "mes" });

  // Query filtrada (usa a nova procedure)
  const filtroInput = useMemo(() => ({
    dataInicio,
    dataFim,
    colaboradorId,
    condominioId: condominioFiltroId,
    limite: 100,
  }), [dataInicio, dataFim, colaboradorId, condominioFiltroId]);

  const { data: tentativasFiltradas, isLoading: loadingTentativas } = trpc.tentativas.listAllFiltrada.useQuery(filtroInput);

  const temFiltroAtivo = !!(dataInicio || dataFim || colaboradorId || condominioFiltroId);

  const limparFiltros = () => {
    setDataInicio(undefined);
    setDataFim(undefined);
    setColaboradorId(undefined);
    setCondominioFiltroId(undefined);
  };

  const getContactTypeBadge = (type: string) => {
    const variants: Record<string, { label: string; className: string }> = {
      telefone: { label: "Telefone", className: "bg-blue-500/10 text-blue-500 hover:bg-blue-500/20" },
      email: { label: "E-mail", className: "bg-purple-500/10 text-purple-500 hover:bg-purple-500/20" },
      whatsapp: { label: "WhatsApp", className: "bg-green-500/10 text-green-500 hover:bg-green-500/20" },
      pessoal: { label: "Pessoal", className: "bg-orange-500/10 text-orange-500 hover:bg-orange-500/20" },
    };
    return variants[type] || { label: type, className: "bg-muted text-muted-foreground" };
  };

  const getResultBadge = (result: string | null) => {
    if (!result) return { label: "Pendente", className: "bg-muted text-muted-foreground" };
    const variants: Record<string, { label: string; className: string }> = {
      sem_resposta: { label: "Sem Resposta", className: "bg-gray-500/10 text-gray-500" },
      promessa_pagamento: { label: "Promessa", className: "bg-secondary/10 text-secondary" },
      recusa: { label: "Recusa", className: "bg-destructive/10 text-destructive" },
      outro: { label: "Outro", className: "bg-muted text-muted-foreground" },
      deseja_acordo: { label: "Deseja Acordo", className: "bg-blue-500/10 text-blue-600" },
    };
    return variants[result] || { label: result, className: "bg-muted text-muted-foreground" };
  };

  // KPIs calculados a partir das tentativas filtradas
  const kpis = useMemo(() => {
    const lista = tentativasFiltradas || [];
    const promessas = lista.filter(t => t.result === "promessa_pagamento").length;
    const semResposta = lista.filter(t => t.result === "sem_resposta").length;
    return { total: lista.length, promessas, semResposta };
  }, [tentativasFiltradas]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto" />
          <p className="mt-4 text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  const fmtBRL = (centavos: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(centavos / 100);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="container mx-auto px-4 py-5">
          <h1 className="text-2xl font-semibold text-foreground">Painel</h1>
          <p className="text-sm text-muted-foreground">
            {condominios?.length ?? 0} {condominios?.length === 1 ? "condomínio cadastrado" : "condomínios cadastrados"}
          </p>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6 space-y-6">

        {/* ── Dinheiro do mês: o que mais importa para quem cobra ── */}
        <section aria-labelledby="titulo-mes" className="overflow-hidden rounded-xl border bg-card">
          <div className="flex items-baseline justify-between gap-2 px-5 pt-4">
            <h2 id="titulo-mes" className="text-base font-semibold">Este mês</h2>
            <Link href="/admin/executivo" className="text-sm text-primary hover:underline">Ver painel executivo</Link>
          </div>
          <dl className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border">
            <div className="px-5 py-4">
              <dt className="text-sm text-muted-foreground">Recuperado</dt>
              <dd className="mt-1 text-2xl sm:text-3xl font-semibold tabular-nums text-st-acordo">
                {loadingKpisMes ? "…" : fmtBRL(kpisMes?.valorRecuperado ?? 0)}
              </dd>
              {kpisMes && kpisMes.variacaoRecuperacao !== 0 && (
                <dd className="text-xs text-muted-foreground mt-0.5">
                  {kpisMes.variacaoRecuperacao > 0 ? "+" : ""}{kpisMes.variacaoRecuperacao}% sobre o mês anterior
                </dd>
              )}
            </div>
            <div className="px-5 py-4">
              <dt className="text-sm text-muted-foreground">Acordos fechados</dt>
              <dd className="mt-1 text-2xl sm:text-3xl font-semibold tabular-nums">
                {loadingKpisMes ? "…" : kpisMes?.qtdAcordos ?? 0}
              </dd>
              {kpisMes && kpisMes.ticketMedio > 0 && (
                <dd className="text-xs text-muted-foreground mt-0.5">Ticket médio {fmtBRL(kpisMes.ticketMedio)}</dd>
              )}
            </div>
            <div className="px-5 py-4">
              <dt className="text-sm text-muted-foreground">Parcelas de acordo atrasadas</dt>
              <dd className={cn("mt-1 text-2xl sm:text-3xl font-semibold tabular-nums", (kpisMes?.qtdParcelasAtrasadas ?? 0) > 0 && "text-st-critico")}>
                {loadingKpisMes ? "…" : fmtBRL(kpisMes?.valorParcelasAtrasadas ?? 0)}
              </dd>
              <dd className="text-xs text-muted-foreground mt-0.5">
                {kpisMes?.qtdParcelasAtrasadas ?? 0} {(kpisMes?.qtdParcelasAtrasadas ?? 0) === 1 ? "parcela" : "parcelas"}
              </dd>
            </div>
            <div className="px-5 py-4">
              <dt className="text-sm text-muted-foreground">Devedores inadimplentes</dt>
              <dd className="mt-1 text-2xl sm:text-3xl font-semibold tabular-nums">
                {loadingKpisMes ? "…" : kpisMes?.totalInadimplentes ?? 0}
              </dd>
              {kpisMes && (
                <dd className="text-xs text-muted-foreground mt-0.5">Taxa de recuperação {kpisMes.taxaRecuperacao}%</dd>
              )}
            </div>
          </dl>
        </section>

        {/* ── Carteira em aberto por faixa de atraso ── */}
        <CarteiraEmAberto />

        {/* ── Contatos: filtros numa barra e números do período ── */}
        <section aria-labelledby="titulo-contatos" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="titulo-contatos" className="text-base font-semibold">Contatos de cobrança</h2>
            <Button
              variant="outline"
              size="sm"
              className="sm:hidden"
              onClick={() => setFiltrosAbertos((v) => !v)}
              aria-expanded={filtrosAbertos}
            >
              <Filter className="mr-1.5 h-3.5 w-3.5" />
              {temFiltroAtivo ? "Filtros ativos" : "Filtrar"}
            </Button>
          </div>
          <div className={cn("rounded-xl border bg-card p-3", !filtrosAbertos && "hidden sm:block")}>
            <div className="flex flex-wrap gap-2 items-center">

              {/* Data Início */}
              <div>
                <Popover open={calendarAberto === "inicio"} onOpenChange={(o) => setCalendarAberto(o ? "inicio" : null)}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className={cn(
                        "h-9 w-36 justify-start text-left font-normal",
                        !dataInicio && "text-muted-foreground"
                      )}
                    >
                      <CalendarIcon className="mr-2 h-3.5 w-3.5" />
                      {dataInicio ? format(dataInicio, "dd/MM/yyyy") : "Data inicial"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={dataInicio}
                      onSelect={(d) => { setDataInicio(d); setCalendarAberto(null); }}
                      locale={ptBR}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {/* Data Fim */}
              <div>
                <Popover open={calendarAberto === "fim"} onOpenChange={(o) => setCalendarAberto(o ? "fim" : null)}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className={cn(
                        "h-9 w-36 justify-start text-left font-normal",
                        !dataFim && "text-muted-foreground"
                      )}
                    >
                      <CalendarIcon className="mr-2 h-3.5 w-3.5" />
                      {dataFim ? format(dataFim, "dd/MM/yyyy") : "Data final"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={dataFim}
                      onSelect={(d) => { setDataFim(d); setCalendarAberto(null); }}
                      locale={ptBR}
                      disabled={(d) => dataInicio ? d < dataInicio : false}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {/* Colaborador */}
              <div>
                <Select
                  value={colaboradorId ? String(colaboradorId) : "todos"}
                  onValueChange={(v) => setColaboradorId(v === "todos" ? undefined : Number(v))}
                >
                  <SelectTrigger className="w-48 h-9 text-sm">
                    <SelectValue placeholder="Todos os colaboradores" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os colaboradores</SelectItem>
                    {colaboradores?.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name || c.email || `ID ${c.id}`}
                        {c.role && (
                          <span className="ml-1 text-xs text-muted-foreground">({c.role})</span>
                        )}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Condomínio */}
              <div>
                <Select
                  value={condominioFiltroId ? String(condominioFiltroId) : "todos"}
                  onValueChange={(v) => setCondominioFiltroId(v === "todos" ? undefined : Number(v))}
                >
                  <SelectTrigger className="w-52 h-9 text-sm">
                    <SelectValue placeholder="Todos os condomínios" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os condomínios</SelectItem>
                    {condominios?.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Limpar filtros */}
              {temFiltroAtivo && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={limparFiltros}
                  className="h-9 text-muted-foreground hover:text-destructive"
                >
                  <X className="mr-1 h-3.5 w-3.5" />
                  Limpar filtros
                </Button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border bg-card px-4 py-3">
              <p className="text-sm text-muted-foreground">Tentativas</p>
              <p className="text-2xl font-semibold tabular-nums">{kpis.total}</p>
            </div>
            <div className="rounded-xl border bg-card px-4 py-3">
              <p className="text-sm text-muted-foreground">Promessas</p>
              <p className="text-2xl font-semibold tabular-nums text-st-acordo">{kpis.promessas}</p>
            </div>
            <div className="rounded-xl border bg-card px-4 py-3">
              <p className="text-sm text-muted-foreground">Sem resposta</p>
              <p className="text-2xl font-semibold tabular-nums text-st-atraso">{kpis.semResposta}</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {temFiltroAtivo ? "Contando até 100 tentativas do filtro selecionado." : "Contando as 100 tentativas mais recentes."}
          </p>
        </section>

        {/* ── Tentativas de Cobrança ── */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Phone className="h-5 w-5 text-primary" />
                  Tentativas de Cobrança
                  {temFiltroAtivo && (
                    <Badge variant="outline" className="text-xs font-normal">
                      {kpis.total} resultado{kpis.total !== 1 ? "s" : ""}
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>
                  {temFiltroAtivo
                    ? "Resultados filtrados — ajuste os filtros acima para refinar"
                    : "Histórico de contatos realizados pelos colaboradores (últimas 100)"}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loadingTentativas ? (
              <div className="text-center py-10">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
              </div>
            ) : tentativasFiltradas && tentativasFiltradas.length > 0 ? (
              <div className="space-y-3">
                {tentativasFiltradas.slice(0, 5).map((tentativa) => {
                  const condominio = condominios?.find(c => c.id === tentativa.condominioId);
                  const contactBadge = getContactTypeBadge(tentativa.contactType);
                  const resultBadge = getResultBadge(tentativa.result);
                  const colaborador = tentativa.userName || "Colaborador";

                  return (
                    <div key={tentativa.id} className="flex items-start gap-4 p-4 rounded-lg border bg-card hover:bg-muted/50 transition-colors">
                      <div className="flex-shrink-0 mt-1">
                        <Clock className="h-5 w-5 text-muted-foreground" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div>
                            <p className="font-medium text-sm">
                              {condominio?.name || "Condomínio não encontrado"}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Devedor ID: {tentativa.devedorId}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <Badge variant="outline" className={contactBadge.className}>
                              {contactBadge.label}
                            </Badge>
                            <Badge variant="outline" className={resultBadge.className}>
                              {resultBadge.label}
                            </Badge>
                          </div>
                        </div>
                        {tentativa.notes && (
                          <p className="text-sm text-muted-foreground mb-2 line-clamp-2">
                            {tentativa.notes}
                          </p>
                        )}
                        <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                          <span className="font-medium text-secondary">
                            👤 {colaborador}
                          </span>
                          <span>
                            {new Date(tentativa.attemptDate).toLocaleString("pt-BR", {
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          {tentativa.nextAttemptDate && (
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              Próxima: {new Date(tentativa.nextAttemptDate).toLocaleDateString("pt-BR")}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {tentativasFiltradas.length > 5 && (
                  <div className="pt-2 border-t text-center">
                    <Link href="/tentativas">
                      <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground">
                        Ver todas ({tentativasFiltradas.length} tentativas)
                      </Button>
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-12">
                <Phone className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">
                  {temFiltroAtivo
                    ? "Nenhuma tentativa encontrada com os filtros aplicados"
                    : "Nenhuma tentativa de cobrança registrada"}
                </p>
                {temFiltroAtivo && (
                  <Button variant="ghost" size="sm" onClick={limparFiltros} className="mt-2">
                    Limpar filtros
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── Ações Rápidas + Condomínios ── */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Ações Rápidas</CardTitle>
              <CardDescription>Gerenciar o sistema</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Link href="/admin/condominios">
                <Button className="w-full justify-start" variant="outline">
                  <Building2 className="mr-2 h-4 w-4" />
                  Gerenciar Condomínios
                </Button>
              </Link>
              <Link href="/admin/usuarios">
                <Button className="w-full justify-start" variant="outline">
                  <Users className="mr-2 h-4 w-4" />
                  Gerenciar Usuários
                </Button>
              </Link>
              <Link href="/admin/executivo">
                <Button className="w-full justify-start bg-indigo-600 hover:bg-indigo-700 text-white border-0">
                  <BarChart3 className="mr-2 h-4 w-4" />
                  Centro de Inteligência Operacional
                </Button>
              </Link>
              <Link href="/admin/relatorios/produtividade">
                <Button className="w-full justify-start" variant="outline">
                  <BarChart3 className="mr-2 h-4 w-4" />
                  Relatório de Produtividade
                </Button>
              </Link>
              <Link href="/devedores">
                <Button className="w-full justify-start" variant="outline">
                  <Users className="mr-2 h-4 w-4" />
                  Ver Devedores
                </Button>
              </Link>
              <Link href="/cobrancas">
                <Button className="w-full justify-start" variant="outline">
                  <FileText className="mr-2 h-4 w-4" />
                  Ver Cobranças
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Condomínios Recentes</CardTitle>
              <CardDescription>Últimos cadastrados</CardDescription>
            </CardHeader>
            <CardContent>
              {condominios && condominios.length > 0 ? (
                <div className="space-y-2">
                  {condominios.slice(0, 5).map((cond) => (
                    <div key={cond.id} className="flex items-center justify-between p-2 rounded-lg hover:bg-muted/50">
                      <div>
                        <p className="font-medium text-sm">{cond.name}</p>
                        <p className="text-xs text-muted-foreground">{cond.city || "Sem cidade"}</p>
                      </div>
                      <Link href={`/admin/condominios/${cond.id}`}>
                        <Button size="sm" variant="ghost">Ver</Button>
                      </Link>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8">
                  <Building2 className="h-12 w-12 text-muted-foreground mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">Nenhum condomínio cadastrado</p>
                  <Link href="/admin/condominios/novo">
                    <Button className="mt-4" size="sm">
                      <Plus className="mr-2 h-4 w-4" />
                      Cadastrar Primeiro Condomínio
                    </Button>
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
