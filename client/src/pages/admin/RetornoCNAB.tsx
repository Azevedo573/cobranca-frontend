import { useState, useRef } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Upload, FileText, CheckCircle2, XCircle,
  Clock, TrendingUp, RefreshCw, ArrowRightLeft, Eye, QrCode, AlertTriangle,
  ClipboardCheck, MessageSquarePlus,
} from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";

interface ResultadoRetorno {
  retornoId: number;
  totalTitulos: number;
  entradas: number;
  pagos: number;
  cancelados: number;
  naoEncontrados: number;
  valorTotalPago: number;
  dataGeracao: string;
  horaGeracao: string;
}

export default function RetornoCNAB() {
  const { user: _user } = useAuth();

  const [retornoConteudo, setRetornoConteudo] = useState("");
  const [retornoNomeArquivo, setRetornoNomeArquivo] = useState("");
  const [resultadoRetorno, setResultadoRetorno] = useState<ResultadoRetorno | null>(null);
  const [detalhesRetornoId, setDetalhesRetornoId] = useState<number | null>(null);
  const [excecaoSelecionada, setExcecaoSelecionada] = useState<any | null>(null);
  const [acaoRevisao, setAcaoRevisao] = useState<"em_revisao" | "ignorada" | "demanda_criada">("em_revisao");
  const [justificativaRevisao, setJustificativaRevisao] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const utils = trpc.useUtils();

  const { data: retornos, isLoading: loadingRetornos } = trpc.cnab.listarRetornos.useQuery(
    { condominioId: 0 }
  );

  const { data: itensDetalhes, isLoading: loadingItens } = trpc.cnab.listarItensRetorno.useQuery(
    { retornoId: detalhesRetornoId ?? 0, condominioId: 0 },
    { enabled: !!detalhesRetornoId }
  );

  const { data: excecoes, isLoading: loadingExcecoes } = trpc.cnab.listarExcecoesRetorno.useQuery({
    limit: 20,
  });

  const processarRetornoMutation = trpc.cnab.processarRetorno.useMutation({
    onSuccess: (data) => {
      setResultadoRetorno(data);
      utils.cnab.listarRetornos.invalidate();
      utils.cobrancas.list.invalidate();
      if (data.pagos > 0) {
        toast.success(`Retorno processado: ${data.pagos} título(s) pago(s)`);
      } else if (data.entradas > 0) {
        toast.success(`Retorno processado: ${data.entradas} entrada(s) confirmada(s)`);
      } else {
        toast.info(`Retorno processado: ${data.totalTitulos} título(s) analisado(s)`);
      }
    },
    onError: (err) => toast.error("Erro ao processar retorno: " + err.message),
  });

  const revisarExcecaoMutation = trpc.cnab.revisarExcecaoRetorno.useMutation({
    onSuccess: () => {
      utils.cnab.listarExcecoesRetorno.invalidate();
      toast.success("Decisão de revisão registrada. Nenhuma baixa financeira foi realizada.");
      setExcecaoSelecionada(null);
      setJustificativaRevisao("");
    },
    onError: (err) => toast.error("Não foi possível registrar a revisão: " + err.message),
  });

  const criarDemandaMutation = trpc.juridicoDemandas.create.useMutation();

  const abrirRevisao = (item: any) => {
    setExcecaoSelecionada(item);
    setAcaoRevisao(item.revisao?.acao ?? "em_revisao");
    setJustificativaRevisao(item.revisao?.justificativa ?? "");
  };

  const salvarRevisao = async () => {
    if (!excecaoSelecionada) return;
    if (justificativaRevisao.trim().length < 3) {
      toast.error("Informe uma justificativa com ao menos 3 caracteres.");
      return;
    }
    try {
      let demandaId: number | undefined;
      if (acaoRevisao === "demanda_criada") {
        const demanda = await criarDemandaMutation.mutateAsync({
          condominioId: excecaoSelecionada.condominioId,
          canal: "processo_interno",
          assunto: `Revisar exceção CNAB — ${excecaoSelecionada.nossoNumero}`,
          descricao: [
            `Arquivo: ${excecaoSelecionada.nomeArquivo}`,
            `Nosso número: ${excecaoSelecionada.nossoNumero}`,
            `Ocorrência: ${excecaoSelecionada.descOcorrencia ?? excecaoSelecionada.descMovimento}`,
            `Valor: ${formatarMoeda(excecaoSelecionada.valorPago || excecaoSelecionada.valorTitulo)}`,
            `Justificativa: ${justificativaRevisao.trim()}`,
            "Observação: demanda criada a partir de exceção CNAB; nenhuma baixa foi efetuada.",
          ].join("\n"),
          tipo: "cobranca_judicial",
          prioridade: excecaoSelecionada.gravidade === "alta" ? "alta" : "media",
        });
        demandaId = (demanda as any)?.id;
      }
      await revisarExcecaoMutation.mutateAsync({
        retornoItemId: excecaoSelecionada.id,
        acao: acaoRevisao,
        justificativa: justificativaRevisao.trim(),
        demandaId,
      });
    } catch (err: any) {
      toast.error("Não foi possível concluir a revisão: " + (err?.message ?? "erro inesperado"));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRetornoNomeArquivo(file.name);
    setResultadoRetorno(null);
    const reader = new FileReader();
    reader.onload = (ev) => setRetornoConteudo(ev.target?.result as string);
    reader.readAsText(file, "ISO-8859-1");
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    setRetornoNomeArquivo(file.name);
    setResultadoRetorno(null);
    const reader = new FileReader();
    reader.onload = (ev) => setRetornoConteudo(ev.target?.result as string);
    reader.readAsText(file, "ISO-8859-1");
  };

  const handleProcessar = () => {
    if (!retornoConteudo) {
      toast.error("Selecione o arquivo de retorno");
      return;
    }
    processarRetornoMutation.mutate({
      condominioId: 0,
      nomeArquivo: retornoNomeArquivo,
      conteudo: retornoConteudo,
    });
  };

  const handleLimpar = () => {
    setRetornoConteudo("");
    setRetornoNomeArquivo("");
    setResultadoRetorno(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const formatarData = (d: Date | string | number) =>
    format(new Date(d), "dd/MM/yyyy HH:mm", { locale: ptBR });

  const formatarMoeda = (centavos: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);

  const formatarDataGeracao = (ddmmaaaa: string) => {
    if (!ddmmaaaa || ddmmaaaa.length < 8) return ddmmaaaa;
    return `${ddmmaaaa.substring(0, 2)}/${ddmmaaaa.substring(2, 4)}/${ddmmaaaa.substring(4, 8)}`;
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "processado":
        return <Badge className="bg-green-100 text-green-700 border-green-200">Processado</Badge>;
      case "nao_encontrado":
        return <Badge className="bg-red-100 text-red-700 border-red-200">Não Encontrado</Badge>;
      case "erro":
        return <Badge className="bg-orange-100 text-orange-700 border-orange-200">Erro</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const temBolepix = itensDetalhes?.some(i => i.pixChave || i.pixTxid);

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ArrowRightLeft className="h-6 w-6 text-primary" />
            Retorno CNAB 240
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Processe arquivos de retorno recebidos do BTG Pactual para baixar pagamentos automaticamente
          </p>
        </div>
      </div>

      <Card className="border-amber-200 dark:border-amber-900/60">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Exceções de retorno pendentes de revisão
          </CardTitle>
          <CardDescription>
            Itens não encontrados ou com erro no processamento. Esta lista é somente para conferência e não altera baixas ou cobranças.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loadingExcecoes ? (
            <p className="text-sm text-muted-foreground">Carregando exceções...</p>
          ) : !excecoes?.length ? (
            <div className="rounded-lg bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400">
              Nenhuma exceção de retorno pendente de revisão.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Gravidade</TableHead><TableHead>Arquivo</TableHead><TableHead>Nosso número</TableHead><TableHead>Devedor</TableHead><TableHead>Ocorrência</TableHead><TableHead>Revisão</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Ação</TableHead>
                </TableRow></TableHeader>
                <TableBody>{excecoes.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell><Badge className={item.gravidade === "alta" ? "bg-red-100 text-red-700 border-red-200" : "bg-amber-100 text-amber-700 border-amber-200"}>{item.gravidade === "alta" ? "Alta" : "Média"}</Badge></TableCell>
                    <TableCell className="max-w-[170px] truncate" title={item.nomeArquivo}>{item.nomeArquivo}</TableCell>
                    <TableCell className="font-mono text-xs">{item.nossoNumero}</TableCell>
                    <TableCell>{item.devedorNome ?? "Não identificado"}</TableCell>
                    <TableCell className="max-w-[250px]"><p className="truncate" title={item.descOcorrencia ?? item.observacao ?? item.descMovimento}>{item.descOcorrencia ?? item.observacao ?? item.descMovimento}</p></TableCell>
                    <TableCell>{item.revisao ? <div className="space-y-0.5"><Badge variant="outline" className="text-xs">{item.revisao.acao === "em_revisao" ? "Em revisão" : item.revisao.acao === "ignorada" ? "Ignorada" : "Demanda criada"}</Badge><p className="text-[10px] text-muted-foreground">{item.revisao.decididoPorNome ?? "Usuário"}</p></div> : <span className="text-xs text-muted-foreground">Pendente</span>}</TableCell>
                    <TableCell className="text-right font-medium">{formatarMoeda(item.valorPago || item.valorTitulo)}</TableCell>
                    <TableCell className="text-right"><Button variant="outline" size="sm" className="h-8 gap-1" onClick={() => abrirRevisao(item)}><ClipboardCheck className="h-3.5 w-3.5" />Revisar</Button></TableCell>
                  </TableRow>
                ))}</TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!excecaoSelecionada} onOpenChange={(open) => !open && setExcecaoSelecionada(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><ClipboardCheck className="h-5 w-5 text-primary" />Revisar exceção CNAB</DialogTitle>
            <DialogDescription>Esta tela registra somente uma decisão operacional. Ela não altera cobrança, acordo, saldo ou baixa financeira.</DialogDescription>
          </DialogHeader>
          {excecaoSelecionada && <div className="space-y-4">
            <div className="rounded-lg border bg-muted/40 p-3 text-sm space-y-1"><p><strong>Arquivo:</strong> {excecaoSelecionada.nomeArquivo}</p><p><strong>Nosso número:</strong> {excecaoSelecionada.nossoNumero}</p><p><strong>Ocorrência:</strong> {excecaoSelecionada.descOcorrencia ?? excecaoSelecionada.descMovimento}</p><p><strong>Valor informado:</strong> {formatarMoeda(excecaoSelecionada.valorPago || excecaoSelecionada.valorTitulo)}</p></div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2"><Button variant={acaoRevisao === "em_revisao" ? "default" : "outline"} size="sm" onClick={() => setAcaoRevisao("em_revisao")}>Em revisão</Button><Button variant={acaoRevisao === "ignorada" ? "default" : "outline"} size="sm" onClick={() => setAcaoRevisao("ignorada")}>Ignorar</Button><Button variant={acaoRevisao === "demanda_criada" ? "default" : "outline"} size="sm" onClick={() => setAcaoRevisao("demanda_criada")}><MessageSquarePlus className="h-3.5 w-3.5 mr-1" />Criar demanda</Button></div>
            <div className="space-y-1.5"><Label>Justificativa da decisão *</Label><Textarea value={justificativaRevisao} onChange={(e) => setJustificativaRevisao(e.target.value)} rows={4} placeholder="Descreva a conferência realizada e a decisão tomada." /></div>
            <p className="text-xs text-amber-700 dark:text-amber-300">Não há botão de baixa nesta etapa. A vinculação e baixa de cobrança será uma etapa futura com confirmação reforçada.</p>
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setExcecaoSelecionada(null)}>Cancelar</Button><Button onClick={salvarRevisao} disabled={revisarExcecaoMutation.isPending || criarDemandaMutation.isPending}>{(revisarExcecaoMutation.isPending || criarDemandaMutation.isPending) && <RefreshCw className="h-4 w-4 mr-1 animate-spin" />}Salvar revisão</Button></div>
          </div>}
        </DialogContent>
      </Dialog>

      {/* Upload */}
          <Card>
            <CardHeader>
              <CardTitle>Importar Arquivo de Retorno</CardTitle>
              <CardDescription>
                Arraste ou clique para selecionar o arquivo <strong>.ret</strong> recebido do BTG Pactual
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div
                className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors
                  ${retornoNomeArquivo
                    ? "border-primary bg-primary/5"
                    : "border-muted-foreground/30 hover:border-primary hover:bg-primary/5"
                  }`}
                onClick={() => fileInputRef.current?.click()}
                onDrop={handleDrop}
                onDragOver={(e) => e.preventDefault()}
              >
                {retornoNomeArquivo ? (
                  <div className="flex flex-col items-center gap-2">
                    <FileText className="h-10 w-10 text-primary" />
                    <p className="font-semibold text-primary">{retornoNomeArquivo}</p>
                    <p className="text-xs text-muted-foreground">
                      {retornoConteudo.split("\n").length} linhas lidas
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <Upload className="h-10 w-10 text-muted-foreground" />
                    <p className="font-medium text-muted-foreground">
                      Clique ou arraste o arquivo de retorno aqui
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Formatos aceitos: .ret, .txt, .240 (CNAB 240 — BTG Pactual)
                    </p>
                  </div>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".ret,.txt,.240,.RET,.TXT"
                className="hidden"
                onChange={handleFileChange}
              />

              <div className="flex gap-3">
                <Button
                  onClick={handleProcessar}
                  disabled={!retornoConteudo || processarRetornoMutation.isPending}
                  className="flex-1"
                >
                  {processarRetornoMutation.isPending ? (
                    <>
                      <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                      Processando...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                      Processar Retorno
                    </>
                  )}
                </Button>
                {retornoNomeArquivo && (
                  <Button variant="outline" onClick={handleLimpar}>
                    Limpar
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Resultado do último processamento */}
          {resultadoRetorno && (
            <Card className="border-primary/20 bg-primary/5">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-green-600" />
                  Resultado do Processamento
                  {resultadoRetorno.dataGeracao && (
                    <span className="text-xs font-normal text-muted-foreground ml-2">
                      Arquivo gerado em {formatarDataGeracao(resultadoRetorno.dataGeracao)}
                    </span>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                  <div className="text-center">
                    <p className="text-2xl font-bold text-foreground">{resultadoRetorno.totalTitulos}</p>
                    <p className="text-xs text-muted-foreground">Total de Títulos</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-blue-600">{resultadoRetorno.entradas}</p>
                    <p className="text-xs text-muted-foreground">Entradas Confirmadas</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-green-600">{resultadoRetorno.pagos}</p>
                    <p className="text-xs text-muted-foreground">Títulos Pagos</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-orange-600">{resultadoRetorno.cancelados}</p>
                    <p className="text-xs text-muted-foreground">Baixados/Cancelados</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-red-600">{resultadoRetorno.naoEncontrados}</p>
                    <p className="text-xs text-muted-foreground">Não Encontrados</p>
                  </div>
                </div>
                {resultadoRetorno.valorTotalPago > 0 && (
                  <div className="mt-4 pt-4 border-t border-primary/20 text-center">
                    <p className="text-sm text-muted-foreground">Valor Total Recebido</p>
                    <p className="text-3xl font-bold text-green-600">
                      {formatarMoeda(resultadoRetorno.valorTotalPago)}
                    </p>
                  </div>
                )}
                <div className="mt-4 flex justify-center">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setDetalhesRetornoId(resultadoRetorno.retornoId)}
                  >
                    <Eye className="mr-2 h-4 w-4" />
                    Ver Detalhes dos Títulos
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Histórico de retornos */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-primary" />
                Histórico de Retornos Processados
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loadingRetornos ? (
                <div className="text-center py-8">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
                </div>
              ) : !retornos || retornos.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground">
                  <Clock className="h-10 w-10 mx-auto mb-3" />
                  <p className="font-medium">Nenhum retorno processado ainda</p>
                  <p className="text-sm mt-1">Os retornos processados aparecerão aqui</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Arquivo</TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead className="text-center">Total</TableHead>
                      <TableHead className="text-center">Pagos</TableHead>
                      <TableHead className="text-center">Não Encontrados</TableHead>
                      <TableHead className="text-right">Valor Recebido</TableHead>
                      <TableHead className="text-center">Detalhes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {retornos.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-medium text-sm">{r.nomeArquivo}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {formatarData(r.createdAt)}
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant="outline">{r.totalTitulos}</Badge>
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge className="bg-green-100 text-green-700 border-green-200">
                            {r.titulosPagos}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-center">
                          {r.titulosRejeitados > 0 ? (
                            <Badge className="bg-red-100 text-red-700 border-red-200">
                              {r.titulosRejeitados}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground text-sm">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-green-700">
                          {formatarMoeda(r.valorTotalPago)}
                        </TableCell>
                        <TableCell className="text-center">
                          <Button aria-label="Ver detalhes"
                            variant="ghost"
                            size="sm"
                            onClick={() => setDetalhesRetornoId(r.id)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

      {/* Dialog de detalhes dos títulos */}
      <Dialog open={!!detalhesRetornoId} onOpenChange={(open) => !open && setDetalhesRetornoId(null)}>
        <DialogContent className="max-w-5xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              Detalhes dos Títulos do Retorno
            </DialogTitle>
            <DialogDescription>
              Lista de todos os títulos processados neste arquivo de retorno
              {temBolepix && (
                <span className="ml-2 inline-flex items-center gap-1 text-green-600 font-medium">
                  <QrCode className="h-4 w-4" />
                  Contém dados Bolepix (Segmento Y-04)
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          {loadingItens ? (
            <div className="text-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto" />
            </div>
          ) : !itensDetalhes || itensDetalhes.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <XCircle className="h-8 w-8 mx-auto mb-2" />
              <p>Nenhum item encontrado</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nosso Número</TableHead>
                    <TableHead>Ocorrência</TableHead>
                    <TableHead className="text-right">Vl. Título</TableHead>
                    <TableHead className="text-right">Juros Mora</TableHead>
                    <TableHead className="text-right">Desconto</TableHead>
                    <TableHead className="text-right">Abatimento</TableHead>
                    <TableHead className="text-right">IOF</TableHead>
                    <TableHead className="text-right">Vl. Pago</TableHead>
                    <TableHead className="text-right">Vl. Líquido</TableHead>
                    <TableHead>Data Crédito</TableHead>
                    <TableHead>Status</TableHead>
                    {temBolepix && <TableHead>Bolepix</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {itensDetalhes.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono text-xs">{item.nossoNumero}</TableCell>
                      <TableCell className="text-sm">
                        <div className="font-medium">{item.descMovimento}</div>
                        {item.descOcorrencia && item.descOcorrencia !== item.descMovimento && (
                          <div className="text-xs text-muted-foreground">{item.descOcorrencia}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {formatarMoeda(item.valorTitulo)}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {(item as any).jurosMora > 0 ? formatarMoeda((item as any).jurosMora) : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {(item as any).desconto > 0 ? formatarMoeda((item as any).desconto) : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {(item as any).abatimento > 0 ? formatarMoeda((item as any).abatimento) : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {(item as any).iof > 0 ? formatarMoeda((item as any).iof) : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right text-sm font-semibold">
                        {item.valorPago > 0 ? (
                          <span className="text-green-700">{formatarMoeda(item.valorPago)}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {(item as any).valorLiquido > 0 ? formatarMoeda((item as any).valorLiquido) : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {item.dataCredito
                          ? format(new Date(item.dataCredito), "dd/MM/yyyy", { locale: ptBR })
                          : "—"}
                      </TableCell>
                      <TableCell>{getStatusBadge(item.statusProcessamento)}</TableCell>
                      {temBolepix && (
                        <TableCell>
                          {item.pixChave ? (
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1">
                                <QrCode className="h-3 w-3 text-green-600 shrink-0" />
                                <Badge className="bg-green-100 text-green-700 border-green-200 text-xs">
                                  {item.pixTipoChave || "Pix"}
                                </Badge>
                              </div>
                              {item.pixTxid && (
                                <span className="font-mono text-xs text-muted-foreground truncate max-w-[120px]" title={item.pixTxid}>
                                  TXID: {item.pixTxid}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
