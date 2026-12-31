import { BtgBoletosAcordo } from "@/components/btg/BtgBoletosAcordo";
import { invalidarCanaisBtg } from "@/lib/invalidarCanaisBtg";
import { useState, useMemo, useCallback } from "react";
import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";
import { Calculator, HandshakeIcon, Loader2, AlertCircle, FileText, Mail, Printer, CheckCircle2, Gavel, X, Send } from "lucide-react";
import { Dialog as CustasDialog, DialogContent as CustasDialogContent, DialogHeader as CustasDialogHeader, DialogTitle as CustasDialogTitle } from "@/components/ui/dialog";
import { GerarDocumentoModal } from "@/components/GerarDocumentoModal";
import EnviarEmailModal from "@/components/EnviarEmailModal";
import { CustasJudiciais } from "@/components/CustasJudiciais";
import { BTGEnviarParcelasAcordoModal } from "@/components/BTGEnviarParcelasAcordoModal";
import { calcularPlanoAcordo, entradaEmCentavos, formatarMoedaAcordo, frequenciaDoPlano, problemaDoPlano } from "@/../../shared/calculos-acordo";
import { criarSnapshotBaseAcordo, valoresBaseDosTitulos } from "@/../../shared/snapshot-acordo";
import { calcularComposicaoAcordo } from "@/../../shared/composicao-acordo";
import { baseDoDesconto, descontoPedido, dividaAjuizada, problemaDoDesconto, STATUS_COBRANCA_ACORDAVEL } from "@/../../shared/desconto-acordo";
import { format } from "date-fns";
import { formatarDataVencimento } from "@/lib/dateUtils";
import { Link } from "wouter";
import { caminhoCnabAcordo } from "@/lib/btgCanaisUI";
// ─── Tipos ────────────────────────────────────────────────────────────────────
interface CobrancaInput {
  id: number;
  tipoCobranca: string;
  description: string | null;
  amount: number; // centavos
  dueDate: Date | null;
  monthReference: string | null;
  status: string;
  ajuizada?: boolean | number | null;
  breakdown?: {
    valorOriginal: number;
    juros: number;
    multa: number;
    honorarios: number;
    correcaoMonetaria: number;
    custasJudiciais?: number;
    valorTotal: number;
  };
}

interface RealizarAcordoModalProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  cobrancas: CobrancaInput[];
  devedorId: number;
  devedorNome: string;
  condominioId: number;
  condominioNome: string;
  onAcordoCriado?: () => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const fmt = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const hoje = () => new Date().toISOString().split("T")[0];

const diasEntre = (vencimento: Date | null) => {
  if (!vencimento) return 0;
  const diff = new Date().getTime() - new Date(vencimento).getTime();
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
};

const tipoLabel: Record<string, string> = {
  condominio: "Cota condominial",
  salao_jogos: "Salão de Jogos",
  churrasqueira: "Churrasqueira",
  cota_extra: "Cota Extra",
  multa: "Multa",
  outros: "Outros",
};

// ─── Componente principal ─────────────────────────────────────────────────────

