import { useAuth } from "@/_core/hooks/useAuth";
import { BtgBoletoParcela } from "@/components/btg/BtgBoletoParcela";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Link } from "wouter";
import {
  Calendar,
  DollarSign,
  FileText,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  AlertOctagon,
  Loader2,
  History,
  ExternalLink,
  Copy,
  QrCode,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

interface AcordosDevedorProps {
  devedorId: number;
}

function ParcelasAcordo({ acordoId }: { acordoId: number }) {
  const { data: parcelas, isLoading } = trpc.acordos.getParcelas.useQuery({ acordoId });
  const formatarMoeda = (valor: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor / 100);

  const formatarData = (data: Date | string) =>
    new Date(data).toLocaleDateString("pt-BR");

  if (isLoading) {
    return <p className="text-xs text-muted-foreground py-2">Carregando parcelas...</p>;
  }

  if (!parcelas || parcelas.length === 0) {
    return <p className="text-xs text-muted-foreground py-2">Nenhuma parcela encontrada.</p>;
  }

  const getStatusIcon = (status: string) => {
    if (status === "pago") return <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />;
    if (status === "atrasado") return <AlertTriangle className="h-3.5 w-3.5 text-red-500" />;
    if (status === "cancelado") return <XCircle className="h-3.5 w-3.5 text-gray-400" />;
    return <Clock className="h-3.5 w-3.5 text-yellow-500" />;
  };

  const getStatusLabel = (status: string) => {
    if (status === "pago") return "Pago";
    if (status === "atrasado") return "Atrasado";
    if (status === "cancelado") return "Cancelado";
    return "Pendente";
  };

  const pagas = parcelas.filter((p) => p.status === "pago").length;
  const total = parcelas.length;

  return (
    <div className="mt-3 border-t pt-3">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-medium text-muted-foreground">
          Parcelas: {pagas}/{total} pagas
        </p>
        <div className="w-24 h-1.5 bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-green-500 rounded-full transition-all"
            style={{ width: `${(pagas / total) * 100}%` }}
          />
        </div>
      </div>
      <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
        {parcelas.map((parcela) => (
          <div
            key={parcela.id}
            className={`flex items-center justify-between text-xs py-1 px-2 rounded ${
              parcela.status === "cancelado" ? "bg-muted/30 opacity-60" : "bg-muted/50"
            }`}
          >
            <div className="flex items-center gap-1.5">
              {getStatusIcon(parcela.status)}
              <span className="font-medium">Parcela {parcela.installmentNumber}</span>
              <span className="text-muted-foreground">— {getStatusLabel(parcela.status)}</span>
            </div>
            <div className="flex items-center gap-3 text-right">
              <span className="text-muted-foreground">
                {formatarData(parcela.dueDate)}
              </span>
              <span className={`font-semibold ${parcela.status === "cancelado" ? "line-through text-muted-foreground" : ""}`}>
                {formatarMoeda(parcela.amount)}
              </span>
              <BtgBoletoParcela parcelaId={parcela.id} parcelaCnab={parcela} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

type ParcelaResumo = { numero: number; status: string; dueDate: Date | string; amount: number };

/** Situação de cada parcela: paga, vencida, a vencer ou cancelada. */
function situacaoParcela(p: ParcelaResumo, agora = Date.now()) {
  if (p.status === "pago") return "paga" as const;
  if (p.status === "cancelado") return "cancelada" as const;
  if (p.status === "atrasado" || new Date(p.dueDate).getTime() < agora) return "vencida" as const;
  return "a_vencer" as const;
}

const SITUACAO_PARCELA = {
  paga: { bloco: "bg-st-acordo", texto: "text-foreground", um: "paga", varios: "pagas" },
  vencida: { bloco: "bg-st-critico", texto: "text-st-critico", um: "vencida", varios: "vencidas" },
  a_vencer: { bloco: "bg-st-pago/30", texto: "text-foreground", um: "a vencer", varios: "a vencer" },
  cancelada: { bloco: "bg-muted-foreground/15", texto: "text-muted-foreground", um: "cancelada", varios: "canceladas" },
} as const;

/** O acordo em blocos, um por parcela, para ver de relance onde ele parou. */
function ParcelasEmBlocos({ parcelas }: { parcelas: ParcelaResumo[] }) {
  if (!parcelas.length) return null;
  const agora = Date.now();
  const comSituacao = parcelas.map((p) => ({ ...p, situacao: situacaoParcela(p, agora) }));
  const ordem = ["paga", "vencida", "a_vencer", "cancelada"] as const;
  const resumo = ordem
    .map((s) => ({ s, n: comSituacao.filter((p) => p.situacao === s).length }))
    .filter((x) => x.n > 0);
  const texto = resumo.map(({ s, n }) => `${n} ${n === 1 ? SITUACAO_PARCELA[s].um : SITUACAO_PARCELA[s].varios}`).join(", ");
  const fmt = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v / 100);
  return (
    <div className="mb-3 space-y-1.5">
      <div
        role="img"
        aria-label={`Parcelas: ${texto}`}
        className="grid gap-[3px]"
        style={{ gridTemplateColumns: `repeat(${Math.min(parcelas.length, 12)}, minmax(0, 1fr))` }}
      >
        {comSituacao.map((p) => (
          <span
            key={p.numero}
            title={`Parcela ${p.numero}: ${SITUACAO_PARCELA[p.situacao].um}, vence ${new Date(p.dueDate).toLocaleDateString("pt-BR")}, ${fmt(p.amount)}`}
            className={`h-5 rounded-[3px] ${SITUACAO_PARCELA[p.situacao].bloco}`}
          />
        ))}
      </div>
      <p className="flex flex-wrap gap-x-3 text-xs">
        {resumo.map(({ s, n }) => (
          <span key={s} className={SITUACAO_PARCELA[s].texto}>
            {n} {n === 1 ? SITUACAO_PARCELA[s].um : SITUACAO_PARCELA[s].varios}
          </span>
        ))}
      </p>
    </div>
  );
}

function ModalQuebrarAcordo({
  open,
  onOpenChange,
  acordoId,
  parcelasPagas,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  acordoId: number;
  parcelasPagas: number;
  onSuccess: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [cienteBtg, setCienteBtg] = useState(false);
  const previa = trpc.acordos.previaQuebra.useQuery({ acordoId }, { enabled: open, staleTime: 0 });
  const quebrarMutation = trpc.acordos.quebrarAcordo.useMutation({
    onSuccess: (data) => {
      toast.success(data.mensagem);
      onOpenChange(false);
      setMotivo("");
      setCienteBtg(false);
      onSuccess();
    },
    onError: (e) => {
      toast.error("Erro ao quebrar acordo: " + e.message);
      void previa.refetch();
    },
  });

  const pagas = previa.data?.parcelasPagas ?? parcelasPagas;
  const caso = pagas === 0 ? 1 : 2;
  const boletosBtg = previa.data?.boletosBtgAtivos ?? 0;
  const bloqueio = previa.data && !previa.data.podeQuebrar ? previa.data.motivoBloqueio : null;
  const podeConfirmar = !!previa.data && !bloqueio && (boletosBtg === 0 || cienteBtg);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertOctagon className="h-5 w-5" />
            Quebrar Acordo #{acordoId}
          </DialogTitle>
          <DialogDescription>
            Esta ação não pode ser desfeita. Leia com atenção o que acontecerá.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Descrição do caso */}
          <div className={`p-4 rounded-lg border-l-4 ${caso === 1 ? "border-l-orange-500 bg-orange-50 dark:bg-orange-950/20" : "border-l-red-500 bg-red-50 dark:bg-red-950/20"}`}>
            <p className="text-sm font-semibold mb-1">
              {caso === 1 ? "Caso 1 — Nenhuma parcela paga" : `Caso 2 — ${pagas} parcela(s) paga(s)`}
            </p>
            {caso === 1 ? (
              <ul className="text-sm space-y-1 text-muted-foreground list-disc list-inside">
                <li>Acordo será marcado como <strong>Cancelado</strong></li>
                <li>Todas as parcelas serão canceladas</li>
                <li>Dívidas originais voltam para <strong>Em Cobrança</strong> com o valor original (as ajuizadas voltam para <strong>Judicial</strong>)</li>
              </ul>
            ) : (
              <ul className="text-sm space-y-1 text-muted-foreground list-disc list-inside">
                <li>Acordo será marcado como <strong>Inadimplente</strong></li>
                <li>Parcelas não pagas serão canceladas</li>
                <li>Dívidas originais voltam para <strong>Em Cobrança</strong> (as ajuizadas, para <strong>Judicial</strong>) com o valor original e os encargos desde o vencimento</li>
                {previa.data && previa.data.valorJaPago > 0 && (
                  <li>O valor já pago (<strong>{new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(previa.data.valorJaPago / 100)}</strong>) vira crédito, descontado automaticamente no próximo acordo dessas dívidas</li>
                )}
              </ul>
            )}
          </div>

          {previa.isLoading && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />Conferindo parcelas e boletos registrados...
            </p>
          )}
          {previa.isError && (
            <p className="text-sm text-destructive" role="alert">
              Não foi possível conferir os boletos deste acordo: {previa.error.message}
            </p>
          )}
          {bloqueio && (
            <p className="text-sm font-medium text-destructive" role="alert">{bloqueio}</p>
          )}
          {!bloqueio && boletosBtg > 0 && (
            <div className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4" role="alert">
              <p className="text-sm font-semibold text-destructive">
                {boletosBtg === 1 ? "1 parcela em aberto ainda tem boleto BTG registrado." : `${boletosBtg} parcelas em aberto ainda têm boleto BTG registrado.`}
              </p>
              <p className="text-sm text-muted-foreground">
                Depois da quebra, o sistema não consegue mais cancelar esses boletos, e um pagamento feito por eles
                não seria baixado. Cancele cada um em <strong>Ver parcelas → Cancelar</strong> no boleto antes de quebrar.
              </p>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={cienteBtg} onCheckedChange={(v) => setCienteBtg(v === true)} className="mt-0.5" />
                <span>Vou cancelar esses boletos direto no BTG e quero quebrar o acordo assim mesmo.</span>
              </label>
            </div>
          )}

          {/* Motivo */}
          <div className="space-y-2">
            <Label htmlFor="motivo-quebra">Motivo da quebra (opcional)</Label>
            <Textarea
              id="motivo-quebra"
              placeholder="Ex: Devedor não efetuou o pagamento das parcelas..."
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={3}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            onClick={() => quebrarMutation.mutate({ acordoId, motivo: motivo || undefined, cienteBoletosBtgAtivos: boletosBtg > 0 ? cienteBtg : undefined })}
            disabled={quebrarMutation.isPending || !podeConfirmar}
          >
            {quebrarMutation.isPending ? (
              <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Processando...</>
            ) : (
              <><AlertOctagon className="h-4 w-4 mr-2" />Confirmar Quebra</>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AcordosDevedor({ devedorId }: AcordosDevedorProps) {
  const { user } = useAuth();
  // Quebrar acordo é ação do escritório; o síndico só acompanha.
  const podeQuebrar = !!user && user.role !== "sindico";
  const { data: acordos, isLoading, refetch } = trpc.acordos.listByDevedor.useQuery({ devedorId });
  const [expandidos, setExpandidos] = useState<Set<number>>(new Set());
  const [acordoParaQuebrar, setAcordoParaQuebrar] = useState<{ id: number; parcelasPagas: number } | null>(null);

  const toggleExpandir = (acordoId: number) => {
    const novo = new Set(expandidos);
    if (novo.has(acordoId)) {
      novo.delete(acordoId);
    } else {
      novo.add(acordoId);
    }
    setExpandidos(novo);
  };

  const getStatusConfig = (status: string) => {
    const configs: Record<string, { variant: "default" | "secondary" | "destructive" | "outline"; label: string; color: string }> = {
      ativo:        { variant: "default",     label: "Ativo",        color: "border-l-blue-500" },
      pago:         { variant: "secondary",   label: "Quitado",      color: "border-l-green-500" },
      cancelado:    { variant: "destructive", label: "Cancelado",    color: "border-l-gray-400" },
      inadimplente: { variant: "destructive", label: "Inadimplente", color: "border-l-red-500" },
    };
    return configs[status] || { variant: "outline" as const, label: status, color: "border-l-muted" };
  };

  const formatarMoeda = (valor: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor / 100);

  const formatarData = (data: Date | string) =>
    new Date(data).toLocaleDateString("pt-BR");

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-5 w-5" />
            Histórico de Acordos
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">Carregando acordos...</p>
        </CardContent>
      </Card>
    );
  }

  if (!acordos || acordos.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-5 w-5" />
            Histórico de Acordos
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Nenhum acordo registrado para este devedor.
          </p>
        </CardContent>
      </Card>
    );
  }

  // Separar acordos ativos dos históricos
  const acordosAtivos = acordos.filter(a => a.status === "ativo");
  const acordosHistorico = acordos.filter(a => a.status !== "ativo");

  return (
    <>
      <div className="space-y-6">
        {/* Acordos Ativos */}
        {acordosAtivos.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-blue-600">
                <FileText className="h-5 w-5" />
                Acordos Ativos ({acordosAtivos.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {acordosAtivos.map((acordo) => {
                const cfg = getStatusConfig(acordo.status);
                return (
                  <Card key={acordo.id} className={`border-l-4 ${cfg.color}`}>
                    <CardContent className="pt-4 pb-4">
                      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold">Acordo #{acordo.id}</h4>
                            <Badge variant={cfg.variant}>{cfg.label}</Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Criado em {formatarData(acordo.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap justify-end">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleExpandir(acordo.id)}
                            className="text-xs"
                          >
                            {expandidos.has(acordo.id) ? (
                              <><ChevronUp className="h-3.5 w-3.5 mr-1" />Ocultar parcelas</>
                            ) : (
                              <><ChevronDown className="h-3.5 w-3.5 mr-1" />Ver parcelas</>
                            )}
                          </Button>
                          <Link href={`/acordos/${acordo.id}`}>
                            <Button variant="outline" size="sm">Ver Detalhes</Button>
                          </Link>
                          {podeQuebrar && (
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => setAcordoParaQuebrar({ id: acordo.id, parcelasPagas: acordo.parcelasPagas ?? 0 })}
                            >
                              <AlertOctagon className="h-3.5 w-3.5 mr-1" />
                              Quebrar Acordo
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-3 mb-3">
                        <div className="space-y-0.5">
                          <p className="text-xs text-muted-foreground flex items-center gap-1">
                            <DollarSign className="h-3 w-3" />Valor original
                          </p>
                          <p className="text-sm font-semibold">{formatarMoeda(acordo.totalAmount)}</p>
                        </div>
                        <div className="space-y-0.5">
                          <p className="text-xs text-muted-foreground flex items-center gap-1">
                            <TrendingUp className="h-3 w-3" />Valor Acordado
                          </p>
                          <p className="text-sm font-semibold">{formatarMoeda(acordo.agreedAmount)}</p>
                        </div>
                        <div className="space-y-0.5">
                          <p className="text-xs text-muted-foreground">Parcelas</p>
                          <p className="text-sm font-semibold">{acordo.installments}x</p>
                        </div>
                        <div className="space-y-0.5">
                          <p className="text-xs text-muted-foreground flex items-center gap-1">
                            <Calendar className="h-3 w-3" />1º Vencimento
                          </p>
                          <p className="text-sm font-semibold">{formatarData(acordo.firstPaymentDate)}</p>
                        </div>
                      </div>

                      <ParcelasEmBlocos parcelas={acordo.parcelasResumo ?? []} />
                      {expandidos.has(acordo.id) && <ParcelasAcordo acordoId={acordo.id} />}

                      {acordo.notes && (
                        <div className="mt-3 p-2 bg-muted rounded-md">
                          <p className="text-xs text-muted-foreground mb-0.5">Observações:</p>
                          <p className="text-xs">{acordo.notes}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </CardContent>
          </Card>
        )}

        {/* Histórico de Acordos */}
        {acordosHistorico.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-muted-foreground">
                <History className="h-5 w-5" />
                Acordos anteriores ({acordosHistorico.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {acordosHistorico.map((acordo) => {
                const cfg = getStatusConfig(acordo.status);
                return (
                  <Card key={acordo.id} className={`border-l-4 ${cfg.color}`}>
                    <CardContent className="pt-4 pb-4">
                      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold text-sm">Acordo #{acordo.id}</h4>
                            <Badge variant={cfg.variant}>{cfg.label}</Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Criado em {formatarData(acordo.createdAt)}
                            {(acordo as any).dataQuebra && (
                              <> · Quebrado em {formatarData((acordo as any).dataQuebra)}</>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleExpandir(acordo.id)}
                            className="text-xs"
                          >
                            {expandidos.has(acordo.id) ? (
                              <><ChevronUp className="h-3.5 w-3.5 mr-1" />Ocultar</>
                            ) : (
                              <><ChevronDown className="h-3.5 w-3.5 mr-1" />Ver parcelas</>
                            )}
                          </Button>
                          <Link href={`/acordos/${acordo.id}`}>
                            <Button variant="outline" size="sm">Detalhes</Button>
                          </Link>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-3 mb-3">
                        <div className="space-y-0.5">
                          <p className="text-xs text-muted-foreground">Valor original</p>
                          <p className="text-sm font-semibold">{formatarMoeda(acordo.totalAmount)}</p>
                        </div>
                        <div className="space-y-0.5">
                          <p className="text-xs text-muted-foreground">Parcelas</p>
                          <p className="text-sm font-semibold">{acordo.installments}x</p>
                        </div>
                        {(acordo as any).valorPagoAcordo > 0 && (
                          <div className="space-y-0.5">
                            <p className="text-xs text-muted-foreground">Valor Pago</p>
                            <p className="text-sm font-semibold text-green-700">{formatarMoeda((acordo as any).valorPagoAcordo)}</p>
                          </div>
                        )}
                        {(acordo as any).motivoQuebra && (
                          <div className="space-y-0.5 col-span-2">
                            <p className="text-xs text-muted-foreground">Motivo da Quebra</p>
                            <p className="text-xs">{(acordo as any).motivoQuebra}</p>
                          </div>
                        )}
                      </div>

                      <ParcelasEmBlocos parcelas={acordo.parcelasResumo ?? []} />
                      {expandidos.has(acordo.id) && <ParcelasAcordo acordoId={acordo.id} />}
                    </CardContent>
                  </Card>
                );
              })}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Modal de Quebrar Acordo */}
      {acordoParaQuebrar && (
        <ModalQuebrarAcordo
          open={!!acordoParaQuebrar}
          onOpenChange={(v) => { if (!v) setAcordoParaQuebrar(null); }}
          acordoId={acordoParaQuebrar.id}
          parcelasPagas={acordoParaQuebrar.parcelasPagas}
          onSuccess={() => { setAcordoParaQuebrar(null); refetch(); }}
        />
      )}
    </>
  );
}
