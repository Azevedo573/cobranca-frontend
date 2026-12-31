import { useState, useMemo } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { usePermissions } from "@/hooks/usePermissions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { CalculadoraPrazo, CALCULO_VAZIO, calculoParaEnvio } from "@/components/juridico/CalculadoraPrazo";
import { SuspensoesPrazoDialog } from "@/components/juridico/SuspensoesPrazoDialog";
import {
  Timer,
  Plus,
  RefreshCw,
  Calendar,
  List,
  User,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Loader2,
  Trash2,
  Scale,
  ExternalLink,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Building2,
} from "lucide-react";

// ─── Configurações de urgência ────────────────────────────────────────────────

const URGENCIA_CONFIG: Record<string, {
  label: string;
  textColor: string;
  badgeClass: string;
  cardClass: string;
  icon: React.ReactNode;
  ordem: number;
}> = {
  atrasado: {
    label: "Atrasado",
    textColor: "text-red-600 dark:text-red-400",
    badgeClass: "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30",
    cardClass: "bg-red-500/5 border-red-500/20 hover:border-red-500/40",
    icon: <AlertTriangle className="w-3.5 h-3.5" />,
    ordem: 0,
  },
  hoje: {
    label: "Vence hoje",
    textColor: "text-orange-600 dark:text-orange-400",
    badgeClass: "bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30",
    cardClass: "bg-orange-500/5 border-orange-500/20 hover:border-orange-500/40",
    icon: <Clock className="w-3.5 h-3.5" />,
    ordem: 1,
  },
  "7dias": {
    label: "7 dias",
    textColor: "text-amber-600 dark:text-amber-400",
    badgeClass: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
    cardClass: "border-border hover:border-amber-500/30",
    icon: <Timer className="w-3.5 h-3.5" />,
    ordem: 2,
  },
  "15dias": {
    label: "15 dias",
    textColor: "text-yellow-600 dark:text-yellow-400",
    badgeClass: "bg-yellow-500/15 text-yellow-600 dark:text-yellow-400 border-yellow-500/30",
    cardClass: "border-border hover:border-yellow-500/30",
    icon: <Timer className="w-3.5 h-3.5" />,
    ordem: 3,
  },
  "30dias": {
    label: "30 dias",
    textColor: "text-blue-600 dark:text-blue-400",
    badgeClass: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30",
    cardClass: "border-border hover:border-blue-500/30",
    icon: <Timer className="w-3.5 h-3.5" />,
    ordem: 4,
  },
  futuro: {
    label: "No prazo",
    textColor: "text-emerald-600 dark:text-emerald-400",
    badgeClass: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    cardClass: "border-border hover:border-emerald-500/30",
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    ordem: 5,
  },
};

const TIPO_PRAZO_LABELS: Record<string, string> = {
  processual: "Processual",
  contratual: "Contratual",
  administrativo: "Administrativo",
  audiencia: "Audiência",
  recurso: "Recurso",
  interno: "Interno",
  outro: "Outro",
};

// ─── Modal: Criar Prazo ───────────────────────────────────────────────────────