export function RealizarAcordoModal({
  open,
  onOpenChange,
  cobrancas,
  devedorId,
  devedorNome,
  condominioId,
  condominioNome,
  onAcordoCriado,
}: RealizarAcordoModalProps) {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  // ── Parâmetros globais de cálculo ──────────────────────────────────────────
  const [dataCalculo, setDataCalculo] = useState(hoje());
  const [usarCorrecao, setUsarCorrecao] = useState(true);
  const [multaPct, setMultaPct] = useState("2.0000");
  const [jurosPct, setJurosPct] = useState("1.0000");
  const [honorarioPct, setHonorarioPct] = useState("10.0000");
  const [honorarioRS, setHonorarioRS] = useState("0.00");

  const [descontoPct, setDescontoPct] = useState("0.0000");
  const [descontoRS, setDescontoRS] = useState("0.00");
  // Desconto no valor original só com aprovação da assembleia (data + ata em PDF).
  const [aprovadoAssembleia, setAprovadoAssembleia] = useState(false);
  const [dataAssembleia, setDataAssembleia] = useState("");
  const [ataAssembleia, setAtaAssembleia] = useState<File | null>(null);

  // ── Seleção de cobranças ───────────────────────────────────────────────────
  // Dívidas ajuizadas entram, com a etiqueta "Judicial", mas não vêm marcadas.
  const acordavel = (c: CobrancaInput) => (STATUS_COBRANCA_ACORDAVEL as readonly string[]).includes(c.status);
  const [filtroJudicial, setFiltroJudicial] = useState<"todas" | "sem" | "so">("todas");
  const cobrancasDisponiveis = useMemo(
    () => cobrancas.filter((c) => acordavel(c) && (
      filtroJudicial === "todas" || (filtroJudicial === "so") === dividaAjuizada(c))),
    [cobrancas, filtroJudicial]
  );
  const [selecionadas, setSelecionadas] = useState<Set<number>>(
    () => new Set(cobrancas.filter((c) => acordavel(c) && !dividaAjuizada(c)).map((c) => c.id))
  );
  const mudarFiltroJudicial = (v: "todas" | "sem" | "so") => {
    setFiltroJudicial(v);
    // O que some da lista também sai da seleção.
    setSelecionadas((prev) => new Set(Array.from(prev).filter((id) => {
      const c = cobrancas.find((x) => x.id === id);
      return !!c && (v === "todas" || (v === "so") === dividaAjuizada(c));
    })));
  };

  const toggleCobranca = (id: number) => {
    setSelecionadas((prev) => {
      const s = new Set(prev);
      s.has(id) ? s.delete(id) : s.add(id);
      return s;
    });
  };

  const toggleTodas = () => {
    if (selecionadas.size === cobrancasDisponiveis.length) {
      setSelecionadas(new Set());
    } else {
      setSelecionadas(new Set(cobrancasDisponiveis.map((c) => c.id)));
    }
  };

  // ── Cálculo por título ─────────────────────────────────────────────────────
  const titulos = useMemo(() => {
    const dataAlvo = new Date(dataCalculo + "T12:00:00");
    return cobrancasDisponiveis.map((c) => {
      const b = c.breakdown;
      const valorOriginal = b ? b.valorOriginal : c.amount / 100;
      // Compensar fuso horário para cálculo correto de dias: datas UTC meia-noite no browser UTC-3 aparecem como dia anterior
      const dueDateUTC = c.dueDate ? (() => { const d = new Date(c.dueDate); return new Date(d.getTime() + d.getTimezoneOffset() * 60000); })() : null;
      const dias = dueDateUTC ? Math.max(0, Math.floor((dataAlvo.getTime() - dueDateUTC.getTime()) / (1000 * 60 * 60 * 24))) : 0;
      const meses = dias / 30;

      // Custas judiciais (do breakdown calculado pelo backend)
      const custasJudiciais = b ? (b.custasJudiciais || 0) : 0;

      // Correção monetária
      const corMonetaria = usarCorrecao && b ? b.correcaoMonetaria : 0;
      const baseCorrigida = valorOriginal + corMonetaria;

      // Multa (% sobre valor original)
      const multa = (parseFloat(multaPct) / 100) * valorOriginal;

      // Juros (% ao mês sobre valor original × meses)
      const juros = (parseFloat(jurosPct) / 100) * valorOriginal * meses;

      // Sub total antes de honorários (inclui custas judiciais)
      const subTotal = baseCorrigida + multa + juros + custasJudiciais;

      // Honorários (% sobre subTotal + valor fixo)
      const parseDecimal = (v: string) => parseFloat((v || "0").replace(/,/g, "."));
      const honorario = (parseDecimal(honorarioPct) / 100) * subTotal + parseDecimal(honorarioRS);

      // Desconto NÃO é aplicado por título — é calculado sobre o total geral
      const total = subTotal + honorario;

      return {
        id: c.id,
        ajuizada: dividaAjuizada(c),
        titulo: c.description || c.monthReference || tipoLabel[c.tipoCobranca] || c.tipoCobranca,
        tipoNeg: "-",
        indiceCM: "IPCA",
        tipoTitulo: tipoLabel[c.tipoCobranca] || c.tipoCobranca,
        vencimento: formatarDataVencimento(c.dueDate),
        dias,
        valorOriginal,
        corMonetaria,
        custasJudiciais,
        multa,
        juros,
        subTotal,
        honorario,
        total: Math.max(0, total),
      };
    });
  }, [cobrancasDisponiveis, dataCalculo, usarCorrecao, multaPct, jurosPct, honorarioPct, honorarioRS]);

  // Totais das selecionadas (sem desconto — desconto é global, aplicado sobre o total)
  const totais = useMemo(() => {
    const sel = titulos.filter((t) => selecionadas.has(t.id));
    return {
      valorOriginal: sel.reduce((s, t) => s + t.valorOriginal, 0),
      corMonetaria: sel.reduce((s, t) => s + t.corMonetaria, 0),
      custasJudiciais: sel.reduce((s, t) => s + t.custasJudiciais, 0),
      multa: sel.reduce((s, t) => s + t.multa, 0),
      juros: sel.reduce((s, t) => s + t.juros, 0),
      subTotal: sel.reduce((s, t) => s + t.subTotal, 0),
      honorario: sel.reduce((s, t) => s + t.honorario, 0),
      total: sel.reduce((s, t) => s + t.total, 0), // total = subTotal + honorario (sem desconto)
    };
  }, [titulos, selecionadas]);

  // Desconto: só sobre juros, multa e correção (honorários nunca); sobre o valor original
  // apenas com aprovação da assembleia. Mesmas partes em centavos que o servidor confere.
  const partesDesconto = useMemo(() => {
    const v = valoresBaseDosTitulos(titulos.filter((t) => selecionadas.has(t.id)));
    return { principal: v.principal, juros: v.juros, multa: v.multa, correcao: v.correcao };
  }, [titulos, selecionadas]);
  const baseDescontoCentavos = baseDoDesconto(partesDesconto, aprovadoAssembleia);
  const descontoCentavos = useMemo(() => {
    const parseDecimal = (v: string) => parseFloat((v || "0").replace(/,/g, "."));
    return descontoPedido(baseDescontoCentavos, parseDecimal(descontoPct), Math.round(parseDecimal(descontoRS) * 100));
  }, [descontoPct, descontoRS, baseDescontoCentavos]);
  const descontoGlobalBruto = descontoCentavos / 100;
  const problemaDesconto = problemaDoDesconto(descontoCentavos, partesDesconto, aprovadoAssembleia);

  // Base dos títulos em centavos: o mesmo valor gravado no snapshot das parcelas.
  const baseTitulosCentavos = useMemo(
    () => valoresBaseDosTitulos(titulos.filter((t) => selecionadas.has(t.id))).valorAtualizado,
    [titulos, selecionadas]
  );

  // ── Simulação de parcelas ──────────────────────────────────────────────────
  // ── Custas Judiciais e Outras Despesas ──────────────────────────────────
  const [custasOpen, setCustasOpen] = useState(false);
  const [outrasDespesasOpen, setOutrasDespesasOpen] = useState(false);
  const [outrasDespesasPct, setOutrasDespesasPct] = useState("");
  const [outrasDespesasRS, setOutrasDespesasRS] = useState("");
  const [outrasDespesasDesc, setOutrasDespesasDesc] = useState("");

  const [temEntrada, setTemEntrada] = useState(false);
  const [valorEntrada, setValorEntrada] = useState("0.00");
  const [dataVencimentoEntrada, setDataVencimentoEntrada] = useState(hoje());
  const [formaPagamentoEntrada, setFormaPagamentoEntrada] = useState("boleto");
  const [numeroParcelas, setNumeroParcelas] = useState("1");
  const [dataPagamento, setDataPagamento] = useState(hoje());
  const [formaPagamento, setFormaPagamento] = useState("");
  const [portador, setPortador] = useState("");
  const [taxaCobrancaPct, setTaxaCobrancaPct] = useState("");
  const [taxaCobrancaRS, setTaxaCobrancaRS] = useState("");
  const [jurosParcelamentoPct, setJurosParcelamentoPct] = useState("0.0000");
  const [tipoParcelas, setTipoParcelas] = useState<"mensal" | "dias">("mensal");
  const [intervaloDias, setIntervaloDias] = useState("30");
  const [observacao, setObservacao] = useState("");

  const { data: condominio } = trpc.condominios.getById.useQuery({ id: condominioId });
  const { data: acordosAtivos } = trpc.acordos.getAtivosComParcelas.useQuery({ devedorId });
  const acordoAtivo = acordosAtivos && acordosAtivos.length > 0 ? acordosAtivos[0] : null;

  // Buscar custas LIVRES do devedor (sem acordo ativo vinculado) para incluir no acordo
  // Custas já incluídas em acordo ativo não são cobradas novamente
  const { data: custasData, refetch: refetchCustas } = trpc.custas.getLivresByDevedor.useQuery({ devedorId });
  // Valor já pago em acordo quebrado destas dívidas: entra sempre como crédito
  // (calculado pelo servidor; o operador não altera).
  const idsSelecionados = useMemo(() => Array.from(selecionadas).sort((a, b) => a - b), [selecionadas]);
  const creditoQuery = trpc.acordos.creditoAnterior.useQuery(
    { devedorId, condominioId, cobrancaIds: idsSelecionados },
    { enabled: open && idsSelecionados.length > 0, staleTime: 0 },
  );
  const creditoServidor = idsSelecionados.length ? (creditoQuery.data?.valor ?? 0) : 0;
  const custasAvulsasBruto = useMemo(() => {
    if (!custasData) return 0;
    return custasData.reduce((s: number, c: any) => s + (c.valor || 0), 0) / 100;
  }, [custasData]);

  // Valor de outras despesas
  const outrasDespesasBruto = useMemo(() => {
    const pct = parseFloat((outrasDespesasPct || "0").replace(',', '.'));
    const rs = parseFloat((outrasDespesasRS || "0").replace(',', '.'));
    return (pct / 100) * totais.total + rs;
  }, [outrasDespesasPct, outrasDespesasRS, totais.total]);

  // Taxa de cobrança (aplicada sobre o total dos títulos)
  const taxaCobrancaBruto = useMemo(() => {
    const pct = parseFloat((taxaCobrancaPct || "0").replace(',', '.'));
    const rs = parseFloat((taxaCobrancaRS || "0").replace(',', '.'));
    return (pct / 100) * totais.total + rs;
  }, [taxaCobrancaPct, taxaCobrancaRS, totais.total]);

  // Total com extras (títulos com desconto + custas + outras despesas + taxa de cobrança)
  // Composição em centavos: cada parte é arredondada uma vez e o total é a soma delas,
  // então o que é gravado (desconto, acréscimos, total) sempre fecha com a base dos títulos.
  const composicao = useMemo(() => calcularComposicaoAcordo({
    baseTitulosCentavos,
    descontoReais: descontoGlobalBruto,
    custasAvulsasReais: custasAvulsasBruto,
    outrasDespesasReais: outrasDespesasBruto,
    taxaCobrancaReais: taxaCobrancaBruto,
    creditoAnteriorCentavos: creditoServidor,
  }), [baseTitulosCentavos, descontoGlobalBruto, custasAvulsasBruto, outrasDespesasBruto, taxaCobrancaBruto, creditoServidor]);
  const creditoAnterior = composicao.creditoAnterior / 100;
  const descontoGlobal = composicao.desconto / 100;
  const totalTitulosComDesconto = (composicao.baseTitulos - composicao.desconto) / 100;
  const totalCustasJudiciais = composicao.custasAvulsas / 100;
  const outrasDespesasValor = composicao.outrasDespesas / 100;
  const taxaCobrancaValor = composicao.taxaCobranca / 100;
  const totalComExtras = composicao.totalAntesDoParcelamento / 100;

  const plano = useMemo(() => {
    const totalCentavos = composicao.totalAntesDoParcelamento;
    if (totalCentavos === 0) return null;
    // A entrada só existe com a caixa "Entrada" marcada: o valor digitado antes de
    // desmarcar não pode sair do parcelamento sem virar parcela.
    const entradaCentavos = entradaEmCentavos(temEntrada, valorEntrada);
    const nparcelas = Math.max(1, parseInt(numeroParcelas || "1") || 1);
    const primeiroVencimento = new Date(dataPagamento + "T12:00:00");
    const intervalo = parseInt(intervaloDias || "30");
    const juros = parseFloat((jurosParcelamentoPct || "0").replace(",", "."));
    return calcularPlanoAcordo({
      valorTotal: totalCentavos,
      valorEntrada: entradaCentavos,
      numeroParcelas: nparcelas,
      taxaJurosMensal: Number.isFinite(juros) && juros > 0 ? juros : 0,
      dataInicio: primeiroVencimento,
      primeiroVencimento,
      intervaloDias: tipoParcelas === "dias" && Number.isInteger(intervalo) && intervalo > 0 ? intervalo : undefined,
    });
  }, [composicao, temEntrada, valorEntrada, numeroParcelas, dataPagamento, jurosParcelamentoPct, tipoParcelas, intervaloDias]);

  // ── Estados dos modais de ação final ─────────────────────────────────────
  const [acordoCriadoId, setAcordoCriadoId] = useState<number | null>(null);
  const [btgAcordoOpen, setBtgAcordoOpen] = useState(false);
  const [modalDocOpen, setModalDocOpen] = useState(false);
  const [modalEmailOpen, setModalEmailOpen] = useState(false);
  const [emailDevedor, setEmailDevedor] = useState("");

  // Parcelas do acordo criado para usar nos modais de documento
  const parcelasParaDoc = useMemo(() => {
    if (!plano) return [];
    return plano.parcelas.map((p, i) => ({
      id: i + 1,
      installmentNumber: p.numeroParcela,
      amount: p.valor,
      dueDate: p.dataVencimento,
      status: "pendente",
    }));
  }, [plano]);

  // ── Criar acordo ───────────────────────────────────────────────────────────
  const createAcordoMutation = trpc.acordos.create.useMutation({
    onSuccess: (data) => {
      toast.success("Acordo criado. Nenhuma cobrança foi enviada ao banco; revise o canal e as parcelas antes do envio.");
      setAcordoCriadoId(data.acordoId);
      void invalidarCanaisBtg(utils);
      onAcordoCriado?.();
    },
    onError: (e) => toast.error("Erro ao criar acordo: " + e.message),
  });

  const handleCriarAcordo = async () => {
    if (selecionadas.size === 0) {
      toast.error("Selecione pelo menos uma cobrança");
      return;
    }
    if (!plano || plano.parcelas.length === 0) {
      toast.error("Configure as parcelas antes de criar o acordo");
      return;
    }
    if (idsSelecionados.length && (creditoQuery.isLoading || creditoQuery.isFetching)) {
      toast.error("Aguarde a conferência de pagamentos em acordos anteriores.");
      return;
    }
    if (creditoQuery.isError) {
      toast.error("Não foi possível conferir pagamentos em acordos anteriores. Feche e abra o acordo de novo.");
      return;
    }
    if (creditoServidor > composicao.creditoAnterior) {
      toast.error("O valor já pago em acordo anterior cobre todo o valor destas dívidas. Não há saldo para um novo acordo.");
      return;
    }
    const problema = problemaDoPlano(plano);
    if (problema) {
      toast.error(problema);
      return;
    }
    if (problemaDesconto) {
      toast.error(problemaDesconto);
      return;
    }
    let descontoAssembleia: { data: Date; ataBase64: string; ataNome: string } | undefined;
    if (aprovadoAssembleia) {
      if (!dataAssembleia) { toast.error("Informe a data da assembleia que aprovou o desconto."); return; }
      if (!ataAssembleia) { toast.error("Anexe a ata da assembleia (PDF)."); return; }
      if (ataAssembleia.size > 10 * 1024 * 1024) { toast.error("A ata da assembleia passa de 10 MB."); return; }
      const bytes = new Uint8Array(await ataAssembleia.arrayBuffer());
      let binario = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
      descontoAssembleia = { data: new Date(dataAssembleia + "T12:00:00"), ataBase64: btoa(binario), ataNome: ataAssembleia.name };
    }
    if (temEntrada && entradaEmCentavos(temEntrada, valorEntrada) > 0 && !dataVencimentoEntrada) {
      toast.error("Informe o vencimento da entrada.");
      return;
    }
    const intervalo = parseInt(intervaloDias || "30");
    const { frequencia, observacao: obsFrequencia } = frequenciaDoPlano(
      tipoParcelas === "dias" && Number.isInteger(intervalo) && intervalo > 0 ? intervalo : undefined
    );
    const notes = [`Acordo de ${selecionadas.size} título(s).`, obsFrequencia, observacao].filter(Boolean).join(" ").trim();

    // Calcular snapshot agregado das cobranças selecionadas (valores em centavos)
    const titulosSelecionados = titulos.filter((t) => selecionadas.has(t.id));
    const snapDescricao = titulosSelecionados.map((t) => t.titulo).join(" | ");
    // Partes e total em centavos que sempre fecham (sem diferença de arredondamento).
    const snapshotBaseAcordo = criarSnapshotBaseAcordo(valoresBaseDosTitulos(titulosSelecionados, snapDescricao));

    // Parcela de entrada (installmentNumber = 0)
    const entradaCentavos = entradaEmCentavos(temEntrada, valorEntrada);
    const parcelaEntrada = entradaCentavos > 0 ? [{
      installmentNumber: 0,
      amount: entradaCentavos,
      dueDate: new Date(dataVencimentoEntrada + "T12:00:00"),
      ...snapshotBaseAcordo,
      snapshotDescricao: `Entrada — ${snapDescricao}`,
    }] : [];

    createAcordoMutation.mutate({
      cobrancaIds: Array.from(selecionadas),
      devedorId,
      condominioId,
      // Valor original: total atualizado dos títulos, sem desconto (o servidor confere pelo snapshot).
      totalAmount: composicao.baseTitulos,
      agreedAmount: plano.valorTotal,
      installments: plano.numeroParcelas,
      firstPaymentDate: parcelaEntrada.length
        ? parcelaEntrada[0].dueDate
        : plano.parcelas[0]?.dataVencimento || new Date(),
      paymentFrequency: frequencia,
      notes,
      composicao: {
        descontoValor: composicao.desconto,
        descontoPercentual: (() => {
          const pct = parseFloat((descontoPct || "0").replace(/,/g, "."));
          return Number.isFinite(pct) && pct > 0 && pct <= 100 ? pct : null;
        })(),
        custasAvulsasValor: composicao.custasAvulsas,
        outrasDespesasValor: composicao.outrasDespesas,
        taxaCobrancaValor: composicao.taxaCobranca,
        creditoAnteriorValor: composicao.creditoAnterior,
        ...(descontoAssembleia ? { descontoAssembleia } : {}),
      },
      parcelas: [
        ...parcelaEntrada,
        ...plano.parcelas.map((p) => ({
          installmentNumber: p.numeroParcela,
          amount: p.valor,
          dueDate: p.dataVencimento,
          ...snapshotBaseAcordo,
          snapshotDescricao: `Parcela ${p.numeroParcela}/${plano.numeroParcelas} — ${snapDescricao}`,
        }))
      ],
    });
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex flex-col p-0 gap-0 rounded-xl overflow-hidden"
        style={{ width: '96vw', maxWidth: '96vw', height: '92vh', maxHeight: '92vh' }}
      >
        {/* Header */}
        <DialogHeader className="px-6 py-4 border-b flex-shrink-0">
          <div className="flex items-center justify-between">
            <DialogTitle className="flex items-center gap-2 text-lg">
              <HandshakeIcon className="h-5 w-5 text-primary" />
              Acordo de Títulos — {devedorNome}
            </DialogTitle>
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <span>Atualizar valor do saldo até:</span>
              <Input
                type="date"
                value={dataCalculo}
                onChange={(e) => setDataCalculo(e.target.value)}
                className="w-36 h-8 text-sm"
              />
              <Button size="sm" variant="default" className="h-8 gap-1" onClick={() => {}}>
                <Calculator className="h-3.5 w-3.5" />
                Calcular
              </Button>
            </div>
          </div>
        </DialogHeader>

        <ScrollArea className="flex-1 overflow-auto">
          <div className="px-6 py-4 space-y-6">

            {/* ── Parâmetros de cálculo ── */}
            <div className="bg-muted/30 rounded-lg p-4 border">
              <div className="flex flex-wrap gap-4 items-end">
                {/* Correção monetária */}
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="correcao"
                    checked={usarCorrecao}
                    onCheckedChange={(v) => setUsarCorrecao(v as boolean)}
                  />
                  <label htmlFor="correcao" className="text-sm font-medium cursor-pointer">
                    Cor. Monetária<br />
                    <span className="text-xs text-muted-foreground">(IPCA)</span>
                  </label>
                </div>

                {/* Multa */}
                <div>
                  <Label htmlFor="campo-multa" className="text-xs">Multa (%)</Label>
                  <Input id="campo-multa" value={multaPct} onChange={(e) => setMultaPct(e.target.value)} className="w-24 h-8 text-sm mt-1" />
                </div>

                {/* Juros */}
                <div>
                  <Label htmlFor="campo-juros" className="text-xs">Juros (%)</Label>
                  <Input id="campo-juros" value={jurosPct} onChange={(e) => setJurosPct(e.target.value)} className="w-24 h-8 text-sm mt-1" />
                </div>

                {/* Honorário */}
                <div>
                  <Label className="text-xs">Honorário</Label>
                  <div className="flex gap-1 mt-1">
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-muted-foreground">%</span>
                      <Input aria-label="Honorário (%)" value={honorarioPct} onChange={(e) => setHonorarioPct(e.target.value)} className="w-20 h-8 text-sm" />
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-muted-foreground">R$</span>
                      <Input aria-label="Honorário (R$)"
                        value={honorarioRS}
                        onChange={(e) => setHonorarioRS(e.target.value.replace(/[^0-9.,]/g, ""))}
                        placeholder="0,00"
                        inputMode="decimal"
                        className="w-20 h-8 text-sm"
                      />
                    </div>
                  </div>
                </div>


                {/* Desconto */}
                <div>
                  <Label className="text-xs">Desconto</Label>
                  <div className="flex gap-1 mt-1">
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-muted-foreground">%</span>
                      <Input aria-label="Desconto (%)" value={descontoPct} onChange={(e) => setDescontoPct(e.target.value)} className="w-20 h-8 text-sm" />
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-muted-foreground">R$</span>
                      <Input aria-label="Desconto (R$)"
                        value={descontoRS}
                        onChange={(e) => setDescontoRS(e.target.value.replace(/[^0-9.,]/g, ""))}
                        placeholder="0,00"
                        inputMode="decimal"
                        className="w-20 h-8 text-sm"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Sobre juros, multa e correção{aprovadoAssembleia ? " + valor original" : ""}: até {fmt(baseDescontoCentavos / 100)}. Honorários sem desconto.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-4 mt-3 pt-3 border-t">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <Checkbox checked={aprovadoAssembleia} onCheckedChange={(v) => setAprovadoAssembleia(v === true)} />
                  Desconto no valor original aprovado em assembleia
                </label>
                {aprovadoAssembleia && (
                  <>
                    <div>
                      <Label htmlFor="data-assembleia" className="text-xs">Data da assembleia</Label>
                      <Input id="data-assembleia" type="date" value={dataAssembleia} max={hoje()}
                        onChange={(e) => setDataAssembleia(e.target.value)} className="h-8 text-sm mt-1 w-40" />
                    </div>
                    <div>
                      <Label htmlFor="ata-assembleia" className="text-xs">Ata da assembleia (PDF, até 10 MB)</Label>
                      <Input id="ata-assembleia" type="file" accept="application/pdf,.pdf"
                        onChange={(e) => setAtaAssembleia(e.target.files?.[0] ?? null)} className="h-8 text-xs mt-1 w-72" />
                    </div>
                  </>
                )}
              </div>
              {problemaDesconto && (
                <p role="alert" className="mt-2 text-xs text-destructive flex items-center gap-1">
                  <AlertCircle className="h-3.5 w-3.5" />{problemaDesconto}
                </p>
              )}
            </div>

            {/* ── Tabela de títulos ── */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold">Títulos em Aberto</h3>
                <div className="flex items-center gap-2">
                <Select value={filtroJudicial} onValueChange={(v) => mudarFiltroJudicial(v as "todas" | "sem" | "so")}>
                  <SelectTrigger className="h-7 text-xs w-48" aria-label="Filtrar dívidas ajuizadas">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todas">Todas as dívidas</SelectItem>
                    <SelectItem value="sem">Sem as ajuizadas</SelectItem>
                    <SelectItem value="so">Só as ajuizadas (Judicial)</SelectItem>
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" className="h-7 text-xs" onClick={toggleTodas}>
                  {selecionadas.size === cobrancasDisponiveis.length ? "Desmarcar Todas" : "Selecionar Todas"}
                </Button>
                </div>
              </div>
              <div className="border rounded-lg overflow-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="w-8 p-2"></th>
                      <th className="p-2 text-left font-medium">Título</th>
                      <th className="p-2 text-left font-medium">Tipo Título</th>
                      <th className="p-2 text-center font-medium">Vencimento</th>
                      <th className="p-2 text-center font-medium">Dias</th>
                      <th className="p-2 text-right font-medium">Vl. Original</th>
                      <th className="p-2 text-right font-medium">Cor. Monetária</th>
                      <th className="p-2 text-right font-medium">Multa</th>
                      <th className="p-2 text-right font-medium">Juros</th>
                      <th className="p-2 text-right font-medium">Sub Total</th>
                      <th className="p-2 text-right font-medium">Honorário</th>
                      <th className="p-2 text-right font-medium text-primary">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {titulos.map((t) => (
                      <tr
                        key={t.id}
                        className={`border-t transition-colors cursor-pointer ${selecionadas.has(t.id) ? "bg-primary/5" : "hover:bg-muted/30"}`}
                        onClick={() => toggleCobranca(t.id)}
                      >
                        <td className="p-2 text-center">
                          <Checkbox
                            checked={selecionadas.has(t.id)}
                            onCheckedChange={() => toggleCobranca(t.id)}
                            onClick={(e) => e.stopPropagation()}
                          />
                        </td>
                        <td className="p-2 font-medium max-w-[180px]">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate">{t.titulo}</span>
                            {t.ajuizada && <Badge variant="outline" className="h-4 px-1 text-[10px] border-amber-600 text-amber-800 shrink-0">Judicial</Badge>}
                          </span>
                        </td>
                        <td className="p-2 text-muted-foreground">{t.tipoTitulo}</td>
                        <td className="p-2 text-center">{t.vencimento}</td>
                        <td className="p-2 text-center">{t.dias}</td>
                        <td className="p-2 text-right">{fmt(t.valorOriginal)}</td>
                        <td className="p-2 text-right">{fmt(t.corMonetaria)}</td>
                        <td className="p-2 text-right">{fmt(t.multa)}</td>
                        <td className="p-2 text-right">{fmt(t.juros)}</td>
                        <td className="p-2 text-right">{fmt(t.subTotal)}</td>
                        <td className="p-2 text-right">{fmt(t.honorario)}</td>
                        <td className="p-2 text-right font-bold text-primary">{fmt(t.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                  {/* Subtotal dos títulos + linha de desconto global */}
                  <tfoot className="bg-muted/60 font-semibold border-t-2">
                    <tr>
                      <td colSpan={5} className="p-2 text-right text-xs">Subtotal títulos:</td>
                      <td className="p-2 text-right">{fmt(totais.valorOriginal)}</td>
                      <td className="p-2 text-right">{fmt(totais.corMonetaria)}</td>
                      <td className="p-2 text-right">{fmt(totais.multa)}</td>
                      <td className="p-2 text-right">{fmt(totais.juros)}</td>
                      <td className="p-2 text-right">{fmt(totais.subTotal)}</td>
                      <td className="p-2 text-right">{fmt(totais.honorario)}</td>
                      <td className="p-2 text-right font-bold text-primary">{fmt(baseTitulosCentavos / 100)}</td>
                    </tr>
                    {descontoGlobal > 0 && (
                      <tr className="border-t bg-green-50/60 dark:bg-green-900/10">
                        <td colSpan={6} className="p-2 text-right text-xs font-semibold text-green-700 dark:text-green-400">
                          Desconto ({descontoPct !== "0.0000" && descontoPct ? `${descontoPct}%` : ""}{descontoPct !== "0.0000" && descontoPct && descontoRS && parseFloat(descontoRS) > 0 ? " + " : ""}{descontoRS && parseFloat(descontoRS) > 0 ? `R$ ${descontoRS}` : ""}):
                        </td>
                        <td className="p-2 text-right text-xs" />
                        <td className="p-2 text-right text-xs" />
                        <td className="p-2 text-right text-xs" />
                        <td className="p-2 text-right text-xs" />
                        <td className="p-2 text-right font-bold text-green-700 dark:text-green-400">- {fmt(descontoGlobal)}</td>
                      </tr>
                    )}
                    {creditoAnterior > 0 && (
                      <tr className="border-t bg-green-50/60 dark:bg-green-900/10">
                        <td colSpan={10} className="p-2 text-right text-xs font-semibold text-green-700 dark:text-green-400">
                          Valor já pago em acordo anterior ({creditoQuery.data?.origens.map((o) => `#${o.acordoId}${o.parcial ? ", proporcional" : ""}`).join("; ")}):
                        </td>
                        <td className="p-2 text-right font-bold text-green-700 dark:text-green-400">- {fmt(creditoAnterior)}</td>
                      </tr>
                    )}
                    {(descontoGlobal > 0 || creditoAnterior > 0) && (
                      <tr className="border-t bg-primary/5">
                        <td colSpan={10} className="p-2 text-right text-xs font-bold text-primary">
                          {creditoAnterior > 0 ? "Total títulos após desconto e valor já pago:" : "Total títulos após desconto:"}
                        </td>
                        <td className="p-2 text-right font-bold text-primary">{fmt(totalTitulosComDesconto - creditoAnterior)}</td>
                      </tr>
                    )}
                  </tfoot>
                </table>
              </div>

              {/* ── Seção de Despesas Adicionais (abaixo dos títulos) ── */}
              {(totalCustasJudiciais > 0 || outrasDespesasValor > 0 || taxaCobrancaValor > 0) && (
                <div className="mt-3 border rounded-lg overflow-hidden">
                  {/* Cabeçalho da seção */}
                  <div className="bg-amber-50/80 dark:bg-amber-900/20 border-b px-3 py-2 flex items-center gap-2">
                    <Gavel className="h-3.5 w-3.5 text-amber-600" />
                    <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">Despesas Adicionais vinculadas ao devedor</span>
                  </div>
                  <table className="w-full text-xs">
                    <thead className="bg-muted/30">
                      <tr>
                        <th className="p-2 text-left font-medium">Descrição</th>
                        <th className="p-2 text-left font-medium">Tipo</th>
                        <th className="p-2 text-center font-medium">Data</th>
                        <th className="p-2 text-right font-medium">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {/* Linhas de custas judiciais */}
                      {custasData && custasData.map((custa: any) => (
                        <tr key={`custa-${custa.id}`} className="border-t hover:bg-amber-50/40 dark:hover:bg-amber-900/10">
                          <td className="p-2 font-medium">{custa.descricao}</td>
                          <td className="p-2">
                            <span className={`inline-block text-[11px] px-1.5 py-0.5 rounded-full font-medium ${
                              {
                                distribuicao: "bg-blue-100 text-blue-700",
                                citacao: "bg-purple-100 text-purple-700",
                                pericia: "bg-orange-100 text-orange-700",
                                honorarios_periciais: "bg-red-100 text-red-700",
                                diligencia: "bg-yellow-100 text-yellow-700",
                                outros: "bg-gray-100 text-gray-700",
                              }[custa.tipo as string] ?? "bg-gray-100 text-gray-700"
                            }`}>
                              {{
                                distribuicao: "Distribuição",
                                citacao: "Citação",
                                pericia: "Perícia",
                                honorarios_periciais: "Hon. Periciais",
                                diligencia: "Diligência",
                                outros: "Outros",
                              }[custa.tipo as string] ?? custa.tipo}
                            </span>
                          </td>
                          <td className="p-2 text-center text-muted-foreground">
                            {custa.data ? format(new Date(custa.data), "dd/MM/yyyy") : "-"}
                          </td>
                          <td className="p-2 text-right font-semibold text-amber-700 dark:text-amber-400">
                            {fmt(custa.valor / 100)}
                          </td>
                        </tr>
                      ))}
                      {/* Linha de Outras Despesas */}
                      {outrasDespesasValor > 0 && (
                        <tr className="border-t hover:bg-blue-50/40 dark:hover:bg-blue-900/10">
                          <td className="p-2 font-medium">{outrasDespesasDesc || "Outras Despesas"}</td>
                          <td className="p-2">
                            <span className="inline-block text-[11px] px-1.5 py-0.5 rounded-full font-medium bg-blue-100 text-blue-700">
                              Despesa
                            </span>
                          </td>
                          <td className="p-2 text-center text-muted-foreground">—</td>
                          <td className="p-2 text-right font-semibold text-blue-700 dark:text-blue-400">
                            {fmt(outrasDespesasValor)}
                          </td>
                        </tr>
                      )}
                      {/* Linha de Taxa de Cobrança */}
                      {taxaCobrancaValor > 0 && (
                        <tr className="border-t hover:bg-green-50/40 dark:hover:bg-green-900/10">
                          <td className="p-2 font-medium">Taxa de Cobrança</td>
                          <td className="p-2">
                            <span className="inline-block text-[11px] px-1.5 py-0.5 rounded-full font-medium bg-green-100 text-green-700">
                              Taxa
                            </span>
                          </td>
                          <td className="p-2 text-center text-muted-foreground">—</td>
                          <td className="p-2 text-right font-semibold text-green-700 dark:text-green-400">
                            {fmt(taxaCobrancaValor)}
                          </td>
                        </tr>
                      )}
                    </tbody>
                    {/* Subtotal das despesas + total geral */}
                    <tfoot className="border-t-2">
                      <tr className="bg-amber-50/60 dark:bg-amber-900/10">
                        <td colSpan={3} className="p-2 text-right text-xs font-semibold text-amber-800 dark:text-amber-300">Subtotal despesas adicionais:</td>
                        <td className="p-2 text-right font-bold text-amber-700 dark:text-amber-400">
                          {fmt(totalCustasJudiciais + outrasDespesasValor + taxaCobrancaValor)}
                        </td>
                      </tr>
                      <tr className="bg-primary/5 border-t">
                        <td colSpan={3} className="p-2 text-right text-xs font-bold text-primary">Total Geral (títulos + despesas):</td>
                        <td className="p-2 text-right font-bold text-primary text-sm">
                          {fmt(totalComExtras)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {/* Botões para gerenciar despesas adicionais */}
              <div className="flex flex-wrap gap-2 mt-3">
                {/* Botão Custas Judiciais */}
                <Button
                  variant="outline"
                  size="sm"
                  className={`gap-2 ${
                    totalCustasJudiciais > 0
                      ? "border-amber-500 text-amber-700 bg-amber-50 dark:bg-amber-900/20"
                      : "border-amber-400 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20"
                  }`}
                  onClick={() => setCustasOpen(true)}
                >
                  <Gavel className="h-4 w-4" />
                  Custas Judiciais
                  {totalCustasJudiciais > 0 && (
                    <span className="ml-1 text-xs font-bold">({fmt(totalCustasJudiciais)})</span>
                  )}
                </Button>

                {/* Botão Outras Despesas */}
                <Button
                  variant="outline"
                  size="sm"
                  className={`gap-2 ${
                    parseFloat((outrasDespesasPct || "0").replace(',', '.')) > 0 || parseFloat((outrasDespesasRS || "0").replace(',', '.')) > 0
                      ? "border-blue-500 text-blue-700 bg-blue-50 dark:bg-blue-900/20"
                      : "border-blue-400 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20"
                  }`}
                  onClick={() => setOutrasDespesasOpen(true)}
                >
                  <FileText className="h-4 w-4" />
                  Outras Despesas
                  {(parseFloat((outrasDespesasPct || "0").replace(',', '.')) > 0 || parseFloat((outrasDespesasRS || "0").replace(',', '.')) > 0) && (
                    <span className="ml-1 text-xs font-bold">
                      ({fmt((parseFloat((outrasDespesasPct || "0").replace(',', '.')) / 100) * totais.total + parseFloat((outrasDespesasRS || "0").replace(',', '.')))})
                    </span>
                  )}
                </Button>
              </div>
            </div>

            <Separator />

            {/* ── Dialogs de Custas Judiciais e Outras Despesas ── */}

            {/* Dialog de Custas Judiciais */}
            <CustasDialog open={custasOpen} onOpenChange={setCustasOpen}>
              <CustasDialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
                <CustasDialogHeader>
                  <CustasDialogTitle className="flex items-center gap-2">
                    <Gavel className="h-5 w-5 text-amber-600" />
                    Custas Judiciais — {devedorNome}
                  </CustasDialogTitle>
                </CustasDialogHeader>
                <CustasJudiciais devedorId={devedorId} condominioId={condominioId} />
              </CustasDialogContent>
            </CustasDialog>

            {/* Dialog de Outras Despesas */}
            <CustasDialog open={outrasDespesasOpen} onOpenChange={setOutrasDespesasOpen}>
              <CustasDialogContent className="max-w-lg">
                <CustasDialogHeader>
                  <CustasDialogTitle className="flex items-center gap-2">
                    <FileText className="h-5 w-5 text-blue-600" />
                    Outras Despesas
                  </CustasDialogTitle>
                </CustasDialogHeader>
                <div className="space-y-4 pt-2">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="text-sm">Percentual (%)</Label>
                      <div className="flex items-center gap-1 mt-1">
                        <span className="text-xs text-muted-foreground">%</span>
                        <Input aria-label="Percentual (%)"
                          type="text"
                          inputMode="decimal"
                          value={outrasDespesasPct}
                          onChange={(e) => setOutrasDespesasPct(e.target.value.replace(',', '.'))}
                          className="h-9"
                          placeholder="0.00"
                        />
                      </div>
                    </div>
                    <div>
                      <Label className="text-sm">Valor (R$)</Label>
                      <div className="flex items-center gap-1 mt-1">
                        <span className="text-xs text-muted-foreground">R$</span>
                        <Input aria-label="Valor (R$)"
                          type="text"
                          inputMode="decimal"
                          value={outrasDespesasRS}
                          onChange={(e) => setOutrasDespesasRS(e.target.value.replace(',', '.'))}
                          className="h-9"
                          placeholder="0.00"
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="campo-referencia-descricao" className="text-sm">Referência / Descrição</Label>
                    <Input id="campo-referencia-descricao"
                      type="text"
                      value={outrasDespesasDesc}
                      onChange={(e) => setOutrasDespesasDesc(e.target.value)}
                      className="h-9 mt-1"
                      placeholder="Ex: Despesas com cartório, diligências..."
                    />
                  </div>
                  {(parseFloat((outrasDespesasPct || "0").replace(',', '.')) > 0 || parseFloat((outrasDespesasRS || "0").replace(',', '.')) > 0) && (
                    <div className="rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-3">
                      <p className="text-sm text-blue-800 dark:text-blue-200">
                        Valor a adicionar: <strong>{fmt((parseFloat((outrasDespesasPct || "0").replace(',', '.')) / 100) * totais.total + parseFloat((outrasDespesasRS || "0").replace(',', '.')))}</strong>
                        {outrasDespesasDesc && <span className="ml-1 text-muted-foreground">— {outrasDespesasDesc}</span>}
                      </p>
                    </div>
                  )}
                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="outline" onClick={() => { setOutrasDespesasPct(""); setOutrasDespesasRS(""); setOutrasDespesasDesc(""); }}>
                      Limpar
                    </Button>
                    <Button onClick={() => setOutrasDespesasOpen(false)}>
                      Confirmar
                    </Button>
                  </div>
                </div>
              </CustasDialogContent>
            </CustasDialog>

            <Separator />

            {/* ── Simulação de parcelas ── */}
            <div>
              <h3 className="text-sm font-semibold mb-4">Simulação de Acordo / Boleto</h3>

              {/* Parâmetros */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                {/* Entrada */}
                <div className="col-span-2 md:col-span-4">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="entrada"
                      checked={temEntrada}
                      onCheckedChange={(v) => setTemEntrada(v as boolean)}
                    />
                    <label htmlFor="entrada" className="text-sm font-medium cursor-pointer">Entrada</label>
                    {temEntrada && (
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={valorEntrada}
                        onChange={(e) => setValorEntrada(e.target.value)}
                        className="w-32 h-8 text-sm"
                        placeholder="R$ 0,00"
                      />
                    )}
                  </div>
                  {temEntrada && (
                    <div className="mt-2 ml-6 grid grid-cols-2 gap-3 p-3 rounded-lg border bg-muted/20">
                      <div>
                        <Label htmlFor="campo-vencimento-da-entrada" className="text-xs">Vencimento da Entrada</Label>
                        <Input id="campo-vencimento-da-entrada"
                          type="date"
                          value={dataVencimentoEntrada}
                          onChange={(e) => setDataVencimentoEntrada(e.target.value)}
                          className="h-8 text-sm mt-1"
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Forma de Pagamento da Entrada</Label>
                        <Select
                          value={formaPagamentoEntrada}
                          onValueChange={setFormaPagamentoEntrada}
                        >
                          <SelectTrigger aria-label="Forma de pagamento da entrada" className="h-8 text-sm mt-1">
                            <SelectValue placeholder="Selecione" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="boleto">Boleto</SelectItem>
                            <SelectItem value="pix">PIX</SelectItem>
                            <SelectItem value="transferencia">Transferência</SelectItem>
                            <SelectItem value="dinheiro">Dinheiro</SelectItem>
                            <SelectItem value="cartao">Cartão</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}
                </div>

                {/* Nº Parcelas */}
                <div>
                  <Label className="text-xs">Nº Parcelas</Label>
                  <div className="flex items-center gap-1 mt-1">
                    <Input aria-label="Nº Parcelas"
                      type="number"
                      min="1"
                      max="120"
                      value={numeroParcelas}
                      onChange={(e) => setNumeroParcelas(e.target.value)}
                      className="h-8 text-sm"
                    />
                    <span className="text-xs text-muted-foreground whitespace-nowrap">(Max. 10)</span>
                  </div>
                </div>

                {/* Data de Pagamento */}
                <div>
                  <Label htmlFor="campo-data-de-pagamento" className="text-xs">Data de Pagamento</Label>
                  <Input id="campo-data-de-pagamento"
                    type="date"
                    value={dataPagamento}
                    onChange={(e) => setDataPagamento(e.target.value)}
                    className="h-8 text-sm mt-1"
                  />
                </div>

                {/* Forma de Pagamento */}
                <div>
                  <Label className="text-xs">Forma de Pagamento</Label>
                   <Select value={formaPagamento} onValueChange={(v) => {
                      setFormaPagamento(v);
                      if (v === "boleto") setPortador("BTG Pactual");
                      else if (portador === "BTG Pactual") setPortador("");
                    }}>
                    <SelectTrigger aria-label="Forma de pagamento" className="h-8 text-sm mt-1">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="boleto">Boleto</SelectItem>
                      <SelectItem value="pix">PIX</SelectItem>
                      <SelectItem value="transferencia">Transferência</SelectItem>
                      <SelectItem value="dinheiro">Dinheiro</SelectItem>
                      <SelectItem value="cartao">Cartão</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Portador */}
                <div>
                  <Label htmlFor="campo-portador" className="text-xs">Portador</Label>
                  <Input id="campo-portador"
                    value={portador}
                    onChange={(e) => setPortador(e.target.value)}
                    placeholder="Ex: BTG Pactual"
                    className="h-8 text-sm mt-1"
                  />
                </div>

                {/* Taxa de Cobrança */}
                <div>
                  <Label className="text-xs">Taxa de Cobrança</Label>
                  <div className="flex gap-1 mt-1">
                    <div className="flex items-center gap-0.5">
                      <span className="text-xs text-muted-foreground">%</span>
                      <Input aria-label="Taxa de cobrança (%)" value={taxaCobrancaPct} onChange={(e) => setTaxaCobrancaPct(e.target.value)} className="w-16 h-8 text-sm" />
                    </div>
                    <div className="flex items-center gap-0.5">
                      <span className="text-xs text-muted-foreground">R$</span>
                      <Input aria-label="Taxa de cobrança (R$)" value={taxaCobrancaRS} onChange={(e) => setTaxaCobrancaRS(e.target.value)} className="w-16 h-8 text-sm" />
                    </div>
                  </div>
                </div>

                {/* Juros do parcelamento */}
                <div>
                  <Label htmlFor="campo-juros-2" className="text-xs">Juros (%)</Label>
                  <Input id="campo-juros-2"
                    type="number"
                    min="0"
                    step="0.0001"
                    value={jurosParcelamentoPct}
                    onChange={(e) => setJurosParcelamentoPct(e.target.value)}
                    className="h-8 text-sm mt-1"
                  />
                </div>

                {/* Tipo de Parcelas */}
                <div className="col-span-2">
                  <Label className="text-xs">Tipo de Parcelas</Label>
                  <div className="flex items-center gap-4 mt-2">
                    <label className="flex items-center gap-1.5 cursor-pointer text-sm">
                      <input
                        type="radio"
                        checked={tipoParcelas === "mensal"}
                        onChange={() => setTipoParcelas("mensal")}
                        className="accent-primary"
                      />
                      Mensal
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer text-sm">
                      <input
                        type="radio"
                        checked={tipoParcelas === "dias"}
                        onChange={() => setTipoParcelas("dias")}
                        className="accent-primary"
                      />
                      A cada
                      <Input
                        type="number"
                        min="1"
                        value={intervaloDias}
                        onChange={(e) => setIntervaloDias(e.target.value)}
                        className="w-16 h-7 text-sm"
                        disabled={tipoParcelas !== "dias"}
                      />
                      dias
                    </label>
                  </div>
                </div>

                {/* Observação */}
                <div className="col-span-2 md:col-span-4">
                  <Label htmlFor="campo-observacao" className="text-xs">Observação</Label>
                  <Textarea id="campo-observacao"
                    value={observacao}
                    onChange={(e) => setObservacao(e.target.value)}
                    className="mt-1 text-sm"
                    rows={2}
                    placeholder="Observações sobre o acordo..."
                  />
                </div>
              </div>

              {/* Tabela de parcelas */}
              {plano && plano.parcelas.length > 0 && (
                <div className="border rounded-lg overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50">
                      <tr>
                        <th className="p-2 text-center font-medium">Parcela</th>
                        <th className="p-2 text-left font-medium">Portador</th>
                        <th className="p-2 text-center font-medium">Vencimento</th>
                        <th className="p-2 text-center font-medium">Nr. Dias</th>
                        <th className="p-2 text-right font-medium">Valor</th>
                        <th className="p-2 text-right font-medium">Juros</th>
                        <th className="p-2 text-right font-medium text-primary">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {/* Linha de Entrada (parcela 0) */}
                      {temEntrada && parseFloat(valorEntrada || "0") > 0 && (() => {
                        const entradaValor = parseFloat(valorEntrada || "0");
                        const taxa = (parseFloat((taxaCobrancaPct || "0").replace(',', '.')) / 100) * entradaValor + parseFloat((taxaCobrancaRS || "0").replace(',', '.'));
                        const totalEntrada = entradaValor + taxa;
                        const dvEntrada = new Date(dataVencimentoEntrada + "T12:00:00");
                        return (
                          <tr className="border-t bg-amber-50 dark:bg-amber-900/10 hover:bg-amber-100/50">
                            <td className="p-2 text-center font-bold text-amber-700">Entrada</td>
                            <td className="p-2 text-xs text-amber-700">{formaPagamentoEntrada || "-"}</td>
                            <td className="p-2 text-center text-amber-700">{format(dvEntrada, "dd/MM/yyyy")}</td>
                            <td className="p-2 text-center text-amber-700">
                              {Math.floor((dvEntrada.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))}
                            </td>
                            <td className="p-2 text-right text-amber-700">{fmt(entradaValor)}</td>
                            <td className="p-2 text-right text-amber-700">{fmt(0)}</td>
                            <td className="p-2 text-right font-bold text-amber-700">{fmt(entradaValor)}</td>
                          </tr>
                        );
                      })()}
                      {plano.parcelas.map((p) => {
                        const taxa = (parseFloat((taxaCobrancaPct || "0").replace(',', '.')) / 100) * (p.valor / 100) + parseFloat((taxaCobrancaRS || "0").replace(',', '.'));
                        const totalParcela = p.valor / 100 + taxa;
                        return (
                          <tr key={p.numeroParcela} className="border-t hover:bg-muted/20">
                            <td className="p-2 text-center font-medium">{p.numeroParcela}</td>
                            <td className="p-2">{portador || "-"}</td>
                            <td className="p-2 text-center">
                              {format(new Date(p.dataVencimento), "dd/MM/yyyy")}
                            </td>
                            <td className="p-2 text-center">
                              {Math.floor((new Date(p.dataVencimento).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))}
                            </td>
                            <td className="p-2 text-right">{fmt(p.valor / 100)}</td>
                            <td className="p-2 text-right">{fmt(0)}</td>
                            <td className="p-2 text-right font-semibold text-primary">{fmt(p.valor / 100)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-muted/60 font-semibold border-t-2">
                      <tr>
                        <td colSpan={4} className="p-2 text-right text-xs">Total:</td>
                        <td className="p-2 text-right">{fmt(plano.valorTotal / 100)}</td>
                        <td className="p-2 text-right">{fmt(0)}</td>
                        <td className="p-2 text-right text-primary">{fmt(plano.valorTotal / 100)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {(!plano || plano.parcelas.length === 0) && selecionadas.size > 0 && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground border rounded-lg p-4 bg-muted/20">
                  <AlertCircle className="h-4 w-4" />
                  Configure o número de parcelas e a data para visualizar a simulação.
                </div>
              )}
            </div>
          </div>
        </ScrollArea>

        {/* Footer */}
        <div className="border-t px-6 py-4 flex-shrink-0 bg-background">
          {/* Linha de totais */}
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm">
              {selecionadas.size > 0 && (
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground">
                    <strong className="text-foreground">{selecionadas.size}</strong> título(s) selecionado(s) •
                    Títulos: <strong>{fmt(baseTitulosCentavos / 100)}</strong>
                    {descontoGlobal > 0 && <span className="ml-2 text-green-600">− Desconto: <strong>{fmt(descontoGlobal)}</strong></span>}
                    {creditoAnterior > 0 && <span className="ml-2 text-green-600">− Já pago: <strong>{fmt(creditoAnterior)}</strong></span>}
                    {(totalCustasJudiciais > 0 || outrasDespesasValor > 0 || taxaCobrancaValor > 0) && (
                      <>
                        {totalCustasJudiciais > 0 && <span className="ml-2 text-amber-600">+ Custas: <strong>{fmt(totalCustasJudiciais)}</strong></span>}
                        {outrasDespesasValor > 0 && <span className="ml-2 text-blue-600">+ Despesas: <strong>{fmt(outrasDespesasValor)}</strong></span>}
                        {taxaCobrancaValor > 0 && <span className="ml-2 text-green-600">+ Taxa: <strong>{fmt(taxaCobrancaValor)}</strong></span>}
                        {" = "}
                        <strong className="text-primary text-base">{fmt(totalComExtras)}</strong>
                      </>
                    )}
                    {totalCustasJudiciais === 0 && outrasDespesasValor === 0 && taxaCobrancaValor === 0 && (
                      <> • Total: <strong className="text-primary text-base">{fmt(totalComExtras)}</strong></>
                    )}
                  </span>
                </div>
              )}
            </div>
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} className="text-muted-foreground">
              Fechar
            </Button>
          </div>

          {/* Botões de ação */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Finalizar */}
            <Button
              onClick={handleCriarAcordo}
              disabled={selecionadas.size === 0 || createAcordoMutation.isPending || !!acordoCriadoId}
              className="gap-2 bg-green-700 hover:bg-green-800 text-white"
            >
              {createAcordoMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : acordoCriadoId ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <HandshakeIcon className="h-4 w-4" />
              )}
              {acordoCriadoId ? "Acordo Finalizado" : "Finalizar"}
            </Button>

            {/* Dem. de Débito */}
            <Button
              variant="outline"
              className="gap-2 border-green-600 text-green-700 hover:bg-green-50"
              onClick={() => setModalDocOpen(true)}
              disabled={selecionadas.size === 0}
            >
              <FileText className="h-4 w-4" />
              Dem. de Débito
            </Button>

            {/* Termo de Acordo */}
            <Button
              variant="outline"
              className="gap-2 border-green-600 text-green-700 hover:bg-green-50"
              onClick={() => setModalDocOpen(true)}
              disabled={selecionadas.size === 0}
            >
              <FileText className="h-4 w-4" />
              Termo de Acordo
            </Button>

            {user?.role === "admin" && (
              <>
              <Button
                className="gap-2"
                onClick={() => setBtgAcordoOpen(true)}
                disabled={!acordoCriadoId}
                title={!acordoCriadoId ? "Finalize o acordo primeiro" : "Revisar parcelas para envio API BTG v2"}
              >
                <Send className="h-4 w-4" />
                Enviar ao BTG pela API
              </Button>
              {acordoCriadoId && <Button variant="outline" className="gap-2" asChild><Link href={caminhoCnabAcordo(acordoCriadoId, condominioId)}><FileText className="h-4 w-4" />Gerar remessa CNAB</Link></Button>}
              </>
            )}

            {/* Email Boleto/Termo */}
            <Button
              variant="outline"
              className="gap-2 border-green-600 text-green-700 hover:bg-green-50"
              onClick={() => setModalEmailOpen(true)}
              disabled={selecionadas.size === 0}
            >
              <Mail className="h-4 w-4" />
              Email Boleto/Termo
            </Button>
          </div>
        </div>

        {acordoCriadoId && <BtgBoletosAcordo acordoId={acordoCriadoId} mostrarParcelas />}

        {/* Modal de Gerar Documento */}
        <GerarDocumentoModal
          open={modalDocOpen}
          onClose={() => setModalDocOpen(false)}
          devedor={{ id: devedorId, name: devedorNome, condominioId }}
          parcelasAcordo={parcelasParaDoc}
          nomeCondominio={condominioNome}
          emailDevedor={emailDevedor}
        />

        {/* Modal de Enviar Email */}
        <EnviarEmailModal
          open={modalEmailOpen}
          onClose={() => setModalEmailOpen(false)}
          devedorId={devedorId}
          nomeDevedor={devedorNome}
          emailDevedor={emailDevedor}
          condominioId={condominioId}
        />
        {acordoCriadoId && (
          <BTGEnviarParcelasAcordoModal
            open={btgAcordoOpen}
            onOpenChange={setBtgAcordoOpen}
            acordoId={acordoCriadoId}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
