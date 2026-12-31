import { BtgBoletosAcordo } from "@/components/btg/BtgBoletosAcordo";
import { useConfirmar } from "@/components/ConfirmarProvider";
import { BtgBoletoParcela } from "@/components/btg/BtgBoletoParcela";
import React, { useState } from "react";
import { useRoute, Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  HandshakeIcon,
  ArrowLeft,
  DollarSign,
  Calendar,
  User,
  CheckCircle2,
  XCircle,
  Clock,
  TrendingUp,
  FileText,
  MailCheck,
  Copy,
  ExternalLink,
  Loader2,
  Download,
  Building2,
  ChevronDown,
  ChevronUp,
  Info,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { mensagemDeErro } from "@/lib/mensagemDeErro";
import { HistoricoConsolidacoes } from "@/components/HistoricoConsolidacoes";
import { GerarDocumentoModal } from "@/components/GerarDocumentoModal";
import { BTGEnviarParcelasAcordoModal } from "@/components/BTGEnviarParcelasAcordoModal";
import { caminhoCnabAcordo } from "@/lib/btgCanaisUI";
import { SituacaoCanalParcela } from "@/components/btg/CanaisUI";
import { alvoRecuperacaoDaParcela } from "@/components/btg/btgRecuperacaoUI";

export default function AcordoDetalhes() {
  const confirmar = useConfirmar();
  const { user } = useAuth();
  const { can } = usePermissions();
  const [, params] = useRoute("/acordos/:id");
  const acordoId = Number(params?.id);
  const [modalDocumentoOpen, setModalDocumentoOpen] = useState(false);
  const [btgAcordoOpen, setBtgAcordoOpen] = useState(false);
  const [breakdownExpandido, setBreakdownExpandido] = useState<Set<number>>(new Set());

  const toggleBreakdown = (parcelaId: number) => {
    setBreakdownExpandido((prev) => {
      const next = new Set(prev);
      next.has(parcelaId) ? next.delete(parcelaId) : next.add(parcelaId);
      return next;
    });
  };

  const fmtCents = (v: number | null | undefined) =>
    v != null
      ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v / 100)
      : "-";

  const utils = trpc.useUtils();
  const [relatorioUrl, setRelatorioUrl] = useState<string | null>(null);

  // Buscar dados do acordo
  const { data: acordo, isLoading: loadingAcordo } = trpc.acordos.getById.useQuery(
    { id: acordoId },
    { enabled: !!acordoId }
  );

  // Buscar dados do condomínio para verificar o billingIssuer e modoBoleto
  const { data: condominio } = trpc.condominios.getById.useQuery(
    { id: acordo?.condominioId ?? 0 },
    { enabled: !!acordo?.condominioId }
  );
  const situacaoBancaria = trpc.btgCanais.situacaoAcordo.useQuery(
    { acordoId }, { enabled: !!acordoId && user?.role === "admin" },
  );
  // Somente leitura local: indica parcelas cujo envio ao BTG falhou ou ficou incerto.
  const boletosBtg = trpc.btgBoletos.listarAcordo.useQuery(
    { acordoId }, { enabled: !!acordoId && user?.role === "admin", retry: false },
  );
  const parcelasComFalhaBtg = boletosBtg.data?.parcelas.filter(p => alvoRecuperacaoDaParcela(p)) ?? [];

  // Mutation para gerar relatório para administradora
  const gerarRelatorioMutation = trpc.acordos.gerarRelatorioAdministradora.useMutation({
    onSuccess: (data) => {
      setRelatorioUrl(data.url);
      window.open(data.url, '_blank');
      toast.success(`Relatório gerado para ${data.nomeEmissor}!`);
    },
    onError: (err) => toast.error('Erro ao gerar relatório: ' + err.message),
  });

  // Demonstrativo informativo: não emite boleto, não altera parcelas e não contém Pix.
  const gerarPlanoCompletoMutation = trpc.acordos.gerarPlanoCompletoPDF.useMutation({
    onSuccess: (data) => {
      window.open(data.url, "_blank", "noopener,noreferrer");
      toast.success(`Demonstrativo gerado com ${data.quantidadeDividas} dívida(s) de origem e ${data.quantidadeParcelas} etapa(s).`);
    },
    onError: (err) => toast.error("Erro ao gerar demonstrativo: " + err.message),
  });

  // Derivar se o emissor é administradora/outro (não emissão própria)
  const isAdministradora = condominio?.billingIssuer !== 'emissao_propria';
  const nomeEmissor = condominio?.billingIssuer === 'outro' && condominio?.customBillingIssuer
    ? condominio.customBillingIssuer
    : 'Administradora';

  // Buscar parcelas do acordo
  const { data: parcelas, isLoading: loadingParcelas } = trpc.acordos.getParcelas.useQuery(
    { acordoId },
    { enabled: !!acordoId }
  );

  // Mutation para marcar parcela como paga
  const marcarPagaMutation = trpc.acordos.updateParcela.useMutation({
    onSuccess: () => {
      // Invalidar queries para atualizar dados
      utils.acordos.getParcelas.invalidate({ acordoId });
      utils.acordos.getById.invalidate({ id: acordoId });
    },
  });

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(value / 100); // Converter centavos para reais
  };

  const formatDate = (date: string | Date | null) => {
    if (!date) return "-";
    return new Date(date).toLocaleDateString("pt-BR");
  };

  const getStatusBadge = (status: string) => {
    const config = {
      pendente: { variant: "outline" as const, icon: Clock, color: "text-yellow-600" },
      pago: { variant: "secondary" as const, icon: CheckCircle2, color: "text-green-600" },
      atrasado: { variant: "destructive" as const, icon: XCircle, color: "text-red-600" },
    };
    const { variant, icon: Icon, color } = config[status as keyof typeof config] || config.pendente;
    
    return (
      <Badge variant={variant} className="gap-1">
        <Icon className={`h-3 w-3 ${color}`} />
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </Badge>
    );
  };

  const handleMarcarPaga = async (parcelaId: number) => {
    if (!(await confirmar({ titulo: "Confirmar o pagamento desta parcela?", descricao: "A parcela será registrada como paga hoje.", acao: "Confirmar pagamento" }))) return;
    
    try {
      await marcarPagaMutation.mutateAsync({
        id: parcelaId,
        status: "pago",
        paymentDate: new Date(),
      });
      toast.success("Parcela marcada como paga.");
    } catch (error) {
      toast.error(mensagemDeErro(error, "Não foi possível marcar a parcela como paga. Tente de novo."));
    }
  };

  // Calcular estatísticas
  const parcelasPagas = parcelas?.filter((p) => p.status === "pago").length || 0;
  const totalParcelas = parcelas?.length || 0;
  const progressoPorcentagem = totalParcelas > 0 ? (parcelasPagas / totalParcelas) * 100 : 0;
  const valorPago = parcelas?.filter((p) => p.status === "pago").reduce((acc, p) => acc + p.amount, 0) || 0;
  const valorRestante = (acordo?.agreedAmount || 0) - valorPago;
  const parcelasEmAberto = parcelas?.filter((p) => ["pendente", "atrasado"].includes(p.status)) ?? [];
  const proximaParcela = [...parcelasEmAberto].sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())[0];

  if (loadingAcordo || loadingParcelas) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-muted-foreground">Carregando detalhes do acordo...</p>
        </div>
      </div>
    );
  }

  if (!acordo) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <XCircle className="h-16 w-16 text-destructive mx-auto mb-4" />
          <h1 className="text-2xl font-bold mb-2">Acordo não encontrado</h1>
          <p className="text-muted-foreground mb-4">O acordo solicitado não existe ou foi removido.</p>
          <Link href="/acordos">
            <Button>
              <ArrowLeft className="h-4 w-4 mr-2" />
              Voltar para Acordos
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Cabeçalho executivo: contexto do acordo, métricas-chave e próximo passo. */}
        <section className="space-y-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <Link href="/acordos" className="inline-flex items-center text-sm font-medium text-blue-700 hover:text-blue-900">
                <ArrowLeft className="mr-1 h-4 w-4" /> Voltar para acordos
              </Link>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <h1 className="text-3xl font-bold tracking-tight">Acordo #{acordo.id}</h1>
                <Badge className={acordo.status === "ativo" ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-100" : ""} variant={acordo.status === "ativo" ? "secondary" : "outline"}>
                  {acordo.status.charAt(0).toUpperCase() + acordo.status.slice(1)}
                </Badge>
              </div>
              <p className="mt-1 text-muted-foreground">
                {condominio?.name ?? `Condomínio #${acordo.condominioId}`} · Gestão de parcelas e envio financeiro
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {can("acordos", "exportar") && parcelas && parcelas.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => gerarPlanoCompletoMutation.mutate({ acordoId })}
                  disabled={gerarPlanoCompletoMutation.isPending}
                  title="Documento informativo com a origem das dívidas e todas as parcelas; não é boleto."
                >
                  {gerarPlanoCompletoMutation.isPending
                    ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    : <Download className="mr-2 h-4 w-4" />}
                  {gerarPlanoCompletoMutation.isPending ? "Gerando demonstrativo..." : "Demonstrativo completo (PDF)"}
                </Button>
              )}
              {isAdministradora && (
                relatorioUrl ? (
                  <Button variant="outline" size="sm" onClick={() => window.open(relatorioUrl, "_blank")}>
                    <Download className="mr-2 h-4 w-4" /> Baixar relatório
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => gerarRelatorioMutation.mutate({ acordoId })} disabled={gerarRelatorioMutation.isPending}>
                    {gerarRelatorioMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Building2 className="mr-2 h-4 w-4" />}
                    {gerarRelatorioMutation.isPending ? "Gerando..." : `Relatório para ${nomeEmissor}`}
                  </Button>
                )
              )}
              <Button variant="outline" size="sm" onClick={() => setModalDocumentoOpen(true)} disabled={!parcelas || parcelas.length === 0}>
                <FileText className="mr-2 h-4 w-4" /> Gerar documento
              </Button>
              {acordo.status === "ativo" && user?.role === "admin" && (
                <>
                  <Button size="sm" onClick={() => setBtgAcordoOpen(true)}>
                    <Send className="mr-2 h-4 w-4" /> Enviar ao BTG pela API
                  </Button>
                  <Button size="sm" variant="outline" asChild>
                    <Link href={caminhoCnabAcordo(acordo.id, acordo.condominioId)}><FileText className="mr-2 h-4 w-4" />Gerar remessa CNAB</Link>
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="border-border/80 shadow-sm">
              <CardContent className="p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Valor acordado</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums">{formatCurrency(acordo.agreedAmount)}</p>
              </CardContent>
            </Card>
            <Card className="border-border/80 shadow-sm">
              <CardContent className="p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Parcelas em aberto</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums">{parcelasEmAberto.length} <span className="text-base font-medium text-muted-foreground">de {totalParcelas}</span></p>
              </CardContent>
            </Card>
            <Card className="border-border/80 shadow-sm">
              <CardContent className="p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Próximo vencimento</p>
                <p className="mt-2 text-xl font-semibold">{proximaParcela ? formatDate(proximaParcela.dueDate) : "—"}</p>
              </CardContent>
            </Card>
            <Card className="border-blue-200 bg-blue-50/50 shadow-sm">
              <CardContent className="p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-blue-700">BolePix BTG</p>
                {parcelasComFalhaBtg.length > 0 ? <>
                  <p className="mt-2 text-sm font-semibold text-destructive">{parcelasComFalhaBtg.length === 1 ? "1 parcela com falha no envio" : `${parcelasComFalhaBtg.length} parcelas com falha no envio`}</p>
                  <p className="mt-1 text-xs text-blue-800">Use "Revisar falha / Reenviar ao BTG" na parcela, abaixo.</p>
                </> : <>
                  <p className="mt-2 text-sm font-semibold text-blue-950">{acordo.status === "ativo" ? "Pronto para revisão" : "Acordo não elegível"}</p>
                  <p className="mt-1 text-xs text-blue-800">API principal · CNAB alternativo · revisão obrigatória</p>
                </>}
              </CardContent>
            </Card>
          </div>
        </section>

        {/* Informações do Acordo */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-5 w-5" />
              Informações do Acordo
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Devedor</p>
                <p className="font-semibold text-lg">Devedor ID: {acordo.devedorId}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground mb-1" title="Total atualizado das dívidas na formalização, sem desconto">Valor original</p>
                <p className="font-semibold text-lg text-red-600">
                  {formatCurrency(acordo.totalAmount)}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground mb-1">Valor Acordado</p>
                <p className="font-semibold text-lg text-green-600">
                  {formatCurrency(acordo.agreedAmount)}
                </p>
              </div>
              {acordo.descontoValor != null && (
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Desconto concedido</p>
                  <p className="font-semibold text-lg">
                    {formatCurrency(acordo.descontoValor)}
                    {acordo.descontoPercentual != null && Number(acordo.descontoPercentual) > 0 && (
                      <span className="ml-1 text-sm font-normal text-muted-foreground">
                        ({Number(acordo.descontoPercentual).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%)
                      </span>
                    )}
                  </p>
                </div>
              )}
              {(acordo.creditoAnteriorValor ?? 0) > 0 && (
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Já pago em acordo anterior</p>
                  <p className="font-semibold text-lg">{formatCurrency(acordo.creditoAnteriorValor ?? 0)}</p>
                </div>
              )}
              {acordo.descontoAssembleiaData && (
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Desconto aprovado em assembleia</p>
                  <p className="font-semibold text-lg">
                    {new Date(acordo.descontoAssembleiaData).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                  </p>
                  {acordo.descontoAssembleiaAtaUrl && (
                    <a href={acordo.descontoAssembleiaAtaUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline">
                      Ver ata (PDF)
                    </a>
                  )}
                </div>
              )}
              {acordo.descontoValor != null && ((acordo.custasAvulsasValor ?? 0) + (acordo.outrasDespesasValor ?? 0) + (acordo.taxaCobrancaValor ?? 0)) > 0 && (
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Custas, despesas e taxa</p>
                  <p className="font-semibold text-lg">
                    {formatCurrency((acordo.custasAvulsasValor ?? 0) + (acordo.outrasDespesasValor ?? 0) + (acordo.taxaCobrancaValor ?? 0))}
                  </p>
                </div>
              )}
              <div>
                <p className="text-sm text-muted-foreground mb-1">Primeiro Pagamento</p>
                <p className="font-semibold text-lg">
                  {formatDate(acordo.firstPaymentDate)}
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground mb-1">Número de Parcelas</p>
                <p className="font-semibold text-lg">{acordo.installments}x</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground mb-1">Frequência</p>
                <p className="font-semibold text-lg capitalize">{acordo.paymentFrequency}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground mb-1">Status</p>
                <Badge variant={acordo.status === "ativo" ? "default" : acordo.status === "pago" ? "secondary" : "destructive"}>
                  {acordo.status.charAt(0).toUpperCase() + acordo.status.slice(1)}
                </Badge>
              </div>
              <div>
                <p className="text-sm text-muted-foreground mb-1">Data de Criação</p>
                <p className="font-semibold text-lg">{formatDate(acordo.createdAt)}</p>
              </div>
            </div>
            {acordo.notes && (
              <div className="mt-6 p-4 bg-muted/50 rounded-md">
                <p className="text-sm font-medium mb-1">Observações:</p>
                <p className="text-sm text-muted-foreground">{acordo.notes}</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Progresso do Acordo */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Progresso do Pagamento
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium">
                  {parcelasPagas} de {totalParcelas} parcelas pagas
                </span>
                <span className="text-sm font-medium">{progressoPorcentagem.toFixed(0)}%</span>
              </div>
              <Progress value={progressoPorcentagem} className="h-3" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardDescription>Valor Pago</CardDescription>
                  <CardTitle className="text-2xl text-green-600">
                    {formatCurrency(valorPago)}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-3">
                  <CardDescription>Valor Restante</CardDescription>
                  <CardTitle className="text-2xl text-orange-600">
                    {formatCurrency(valorRestante)}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-3">
                  <CardDescription>Parcelas Pendentes</CardDescription>
                  <CardTitle className="text-2xl text-blue-600">
                    {totalParcelas - parcelasPagas}
                  </CardTitle>
                </CardHeader>
              </Card>
            </div>
          </CardContent>
        </Card>

        {/* Tabela de Parcelas */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Parcelas do Acordo
            </CardTitle>
            <CardDescription>
              Histórico completo de pagamentos e status de cada parcela
            </CardDescription>
          </CardHeader>
          <CardContent>
            {user?.role === "admin" && <div className="mb-3"><BtgBoletosAcordo acordoId={acordoId} /></div>}
            {situacaoBancaria.isLoading && user?.role === "admin" && <p role="status" className="mb-3 text-sm text-muted-foreground">Carregando situação dos canais bancários...</p>}
            {situacaoBancaria.error && <p role="alert" className="mb-3 text-sm text-destructive">Não foi possível carregar a situação bancária: {situacaoBancaria.error.message}</p>}
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[100px]">Parcela</TableHead>
                    <TableHead>Valor</TableHead>
                    <TableHead>Vencimento</TableHead>
                    <TableHead>Pagamento</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Boleto</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {parcelas && parcelas.length > 0 ? (
                    parcelas.map((parcela) => (
                      <React.Fragment key={parcela.id}>
                      <TableRow>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-1">
                            {parcela.installmentNumber === 0
                              ? `Entrada (0/${acordo?.installments ?? "?"})`
                              : `Parcela ${parcela.installmentNumber}/${acordo?.installments ?? "?"}`}
                            {(parcela as any).snapshotPrincipal != null && (
                              <button
                                onClick={() => toggleBreakdown(parcela.id)}
                                className="text-muted-foreground hover:text-foreground transition-colors"
                                title="Ver detalhes do breakdown"
                              >
                                {breakdownExpandido.has(parcela.id)
                                  ? <ChevronUp className="h-3.5 w-3.5" />
                                  : <ChevronDown className="h-3.5 w-3.5" />}
                              </button>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="font-semibold">
                          {formatCurrency(parcela.amount)}
                        </TableCell>
                        <TableCell>{formatDate(parcela.dueDate)}</TableCell>
                        <TableCell>
                          {parcela.paymentDate ? (
                            <span className="text-green-600 font-medium">
                              {formatDate(parcela.paymentDate)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell>{getStatusBadge(parcela.status)}</TableCell>
                        <TableCell>
                          <BtgBoletoParcela parcelaId={parcela.id} parcelaCnab={{ ...parcela, ...situacaoBancaria.data?.find(p => p.parcelaId === parcela.id) }} />
                        </TableCell>
                        <TableCell className="text-right">
                          {parcela.status !== "pago" && user?.role !== "sindico" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleMarcarPaga(parcela.id)}
                              disabled={marcarPagaMutation.isPending}
                            >
                              <CheckCircle2 className="h-4 w-4 mr-2" />
                              Marcar como Paga
                            </Button>
                          )}
                          {parcela.status === "pago" && (
                            <Badge variant="secondary" className="gap-1">
                              <CheckCircle2 className="h-3 w-3" />
                              Pago
                            </Badge>
                          )}
                        </TableCell>
                      </TableRow>
                      {/* Linha de breakdown expandida */}
                      {breakdownExpandido.has(parcela.id) && (parcela as any).snapshotPrincipal != null && (
                        <TableRow className="bg-blue-50/60 dark:bg-blue-950/20">
                          <TableCell colSpan={7} className="py-3 px-4">
                            <div className="mb-3 flex items-center justify-between rounded-md border border-blue-200 bg-white px-3 py-2 dark:border-blue-900 dark:bg-background">
                              <span className="text-xs font-semibold text-blue-800 dark:text-blue-300">Valor desta parcela</span>
                              <span className="text-base font-bold text-blue-800 dark:text-blue-200">{formatCurrency(parcela.amount)}</span>
                            </div>
                            <div className="flex items-center gap-1 mb-2">
                              <Info className="h-3.5 w-3.5 text-blue-500" />
                              <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">Base consolidada do acordo na data de formalização</span>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                              <div className="space-y-0.5">
                                <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Valor Principal</p>
                                <p className="text-sm font-semibold">{fmtCents((parcela as any).snapshotPrincipal)}</p>
                              </div>
                              <div className="space-y-0.5">
                                <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Multa</p>
                                <p className="text-sm font-semibold">{fmtCents((parcela as any).snapshotMulta)}</p>
                              </div>
                              <div className="space-y-0.5">
                                <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Juros</p>
                                <p className="text-sm font-semibold">{fmtCents((parcela as any).snapshotJuros)}</p>
                              </div>
                              <div className="space-y-0.5">
                                <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Correção Monetária</p>
                                <p className="text-sm font-semibold">{fmtCents((parcela as any).snapshotCorrecao)}</p>
                              </div>
                              <div className="space-y-0.5">
                                <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Honorários</p>
                                <p className="text-sm font-semibold">{fmtCents((parcela as any).snapshotHonorarios)}</p>
                              </div>
                              <div className="space-y-0.5">
                                <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Saldo de Origem do Acordo</p>
                                <p className="text-sm font-bold text-blue-700 dark:text-blue-400">{fmtCents((parcela as any).snapshotValorAtualizado)}</p>
                              </div>
                              <div className="space-y-0.5">
                                <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Valor Pago</p>
                                <p className="text-sm font-semibold text-green-700">
                                  {parcela.status === "pago" ? fmtCents(parcela.amount) : "-"}
                                </p>
                              </div>
                            </div>
                            {(parcela as any).snapshotDescricao && (
                              <p className="text-xs text-muted-foreground mt-2">
                                <span className="font-medium">Ref.:</span> {(parcela as any).snapshotDescricao}
                              </p>
                            )}
                          </TableCell>
                        </TableRow>
                      )}
                      </React.Fragment>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        Nenhuma parcela encontrada
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        {/* Histórico de Consolidações */}
        <HistoricoConsolidacoes acordoId={acordoId} />
      </div>

      {/* Modal de Gerar Documento */}
      {acordo && (
        <GerarDocumentoModal
          open={modalDocumentoOpen}
          onClose={() => setModalDocumentoOpen(false)}
          devedor={{
            id: acordo.devedorId,
            name: (acordo as any).devedorNome ?? `Devedor #${acordo.devedorId}`,
            cpfCnpj: (acordo as any).devedorCpfCnpj ?? undefined,
            unitNumber: (acordo as any).devedorUnidade ?? undefined,
            bloco: (acordo as any).devedorBloco ?? undefined,
            condominioId: acordo.condominioId,
          }}
          parcelasAcordo={parcelas?.map((p) => ({
            id: p.id,
            installmentNumber: p.installmentNumber,
            amount: p.amount,
            dueDate: p.dueDate,
            status: p.status,
          }))}
          variaveisExtras={{
            valorOriginal: formatCurrency(acordo.totalAmount).replace('\u00a0', ' '),
            valorAcordo: formatCurrency(acordo.agreedAmount).replace('\u00a0', ' '),
            numeroParcelas: String(acordo.installments),
            valorParcela: parcelas && parcelas[0] ? formatCurrency(parcelas[0].amount).replace('\u00a0', ' ') : '',
            dataVencimentoPrimeiraParcela: parcelas && parcelas[0] ? formatDate(parcelas[0].dueDate) : '',
          }}
          nomeCondominio={condominio?.name}
          nomeResponsavel={user?.name ?? undefined}
        />
      )}
      {acordo && (
        <BTGEnviarParcelasAcordoModal
          open={btgAcordoOpen}
          onOpenChange={setBtgAcordoOpen}
          acordoId={acordo.id}
        />
      )}
    </div>
  );
}
