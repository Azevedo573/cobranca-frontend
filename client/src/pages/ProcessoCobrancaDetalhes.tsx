import { useAuth } from "@/_core/hooks/useAuth";
import { getDevedorIdentificador } from "@/lib/devedorUtils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, FileText, Calendar, DollarSign, User, Home, Upload, Paperclip, Trash2, ExternalLink, Copy } from "lucide-react";
import { Link, useRoute } from "wouter";
import { format } from "date-fns";
import { formatarDataVencimento } from "@/lib/dateUtils";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { formatarMoeda, type TaxasCondominio } from "../../../shared/calculos";
import { useCalculoValorDevido } from "@/hooks/useCorrecaoIndice";
import BreakdownValorComponent from "@/components/BreakdownValor";
import { SimuladorAcordo } from "@/components/SimuladorAcordo";
import { ControleParcelas } from "@/components/ControleParcelas";

export default function CobrancaDetalhes() {
  const { user, logout } = useAuth();
  const [, params] = useRoute("/processos/:id");
  const cobrancaId = params?.id ? parseInt(params.id) : null;

  const { data: cobranca, isLoading } = trpc.cobrancas.getById.useQuery(
    { id: cobrancaId! },
    { enabled: !!cobrancaId }
  );

  const { data: devedor } = trpc.devedores.getById.useQuery(
    { id: cobranca?.devedorId! },
    { enabled: !!cobranca?.devedorId }
  );

  const { data: condominio } = trpc.condominios.getById.useQuery(
    { id: cobranca?.condominioId! },
    { enabled: !!cobranca?.condominioId }
  );

  const { calcular: calcularValorDevido } = useCalculoValorDevido(condominio);

  const taxas: TaxasCondominio | null = useMemo(() => {
    if (!condominio) return null;
    return {
      taxaJurosMensal: Number(condominio.taxaJurosMensal || "1.00"),
      taxaMulta: Number(condominio.taxaMulta || "2.00"),
      taxaHonorarios: Number(condominio.taxaHonorarios || "10.00"),
      correcaoMonetaria: Number(condominio.correcaoMonetaria || "0.00"),
    };
  }, [condominio]);

  const breakdown = useMemo(() => {
    if (!cobranca || !taxas || cobranca.status === "pago" || !cobranca.dueDate) return null;
    return calcularValorDevido(
      cobranca.amount / 100,
      new Date(cobranca.dueDate),
      taxas
    );
  }, [cobranca, taxas, calcularValorDevido]);

  const getStatusBadge = (status: string) => {
    const variants: Record<string, { variant: "default" | "secondary" | "outline" | "destructive"; label: string }> = {
      pendente: { variant: "destructive", label: "Pendente" },
      em_cobranca: { variant: "default", label: "Em Cobrança" },
      pago: { variant: "outline", label: "Pago" },
      acordo: { variant: "secondary", label: "Acordo" },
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

  if (!cobranca) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-lg text-muted-foreground">Cobrança não encontrada</p>
          <Link href="/cobrancas">
            <Button className="mt-4">Voltar</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/5 via-background to-secondary/5">
      {/* Header */}
      <header className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link href="/cobrancas">
                <Button variant="ghost" size="icon">
                  <ArrowLeft className="h-5 w-5" />
                </Button>
              </Link>
              <div>
                <h1 className="text-2xl font-bold text-primary">Detalhes da Cobrança</h1>
                <p className="text-sm text-muted-foreground">{cobranca.description || "Sem descrição"}</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="text-sm font-medium">{user?.name}</p>
                <p className="text-xs text-muted-foreground">{user?.role}</p>
              </div>
              <Button variant="outline" onClick={() => logout()}>
                Sair
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Informações da Cobrança */}
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileText className="h-5 w-5" />
                  Informações da Cobrança
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Descrição</p>
                    <p className="font-medium">{cobranca.description || "-"}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Mês de Referência</p>
                    <p className="font-medium">{cobranca.monthReference || "-"}</p>
                  </div>
                </div>
                <Separator />
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Data de Vencimento</p>
                    <p className="font-medium flex items-center gap-2">
                      <Calendar className="h-4 w-4" />
                      {formatarDataVencimento(cobranca.dueDate)}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Status</p>
                    <div className="mt-1">{getStatusBadge(cobranca.status)}</div>
                  </div>
                </div>
                <Separator />
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Valor Original</p>
                    <p className="text-2xl font-bold text-primary flex items-center gap-2">
                      <DollarSign className="h-5 w-5" />
                      R$ {(cobranca.amount / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                  {breakdown && (
                    <div>
                      <p className="text-sm text-muted-foreground">Valor Atualizado</p>
                      <p className="text-2xl font-bold text-destructive flex items-center gap-2">
                        <DollarSign className="h-5 w-5" />
                        {formatarMoeda(breakdown.valorTotal)}
                      </p>
                    </div>
                  )}
                </div>
                {(user?.role === "admin" || user?.role === "sindico") && (
                  <>
                    <Separator />
                    <Link href={`/processos/${cobranca.id}/editar`}>
                      <Button className="w-full" variant="outline">
                        Editar Cobrança
                      </Button>
                    </Link>
                  </>
                )}
              </CardContent>
            </Card>

            {/* Breakdown de Valores */}
            {breakdown && (
              <BreakdownValorComponent breakdown={breakdown} showDetails={true} />
            )}

            {/* Simulador de Acordo */}
            {cobranca.status !== "pago" && cobranca.status !== "em_acordo" && breakdown && devedor && condominio && taxas && (
              <SimuladorAcordo
                cobrancaId={cobranca.id}
                valorTotal={Math.round(breakdown.valorTotal * 100)}
                devedorId={devedor.id}
                devedorNome={getDevedorIdentificador(devedor)}
                condominioId={condominio.id}
                condominioNome={condominio.name}
                taxaJurosMensal={taxas.taxaJurosMensal}
                maxParcelas={(condominio as any).maxParcelas ?? 12}
                onAcordoCriado={() => {
                  window.location.reload();
                }}
              />
            )}
            
            {/* Mensagem e Controle de Parcelas quando acordo está ativo */}
            {cobranca.status === "em_acordo" && (
              <>
                <Card className="border-blue-200 bg-blue-50">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-blue-700">
                      <FileText className="h-5 w-5" />
                      Acordo Ativo
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-blue-600">
                      Este processo possui um acordo ativo. O simulador está desabilitado enquanto o acordo estiver em andamento.
                      Utilize a seção abaixo para gerenciar as parcelas do acordo.
                    </p>
                  </CardContent>
                </Card>
                
                <ControleParcelas cobrancaId={cobranca.id} />
              </>
            )}
            
            {/* Acordo Atrasado - Permite Renegociação */}
            {cobranca.status === "acordo_atrasado" && (
              <>
                <Card className="border-orange-200 bg-orange-50">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-orange-700">
                      <FileText className="h-5 w-5" />
                      Acordo Atrasado - Renegociação Disponível
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-sm text-orange-600">
                      Este acordo possui parcelas atrasadas há mais de 10 dias. Você pode renegociar o acordo considerando:
                    </p>
                    <ul className="text-sm text-orange-600 list-disc list-inside space-y-1">
                      <li>Valor já pago pelo devedor será considerado</li>
                      <li>Novo cálculo com juros atualizados sobre o saldo devedor</li>
                      <li>Novas condições de parcelamento</li>
                    </ul>
                  </CardContent>
                </Card>
                
                <ControleParcelas cobrancaId={cobranca.id} />
              </>
            )}

            {/* Boletos PDF */}
            <BoletosCard cobrancaId={cobranca.id} condominioId={cobranca.condominioId} />
          </div>

          {/* Informações do Devedor */}
          <div className="lg:col-span-1 space-y-6">
            {devedor && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <User className="h-5 w-5" />
                    Devedor
                  </CardTitle>
                  <CardDescription>Informações do responsável</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Nome</p>
                    <p className="font-medium">{devedor.name}</p>
                  </div>
                  <Separator />
                  <div>
                    <p className="text-sm text-muted-foreground">Unidade</p>
                    <p className="font-medium flex items-center gap-2">
                      <Home className="h-4 w-4" />
                      {devedor.unitNumber}
                    </p>
                  </div>
                  <Separator />
                  <Link href={`/devedores/${devedor.id}/detalhes`}>
                    <Button className="w-full" variant="outline">
                      Ver Detalhes do Devedor
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            )}

            {condominio && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Home className="h-5 w-5" />
                    Condomínio
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Nome</p>
                    <p className="font-medium">{condominio.name}</p>
                  </div>
                  {taxas && (
                    <>
                      <Separator />
                      <div className="space-y-2">
                        <p className="text-sm font-medium">Taxas Aplicadas</p>
                        <div className="text-sm space-y-1">
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Juros Mensal:</span>
                            <span className="font-medium">{taxas.taxaJurosMensal}%</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Multa:</span>
                            <span className="font-medium">{taxas.taxaMulta}%</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Honorários:</span>
                            <span className="font-medium">{taxas.taxaHonorarios}%</span>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

// ===== Componente BoletosCard =====
function BoletosCard({ cobrancaId, condominioId }: { cobrancaId: number; condominioId: number }) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const utils = trpc.useUtils();

  const { data: boletos, isLoading } = trpc.cnab.listarBoletos.useQuery({ cobrancaId });

  const uploadMutation = trpc.cnab.uploadBoleto.useMutation({
    onSuccess: () => {
      utils.cnab.listarBoletos.invalidate({ cobrancaId });
      toast.success("Boleto enviado com sucesso!");
      setUploading(false);
    },
    onError: (err) => {
      toast.error("Erro ao enviar boleto: " + err.message);
      setUploading(false);
    },
  });

  const deletarMutation = trpc.cnab.deletarBoleto.useMutation({
    onSuccess: () => {
      utils.cnab.listarBoletos.invalidate({ cobrancaId });
      toast.success("Boleto removido");
    },
    onError: (err) => toast.error("Erro ao remover: " + err.message),
  });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Arquivo muito grande. Máximo 10MB.");
      return;
    }
    setUploading(true);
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
    // Reset input
    e.target.value = "";
  };

  const formatarTamanho = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Paperclip className="h-5 w-5" />
            Boletos
          </CardTitle>
          <Button
            size="sm"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            <Upload className="h-4 w-4 mr-2" />
            {uploading ? "Enviando..." : "Anexar Boleto"}
          </Button>
        </div>
        <CardDescription>
          PDFs de boletos disponíveis para envio rápido no atendimento
        </CardDescription>
      </CardHeader>
      <CardContent>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.PDF"
          className="hidden"
          onChange={handleFileChange}
        />

        {isLoading ? (
          <div className="text-center py-4">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto" />
          </div>
        ) : !boletos || boletos.length === 0 ? (
          <div
            className="border-2 border-dashed rounded-lg p-6 text-center cursor-pointer hover:border-primary transition-colors"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              Nenhum boleto anexado. Clique para enviar um PDF.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {boletos.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between p-3 bg-muted/30 rounded-lg group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="h-5 w-5 text-red-500 flex-shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{b.nomeArquivo}</p>
                    <p className="text-xs text-muted-foreground">
                      {b.tamanhoBytes ? formatarTamanho(b.tamanhoBytes) : ""} •{" "}
                      {format(new Date(b.createdAt), "dd/MM/yyyy HH:mm")}
                      {b.uploadedByName ? ` • ${b.uploadedByName}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8"
                    title="Copiar link"
                    onClick={() => {
                      navigator.clipboard.writeText(b.urlS3);
                      toast.success("Link copiado!");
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
                    title="Remover"
                    onClick={() => deletarMutation.mutate({ id: b.id })}
                    disabled={deletarMutation.isPending}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
            <div
              className="flex items-center gap-2 p-2 text-sm text-muted-foreground cursor-pointer hover:text-foreground transition-colors"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              Adicionar outro boleto
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
