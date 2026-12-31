import { useEffect, useRef, useState } from "react";
import { useConfirmar } from "@/components/ConfirmarProvider";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Plus, Pencil, Trash2, Wifi, WifiOff, QrCode,
  Building2, Scale, Globe, RefreshCw, Shield, Link, LogOut, CheckCircle2,
} from "lucide-react";

const setorLabel = (s: string) => s === "cobranca" ? "Cobrança" : s === "juridico" ? "Jurídico" : "Geral";
const setorColor = (s: string) => s === "cobranca" ? "bg-blue-500" : s === "juridico" ? "bg-purple-500" : "bg-gray-500";
const setorIcon = (s: string) => {
  if (s === "cobranca") return <Building2 className="h-4 w-4" />;
  if (s === "juridico") return <Scale className="h-4 w-4" />;
  return <Globe className="h-4 w-4" />;
};

type Instancia = {
  id: number; nome: string; setor: string;
  instanceId: string; ativo: number; migrada?: boolean; webhookUrl?: string | null;
  delayMinSegundos?: number; delayMaxSegundos?: number;
  limiteHora?: number; limiteDia?: number;
  horarioInicioEnvio?: string; horarioFimEnvio?: string;
  diasSemana?: string;
  horarioAtendimentoInicio?: string; horarioAtendimentoFim?: string;
  diasAtendimento?: string;
  mensagemForaHorario?: string | null;
};

type FormData = {
  id?: number; nome: string; setor: "cobranca" | "juridico" | "geral";
  ativo: number;
  // Horário de atendimento humano
  horarioAtendimentoInicio: string; horarioAtendimentoFim: string;
  diasAtendimento: string;
  mensagemForaHorario: string;
  // Cadência anti-ban (fila proativa)
  delayMinSegundos: number; delayMaxSegundos: number;
  limiteHora: number; limiteDia: number;
  horarioInicioEnvio: string; horarioFimEnvio: string;
  diasSemana: string;
};

const emptyForm: FormData = {
  nome: "", setor: "cobranca", ativo: 1,
  horarioAtendimentoInicio: "08:00", horarioAtendimentoFim: "18:00",
  diasAtendimento: "1,2,3,4,5",
  mensagemForaHorario: "",
  delayMinSegundos: 8, delayMaxSegundos: 25,
  limiteHora: 20, limiteDia: 150,
  horarioInicioEnvio: "08:00", horarioFimEnvio: "20:00",
  diasSemana: "1,2,3,4,5",
};

