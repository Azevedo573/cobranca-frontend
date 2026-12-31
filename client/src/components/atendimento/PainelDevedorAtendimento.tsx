import { useState } from "react";
import { useConfirmar } from "@/components/ConfirmarProvider";
import { Link } from "wouter";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Bot, ClipboardList, FileText, Link2, Link2Off, ListChecks, Receipt, Search, User } from "lucide-react";

const moeda = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const data = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—");

/** Coluna "Cobrança" ao lado da conversa: quem é o devedor, débitos, 2ª via e tarefas. */
export function PainelDevedorAtendimento({ conversaId }: { conversaId: number }) {
  const confirmar = useConfirmar();
  const utils = trpc.useUtils();
  const { data: painel, isLoading } = trpc.atendimentoCobranca.painel.useQuery({ conversaId }, { refetchInterval: 15000 });
  const [busca, setBusca] = useState("");
  const [selecionadas, setSelecionadas] = useState<number[]>([]);
  const [tarefa, setTarefa] = useState<{ titulo: string; descricao: string } | null>(null);

  const { data: resultados = [], isFetching: buscando } = trpc.atendimentoCobranca.buscarDevedores.useQuery(
    { q: busca.trim() },
    { enabled: busca.trim().length >= 2 },
  );
  const invalidar = () => {
    utils.atendimentoCobranca.painel.invalidate({ conversaId });
    utils.atendimento.atendimentoPorConversa.invalidate({ conversaId });
    utils.whatsapp.listarMensagens.invalidate();
  };
  const vincular = trpc.atendimentoCobranca.vincularDevedor.useMutation({
    onSuccess: () => {
      setBusca("");
      invalidar();
    },
    onError: (e) => toast.error(e.message),
  });
  const enviar = trpc.atendimentoCobranca.enviar.useMutation({
    onSuccess: (r, v) => {
      if (v.oque === "debitos") toast.success("Lista de débitos enviada.");
      else toast.success(`${r.enviadas} boleto(s) enviado(s)${r.semBoleto ? ` · ${r.semBoleto} sem boleto emitido` : ""}.`);
      setSelecionadas([]);
      invalidar();
    },
    onError: (e) => toast.error(e.message),
  });
  const criarTarefa = trpc.atendimentoCobranca.criarTarefa.useMutation({
    onSuccess: (r) => {
      toast.success(`Tarefa #${r.id} criada.`);
      setTarefa(null);
      invalidar();
    },
    onError: (e) => toast.error(e.message),
  });

  if (isLoading || !painel) return <p className="text-xs text-muted-foreground p-3">Carregando…</p>;

  const principal = painel.devedores.find((d) => d.ligadoAConversa) ?? painel.devedores[0];
  const comBoleto = painel.debitos.filter((d) => d.temBoleto);

  if (painel.devedores.length === 0) {
    return (
      <div className="space-y-2 p-1">
        <p className="text-xs text-muted-foreground">Conversa sem devedor ligado. Procure pelo nome, CPF, telefone ou unidade:</p>
        <div className="relative">
          <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar devedor…" className="h-8 pl-7 text-xs" aria-label="Buscar devedor" />
        </div>
        {buscando && <p className="text-[11px] text-muted-foreground">Buscando…</p>}
        <div className="space-y-1">
          {(resultados as any[]).map((r) => (
            <button
              key={r.id}
              className="w-full text-left rounded-md border px-2 py-1.5 hover:bg-muted text-xs"
              onClick={() => vincular.mutate({ conversaId, devedorId: r.id })}
            >
              <span className="font-medium block">{r.nome || "(sem nome)"}</span>
              <span className="text-muted-foreground">{[r.unidade, r.condominio].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
          {busca.trim().length >= 2 && !buscando && (resultados as any[]).length === 0 && <p className="text-[11px] text-muted-foreground">Nenhum devedor encontrado.</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 p-1">
      {/* Devedor */}
      {painel.devedores.map((d) => (
        <div key={d.id} className="rounded-lg border p-2 bg-background">
          <div className="flex items-start gap-2">
            <User className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{d.nome || "(sem nome)"}</p>
              <p className="text-[11px] text-muted-foreground">{[d.unidade, d.condominio].filter(Boolean).join(" · ")}</p>
              {d.cpf && <p className="text-[11px] text-muted-foreground">CPF {d.cpf}</p>}
              <div className="flex items-center gap-2 mt-1">
                <Link href={`/devedores/${d.id}/detalhes`}>
                  <span className="text-[11px] text-primary hover:underline">Ver cadastro →</span>
                </Link>
                {!d.ligadoAConversa ? (
                  <button className="text-[11px] text-primary hover:underline inline-flex items-center gap-0.5" onClick={() => vincular.mutate({ conversaId, devedorId: d.id })}>
                    <Link2 className="h-3 w-3" />Ligar
                  </button>
                ) : (
                  <button className="text-[11px] text-muted-foreground hover:underline inline-flex items-center gap-0.5" onClick={async () => { if (await confirmar({ titulo: "Desligar este devedor da conversa?", descricao: "A conversa continua; só deixa de estar ligada à ficha do devedor.", acao: "Desligar" })) vincular.mutate({ conversaId, devedorId: null }); }}>
                    <Link2Off className="h-3 w-3" />Desligar
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ))}

      {/* O que o bot coletou */}
      {painel.bot?.proposta && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 dark:bg-amber-950/30">
          <p className="text-[11px] font-medium flex items-center gap-1 text-amber-900 dark:text-amber-200"><Bot className="h-3 w-3" />Proposta enviada ao bot</p>
          <p className="text-xs mt-0.5 whitespace-pre-wrap">{painel.bot.proposta}</p>
          {painel.bot.tarefa && <p className="text-[11px] text-muted-foreground mt-0.5">Tarefa #{painel.bot.tarefa}</p>}
        </div>
      )}

      {/* Débitos */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <p className="text-xs font-semibold flex items-center gap-1"><Receipt className="h-3.5 w-3.5" />Débitos em aberto</p>
          <span className="text-xs font-semibold">{moeda(painel.totalCentavos)}</span>
        </div>
        {painel.debitos.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">Nenhum débito em aberto.</p>
        ) : (
          <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
            {painel.debitos.map((d) => (
              <label key={d.cobrancaId} className="flex items-start gap-2 rounded-md border px-2 py-1.5 text-[11px] cursor-pointer hover:bg-muted/50">
                <Checkbox
                  className="mt-0.5"
                  checked={selecionadas.includes(d.cobrancaId)}
                  onCheckedChange={(v) => setSelecionadas((s) => (v ? [...s, d.cobrancaId] : s.filter((x) => x !== d.cobrancaId)))}
                  aria-label={`Selecionar ${d.descricao}`}
                />
                <span className="flex-1 min-w-0">
                  <span className="block font-medium truncate">{d.descricao}{d.unidade ? ` · ${d.unidade}` : ""}</span>
                  <span className="text-muted-foreground">venc. {data(d.vencimento)} · {moeda(d.valorCentavos)}</span>
                </span>
                {d.temBoleto ? (
                  d.boletoUrl ? (
                    <a href={d.boletoUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
                      <Badge variant="outline" className="text-[10px] h-5 border-green-300 text-green-700">boleto</Badge>
                    </a>
                  ) : (
                    <Badge variant="outline" className="text-[10px] h-5 border-green-300 text-green-700">boleto</Badge>
                  )
                ) : (
                  <Badge variant="outline" className="text-[10px] h-5 text-muted-foreground" title={d.situacaoBoleto}>sem boleto</Badge>
                )}
              </label>
            ))}
          </div>
        )}
        {painel.debitos.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5 mt-2">
            <Button
              size="sm" className="h-8 text-xs gap-1"
              disabled={enviar.isPending || comBoleto.length === 0}
              title={comBoleto.length === 0 ? "Nenhum débito com boleto emitido" : undefined}
              onClick={() => enviar.mutate({ conversaId, oque: "segunda_via", cobrancaIds: selecionadas.length ? selecionadas : undefined })}
            >
              <FileText className="h-3.5 w-3.5" />
              {selecionadas.length ? `2ª via (${selecionadas.length})` : "Enviar 2ª via"}
            </Button>
            <Button
              size="sm" variant="outline" className="h-8 text-xs gap-1"
              disabled={enviar.isPending}
              onClick={() => enviar.mutate({ conversaId, oque: "debitos", cobrancaIds: selecionadas.length ? selecionadas : undefined })}
            >
              <ListChecks className="h-3.5 w-3.5" />Enviar lista
            </Button>
          </div>
        )}
      </div>

      {/* Tarefas */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <p className="text-xs font-semibold flex items-center gap-1"><ClipboardList className="h-3.5 w-3.5" />Tarefas abertas</p>
          {principal && !tarefa && (
            <button className="text-[11px] text-primary hover:underline" onClick={() => setTarefa({ titulo: "", descricao: "" })}>+ Nova</button>
          )}
        </div>
        {tarefa && principal && (
          <div className="space-y-1.5 rounded-md border p-2 mb-2">
            <Input className="h-7 text-xs" placeholder="Título (ex.: Emitir 2ª via de outubro)" value={tarefa.titulo} onChange={(e) => setTarefa({ ...tarefa, titulo: e.target.value })} autoFocus />
            <Textarea rows={2} className="text-xs" placeholder="Detalhes (opcional)" value={tarefa.descricao} onChange={(e) => setTarefa({ ...tarefa, descricao: e.target.value })} />
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" className="h-7 text-xs flex-1" onClick={() => setTarefa(null)}>Cancelar</Button>
              <Button
                size="sm" className="h-7 text-xs flex-1"
                disabled={tarefa.titulo.trim().length < 3 || criarTarefa.isPending}
                onClick={() => criarTarefa.mutate({ conversaId, devedorId: principal.id, titulo: tarefa.titulo.trim(), descricao: tarefa.descricao.trim() || undefined })}
              >
                Criar
              </Button>
            </div>
          </div>
        )}
        {painel.tarefas.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">Nenhuma tarefa aberta.</p>
        ) : (
          <ul className="space-y-1">
            {painel.tarefas.map((t) => (
              <li key={t.id} className="text-[11px] rounded-md border px-2 py-1">
                <span className="font-medium">#{t.id}</span> {t.titulo}
                <span className="block text-muted-foreground">prazo {data(t.prazo)} · {t.status === "pendente" ? "pendente" : "em andamento"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
