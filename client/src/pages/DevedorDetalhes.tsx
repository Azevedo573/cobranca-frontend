import { BtgBoletoParcela } from "@/components/btg/BtgBoletoParcela";
import { StatusCobranca } from "@/components/cobranca/StatusCobranca";
import { cn } from "@/lib/utils";
import { useAuth } from "@/_core/hooks/useAuth";
import React from "react";
import { getDevedorIdentificador } from "@/lib/devedorUtils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, User, Phone, Mail, Home, Plus, Edit, Upload, Paperclip, FileText, ExternalLink, Copy, Trash2, FileDown, Loader2, Check, QrCode, MessageCircle, Clock, CheckCircle2, XCircle, AlertCircle, Handshake, MoreHorizontal, PhoneCall, Gavel, Scale, AlertTriangle, ChevronUp, ChevronDown, Info } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Link, useRoute, useLocation } from "wouter";
import { format } from "date-fns";
import { formatarDataVencimento } from "@/lib/dateUtils";
import { agruparParcelasPorAcordo } from "@/lib/resumoAcordos";
import { formatarMoeda, type TaxasCondominio } from "../../../shared/calculos";
import { useCalculoValorDevido } from "@/hooks/useCorrecaoIndice";
import { DashboardDevedorMetricas } from "@/components/DashboardDevedorMetricas";
import { HistoricoDevedor } from "@/components/cobranca/HistoricoDevedor";
import { AcordosDevedor } from "@/components/AcordosDevedor";
import { RealizarAcordoModal } from "@/components/RealizarAcordoModal";
import { useEffect, useMemo, useState, useRef } from "react";
import { toast } from "sonner";
import { NovaDividaModal } from "@/components/NovaDividaModal";
import { NovaTentativaModal } from "@/components/NovaTentativaModal";
import { GerarDocumentoModal } from "@/components/GerarDocumentoModal";
import EnviarEmailModal from "@/components/EnviarEmailModal";
import { CustasJudiciais } from "@/components/CustasJudiciais";