export default function WhatsAppConfig() {
  const confirmar = useConfirmar();
  const [modalAberto, setModalAberto] = useState(false);
  const [form, setForm] = useState<FormData>(emptyForm);
  const [qrInstanciaId, setQrInstanciaId] = useState<number | null>(null);

  const utils = trpc.useUtils();
  const { data: instancias = [], isLoading } = trpc.whatsapp.listarInstancias.useQuery();

  const salvarMutation = trpc.whatsapp.salvarInstancia.useMutation({
    onSuccess: () => {
      toast.success("Instância salva com sucesso!");
      utils.whatsapp.listarInstancias.invalidate();
      setModalAberto(false);
      setForm(emptyForm);
    },
    onError: (err) => toast.error("Erro: " + err.message),
  });

  const configurarWebhookMutation = trpc.whatsapp.configurarWebhook.useMutation({
    onSuccess: (data) => {
      toast.success("Webhook configurado com sucesso!");
      utils.whatsapp.listarInstancias.invalidate();
    },
    onError: (err) => toast.error("Erro ao configurar webhook: " + err.message),
  });

  const deletarMutation = trpc.whatsapp.deletarInstancia.useMutation({
    onSuccess: () => {
      toast.success("Instância removida.");
      utils.whatsapp.listarInstancias.invalidate();
    },
    onError: (err) => toast.error("Erro: " + err.message),
  });

  const handleEditar = (inst: Instancia) => {
    setForm({
      id: inst.id, nome: inst.nome, setor: inst.setor as any,
      ativo: inst.ativo,
      horarioAtendimentoInicio: inst.horarioAtendimentoInicio ?? "08:00",
      horarioAtendimentoFim: inst.horarioAtendimentoFim ?? "20:00",
      diasAtendimento: inst.diasAtendimento ?? "0,1,2,3,4,5,6",
      mensagemForaHorario: inst.mensagemForaHorario ?? "",
      delayMinSegundos: inst.delayMinSegundos ?? 8,
      delayMaxSegundos: inst.delayMaxSegundos ?? 25,
      limiteHora: inst.limiteHora ?? 20,
      limiteDia: inst.limiteDia ?? 150,
      horarioInicioEnvio: inst.horarioInicioEnvio ?? "08:00",
      horarioFimEnvio: inst.horarioFimEnvio ?? "20:00",
      diasSemana: inst.diasSemana ?? "1,2,3,4,5",
    });
    setModalAberto(true);
  };

  const handleSalvar = () => {
    if (!form.nome.trim()) {
      toast.error("Informe o nome da instância.");
      return;
    }
    salvarMutation.mutate(form);
  };

  const desconectarMutation = trpc.whatsapp.desconectarInstancia.useMutation({
    onSuccess: () => {
      toast.success("WhatsApp desconectado.");
      utils.whatsapp.statusInstancia.invalidate();
    },
    onError: (err) => toast.error("Erro: " + err.message),
  });

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Configuração WhatsApp</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Números de WhatsApp por setor, conectados pela Evolution API instalada na VPS.
          </p>
        </div>
        <Button onClick={() => { setForm(emptyForm); setModalAberto(true); }} className="gap-2">
          <Plus className="h-4 w-4" />
          Nova Instância
        </Button>
      </div>

      {/* Guia de configuração */}
      <Card className="border-blue-200 bg-blue-50/50 dark:bg-blue-950/20">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm text-blue-700 dark:text-blue-400">Como conectar um número</CardTitle>
        </CardHeader>
        <CardContent className="text-xs text-blue-700 dark:text-blue-300 space-y-1">
          <p>1. Crie a instância (ou edite uma existente) com nome, setor e horários.</p>
          <p>2. Clique em <strong>Conectar</strong>: o sistema cria a instância na Evolution e configura o recebimento de mensagens sozinho.</p>
          <p>3. No celular: WhatsApp → <strong>Aparelhos conectados</strong> → <strong>Conectar aparelho</strong> → leia o QR Code.</p>
          <p>Instâncias que eram da Z-API aparecem como <em>não conectadas</em>: basta clicar em Conectar e ler o QR Code. O histórico de conversas é mantido.</p>
        </CardContent>
      </Card>

      {/* Lista de instâncias */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map(i => <div key={i} className="h-24 bg-muted rounded-lg animate-pulse" />)}
        </div>
      ) : instancias.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mb-3">
              <QrCode className="h-6 w-6 text-green-500" />
            </div>
            <p className="font-medium">Nenhuma instância configurada</p>
            <p className="text-sm text-muted-foreground mt-1">Clique em "Nova Instância" para começar</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {(instancias as unknown as Instancia[]).map((inst) => (
            <Card key={inst.id}>
              <CardContent className="flex items-center gap-4 p-4">
                <div className={`w-12 h-12 rounded-full flex items-center justify-center text-white shrink-0 ${setorColor(inst.setor)}`}>
                  {setorIcon(inst.setor)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold">{inst.nome}</h3>
                    <Badge variant="outline" className="text-xs">{setorLabel(inst.setor)}</Badge>
                    {inst.ativo === 0 && <Badge variant="secondary" className="text-xs">Inativo</Badge>}
                    <StatusBadge instanciaId={inst.id} />
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {inst.migrada
                      ? <>Instância na Evolution: <code className="font-mono">{inst.instanceId}</code></>
                      : <>Ainda não conectada à Evolution — clique em <strong>Conectar</strong>.</>}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline" size="sm" className="gap-1.5"
                    onClick={() => configurarWebhookMutation.mutate({ instanciaId: inst.id })}
                    disabled={configurarWebhookMutation.isPending}
                    title="Reconfigura o recebimento de mensagens (webhook) na Evolution"
                  >
                    {configurarWebhookMutation.isPending ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Link className="h-3.5 w-3.5" />}
                    Webhook
                  </Button>
                  <Button size="sm" className="gap-1.5" onClick={() => setQrInstanciaId(inst.id)}>
                    <QrCode className="h-3.5 w-3.5" />
                    Conectar
                  </Button>
                  {inst.migrada && (
                    <Button
                      variant="ghost" size="icon" className="h-8 w-8" title="Desconectar o WhatsApp deste número"
                      onClick={async () => { if (await confirmar({ titulo: "Desconectar o WhatsApp desta instância?", descricao: "Será preciso ler o QR Code de novo.", acao: "Desconectar", destrutivo: true })) desconectarMutation.mutate({ instanciaId: inst.id }); }}
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <Button aria-label="Editar" variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEditar(inst)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button aria-label="Excluir"
                    variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive"
                    onClick={async () => { if (await confirmar({ titulo: "Remover esta instância?", acao: "Remover", destrutivo: true })) deletarMutation.mutate({ id: inst.id }); }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modal de criação/edição */}
      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{form.id ? "Editar Instância" : "Nova Instância"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2 max-h-[65vh] overflow-y-auto pr-1">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="campo-nome">Nome *</Label>
                <Input id="campo-nome" placeholder="ex: Cobrança" value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="campo-setor">Setor *</Label>
                <Select value={form.setor} onValueChange={v => setForm(f => ({ ...f, setor: v as any }))}>
                  <SelectTrigger id="campo-setor"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cobranca">Cobrança</SelectItem>
                    <SelectItem value="juridico">Jurídico</SelectItem>
                    <SelectItem value="geral">Geral</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="campo-status">Status</Label>
              <Select value={String(form.ativo)} onValueChange={v => setForm(f => ({ ...f, ativo: Number(v) }))}>
                <SelectTrigger id="campo-status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Ativo</SelectItem>
                  <SelectItem value="0">Inativo</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Horário de Atendimento */}
            <div className="border rounded-lg p-4 space-y-4 bg-green-50 dark:bg-green-950/20">
              <div className="flex items-center gap-2">
                <span className="text-lg">🕐</span>
                <span className="text-sm font-semibold text-green-800 dark:text-green-400">Horário de atendimento humano</span>
                <span className="text-xs text-muted-foreground">O bot responde a qualquer hora</span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="campo-horario-de-inicio" className="text-xs">Horário de início</Label>
                  <Input id="campo-horario-de-inicio" type="time" value={form.horarioAtendimentoInicio}
                    onChange={e => setForm(f => ({ ...f, horarioAtendimentoInicio: e.target.value }))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="campo-horario-de-fim" className="text-xs">Horário de fim</Label>
                  <Input id="campo-horario-de-fim" type="time" value={form.horarioAtendimentoFim}
                    onChange={e => setForm(f => ({ ...f, horarioAtendimentoFim: e.target.value }))} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Dias de atendimento</Label>
                <div className="flex gap-2 flex-wrap">
                  {[{v:"0",l:"Dom"},{v:"1",l:"Seg"},{v:"2",l:"Ter"},{v:"3",l:"Qua"},{v:"4",l:"Qui"},{v:"5",l:"Sex"},{v:"6",l:"Sáb"}].map(d => {
                    const dias = form.diasAtendimento.split(",").filter(Boolean);
                    const ativo = dias.includes(d.v);
                    return (
                      <button key={d.v} type="button"
                        onClick={() => {
                          const novos = ativo ? dias.filter(x => x !== d.v) : [...dias, d.v];
                          setForm(f => ({ ...f, diasAtendimento: novos.sort().join(",") }));
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                          ativo ? "bg-green-700 text-white border-green-500" : "bg-background border-border text-muted-foreground"
                        }`}>
                        {d.l}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground">Fora destes dias e horários, quem for para a fila recebe a mensagem abaixo e é atendido no próximo expediente.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="campo-mensagem-fora-do-horario-opcio" className="text-xs">Mensagem fora do horário (opcional)</Label>
                <Textarea id="campo-mensagem-fora-do-horario-opcio"
                  placeholder="Ex: Nosso atendimento é das 08h às 20h.&#10;Retornaremos em breve!"
                  value={form.mensagemForaHorario}
                  onChange={e => setForm(f => ({ ...f, mensagemForaHorario: e.target.value }))}
                  rows={3}
                  className="resize-none text-sm"
                />
                <p className="text-xs text-muted-foreground">Enviada (no máximo uma vez a cada 8 horas) quando a conversa entra na fila fora do horário. Deixe em branco para não enviar.</p>
              </div>
            </div>

            {/* Cadência Anti-Ban */}
            <div className="border rounded-lg p-4 space-y-4 bg-amber-50 dark:bg-amber-950/20">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-amber-600" />
                <span className="text-sm font-semibold text-amber-800 dark:text-amber-400">Cadência Anti-Ban</span>
                <span className="text-xs text-muted-foreground">Configurações para evitar bloqueio do número</span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="campo-delay-minimo-segundos" className="text-xs">Delay mínimo (segundos)</Label>
                  <Input id="campo-delay-minimo-segundos" type="number" min={3} max={60} value={form.delayMinSegundos}
                    onChange={e => setForm(f => ({ ...f, delayMinSegundos: Number(e.target.value) }))} />
                  <p className="text-xs text-muted-foreground">Aguarda no mínimo N segundos entre mensagens</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="campo-delay-maximo-segundos" className="text-xs">Delay máximo (segundos)</Label>
                  <Input id="campo-delay-maximo-segundos" type="number" min={5} max={120} value={form.delayMaxSegundos}
                    onChange={e => setForm(f => ({ ...f, delayMaxSegundos: Number(e.target.value) }))} />
                  <p className="text-xs text-muted-foreground">Aguarda no máximo N segundos (aleatório)</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="campo-limite-por-hora" className="text-xs">Limite por hora</Label>
                  <Input id="campo-limite-por-hora" type="number" min={1} max={100} value={form.limiteHora}
                    onChange={e => setForm(f => ({ ...f, limiteHora: Number(e.target.value) }))} />
                  <p className="text-xs text-muted-foreground">Máx. mensagens enviadas por hora</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="campo-limite-por-dia" className="text-xs">Limite por dia</Label>
                  <Input id="campo-limite-por-dia" type="number" min={1} max={1000} value={form.limiteDia}
                    onChange={e => setForm(f => ({ ...f, limiteDia: Number(e.target.value) }))} />
                  <p className="text-xs text-muted-foreground">Máx. mensagens enviadas por dia</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="campo-horario-de-inicio-2" className="text-xs">Horário de início</Label>
                  <Input id="campo-horario-de-inicio-2" type="time" value={form.horarioInicioEnvio}
                    onChange={e => setForm(f => ({ ...f, horarioInicioEnvio: e.target.value }))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="campo-horario-de-fim-2" className="text-xs">Horário de fim</Label>
                  <Input id="campo-horario-de-fim-2" type="time" value={form.horarioFimEnvio}
                    onChange={e => setForm(f => ({ ...f, horarioFimEnvio: e.target.value }))} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Dias da semana permitidos</Label>
                <div className="flex gap-2 flex-wrap">
                  {[{v:"0",l:"Dom"},{v:"1",l:"Seg"},{v:"2",l:"Ter"},{v:"3",l:"Qua"},{v:"4",l:"Qui"},{v:"5",l:"Sex"},{v:"6",l:"Sáb"}].map(d => {
                    const dias = form.diasSemana.split(",").filter(Boolean);
                    const ativo = dias.includes(d.v);
                    return (
                      <button key={d.v} type="button"
                        onClick={() => {
                          const novos = ativo ? dias.filter(x => x !== d.v) : [...dias, d.v];
                          setForm(f => ({ ...f, diasSemana: novos.sort().join(",") }));
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                          ativo ? "bg-green-700 text-white border-green-500" : "bg-background border-border text-muted-foreground"
                        }`}>
                        {d.l}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground">Envios só ocorrem nos dias marcados</p>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalAberto(false)}>Cancelar</Button>
            <Button onClick={handleSalvar} disabled={salvarMutation.isPending}>
              {salvarMutation.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal QR Code */}
      {qrInstanciaId && <ConectarModal instanciaId={qrInstanciaId} onClose={() => { setQrInstanciaId(null); utils.whatsapp.listarInstancias.invalidate(); }} />}
    </div>
  );
}

function StatusBadge({ instanciaId }: { instanciaId: number }) {
  const { data, isLoading } = trpc.whatsapp.statusInstancia.useQuery({ instanciaId }, { refetchInterval: 20000 });
  if (isLoading) return <Badge variant="outline" className="text-xs gap-1"><RefreshCw className="h-3 w-3 animate-spin" />Verificando</Badge>;
  if (data?.connected) return <Badge className="text-xs gap-1 bg-green-500"><Wifi className="h-3 w-3" />Conectado</Badge>;
  if (data?.estado === "connecting") return <Badge variant="outline" className="text-xs gap-1 border-amber-400 text-amber-700"><RefreshCw className="h-3 w-3" />Aguardando QR Code</Badge>;
  return (
    <Badge variant="destructive" className="text-xs gap-1" title={(data as any)?.erro ?? undefined}>
      <WifiOff className="h-3 w-3" />Desconectado
    </Badge>
  );
}

/** Cria/atualiza a instância na Evolution, mostra o QR Code e acompanha a conexão. */
function ConectarModal({ instanciaId, onClose }: { instanciaId: number; onClose: () => void }) {
  const utils = trpc.useUtils();
  const conectar = trpc.whatsapp.conectarInstancia.useMutation();
  const { data: status } = trpc.whatsapp.statusInstancia.useQuery({ instanciaId }, { refetchInterval: 3000 });
  const pediu = useRef(false);
  const conectado = Boolean(status?.connected || conectar.data?.conectado);

  useEffect(() => {
    if (pediu.current) return;
    pediu.current = true;
    conectar.mutate({ instanciaId });
  }, [instanciaId]);

  const temQr = Boolean(conectar.data?.qrcode);
  const [semQrDesde] = useState(() => Date.now());
  const [agora, setAgora] = useState(() => Date.now());
  // A Evolution gera o QR alguns segundos depois do primeiro pedido: enquanto não vem,
  // pergunta de novo a cada 4 s. Depois, o QR do WhatsApp expira em ~40 s: renova a cada 35 s.
  useEffect(() => {
    if (conectado) return;
    const t = setInterval(() => {
      setAgora(Date.now());
      if (!conectar.isPending) conectar.mutate({ instanciaId });
    }, temQr ? 35000 : 4000);
    return () => clearInterval(t);
  }, [conectado, instanciaId, conectar.isPending, temQr]);
  const demorando = !conectado && !temQr && !conectar.error && agora - semQrDesde > 60000;

  useEffect(() => {
    if (conectado) utils.whatsapp.statusInstancia.invalidate();
  }, [conectado]);

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Conectar WhatsApp</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col items-center gap-4 py-4">
          {conectado ? (
            <div className="flex flex-col items-center gap-2 text-center">
              <CheckCircle2 className="h-14 w-14 text-green-500" />
              <p className="font-medium">WhatsApp conectado!</p>
              <p className="text-xs text-muted-foreground">As mensagens recebidas já chegam na Central de Atendimento.</p>
            </div>
          ) : conectar.isPending && !conectar.data ? (
            <div className="w-56 h-56 bg-muted rounded-lg animate-pulse" />
          ) : conectar.error ? (
            <p className="text-sm text-destructive text-center">{conectar.error.message}</p>
          ) : conectar.data?.qrcode ? (
            <img src={conectar.data.qrcode} alt="QR Code para conectar o WhatsApp" className="w-56 h-56 rounded-lg border bg-white p-1" />
          ) : demorando ? (
            <p className="text-sm text-amber-700 dark:text-amber-400 text-center">
              A Evolution ainda não gerou o QR Code. Confira se o serviço está rodando na VPS e se a VPS acessa a internet; depois clique em Gerar novo QR Code.
            </p>
          ) : (
            <div className="w-56 h-56 rounded-lg border bg-muted/40 flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
              <RefreshCw className="h-5 w-5 animate-spin" />
              Gerando QR Code…
            </div>
          )}
          {!conectado && (
            <>
              {conectar.data?.pairingCode && (
                <p className="text-xs text-center">Código de pareamento: <code className="font-mono font-semibold">{conectar.data.pairingCode}</code></p>
              )}
              <p className="text-xs text-muted-foreground text-center">
                No celular: WhatsApp → Aparelhos conectados → Conectar aparelho → leia o QR Code.
              </p>
              <Button variant="outline" size="sm" onClick={() => conectar.mutate({ instanciaId })} disabled={conectar.isPending} className="gap-2">
                <RefreshCw className={`h-3.5 w-3.5 ${conectar.isPending ? "animate-spin" : ""}`} />
                Gerar novo QR Code
              </Button>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant={conectado ? "default" : "outline"} onClick={onClose}>{conectado ? "Concluir" : "Fechar"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