function ModalCriarPrazo({ open, onClose, onSuccess }: {
  open: boolean; onClose: () => void; onSuccess: () => void;
}) {
  const { data: advogados = [] } = trpc.juridicoDemandas.getAdvogados.useQuery();
  const [form, setForm] = useState({
    titulo: "",
    tipo: "processual" as const,
    dataLimite: "",
    condominioNome: "",
    responsavelId: "" as string,
    responsavelNome: "",
    observacoes: "",
  });

  const [calculo, setCalculo] = useState(CALCULO_VAZIO);
  const createPrazo = trpc.prazos.create.useMutation();

  const handleSalvar = async () => {
    const envio = calculoParaEnvio(calculo);
    if (!form.titulo.trim() || (!envio && !form.dataLimite)) {
      toast.error(calculo.ativo ? "Informe título, data da publicação e dias do prazo" : "Título e data limite são obrigatórios");
      return;
    }
    try {
      await createPrazo.mutateAsync({
        titulo: form.titulo,
        tipo: form.tipo,
        dataLimite: envio ? undefined : new Date(form.dataLimite),
        ...(envio ?? {}),
        condominioNome: form.condominioNome || undefined,
        responsavelId: form.responsavelId ? Number(form.responsavelId) : undefined,
        responsavelNome: form.responsavelNome || undefined,
        observacoes: form.observacoes || undefined,
      });
      toast.success("Prazo criado com sucesso!");
      onSuccess();
      onClose();
      setForm({ titulo: "", tipo: "processual", dataLimite: "", condominioNome: "", responsavelId: "", responsavelNome: "", observacoes: "" });
      setCalculo(CALCULO_VAZIO);
    } catch (err: any) {
      toast.error("Erro ao criar prazo", { description: err.message });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Timer className="w-5 h-5 text-amber-500" />
            Novo Prazo Jurídico
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="campo-titulo">Título *</Label>
            <Input id="campo-titulo"
              value={form.titulo}
              onChange={(e) => setForm(p => ({ ...p, titulo: e.target.value }))}
              placeholder="Ex: Prazo para contestação"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="campo-tipo">Tipo</Label>
              <Select value={form.tipo} onValueChange={(v: any) => setForm(p => ({ ...p, tipo: v }))}>
                <SelectTrigger id="campo-tipo"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(TIPO_PRAZO_LABELS).map(([v, l]) => (
                    <SelectItem key={v} value={v}>{l}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {!calculo.ativo && (
              <div className="space-y-1.5">
                <Label htmlFor="campo-data-limite">Data Limite *</Label>
                <Input id="campo-data-limite"
                  type="date"
                  value={form.dataLimite}
                  onChange={(e) => setForm(p => ({ ...p, dataLimite: e.target.value }))}
                />
              </div>
            )}
          </div>
          <CalculadoraPrazo value={calculo} onChange={setCalculo} />
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="campo-condominio">Condomínio</Label>
              <Input id="campo-condominio"
                value={form.condominioNome}
                onChange={(e) => setForm(p => ({ ...p, condominioNome: e.target.value }))}
                placeholder="Nome do condomínio"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Responsável</Label>
              <Select
                value={form.responsavelId}
                onValueChange={v => {
                  const adv = advogados.find((a: any) => String(a.id) === v);
                  setForm(p => ({ ...p, responsavelId: v === "__none__" ? "" : v, responsavelNome: adv?.name ?? "" }));
                }}
              >
                <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Nenhum</SelectItem>
                  {advogados.map((adv: any) => (
                    <SelectItem key={adv.id} value={String(adv.id)}>{adv.name ?? "(sem nome)"}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="campo-observacoes">Observações</Label>
            <Textarea id="campo-observacoes"
              value={form.observacoes}
              onChange={(e) => setForm(p => ({ ...p, observacoes: e.target.value }))}
              rows={2}
              className="resize-none"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={handleSalvar} disabled={createPrazo.isPending}>
            {createPrazo.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Plus className="w-4 h-4 mr-1" />}
            Criar Prazo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Página Principal ─────────────────────────────────────────────────────────

type FiltroUrgencia = "todos" | "atrasado" | "hoje" | "7dias" | "15dias" | "30dias" | "futuro" | "concluido";
type ViewMode = "lista" | "calendario";

// ─── Calendário Visual Mensal ──────────────────────────────────────────────────

const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const COR_URGENCIA: Record<string, string> = {
  atrasado: "bg-red-500 text-white",
  hoje:     "bg-orange-700 text-white",
  "7dias":  "bg-amber-400 text-white",
  "15dias": "bg-yellow-400 text-gray-900",
  "30dias": "bg-blue-400 text-white",
  futuro:   "bg-slate-500 text-white",
  concluido:"bg-emerald-700 text-white",
};

function CalendarioPrazos({ prazos, assembleias }: { prazos: any[]; assembleias: any[] }) {
  const hoje = new Date();
  const [mes, setMes] = useState(() => new Date(hoje.getFullYear(), hoje.getMonth(), 1));
  const [diaSelecionado, setDiaSelecionado] = useState<string | null>(null);

  // Navegar meses
  const irParaMesAnterior = () => setMes(m => new Date(m.getFullYear(), m.getMonth() - 1, 1));
  const irParaProximoMes  = () => setMes(m => new Date(m.getFullYear(), m.getMonth() + 1, 1));
  const irParaHoje = () => { setMes(new Date(hoje.getFullYear(), hoje.getMonth(), 1)); setDiaSelecionado(hoje.toISOString().slice(0, 10)); };

  // Montar grid do mês: dias do mês + padding de início
  const diasDoMes = useMemo(() => {
    const ano = mes.getFullYear();
    const m = mes.getMonth();
    const primeiroDia = new Date(ano, m, 1).getDay(); // 0=Dom
    const totalDias = new Date(ano, m + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < primeiroDia; i++) cells.push(null);
    for (let d = 1; d <= totalDias; d++) cells.push(d);
    // Completar última semana
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [mes]);

  // Mapear eventos por data (YYYY-MM-DD)
  const eventosPorData = useMemo(() => {
    const mapa: Record<string, { prazos: any[]; assembleias: any[] }> = {};
    for (const p of prazos) {
      if (!p.dataLimite) continue;
      const chave = new Date(p.dataLimite).toISOString().slice(0, 10);
      if (!mapa[chave]) mapa[chave] = { prazos: [], assembleias: [] };
      mapa[chave].prazos.push(p);
    }
    for (const a of assembleias) {
      if (!a.data) continue;
      const chave = new Date(a.data).toISOString().slice(0, 10);
      if (!mapa[chave]) mapa[chave] = { prazos: [], assembleias: [] };
      mapa[chave].assembleias.push(a);
    }
    return mapa;
  }, [prazos, assembleias]);

  const eventosDia = diaSelecionado ? (eventosPorData[diaSelecionado] ?? { prazos: [], assembleias: [] }) : null;

  const hojeStr = hoje.toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      {/* Cabeçalho de navegação */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button aria-label="Período anterior" variant="outline" size="icon" className="h-8 w-8" onClick={irParaMesAnterior}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <h2 className="text-base font-semibold min-w-[160px] text-center">
            {mes.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }).replace(/^./, c => c.toUpperCase())}
          </h2>
          <Button aria-label="Próximo período" variant="outline" size="icon" className="h-8 w-8" onClick={irParaProximoMes}>
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
        <Button variant="ghost" size="sm" className="text-xs" onClick={irParaHoje}>
          Hoje
        </Button>
      </div>

      {/* Grid do calendário */}
      <div className="rounded-xl border bg-card overflow-hidden">
        {/* Cabeçalho dos dias da semana */}
        <div className="grid grid-cols-7 border-b">
          {DIAS_SEMANA.map(d => (
            <div key={d} className="py-2 text-center text-xs font-medium text-muted-foreground">{d}</div>
          ))}
        </div>

        {/* Células dos dias */}
        <div className="grid grid-cols-7">
          {diasDoMes.map((dia, idx) => {
            if (dia === null) {
              return <div key={`empty-${idx}`} className="min-h-[90px] border-b border-r last:border-r-0 bg-muted/20" />;
            }
            const chave = `${mes.getFullYear()}-${String(mes.getMonth() + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
            const eventos = eventosPorData[chave];
            const isHoje = chave === hojeStr;
            const isSelecionado = chave === diaSelecionado;
            const temEventos = eventos && (eventos.prazos.length > 0 || eventos.assembleias.length > 0);
            const maxVisiveis = 3;
            const totalEventos = eventos ? eventos.prazos.length + eventos.assembleias.length : 0;

            return (
              <div
                key={chave}
                onClick={() => setDiaSelecionado(isSelecionado ? null : chave)}
                className={`min-h-[90px] border-b border-r last:border-r-0 p-1.5 cursor-pointer transition-colors ${
                  isSelecionado
                    ? "bg-primary/10 ring-1 ring-inset ring-primary/40"
                    : temEventos
                    ? "hover:bg-muted/60"
                    : "hover:bg-muted/30"
                }`}
              >
                {/* Número do dia */}
                <div className="flex justify-end mb-1">
                  <span className={`text-xs font-medium w-6 h-6 flex items-center justify-center rounded-full ${
                    isHoje
                      ? "bg-primary text-primary-foreground font-bold"
                      : isSelecionado
                      ? "text-primary font-bold"
                      : "text-muted-foreground"
                  }`}>
                    {dia}
                  </span>
                </div>

                {/* Prazos */}
                {eventos?.prazos.slice(0, maxVisiveis).map((p: any, i: number) => {
                  const cor = COR_URGENCIA[p.urgencia ?? "futuro"] ?? "bg-slate-500 text-white";
                  return (
                    <div key={p.id} className={`text-[10px] leading-tight px-1.5 py-0.5 rounded mb-0.5 truncate ${cor}`}>
                      {p.titulo}
                    </div>
                  );
                })}

                {/* Assembleias */}
                {eventos?.assembleias.slice(0, Math.max(0, maxVisiveis - (eventos?.prazos.length ?? 0))).map((a: any) => (
                  <div key={a.id} className="text-[10px] leading-tight px-1.5 py-0.5 rounded mb-0.5 truncate bg-amber-400 text-gray-900">
                    🏢 {a.condominioNome ?? a.tipo}
                  </div>
                ))}

                {/* +N mais */}
                {totalEventos > maxVisiveis && (
                  <div className="text-[10px] text-muted-foreground px-1">
                    +{totalEventos - maxVisiveis} mais
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Legenda */}
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-red-500 inline-block" />Atrasado</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-orange-500 inline-block" />Vence hoje</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-amber-400 inline-block" />7 dias</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-yellow-400 inline-block" />15 dias</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-blue-400 inline-block" />30 dias</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-slate-400 inline-block" />Futuro</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-emerald-500 inline-block" />Concluído</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-amber-400 inline-block" />🏢 Assembleia</span>
      </div>

      {/* Painel lateral do dia selecionado */}
      {diaSelecionado && eventosDia && (eventosDia.prazos.length > 0 || eventosDia.assembleias.length > 0) && (
        <div className="rounded-xl border bg-card p-4 space-y-4">
          <h3 className="font-semibold text-sm">
            {new Date(diaSelecionado + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
          </h3>

          {eventosDia.prazos.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Prazos ({eventosDia.prazos.length})</p>
              {eventosDia.prazos.map((p: any) => {
                const urgCfg = p.urgencia ? URGENCIA_CONFIG[p.urgencia] : null;
                return (
                  <div key={p.id} className={`p-3 rounded-lg border text-sm ${urgCfg?.cardClass ?? "bg-muted/30"}`}>
                    <p className="font-medium">{p.titulo}</p>
                    <div className="flex gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                      {p.responsavelNome && <span className="flex items-center gap-1"><User className="w-3 h-3" />{p.responsavelNome}</span>}
                      {p.condominioNome && <span className="flex items-center gap-1"><Building2 className="w-3 h-3" />{p.condominioNome}</span>}
                      {urgCfg && <Badge className={`text-xs border ${urgCfg.badgeClass}`}>{urgCfg.label}</Badge>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {eventosDia.assembleias.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Assembleias ({eventosDia.assembleias.length})</p>
              {eventosDia.assembleias.map((a: any) => (
                <div key={a.id} className="p-3 rounded-lg border bg-amber-500/5 border-amber-500/20 text-sm">
                  <p className="font-medium">
                    {a.tipo === "ordinaria" ? "Assembleia Ordinária" : a.tipo === "extraordinaria" ? "Assembleia Extraordinária" : a.tipo === "prestacao_contas" ? "Prestação de Contas" : a.tipo === "eleicao" ? "Eleição" : a.tipo}
                  </p>
                  <div className="flex gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                    {a.condominioNome && <span className="flex items-center gap-1"><Building2 className="w-3 h-3" />{a.condominioNome}</span>}
                    {a.hora && <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{a.hora}</span>}
                    {a.advogadoNome && <span className="flex items-center gap-1"><User className="w-3 h-3" />{a.advogadoNome}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {diaSelecionado && eventosDia && eventosDia.prazos.length === 0 && eventosDia.assembleias.length === 0 && (
        <div className="rounded-xl border bg-card p-6 flex flex-col items-center text-muted-foreground">
          <CheckCircle2 className="w-8 h-8 mb-2 opacity-30" />
          <p className="text-sm">Nenhum evento em {new Date(diaSelecionado + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "long" })}</p>
        </div>
      )}
    </div>
  );
}

export default function PrazosJuridicos() {
  const { can } = usePermissions();
  const podeCriar = can("juridico_prazos", "criar");
  const podeExcluir = can("juridico_prazos", "excluir");
  const [modalAberto, setModalAberto] = useState(false);
  const [suspensoesAberto, setSuspensoesAberto] = useState(false);
  const [filtroUrgencia, setFiltroUrgencia] = useState<FiltroUrgencia>("todos");
  const [filtroStatus, setFiltroStatus] = useState<"pendente" | "concluido" | "todos">("pendente");
  const [viewMode, setViewMode] = useState<ViewMode>("lista");

  const { data: prazos, isLoading, refetch } = trpc.prazos.listar.useQuery({
    status: filtroStatus !== "todos" ? filtroStatus : undefined,
    urgencia: (filtroUrgencia !== "todos" && filtroUrgencia !== "concluido") ? filtroUrgencia as any : undefined,
  });

  const { data: resumo } = trpc.prazos.resumo.useQuery();
  const { data: assembleias = [] } = trpc.juridicoDemandas.listarAssembleias.useQuery({});

  const concluirPrazo = trpc.prazos.concluir.useMutation();
  const cancelarPrazo = trpc.prazos.cancelar.useMutation();
  const deletePrazo = trpc.prazos.delete.useMutation();

  const prazosOrdenados = useMemo(() => {
    if (!prazos) return [];
    return [...prazos].sort((a, b) => {
      const ordemA = a.urgencia ? (URGENCIA_CONFIG[a.urgencia]?.ordem ?? 99) : 99;
      const ordemB = b.urgencia ? (URGENCIA_CONFIG[b.urgencia]?.ordem ?? 99) : 99;
      if (ordemA !== ordemB) return ordemA - ordemB;
      return new Date(a.dataLimite).getTime() - new Date(b.dataLimite).getTime();
    });
  }, [prazos]);

  const handleConcluir = async (id: number) => {
    try {
      await concluirPrazo.mutateAsync({ id });
      toast.success("Prazo concluído!");
      refetch();
    } catch (err: any) {
      toast.error("Erro", { description: err.message });
    }
  };

  const handleCancelar = async (id: number) => {
    try {
      await cancelarPrazo.mutateAsync({ id });
      toast.success("Prazo cancelado");
      refetch();
    } catch (err: any) {
      toast.error("Erro", { description: err.message });
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deletePrazo.mutateAsync({ id });
      toast.success("Prazo excluído");
      refetch();
    } catch (err: any) {
      toast.error("Erro", { description: err.message });
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-amber-500/10 rounded-xl flex items-center justify-center">
            <Timer className="w-5 h-5 text-amber-500" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">Prazos Jurídicos</h1>
            <p className="text-sm text-muted-foreground">Controle de prazos processuais e administrativos</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Toggle lista/calendário */}
          <div className="flex gap-1 p-1 bg-muted rounded-lg">
            <button
              onClick={() => setViewMode("lista")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 ${
                viewMode === "lista" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="w-3.5 h-3.5" />Lista
            </button>
            <button
              onClick={() => setViewMode("calendario")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 ${
                viewMode === "calendario" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />Calendário
            </button>
          </div>
          <Button variant="outline" size="sm" onClick={() => setSuspensoesAberto(true)}>
            Feriados e suspensões
          </Button>
          <Button aria-label="Atualizar" variant="ghost" size="sm" onClick={() => refetch()}>
            <RefreshCw className="w-4 h-4" />
          </Button>
          {podeCriar && (
            <Button onClick={() => setModalAberto(true)}>
              <Plus className="w-4 h-4 mr-1.5" />
              Novo Prazo
            </Button>
          )}
        </div>
      </div>

      {/* KPIs de urgência */}
      {resumo && (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 mb-6">
          {[
            { key: "atrasados",     label: "Atrasados",     value: resumo.atrasados,     color: "text-red-600 dark:text-red-400" },
            { key: "vencemHoje",    label: "Vencem hoje",   value: resumo.vencemHoje,    color: "text-orange-600 dark:text-orange-400" },
            { key: "em7dias",       label: "Em 7 dias",     value: resumo.vencemEm7Dias, color: "text-amber-600 dark:text-amber-400" },
            { key: "em15dias",      label: "Em 15 dias",    value: resumo.vencemEm15Dias,color: "text-yellow-600 dark:text-yellow-400" },
            { key: "em30dias",      label: "Em 30 dias",    value: resumo.vencemEm30Dias,color: "text-blue-600 dark:text-blue-400" },
            { key: "total",         label: "Total pend.",   value: resumo.total,         color: "text-foreground" },
          ].map(({ key, label, value, color }) => (
            <Card key={key}>
              <CardContent className="p-3 text-center">
                <p className={`text-2xl font-bold ${color}`}>{value}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Alerta de urgentes */}
      {resumo && resumo.urgentes > 0 && (
        <div className="flex items-center gap-3 p-4 bg-red-500/10 border border-red-500/20 rounded-xl mb-5">
          <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" />
          <div>
            <p className="text-sm font-medium text-red-600 dark:text-red-400">
              {resumo.urgentes} prazo{resumo.urgentes > 1 ? "s" : ""} urgente{resumo.urgentes > 1 ? "s" : ""}
            </p>
            <p className="text-xs text-muted-foreground">
              {resumo.atrasados > 0 && `${resumo.atrasados} atrasado${resumo.atrasados > 1 ? "s" : ""}`}
              {resumo.atrasados > 0 && resumo.vencemHoje > 0 && " · "}
              {resumo.vencemHoje > 0 && `${resumo.vencemHoje} vencem hoje`}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setFiltroUrgencia("atrasado")}
            className="ml-auto text-red-600 dark:text-red-400 hover:bg-red-500/10"
          >
            Ver atrasados
          </Button>
        </div>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap gap-2 mb-5">
        {/* Filtro status */}
        <div className="flex gap-1 p-1 bg-muted rounded-lg">
          {[
            { v: "pendente",  l: "Pendentes" },
            { v: "concluido", l: "Concluídos" },
            { v: "todos",     l: "Todos" },
          ].map(({ v, l }) => (
            <button
              key={v}
              onClick={() => setFiltroStatus(v as any)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                filtroStatus === v
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {l}
            </button>
          ))}
        </div>

        {/* Filtro urgência */}
        <div className="flex gap-1 p-1 bg-muted rounded-lg flex-wrap">
          <button
            onClick={() => setFiltroUrgencia("todos")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
              filtroUrgencia === "todos"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Todos
          </button>
          {Object.entries(URGENCIA_CONFIG).map(([k, cfg]) => (
            <button
              key={k}
              onClick={() => setFiltroUrgencia(k as FiltroUrgencia)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all flex items-center gap-1 ${
                filtroUrgencia === k
                  ? `${cfg.badgeClass} border`
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {cfg.icon}
              {cfg.label}
            </button>
          ))}
        </div>
      </div>

      {/* Calendário ou Lista */}
      {viewMode === "calendario" ? (
        <CalendarioPrazos prazos={prazosOrdenados} assembleias={assembleias as any[]} />
      ) : isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : prazosOrdenados.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Timer className="w-12 h-12 text-muted-foreground mb-4" />
          <p className="text-muted-foreground text-lg font-medium">Nenhum prazo encontrado</p>
          <p className="text-muted-foreground text-sm mt-1">Crie um novo prazo ou ajuste os filtros</p>
          <Button onClick={() => setModalAberto(true)} className="mt-4">
            <Plus className="w-4 h-4 mr-1.5" />
            Novo Prazo
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {prazosOrdenados.map((prazo) => {
            const urgCfg = prazo.urgencia ? URGENCIA_CONFIG[prazo.urgencia] : null;
            const isConcluido = prazo.status === "concluido";
            const isCancelado = prazo.status === "cancelado";

            return (
              <Card
                key={prazo.id}
                className={`border transition-all group ${
                  isConcluido || isCancelado
                    ? "opacity-60"
                    : urgCfg?.cardClass ?? "hover:border-primary/30"
                }`}
              >
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <p className={`text-sm font-medium ${isConcluido || isCancelado ? "line-through text-muted-foreground" : "text-foreground"}`}>
                          {prazo.titulo}
                        </p>

                        {/* Badge de urgência */}
                        {urgCfg && !isConcluido && !isCancelado && (
                          <Badge className={`text-xs border ${urgCfg.badgeClass} flex items-center gap-1`}>
                            {urgCfg.icon}
                            {urgCfg.label}
                          </Badge>
                        )}

                        {/* Badge de tipo */}
                        <Badge variant="secondary" className="text-xs">
                          {TIPO_PRAZO_LABELS[prazo.tipo]}
                        </Badge>

                        {/* Status concluído/cancelado */}
                        {isConcluido && (
                          <Badge className="text-xs bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            Concluído
                          </Badge>
                        )}
                        {isCancelado && (
                          <Badge variant="secondary" className="text-xs flex items-center gap-1">
                            <XCircle className="w-3 h-3" />
                            Cancelado
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {new Date(prazo.dataLimite).toLocaleDateString("pt-BR", {
                            weekday: "short", day: "2-digit", month: "short", year: "numeric"
                          })}
                        </span>
                        {prazo.responsavelNome && (
                          <span className="flex items-center gap-1">
                            <User className="w-3.5 h-3.5" />
                            {prazo.responsavelNome}
                          </span>
                        )}
                        {prazo.condominioNome && (
                          <span className="flex items-center gap-1">
                            <Scale className="w-3.5 h-3.5" />
                            {prazo.condominioNome}
                          </span>
                        )}
                        {prazo.processoId && (
                          <Link href={`/admin/juridico/processos/${prazo.processoId}`}>
                            <span className="flex items-center gap-1 text-primary hover:text-primary/80 cursor-pointer">
                              <ExternalLink className="w-3.5 h-3.5" />
                              Ver processo
                            </span>
                          </Link>
                        )}
                      </div>

                      {prazo.observacoes && (
                        <p className="text-xs text-muted-foreground mt-1.5 truncate">{prazo.observacoes}</p>
                      )}
                    </div>

                    {/* Ações */}
                    {!isConcluido && !isCancelado && (
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleConcluir(prazo.id)}
                          className="text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 h-8 px-2 text-xs"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                          Concluir
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleCancelar(prazo.id)}
                          className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-foreground h-8 px-2 text-xs"
                        >
                          <XCircle className="w-3.5 h-3.5 mr-1" />
                          Cancelar
                        </Button>
                      </div>
                    )}

                    <Button aria-label="Excluir"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(prazo.id)}
                      className="opacity-0 group-hover:opacity-100 text-destructive hover:bg-destructive/10 h-8 w-8 p-0 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <SuspensoesPrazoDialog open={suspensoesAberto} onClose={() => setSuspensoesAberto(false)} />
      <ModalCriarPrazo
        open={modalAberto}
        onClose={() => setModalAberto(false)}
        onSuccess={() => refetch()}
      />
    </div>
  );
}