import { invalidarCanaisBtg } from "@/lib/invalidarCanaisBtg";
import { usePermissions } from "@/hooks/usePermissions";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function DevedorDetalhes() {
  const { user } = useAuth();
  const [, params] = useRoute("/devedores/:id/detalhes");
  const devedorId = params?.id ? parseInt(params.id) : null;
  const [modalDividaOpen, setModalDividaOpen] = useState(false);
  const [modalTentativaOpen, setModalTentativaOpen] = useState(false);
  const [modalDocumentoOpen, setModalDocumentoOpen] = useState(false);
  const [modalEmailOpen, setModalEmailOpen] = useState(false);
  const [modalWhatsAppOpen, setModalWhatsAppOpen] = useState(false);
  const [instanciaWhatsAppSelecionada, setInstanciaWhatsAppSelecionada] = useState<number | null>(null);
  const [, navigate] = useLocation();
  const [gerandoBoleto, setGerandoBoleto] = useState<number | null>(null);
  const [copiadoLinhaId, setCopiadoLinhaId] = useState<number | null>(null);
  const [copiadoPixId, setCopiadoPixId] = useState<number | null>(null);
  // Cache dos dados do boleto gerado por cobrancaId
  const [dadosBoleto, setDadosBoleto] = useState<Record<number, { linhaDigitavel: string; pixCopiaCola: string | null; url: string }>>({});
  const [filtroStatus, setFiltroStatus] = useState<string>("todos");
  const [mostrarTodas, setMostrarTodas] = useState(false);
  const [modalAcordoOpen, setModalAcordoOpen] = useState(false);
  // Atalho vindo do simulador da cobrança: ?acordo=1 abre a tela completa de acordo uma vez.
  useEffect(() => {
    if (!user || user.role === "sindico") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("acordo") !== "1") return;
    setModalAcordoOpen(true);
    params.delete("acordo");
    const resto = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (resto ? `?${resto}` : ""));
  }, [user]);
  const [custasOpen, setCustasOpen] = useState(false);
  const [modalEscalarOpen, setModalEscalarOpen] = useState(false);
  const [escalarAssunto, setEscalarAssunto] = useState("");
  const [escalarDescricao, setEscalarDescricao] = useState("");
  const [escalarPrioridade, setEscalarPrioridade] = useState<"baixa"|"media"|"alta"|"urgente">("media");
  const utils = trpc.useUtils();

  const escalarParaJuridicoMutation = trpc.juridicoDemandas.escalarParaJuridico.useMutation({
    onSuccess: (data) => {
      toast.success("Demanda jurídica criada com sucesso!");
      setModalEscalarOpen(false);
      setEscalarAssunto("");
      setEscalarDescricao("");
      navigate(`/admin/juridico/demanda/${data.demandaId}`);
    },
    onError: (err) => toast.error("Erro ao escalar: " + err.message),
  });
  const LIMITE_INICIAL = 5;

  const copiarTexto = (texto: string, tipo: "linha" | "pix", cobrancaId: number) => {
    navigator.clipboard.writeText(texto).then(() => {
      if (tipo === "linha") {
        setCopiadoLinhaId(cobrancaId);
        setTimeout(() => setCopiadoLinhaId(null), 2000);
        toast.success("Linha digitável copiada!");
      } else {
        setCopiadoPixId(cobrancaId);
        setTimeout(() => setCopiadoPixId(null), 2000);
        toast.success("Código Pix copiado!");
      }
    });
  };

  const gerarBoletoPDFMutation = trpc.cobrancas.gerarBoletoPDF.useMutation({
    onSuccess: (data, variables) => {
      setGerandoBoleto(null);
      setDadosBoleto(prev => ({
        ...prev,
        [variables.cobrancaId]: {
          linhaDigitavel: data.linhaDigitavel,
          pixCopiaCola: data.pixCopiaCola ?? null,
          url: data.url,
        },
      }));
      window.open(data.url, "_blank");
      toast.success("Boleto gerado com sucesso!");
    },
    onError: (err) => {
      setGerandoBoleto(null);
      toast.error("Erro ao gerar boleto: " + err.message);
    },
  });

  const { data: devedor, isLoading } = trpc.devedores.getById.useQuery(
    { id: devedorId! },
    { enabled: !!devedorId }
  );
  const { data: visao360 } = trpc.devedores.visao360.useQuery(
    { id: devedorId! },
    { enabled: !!devedorId }
  );

  const { data: instanciasWA = [] } = trpc.whatsapp.listarInstancias.useQuery();
  const { data: atendimentosDevedor = [] } = trpc.atendimento.listarAtendimentosDevedor.useQuery(
    { devedorId: devedorId! },
    { enabled: !!devedorId }
  );

  const iniciarAtendimentoMutation = trpc.atendimento.iniciarAtendimentoDevedor.useMutation({
    onSuccess: (data) => {
      toast.success("Atendimento iniciado! Redirecionando...");
      setModalWhatsAppOpen(false);
      // Redirecionar para a Central de Atendimento com o atendimento aberto
      setTimeout(() => navigate("/atendimento"), 800);
    },
    onError: (e) => toast.error("Erro ao iniciar atendimento: " + e.message),
  });

  const { data: tentativas = [] } = trpc.tentativas.getByDevedor.useQuery(
    { devedorId: devedorId! },
    { enabled: !!devedorId }
  );

  // Nova query unificada: cobranças normais + parcelas de acordos ativos
  const { data: cobrancasData } = trpc.cobrancas.getComAcordos.useQuery(
    { devedorId: devedorId! },
    { enabled: !!devedorId }
  );
  const cobrancas = cobrancasData?.cobrancas ?? [];
  const parcelasAcordoAtivas = cobrancasData?.parcelasAcordo ?? [];
  const temAcordoAtivo = cobrancasData?.temAcordoAtivo ?? false;
  const resumosAcordosAtivos = useMemo(
    () => agruparParcelasPorAcordo(parcelasAcordoAtivas),
    [parcelasAcordoAtivas],
  );
  const quantidadeItensVisuais = cobrancas.length + resumosAcordosAtivos.length;

  const { data: condominio } = trpc.condominios.getById.useQuery(
    { id: devedor?.condominioId! },
    { enabled: !!devedor?.condominioId }
  );
  const { calcular: calcularValorDevido, situacaoIndice, indice: indiceCorrecao } = useCalculoValorDevido(condominio);
  const taxas: TaxasCondominio | null = useMemo(() => {
    if (!condominio) return null;
    return {
      taxaJurosMensal: Number(condominio.taxaJurosMensal || "1.00"),
      taxaMulta: Number(condominio.taxaMulta || "2.00"),
      taxaHonorarios: Number(condominio.taxaHonorarios || "10.00"),
      correcaoMonetaria: Number(condominio.correcaoMonetaria || "0.00"),
    };
  }, [condominio]);

  // Métricas do dashboard
  const metricas = useMemo(() => {
    if (!cobrancas || !taxas) return null;

    const cobrancasAtivas = cobrancas.filter((c: any) => c.status !== "pago");
    const cobrancasPendentes = cobrancas.filter((c: any) => c.status === "pendente");
    const cobrancasPagas = cobrancas.filter((c: any) => c.status === "pago");
    const cobrancasEmAberto = cobrancas.filter((c: any) => c.status !== "pago" && c.status !== "cancelado");
    const cobrancasEmAcordo = parcelasAcordoAtivas.filter((p: any) => p.status !== "pago");

    const valorOriginal = cobrancasAtivas.reduce((sum: number, c: any) => sum + (c.amount / 100), 0);
    
    let valorTotalDevido = 0;
    if (cobrancasAtivas.length > 0) {
      // Mesmo cálculo do servidor (inclui correção pelo índice oficial, quando ativa).
      valorTotalDevido = cobrancasAtivas.reduce((sum: number, c: any) =>
        c.dueDate ? sum + calcularValorDevido(c.amount / 100, new Date(c.dueDate), taxas).valorTotal : sum + c.amount / 100, 0);
    }

    const taxaRecuperacao = cobrancas.length > 0 
      ? (cobrancasPagas.length / cobrancas.length) * 100 
      : 0;

    const agora = new Date();
    const tentativasUltimos30Dias = tentativas.filter((t: any) => {
      const dataTentativa = new Date(t.attemptDate);
      const diffDias = (agora.getTime() - dataTentativa.getTime()) / (1000 * 60 * 60 * 24);
      return diffDias <= 30;
    }).length;

    let diasDesdeUltimaTentativa: number | null = null;
    if (tentativas.length > 0) {
      const ultimaTentativa = new Date(tentativas[0].attemptDate);
      const dias = Math.floor((agora.getTime() - ultimaTentativa.getTime()) / (1000 * 60 * 60 * 24));
      diasDesdeUltimaTentativa = Number.isFinite(dias) ? Math.max(0, dias) : null;
    }

    // Calcular dias de atraso (maior atraso entre todas as cobranças)
    let diasAtraso = 0;
    cobrancasAtivas.forEach((c: any) => {
      const vencimento = new Date(c.dueDate);
      const diff = Math.floor((agora.getTime() - vencimento.getTime()) / (1000 * 60 * 60 * 24));
      if (diff > diasAtraso) diasAtraso = diff;
    });

    // Tentativas sem sucesso
    const tentativasSemSucesso = tentativas.filter((t: any) => 
      t.result === "sem_resposta" || t.result === "recusa" || t.result === "recusado"
    ).length;

    return {
      valorTotalDevido,
      valorOriginal,
      numeroCobrancas: cobrancas.length,
      cobrancasPendentes: cobrancasPendentes.length,
      cobrancasEmAberto: cobrancasEmAberto.length,
      cobrancasEmAcordo: cobrancasEmAcordo.length,
      cobrancasPagas: cobrancasPagas.length,
      tentativasTotal: tentativas.length,
      tentativasUltimos30Dias,
      diasDesdeUltimaTentativa,
      taxaRecuperacao,
      diasAtraso,
      tentativasSemSucesso,
      temAcordoAtivo: cobrancasEmAcordo.length > 0,
    };
  }, [cobrancas, tentativas, taxas, calcularValorDevido]);

  const getStatusBadge = (status: string) => {
    const variants: Record<string, { variant: "default" | "secondary" | "outline"; label: string }> = {
      ativo: { variant: "default", label: "Ativo" },
      acordo: { variant: "secondary", label: "Acordo" },
      pago: { variant: "outline", label: "Pago" },
    };
    const config = variants[status] || { variant: "outline" as const, label: status };
    return <Badge variant={config.variant}>{config.label}</Badge>;
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  if (!devedor) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-lg text-muted-foreground">Devedor não encontrado</p>
          <Link href="/devedores">
            <Button className="mt-4">Voltar</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Cabeçalho: quem é o devedor e as ações */}
      <header className="sticky top-0 z-10 border-b bg-card">
        <div className="container px-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Link href="/devedores">
                <Button variant="ghost" size="icon" aria-label="Voltar para devedores">
                  <ArrowLeft className="h-5 w-5" />
                </Button>
              </Link>
              <div className="min-w-0">
                <h1 className="text-2xl text-primary">Dashboard do devedor</h1>
                <p className="truncate text-sm text-muted-foreground">
                  {devedor.name ? `${devedor.name}, ` : ""}unidade {devedor.unitNumber}{devedor.bloco ? `, bloco ${devedor.bloco}` : ""}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {user?.role !== "sindico" && (
                <Button size="sm" className="gap-2" onClick={() => setModalAcordoOpen(true)}>
                  <Handshake className="h-4 w-4" />
                  Realizar acordo
                </Button>
              )}
              {user?.role !== "sindico" && (
                <Button variant="outline" size="sm" onClick={() => setModalDividaOpen(true)}>
                  <Plus className="h-4 w-4 mr-1.5" />
                  Nova dívida
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={() => setModalTentativaOpen(true)}>
                <PhoneCall className="h-4 w-4 mr-1.5" />
                Registrar tentativa
              </Button>
              <Button variant="outline" size="sm" onClick={() => setModalWhatsAppOpen(true)}>
                <MessageCircle className="h-4 w-4 mr-1.5 text-green-600" />
                WhatsApp
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-1.5">
                    <MoreHorizontal className="h-4 w-4" />
                    Mais ações
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {user?.role !== "sindico" && (
                    <DropdownMenuItem asChild>
                      <Link href={`/devedores/${devedor.id}/importar-dividas`} className="flex items-center gap-2 cursor-pointer">
                        <Upload className="h-4 w-4" />
                        Importar dívidas
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => setModalDocumentoOpen(true)} className="gap-2 cursor-pointer">
                    <FileText className="h-4 w-4" />
                    Gerar documento
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setModalEmailOpen(true)} className="gap-2 cursor-pointer">
                    <Mail className="h-4 w-4" />
                    Enviar e-mail
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setCustasOpen(true)} className="gap-2 cursor-pointer">
                    <Gavel className="h-4 w-4" />
                    Custas judiciais
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => {
                      setEscalarAssunto(`Cobrança judicial — ${devedor.name ?? `Unidade ${devedor.unitNumber}`}`);
                      setModalEscalarOpen(true);
                    }}
                    className="gap-2 cursor-pointer text-st-critico focus:text-st-critico"
                  >
                    <Scale className="h-4 w-4" />
                    Escalar para o jurídico
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href={`/devedores/${devedor.id}/editar`} className="flex items-center gap-2 cursor-pointer">
                      <Edit className="h-4 w-4" />
                      Editar devedor
                    </Link>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </header>

      <main className="container px-4 py-6 space-y-6">
        {/* Topo: informações pessoais ao lado dos números do caso */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <section aria-labelledby="titulo-informacoes" className="rounded-xl border bg-card px-5 py-4">
            <h2 id="titulo-informacoes" className="mb-1 text-sm font-semibold">Informações pessoais</h2>
            <dl className="divide-y divide-border text-sm">
              {(() => {
                const linhas: Array<[string, React.ReactNode]> = [
                  ["Nome", devedor.name || "—"],
                  ["Unidade", `${devedor.unitNumber}${devedor.bloco ? `, bloco ${devedor.bloco}` : ""}`],
                  ["Telefone", devedor.phone || "—"],
                  ...((devedor as any).phone2 ? [["Telefone 2", (devedor as any).phone2] as [string, React.ReactNode]] : []),
                  ["E-mail", devedor.email || "—"],
                  ...((devedor as any).email2 ? [["E-mail 2", (devedor as any).email2] as [string, React.ReactNode]] : []),
                  ["Condomínio", (devedor as any).condominioNome ?? "—"],
                  [
                    "Status da unidade",
                    (devedor as any).statusUnidade === "ajuizado"
                      ? <StatusCobranca status="judicial" label="Ajuizado" etapa="critico" />
                      : <StatusCobranca status="neutro" label="Padrão" etapa="neutro" />,
                  ],
                ];
                const proc = (devedor as any).statusUnidade === "ajuizado" ? (devedor as any).processoJudicial as { numeroCNJ: string; status: string } | undefined : undefined;
                if (proc) {
                  const rotulo: Record<string, string> = { ativo: "Em andamento", suspenso: "Suspenso", arquivado: "Finalizado", encerrado: "Finalizado" };
                  linhas.push(["Nº do processo", <span className="tabular-nums" title={proc.numeroCNJ}>{proc.numeroCNJ}</span>]);
                  linhas.push(["Status do processo", <StatusCobranca status={proc.status} label={rotulo[proc.status] ?? proc.status} etapa={proc.status === "ativo" ? "juridico" : proc.status === "suspenso" ? "vencendo" : "neutro"} />]);
                }
                linhas.push(["Status", getStatusBadge(devedor.status)]);
                return linhas.map(([rotulo, valor]) => (
                  <div key={rotulo} className="flex items-center justify-between gap-3 py-2">
                    <dt className="shrink-0 text-muted-foreground">{rotulo}</dt>
                    <dd className="min-w-0 truncate text-right font-medium">{valor}</dd>
                  </div>
                ));
              })()}
            </dl>
          </section>

          <div className="lg:col-span-2 space-y-5">
            {situacaoIndice && situacaoIndice.situacao !== "ok" && (
              <div className="flex items-start gap-2 rounded-lg border border-st-vencendo/40 bg-st-vencendo/10 px-3 py-2 text-sm text-foreground">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-st-vencendo" />
                <span>
                  {situacaoIndice.situacao === "vazia"
                    ? `Não há índices ${indiceCorrecao} carregados: a correção monetária está zerada.`
                    : `Índice ${indiceCorrecao} desatualizado (último mês: ${situacaoIndice.ultimoMes?.slice(5, 7)}/${situacaoIndice.ultimoMes?.slice(0, 4)}): a correção pode estar menor que a devida.`}
                  {" "}Um administrador pode atualizar em Configurações, Índices de correção.
                </span>
              </div>
            )}
            {metricas && <DashboardDevedorMetricas {...metricas} />}
            {visao360 && (
              <section aria-labelledby="titulo-visao" className="rounded-xl border bg-card px-5 py-4">
                <h2 id="titulo-visao" className="mb-3 text-sm font-semibold">Visão consolidada do caso</h2>
                <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <dt className="text-xs text-muted-foreground">Títulos em aberto</dt>
                    <dd className="text-lg font-semibold tabular-nums">
                      {visao360.resumo.titulosEmAberto}{" "}
                      <span className="text-xs font-normal text-muted-foreground">{formatarMoeda(visao360.resumo.valorNominalEmAberto / 100)}</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Acordos ativos</dt>
                    <dd className="text-lg font-semibold tabular-nums">
                      {visao360.resumo.acordosAtivos}{" "}
                      <span className="text-xs font-normal text-muted-foreground">{visao360.acordos.length} no histórico</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Demandas abertas</dt>
                    <dd className={cn("text-lg font-semibold tabular-nums", visao360.resumo.demandasAbertas > 0 && "text-st-vencendo")}>
                      {visao360.resumo.demandasAbertas}{" "}
                      <span className="text-xs font-normal text-muted-foreground">{visao360.demandas.length} vinculada(s)</span>
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Processos ativos</dt>
                    <dd className={cn("text-lg font-semibold tabular-nums", visao360.resumo.processosAtivos > 0 && "text-st-juridico")}>
                      {visao360.resumo.processosAtivos}
                    </dd>
                    <dd className="truncate text-xs text-muted-foreground tabular-nums">{visao360.processos[0]?.numeroCNJ ?? "Nenhum vinculado"}</dd>
                  </div>
                </dl>
              </section>
            )}
          </div>
        </div>

        {/* Seção 2: Abas em largura total */}
        <div>
            <Tabs defaultValue="cobrancas" className="w-full">
              <TabsList className="w-full mb-4 grid grid-cols-3 h-auto">
                <TabsTrigger value="cobrancas" className="text-xs sm:text-sm">
                  Cobranças ({quantidadeItensVisuais})
                  {temAcordoAtivo && <span className="ml-1.5 px-1.5 py-0.5 text-[10px] bg-st-acordo/12 text-st-acordo rounded-full font-semibold">Acordo</span>}
                </TabsTrigger>
                <TabsTrigger value="historico" className="text-xs sm:text-sm">
                  <span>Histórico<span className="hidden sm:inline"> e acordos</span></span>
                </TabsTrigger>
                <TabsTrigger value="whatsapp" className="flex items-center gap-1 text-xs sm:text-sm">
                  <MessageCircle className="h-3.5 w-3.5 text-green-600" />
                  WhatsApp ({(atendimentosDevedor as any[]).length})
                </TabsTrigger>
              </TabsList>

              {/* ABA: Cobranças */}
              <TabsContent value="cobrancas">
                {/* Caso haja acordo parcial: exibe débitos em aberto + parcelas do acordo separadamente */}
                {temAcordoAtivo && cobrancas.length > 0 ? (
                  <div className="space-y-4">
                    {/* Bloco: Débitos em Aberto (não incluídos no acordo) */}
                    <Card>
                      <CardHeader className="pb-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <CardTitle className="text-base">Débitos em aberto</CardTitle>
                            <CardDescription>{cobrancas.length} cobrança(s) não incluída(s) no acordo</CardDescription>
                          </div>
                          <div className="flex gap-2 flex-wrap">
                            {["todos", "pendente", "pago", "em_cobranca", "cancelado"].map((s) => (
                              <button
                                key={s}
                                onClick={() => { setFiltroStatus(s); setMostrarTodas(false); }}
                                className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${
                                  filtroStatus === s
                                    ? "bg-primary text-primary-foreground border-primary"
                                    : "bg-background border-border hover:border-primary/50 text-muted-foreground"
                                }`}
                              >
                                {s === "todos" ? "Todas" : s === "pendente" ? "Pendentes" : s === "pago" ? "Pagas" : s === "em_cobranca" ? "Em cobrança" : "Canceladas"}
                              </button>
                            ))}
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <CobrancasTabela
                          cobrancas={cobrancas}
                          filtroStatus={filtroStatus}
                          mostrarTodas={mostrarTodas}
                          setMostrarTodas={setMostrarTodas}
                          limiteInicial={LIMITE_INICIAL}
                          modoBoleto={((condominio as any)?.modoBoleto || "cnab240") as "cnab240" | "api_btg"}
                        />
                      </CardContent>
                    </Card>

                    {/* Bloco: Parcelas do Acordo Ativo */}
                    <Card className="border-st-acordo/30">
                      <CardHeader className="pb-3">
                        <div className="flex items-center gap-2">
                          <Handshake className="h-4 w-4 text-st-acordo" />
                          <div>
                            <CardTitle className="text-base text-st-acordo">Acordos ativos</CardTitle>
                            <CardDescription>{resumosAcordosAtivos.length} acordo(s) em andamento</CardDescription>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <ResumoAcordosAtivos
                          parcelas={parcelasAcordoAtivas}
                          modoBoleto={((condominio as any)?.modoBoleto || "cnab240") as "cnab240" | "api_btg"}
                        />
                      </CardContent>
                    </Card>
                  </div>
                ) : (
                  /* Caso normal: sem acordo ativo, ou acordo total (sem débitos restantes) */
                  <Card>
                    <CardHeader>
                      <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <CardTitle>Cobranças</CardTitle>
                            <CardDescription>
                              {temAcordoAtivo
                                ? `${resumosAcordosAtivos.length} acordo(s) ativo(s)`
                                : `Total: ${cobrancas.length} cobrança(s)`}
                            </CardDescription>
                          </div>
                        </div>
                        <div className="flex gap-2 flex-wrap">
                          {["todos", "pendente", "pago", "em_cobranca", "cancelado"].map((s) => (
                            <button
                              key={s}
                              onClick={() => { setFiltroStatus(s); setMostrarTodas(false); }}
                              className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${
                                filtroStatus === s
                                  ? "bg-primary text-primary-foreground border-primary"
                                  : "bg-background border-border hover:border-primary/50 text-muted-foreground"
                              }`}
                            >
                              {s === "todos" ? "Todas" : s === "pendente" ? "Pendentes" : s === "pago" ? "Pagas" : s === "em_cobranca" ? "Em cobrança" : "Canceladas"}
                            </button>
                          ))}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {temAcordoAtivo && (
                        <div className="mb-3 flex items-center gap-2 p-3 bg-st-acordo/5 border border-st-acordo/30 rounded-lg text-sm text-st-acordo">
                          <Handshake className="h-4 w-4 text-st-acordo shrink-0" />
                          <span>Todas as cobranças estão vinculadas a um <strong>acordo ativo</strong>. Abaixo, cada acordo aparece consolidado e as parcelas podem ser expandidas.</span>
                        </div>
                      )}
                      {temAcordoAtivo ? (
                        <ResumoAcordosAtivos
                          parcelas={parcelasAcordoAtivas}
                          modoBoleto={((condominio as any)?.modoBoleto || "cnab240") as "cnab240" | "api_btg"}
                        />
                      ) : (
                        <CobrancasTabela
                          cobrancas={cobrancas}
                          filtroStatus={filtroStatus}
                          mostrarTodas={mostrarTodas}
                          setMostrarTodas={setMostrarTodas}
                          limiteInicial={LIMITE_INICIAL}
                          modoBoleto={((condominio as any)?.modoBoleto || "cnab240") as "cnab240" | "api_btg"}
                        />
                      )}
                    </CardContent>
                  </Card>
                )}
              </TabsContent>

              {/* ABA: Histórico & Acordos */}
              <TabsContent value="historico">
                <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-6 items-start">
                  <HistoricoDevedor devedorId={devedor.id} />
                  <AcordosDevedor devedorId={devedor.id} />
                </div>
              </TabsContent>


              {/* ABA: Histórico WhatsApp */}
              <TabsContent value="whatsapp" className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-semibold">Histórico de Atendimentos WhatsApp</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Todos os atendimentos realizados com este devedor via WhatsApp</p>
                  </div>
                  <Button
                    size="sm"
                    className="bg-green-600 hover:bg-green-700 text-white gap-1.5"
                    onClick={() => setModalWhatsAppOpen(true)}
                  >
                    <MessageCircle className="h-4 w-4" />
                    Novo Atendimento
                  </Button>
                </div>

                {(atendimentosDevedor as any[]).length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center border rounded-lg bg-muted/20">
                    <MessageCircle className="h-10 w-10 text-muted-foreground/30 mb-3" />
                    <p className="text-sm text-muted-foreground">Nenhum atendimento WhatsApp registrado</p>
                    <p className="text-xs text-muted-foreground mt-1">Clique em "Novo Atendimento" para iniciar uma conversa</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {(atendimentosDevedor as any[]).map((at: any) => (
                      <div key={at.id} className="border rounded-lg p-4 bg-card hover:bg-secondary/30 transition-colors">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <div
                              className="w-2.5 h-2.5 rounded-full flex-shrink-0 mt-1"
                              style={{ backgroundColor: at.departamentoCor || '#6366f1' }}
                            />
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-primary">{at.protocolo}</span>
                                {at.departamentoNome && (
                                  <span className="text-xs text-muted-foreground">• {at.departamentoNome}</span>
                                )}
                              </div>
                              <div className="flex items-center gap-3 mt-1">
                                <span className="text-xs text-muted-foreground flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {at.iniciadoEm ? format(new Date(at.iniciadoEm), "dd/MM/yyyy HH:mm") : "-"}
                                </span>
                                {at.operadorNome && (
                                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                                    <User className="h-3 w-3" />
                                    {at.operadorNome}
                                  </span>
                                )}
                                {at.tempoAtendimento && (
                                  <span className="text-xs text-muted-foreground">{Math.round(at.tempoAtendimento / 60)} min</span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {at.slaViolado === 1 && (
                              <span className="flex items-center gap-1 text-xs text-red-500">
                                <AlertCircle className="h-3.5 w-3.5" /> SLA
                              </span>
                            )}
                            <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${
                              at.status === 'resolvido' ? 'bg-green-100 text-green-700' :
                              at.status === 'em_atendimento' ? 'bg-blue-100 text-blue-700' :
                              at.status === 'aguardando' ? 'bg-yellow-100 text-yellow-700' :
                              at.status === 'cancelado' ? 'bg-red-100 text-red-700' :
                              'bg-gray-100 text-gray-700'
                            }`}>
                              {at.status === 'resolvido' && <CheckCircle2 className="h-3 w-3" />}
                              {at.status === 'em_atendimento' && <MessageCircle className="h-3 w-3" />}
                              {at.status === 'aguardando' && <Clock className="h-3 w-3" />}
                              {at.status === 'cancelado' && <XCircle className="h-3 w-3" />}
                              {at.status === 'resolvido' ? 'Resolvido' :
                               at.status === 'em_atendimento' ? 'Em Atendimento' :
                               at.status === 'aguardando' ? 'Aguardando' :
                               at.status === 'cancelado' ? 'Cancelado' : at.status}
                            </span>
                          </div>
                        </div>
                        {at.motivoFechamento && (
                          <p className="text-xs text-muted-foreground mt-2 pl-5 border-l-2 border-muted">{at.motivoFechamento}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

            </Tabs>
          </div>
      </main>

      {/* Modal de Nova Dívida */}
      <NovaDividaModal
        open={modalDividaOpen}
        onOpenChange={setModalDividaOpen}
        devedorId={devedor.id}
        condominioId={devedor.condominioId}
      />

      {/* Modal de Nova Tentativa */}
      <NovaTentativaModal
        open={modalTentativaOpen}
        onOpenChange={setModalTentativaOpen}
        devedorId={devedor.id}
        condominioId={devedor.condominioId}
      />

      {/* Modal de Gerar Documento */}
      <GerarDocumentoModal
        open={modalDocumentoOpen}
        onClose={() => setModalDocumentoOpen(false)}
        devedor={{
          id: devedor.id,
          name: devedor.name ?? "",
          cpfCnpj: devedor.cpfCnpj ?? undefined,
          unitNumber: devedor.unitNumber ?? undefined,
          bloco: devedor.bloco ?? undefined,
          condominioId: devedor.condominioId,
        }}
        cobrancas={cobrancas as any}
        nomeCondominio={condominio?.name ?? undefined}
        nomeResponsavel={user?.name ?? undefined}
      />
      {/* Modal de Envio de E-mail */}
      <EnviarEmailModal
        open={modalEmailOpen}
        onClose={() => setModalEmailOpen(false)}
        devedorId={devedor.id}
        nomeDevedor={devedor.name ?? ""}
        emailDevedor={devedor.email ?? null}
        condominioId={devedor.condominioId}
      />

      {/* Modal de Realizar Acordo */}
      <RealizarAcordoModal
        open={modalAcordoOpen}
        onOpenChange={setModalAcordoOpen}
        cobrancas={cobrancas as any} // Apenas cobranças originais (sem parcelas de acordo)
        devedorId={devedor.id}
        devedorNome={devedor.name ?? ""}
        condominioId={devedor.condominioId}
        condominioNome={condominio?.name ?? ""}
        onAcordoCriado={() => { void invalidarCanaisBtg(utils); }}
      />

      {/* Modal de Iniciar Atendimento WhatsApp */}
      {modalWhatsAppOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-background rounded-xl shadow-2xl w-full max-w-md mx-4 p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center">
                <MessageCircle className="h-5 w-5 text-green-600" />
              </div>
              <div>
                <h2 className="text-base font-semibold">Iniciar Atendimento WhatsApp</h2>
                <p className="text-xs text-muted-foreground">{devedor.name}</p>
              </div>
            </div>

            {/* Telefone */}
            <div className="mb-4">
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Telefone do devedor</label>
              <div className="flex items-center gap-2 p-3 border rounded-lg bg-muted/30">
                <Phone className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">
                  {devedor.phone || "Nenhum telefone cadastrado"}
                </span>
              </div>
              {!devedor.phone && (
                <p className="text-xs text-red-500 mt-1">Cadastre um telefone para o devedor antes de iniciar o atendimento.</p>
              )}
            </div>

            {/* Seleção de instância */}
            <div className="mb-6">
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Selecionar instância WhatsApp</label>
              {instanciasWA.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhuma instância configurada.</p>
              ) : (
                <div className="space-y-2">
                  {(instanciasWA as any[]).map((inst: any) => (
                    <button
                      key={inst.id}
                      onClick={() => setInstanciaWhatsAppSelecionada(inst.id)}
                      className={`w-full flex items-center gap-3 p-3 border rounded-lg text-left transition-colors ${
                        instanciaWhatsAppSelecionada === inst.id
                          ? "border-green-500 bg-green-50"
                          : "hover:bg-muted/30"
                      }`}
                    >
                      <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                        inst.status === "connected" ? "bg-green-500" : "bg-red-400"
                      }`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{inst.name || inst.instanceName}</p>
                        <p className="text-xs text-muted-foreground">{inst.status === "connected" ? "Conectado" : "Desconectado"}</p>
                      </div>
                      {instanciaWhatsAppSelecionada === inst.id && (
                        <Check className="h-4 w-4 text-green-600 flex-shrink-0" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => { setModalWhatsAppOpen(false); setInstanciaWhatsAppSelecionada(null); }}
              >
                Cancelar
              </Button>
              <Button
                className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                disabled={
                  !instanciaWhatsAppSelecionada ||
                  !devedor.phone ||
                  iniciarAtendimentoMutation.isPending
                }
                onClick={() => {
                  const tel = (devedor.phone || "").replace(/\D/g, "");
                  iniciarAtendimentoMutation.mutate({
                    devedorId: devedor.id,
                    instanciaId: instanciaWhatsAppSelecionada!,
                    telefone: tel.startsWith("55") ? tel : `55${tel}`,
                  });
                }}
              >
                {iniciarAtendimentoMutation.isPending ? (
                  <><Loader2 className="h-4 w-4 animate-spin mr-1" /> Iniciando...</>
                ) : (
                  <><MessageCircle className="h-4 w-4 mr-1" /> Iniciar Atendimento</>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Dialog: Escalar para Jurídico */}
      <Dialog open={modalEscalarOpen} onOpenChange={setModalEscalarOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Scale className="h-5 w-5" />
              Escalar para Jurídico
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* Resumo do devedor */}
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-1">
              <div className="flex items-center gap-2 text-sm font-medium text-red-800">
                <AlertTriangle className="h-4 w-4" />
                Resumo da inadimplência
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-2 text-xs">
                <span className="text-muted-foreground">Devedor</span>
                <span className="font-medium">{devedor.name}</span>
                <span className="text-muted-foreground">Unidade</span>
                <span className="font-medium">{devedor.unitNumber}{devedor.bloco ? ` - Bloco ${devedor.bloco}` : ""}</span>
                <span className="text-muted-foreground">Cobranças em aberto</span>
                <span className="font-medium">{cobrancas.filter((c: any) => c.status !== "pago").length}</span>
                <span className="text-muted-foreground">Valor total devido</span>
                <span className="font-medium text-red-700">
                  {metricas ? `R$ ${metricas.valorTotalDevido.toFixed(2).replace(".", ",")}` : "—"}
                </span>
                <span className="text-muted-foreground">Tentativas sem sucesso</span>
                <span className="font-medium">{metricas?.tentativasSemSucesso ?? 0}</span>
              </div>
            </div>

            {/* Assunto */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Assunto da demanda *</label>
              <input
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="Ex: Cobrança judicial — Unidade 101"
                value={escalarAssunto}
                onChange={(e) => setEscalarAssunto(e.target.value)}
              />
            </div>

            {/* Prioridade */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Prioridade</label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={escalarPrioridade}
                onChange={(e) => setEscalarPrioridade(e.target.value as any)}
              >
                <option value="baixa">Baixa</option>
                <option value="media">Média</option>
                <option value="alta">Alta</option>
                <option value="urgente">Urgente</option>
              </select>
            </div>

            {/* Descrição */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Observações adicionais</label>
              <textarea
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-[80px] resize-none"
                placeholder="Descreva o histórico, tentativas realizadas, motivo da escalada..."
                value={escalarDescricao}
                onChange={(e) => setEscalarDescricao(e.target.value)}
              />
            </div>

            <div className="flex gap-2 pt-1">
              <Button variant="outline" className="flex-1" onClick={() => setModalEscalarOpen(false)}>
                Cancelar
              </Button>
              <Button
                className="flex-1 bg-red-600 hover:bg-red-700 text-white gap-2"
                disabled={!escalarAssunto.trim() || escalarParaJuridicoMutation.isPending}
                onClick={() => {
                  const cobrancasAbertas = cobrancas.filter((c: any) => c.status !== "pago");
                  escalarParaJuridicoMutation.mutate({
                    devedorId: devedor.id,
                    condominioId: devedor.condominioId ?? undefined,
                    nomeDevedor: devedor.name ?? `Unidade ${devedor.unitNumber}`,
                    cpfDevedor: devedor.cpfCnpj ?? undefined,
                    unidadeDevedor: `${devedor.unitNumber}${devedor.bloco ? ` - Bloco ${devedor.bloco}` : ""}`,
                    valorDivida: metricas ? Math.round(metricas.valorTotalDevido * 100) : 0,
                    qtdCobrancas: cobrancasAbertas.length,
                    assunto: escalarAssunto.trim(),
                    descricao: escalarDescricao.trim() || undefined,
                    prioridade: escalarPrioridade,
                  });
                }}
              >
                {escalarParaJuridicoMutation.isPending ? (
                  <><Loader2 className="h-4 w-4 animate-spin" /> Criando...</>
                ) : (
                  <><Scale className="h-4 w-4" /> Escalar para Jurídico</>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog: Custas Judiciais */}
      <Dialog open={custasOpen} onOpenChange={setCustasOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Gavel className="h-5 w-5" />
              Custas Judiciais — {devedor.name ?? `Unidade ${devedor.unitNumber}`}
            </DialogTitle>
          </DialogHeader>
          <CustasJudiciais
            devedorId={devedor.id}
            condominioId={devedor.condominioId}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ===== Componente interno: resumo expansível de acordos ativos =====
function ResumoAcordosAtivos({
  parcelas,
  modoBoleto,
}: {
  parcelas: any[];
  modoBoleto?: "cnab240" | "api_btg";
}) {
  const [acordosExpandidos, setAcordosExpandidos] = useState<Set<number>>(new Set());
  const resumos = useMemo(() => agruparParcelasPorAcordo(parcelas), [parcelas]);

  const alternarAcordo = (acordoId: number) => {
    setAcordosExpandidos((anteriores) => {
      const proximos = new Set(anteriores);
      proximos.has(acordoId) ? proximos.delete(acordoId) : proximos.add(acordoId);
      return proximos;
    });
  };

  const statusResumo = {
    pendente: { label: "Em andamento", classe: "bg-st-acordo/12 text-st-acordo border-st-acordo/30" },
    atrasado: { label: "Com parcela em atraso", classe: "bg-st-atraso/12 text-st-atraso border-st-atraso/30" },
    pago: { label: "Quitado", classe: "bg-st-pago/12 text-st-pago border-st-pago/30" },
    cancelado: { label: "Cancelado", classe: "bg-muted text-muted-foreground border-border" },
  } as const;

  if (resumos.length === 0) {
    return <div className="text-center py-8 text-muted-foreground">Nenhum acordo ativo encontrado.</div>;
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Acordo</TableHead>
            <TableHead>Progresso</TableHead>
            <TableHead>Próximo vencimento</TableHead>
            <TableHead>Total negociado</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {resumos.map((resumo) => {
            const expandido = acordosExpandidos.has(resumo.acordoId);
            const progresso = resumo.quantidadeParcelas > 0
              ? (resumo.parcelasPagas / resumo.quantidadeParcelas) * 100
              : 0;
            const status = statusResumo[resumo.status];

            return (
              <React.Fragment key={resumo.acordoId}>
                <TableRow className="bg-st-acordo/5 hover:bg-st-acordo/10">
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-md bg-st-acordo/12 text-st-acordo">
                        <Handshake className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="font-semibold">Acordo #{resumo.acordoId}</p>
                        <p className="text-xs text-muted-foreground">
                          {resumo.quantidadeParcelas} parcela(s) · saldo em aberto {formatarMoeda(resumo.saldoEmAberto / 100)}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="min-w-28 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium">{resumo.parcelasPagas}/{resumo.quantidadeParcelas} pagas</span>
                        <span className="text-muted-foreground">{Math.round(progresso)}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${progresso}%` }} />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    {resumo.proximoVencimento
                      ? formatarDataVencimento(resumo.proximoVencimento)
                      : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="font-semibold">{formatarMoeda(resumo.totalNegociado / 100)}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`text-xs ${status.classe}`}>{status.label}</Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                        onClick={() => alternarAcordo(resumo.acordoId)}
                        aria-expanded={expandido}
                      >
                        {expandido ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        {expandido ? "Ocultar parcelas" : "Ver parcelas"}
                      </Button>
                      <Button asChild size="sm" variant="ghost" className="gap-1.5">
                        <Link href={`/acordos/${resumo.acordoId}`}>
                          <ExternalLink className="h-3.5 w-3.5" />
                          Abrir acordo
                        </Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
                {expandido && (
                  <TableRow className="bg-st-acordo/5">
                    <TableCell colSpan={6} className="p-4">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold">Parcelas do Acordo #{resumo.acordoId}</p>
                          <p className="text-xs text-muted-foreground">Disponibilidade bancária e documental conferida por parcela; meios encerrados não são oferecidos para novo pagamento.</p>
                        </div>
                        <span className="text-xs font-medium text-muted-foreground">Saldo em aberto: {formatarMoeda(resumo.saldoEmAberto / 100)}</span>
                      </div>
                      <CobrancasTabela
                        cobrancas={resumo.parcelas}
                        filtroStatus="todos"
                        mostrarTodas={true}
                        setMostrarTodas={() => {}}
                        limiteInicial={resumo.quantidadeParcelas}
                        modoBoleto={modoBoleto}
                      />
                    </TableCell>
                  </TableRow>
                )}
              </React.Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

// ===== Componente interno: tabela de cobranças =====
function CobrancasTabela({
  cobrancas, filtroStatus, mostrarTodas, setMostrarTodas, limiteInicial,
  modoBoleto
}: {
  cobrancas: any[];
  filtroStatus: string;
  mostrarTodas: boolean;
  setMostrarTodas: (fn: (v: boolean) => boolean) => void;
  limiteInicial: number;
  modoBoleto?: "cnab240" | "api_btg";
}) {
  const cobFiltradas = filtroStatus === "todos" ? cobrancas : cobrancas.filter((c: any) => c.status === filtroStatus);
  const cobVisiveis = mostrarTodas ? cobFiltradas : cobFiltradas.slice(0, limiteInicial);

  // Exclusão de débitos (somente débitos, nunca parcelas de acordo). O servidor
  // confere as travas (pago, acordo, boleto registrado) e devolve os bloqueados.
  const { can } = usePermissions();
  const podeExcluir = can("cobrancas", "excluir");
  const utils = trpc.useUtils();
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set());
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const statusComTrava = new Set(["pago", "acordo", "em_acordo", "acordo_atrasado"]);
  const selecionavel = (cob: any) => cob._tipo !== "parcela_acordo" && !statusComTrava.has(cob.status);
  const visiveisSelecionaveis = cobVisiveis.filter(selecionavel).map((c: any) => c.id as number);
  const todosMarcados = visiveisSelecionaveis.length > 0 && visiveisSelecionaveis.every((id: number) => selecionados.has(id));
  const alternarSelecao = (id: number) => setSelecionados((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const excluirMutation = trpc.cobrancas.excluirVarias.useMutation({
    onSuccess: (r) => {
      if (r.excluidos.length) toast.success(`${r.excluidos.length} débito(s) excluído(s).`);
      if (r.bloqueados.length) {
        toast.warning(`${r.bloqueados.length} débito(s) não excluído(s): ` +
          r.bloqueados.slice(0, 3).map((b) => `#${b.id} (${b.motivo})`).join("; ") +
          (r.bloqueados.length > 3 ? "…" : ""), { duration: 10000 });
      }
      setSelecionados(new Set());
      setConfirmarExclusao(false);
      utils.cobrancas.invalidate();
      utils.devedores.invalidate();
    },
    onError: (e) => {
      toast.error(e.message || "Erro ao excluir débitos.");
      setConfirmarExclusao(false);
    },
  });

  // Controle de linhas de snapshot expandidas
  const [breakdownExpandido, setBreakdownExpandido] = useState<Set<number>>(new Set());
  const toggleBreakdown = (id: number) => {
    setBreakdownExpandido((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };
  const fmtCents = (v: number | null | undefined) =>
    v != null
      ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v / 100)
      : "-";
  if (cobFiltradas.length === 0) {
    return <div className="text-center py-8 text-muted-foreground">Nenhuma cobrança com este filtro.</div>;
  }

  return (
    <>
      {podeExcluir && selecionados.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2">
          <span className="text-sm">{selecionados.size} débito(s) selecionado(s)</span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelecionados(new Set())}>Limpar seleção</Button>
            <Button variant="destructive" size="sm" onClick={() => setConfirmarExclusao(true)} disabled={excluirMutation.isPending}>
              <Trash2 className="h-4 w-4 mr-1" /> Excluir selecionados
            </Button>
          </div>
        </div>
      )}
      <AlertDialog open={confirmarExclusao} onOpenChange={setConfirmarExclusao}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {selecionados.size} débito(s)?</AlertDialogTitle>
            <AlertDialogDescription>
              A exclusão é definitiva e fica registrada na auditoria. Débitos pagos, em acordo ou com boleto
              registrado no banco não serão excluídos e o motivo será informado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluirMutation.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={excluirMutation.isPending}
              onClick={(e) => { e.preventDefault(); excluirMutation.mutate({ ids: Array.from(selecionados) }); }}
            >
              {excluirMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            {podeExcluir && (
              <TableHead className="w-8">
                <Checkbox
                  checked={todosMarcados}
                  disabled={visiveisSelecionaveis.length === 0}
                  aria-label="Selecionar todos os débitos"
                  onCheckedChange={(v) => setSelecionados((prev) => {
                    const next = new Set(prev);
                    visiveisSelecionaveis.forEach((id: number) => (v ? next.add(id) : next.delete(id)));
                    return next;
                  })}
                />
              </TableHead>
            )}
            <TableHead>Descrição</TableHead>
            <TableHead>Vencimento</TableHead>
            <TableHead>Valor Original</TableHead>
            <TableHead>Juros</TableHead>
            <TableHead>Multa</TableHead>
            <TableHead>Honorários</TableHead>
            <TableHead>Correção</TableHead>
            <TableHead>Valor Atualizado</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Boleto</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {cobVisiveis.map((cob: any) => {
                        // Detectar se é parcela de acordo
                        const isParcela = cob._tipo === "parcela_acordo";
                        // Usar breakdown calculado pelo backend (inclui correção BCB)
                        const breakdown = cob.breakdown || {
                          valorOriginal: cob.amount / 100,
                          juros: 0,
                          multa: 0,
                          honorarios: 0,
                          correcaoMonetaria: 0,
                          valorTotal: cob.amount / 100,
                        };
                        const descricao = isParcela
                          ? cob.installmentNumber === 0
                            ? `Entrada (0/${cob._acordo?.installments ?? "?"}) — Acordo #${cob.acordoId}`
                            : `Parcela ${cob.installmentNumber}/${cob._acordo?.installments ?? "?"} — Acordo #${cob.acordoId}`
                          : (cob.description || "-");
                        const statusLabel: Record<string, string> = {
                          pendente: "Pendente",
                          pago: "Pago",
                          atrasado: "Atrasado",
                          cancelado: "Cancelado",
                          em_cobranca: "Em Cobrança",
                          em_acordo: "Em Acordo",
                          acordo: "Acordo",
                          judicial: "Judicial",
                          em_negociacao: "Em negociação",
                          suspenso: "Suspenso",
                        };
                        const temSnapshot = isParcela && cob.snapshotPrincipal != null;
                        return (
                          <React.Fragment key={`${isParcela ? "p" : "c"}-${cob.id}`}>
                          <TableRow className={isParcela ? "bg-st-acordo/5" : ""}>
                            {podeExcluir && (
                              <TableCell className="w-8">
                                {!isParcela && (
                                  <Checkbox
                                    checked={selecionados.has(cob.id)}
                                    disabled={!selecionavel(cob)}
                                    title={selecionavel(cob) ? "Selecionar para excluir" : "Débito pago ou em acordo não pode ser excluído"}
                                    aria-label={`Selecionar débito ${cob.id}`}
                                    onCheckedChange={() => alternarSelecao(cob.id)}
                                  />
                                )}
                              </TableCell>
                            )}
                            <TableCell className="font-medium">
                              <div className="flex items-center gap-1.5">
                                {isParcela && <Handshake className="h-3.5 w-3.5 text-st-acordo shrink-0" />}
                                <span>{descricao}</span>
                                {!isParcela && cob.ajuizada && cob.status !== "judicial" && (
                                  <Badge variant="outline" className="h-4 px-1 text-[10px] border-amber-600 text-amber-800">Judicial</Badge>
                                )}
                                {temSnapshot && (
                                  <button
                                    onClick={() => toggleBreakdown(cob.id)}
                                    className="text-muted-foreground hover:text-st-acordo transition-colors ml-0.5"
                                    title="Ver snapshot do acordo"
                                  >
                                    {breakdownExpandido.has(cob.id)
                                      ? <ChevronUp className="h-3.5 w-3.5" />
                                      : <ChevronDown className="h-3.5 w-3.5" />}
                                  </button>
                                )}
                              </div>
                            </TableCell>
                            <TableCell>{formatarDataVencimento(cob.dueDate)}</TableCell>
                            <TableCell>{formatarMoeda(breakdown.valorOriginal)}</TableCell>
                            <TableCell>{formatarMoeda(breakdown.juros)}</TableCell>
                            <TableCell>{formatarMoeda(breakdown.multa)}</TableCell>
                            <TableCell>{formatarMoeda(breakdown.honorarios)}</TableCell>
                            <TableCell>{formatarMoeda(breakdown.correcaoMonetaria)}</TableCell>
                            <TableCell className="font-semibold">{formatarMoeda(breakdown.valorTotal)}</TableCell>
                            <TableCell>
                              <StatusCobranca
                                status={cob.status}
                                label={statusLabel[cob.status] ?? cob.status}
                                etapa={isParcela && cob.status === "pendente" ? "acordo" : undefined}
                              />
                            </TableCell>
                            <TableCell>
                              {isParcela
                                ? <BtgBoletoParcela parcelaId={cob.id} parcelaCnab={cob} />
                                : <span className="text-xs text-muted-foreground">—</span>}
                            </TableCell>
                          </TableRow>
                          {/* Linha de snapshot expandida — apenas para parcelas de acordo com snapshot */}
                          {temSnapshot && breakdownExpandido.has(cob.id) && (
                            <TableRow className="bg-st-acordo/5">
                              <TableCell colSpan={podeExcluir ? 11 : 10} className="py-3 px-4">
                                <div className="mb-3 flex items-center justify-between rounded-md border border-st-acordo/30 bg-background px-3 py-2">
                                  <span className="text-xs font-semibold text-st-acordo">Valor desta parcela</span>
                                  <span className="text-base font-bold text-st-acordo">{fmtCents(cob.amount)}</span>
                                </div>
                                <div className="flex items-center gap-1 mb-2">
                                  <Info className="h-3.5 w-3.5 text-st-acordo" />
                                  <span className="text-xs font-semibold text-st-acordo">Base consolidada do acordo na data de formalização</span>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                                  <div className="space-y-0.5">
                                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Valor Principal</p>
                                    <p className="text-sm font-semibold">{fmtCents(cob.snapshotPrincipal)}</p>
                                  </div>
                                  <div className="space-y-0.5">
                                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Multa</p>
                                    <p className="text-sm font-semibold">{fmtCents(cob.snapshotMulta)}</p>
                                  </div>
                                  <div className="space-y-0.5">
                                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Juros</p>
                                    <p className="text-sm font-semibold">{fmtCents(cob.snapshotJuros)}</p>
                                  </div>
                                  <div className="space-y-0.5">
                                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Correção Monetária</p>
                                    <p className="text-sm font-semibold">{fmtCents(cob.snapshotCorrecao)}</p>
                                  </div>
                                  <div className="space-y-0.5">
                                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Honorários</p>
                                    <p className="text-sm font-semibold">{fmtCents(cob.snapshotHonorarios)}</p>
                                  </div>
                                  <div className="space-y-0.5">
                                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Saldo de Origem do Acordo</p>
                                    <p className="text-sm font-bold text-st-acordo">{fmtCents(cob.snapshotValorAtualizado)}</p>
                                  </div>
                                  <div className="space-y-0.5">
                                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Valor Pago</p>
                                    <p className="text-sm font-semibold text-green-600">
                                      {cob.status === "pago" ? fmtCents(cob.amount) : "-"}
                                    </p>
                                  </div>
                                </div>
                                {cob.snapshotDescricao && (
                                  <p className="text-xs text-muted-foreground mt-2">
                                    <span className="font-medium">Ref.:</span> {cob.snapshotDescricao}
                                  </p>
                                )}
                              </TableCell>
                            </TableRow>
                          )}
                          </React.Fragment>
                        );
                      })}
        </TableBody>
      </Table>
      </div>
      {cobFiltradas.length > limiteInicial && (
        <div className="mt-3 text-center">
          <Button variant="outline" size="sm" onClick={() => setMostrarTodas(v => !v)}>
            {mostrarTodas ? "Ver menos" : `Ver todas as ${cobFiltradas.length} cobranças`}
          </Button>
        </div>
      )}
    </>
  );
}

// ===== Componente BoletosPorDevedor =====
function BoletosPorDevedor({ devedorId, condominioId }: { devedorId: number; condominioId: number }) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingCobrancaId, setUploadingCobrancaId] = useState<number | null>(null);
  const utils = trpc.useUtils();

  const { data: boletos = [], isLoading } = trpc.cnab.listarBoletosPorDevedor.useQuery({ devedorId });

  const uploadMutation = trpc.cnab.uploadBoleto.useMutation({
    onSuccess: () => {
      utils.cnab.listarBoletosPorDevedor.invalidate({ devedorId });
      toast.success("Boleto anexado com sucesso!");
      setUploadingCobrancaId(null);
    },
    onError: (err) => {
      toast.error("Erro ao enviar boleto: " + err.message);
      setUploadingCobrancaId(null);
    },
  });

  const deletarMutation = trpc.cnab.deletarBoleto.useMutation({
    onSuccess: () => {
      utils.cnab.listarBoletosPorDevedor.invalidate({ devedorId });
      toast.success("Boleto removido");
    },
    onError: (err) => toast.error("Erro ao remover: " + err.message),
  });

  const handleFileChange = (cobrancaId: number) => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Arquivo muito grande. Máximo 10MB.");
      return;
    }
    setUploadingCobrancaId(cobrancaId);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const base64 = (ev.target?.result as string).split(",")[1];
      uploadMutation.mutate({
        cobrancaId,
        condominioId,
        nomeArquivo: file.name,
        conteudoBase64: base64,
        tamanhoBytes: file.size,
        mimeType: file.type || "application/pdf",
      });
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const formatarTamanho = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const formatarTipoCobranca = (tipo: string) => {
    const tipos: Record<string, string> = {
      condominio: "Condomínio",
      salao_jogos: "Salão de Jogos",
      churrasqueira: "Churrasqueira",
      cota_extra: "Cota Extra",
      multa: "Multa",
      outros: "Outros",
    };
    return tipos[tipo] ?? tipo;
  };

  const statusCobrancaColor = (status: string) => {
    if (status === "pago") return "text-green-600";
    if (status === "pendente") return "text-amber-600";
    if (status === "em_acordo" || status === "acordo") return "text-st-acordo";
    if (status === "judicial") return "text-red-600";
    return "text-muted-foreground";
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Paperclip className="h-5 w-5" />
              Boletos Anexados
            </CardTitle>
            <CardDescription>
              PDFs de boletos de todas as cobranças deste devedor
            </CardDescription>
          </div>
          {boletos.length > 0 && (
            <Badge variant="secondary">{boletos.length} boleto{boletos.length > 1 ? "s" : ""}</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center py-6">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
          </div>
        ) : boletos.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <Paperclip className="h-10 w-10 mx-auto mb-3 opacity-30" />
            <p className="text-sm">Nenhum boleto anexado ainda.</p>
            <p className="text-xs mt-1">Acesse os detalhes de uma cobrança para anexar boletos.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {boletos.map((b: any) => (
              <div
                key={b.id}
                className="flex items-start gap-3 p-3 rounded-lg border bg-muted/20 hover:bg-muted/40 transition-colors"
              >
                {/* Ícone PDF */}
                <div className="flex-shrink-0 mt-0.5">
                  <div className="w-9 h-9 rounded-lg bg-red-100 flex items-center justify-center">
                    <FileText className="h-5 w-5 text-red-600" />
                  </div>
                </div>

                {/* Informações */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{b.nomeArquivo}</p>
                  {b.cobranca && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1">
                      <span className="text-xs text-muted-foreground">
                        {formatarTipoCobranca(b.cobranca.tipoCobranca)}
                        {b.cobranca.monthReference ? ` · ${b.cobranca.monthReference}` : ""}
                      </span>
                      {b.cobranca.dueDate && (
                        <span className="text-xs text-muted-foreground">
                          · Venc. {formatarDataVencimento(b.cobranca.dueDate)}
                        </span>
                      )}
                      <span className={`text-xs font-medium ${statusCobrancaColor(b.cobranca.status)}`}>
                        · {b.cobranca.status}
                      </span>
                      {b.cobranca.amount && (
                        <span className="text-xs text-muted-foreground">
                          · {formatarMoeda(b.cobranca.amount / 100)}
                        </span>
                      )}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {b.tamanhoBytes ? formatarTamanho(b.tamanhoBytes) + " · " : ""}
                    {format(new Date(b.createdAt), "dd/MM/yyyy HH:mm")}
                    {b.uploadedByName ? ` · ${b.uploadedByName}` : ""}
                  </p>
                </div>

                {/* Ações */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8"
                    title="Copiar link para envio rápido"
                    onClick={() => {
                      navigator.clipboard.writeText(b.urlS3);
                      toast.success("Link copiado! Cole no WhatsApp ou e-mail.");
                    }}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                  <a href={b.urlS3} target="_blank" rel="noopener noreferrer">
                    <Button size="icon" variant="ghost" className="h-8 w-8" title="Abrir boleto">
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                  </a>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-destructive hover:text-destructive"
                    title="Remover boleto"
                    onClick={() => deletarMutation.mutate({ id: b.id })}
                    disabled={deletarMutation.isPending}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
