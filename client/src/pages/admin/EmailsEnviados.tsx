import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Mail, Search, RefreshCw, FileDown, Download, CheckCircle2, XCircle, Clock, ShieldCheck, ShieldAlert, RotateCcw, Loader2, X,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const POR_PAGINA = 50;
const STATUS: Record<string, { label: string; cls: string; icon: React.ReactNode }> = {
  enviado: { label: "Enviado", cls: "bg-emerald-50 text-emerald-700 border-emerald-200", icon: <CheckCircle2 className="h-3 w-3" /> },
  erro: { label: "Erro", cls: "bg-rose-50 text-rose-700 border-rose-200", icon: <XCircle className="h-3 w-3" /> },
  pendente: { label: "Pendente", cls: "bg-amber-50 text-amber-700 border-amber-200", icon: <Clock className="h-3 w-3" /> },
};
const ORIGEM: Record<string, string> = { regua: "Régua", manual: "Manual", teste: "Teste", reenvio: "Reenvio" };
const hoje = () => new Date().toISOString().slice(0, 10);
const diasAtras = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const dataHora = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString("pt-BR") : "—");

function baixarBase64(base64: string, nome: string, tipo: string) {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function useComprovante() {
  return trpc.email.comprovante.useMutation({
    onSuccess: r => baixarBase64(r.base64, r.nomeArquivo, "application/pdf"),
    onError: e => toast.error(e.message),
  });
}

export default function EmailsEnviados() {
  const [de, setDe] = useState(diasAtras(30));
  const [ate, setAte] = useState(hoje());
  const [status, setStatus] = useState("todos");
  const [origem, setOrigem] = useState("todas");
  const [condominioId, setCondominioId] = useState("todos");
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [offset, setOffset] = useState(0);
  const [detalheId, setDetalheId] = useState<number | null>(null);

  const filtros = {
    de: de || undefined, ate: ate || undefined,
    origem: origem === "todas" ? undefined : (origem as "regua" | "manual" | "teste" | "reenvio"),
    condominioId: condominioId === "todos" ? undefined : Number(condominioId),
    busca: buscaAplicada || undefined,
  };
  const { data: condominios } = trpc.condominios.list.useQuery(undefined);
  const resumo = trpc.email.gestaoResumo.useQuery(filtros);
  const lista = trpc.email.gestaoListar.useQuery({
    ...filtros, status: status === "todos" ? undefined : (status as "enviado" | "erro" | "pendente"), limit: POR_PAGINA, offset,
  });
  const utils = trpc.useUtils();
  const comprovante = useComprovante();
  const exportar = async () => {
    try {
      const todos = await utils.email.gestaoListar.fetch({
        ...filtros, status: status === "todos" ? undefined : (status as "enviado" | "erro" | "pendente"), limit: 500, offset: 0,
      });
      const cab = ["Registro", "Data/hora", "Status", "Origem", "Régua", "Etapa", "Devedor", "Unidade", "Condomínio", "Destinatário", "Assunto", "Message-ID", "Erro"];
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const linhas = todos.rows.map(r => [r.id, dataHora(r.enviadoEm ?? r.createdAt), STATUS[r.status]?.label ?? r.status, ORIGEM[r.origem ?? "manual"] ?? r.origem,
        r.reguaNome, r.etapaTitulo, r.devedorNome, r.devedorUnidade, r.condominioNome, r.destinatario, r.assunto, r.internetMessageId, r.erro].map(esc).join(";"));
      const csv = "﻿" + [cab.map(esc).join(";"), ...linhas].join("\r\n");
      baixarBase64(btoa(unescape(encodeURIComponent(csv))), `emails-enviados-${de || "inicio"}-a-${ate || "hoje"}.csv`, "text/csv;charset=utf-8");
      if (todos.total > 500) toast.info(`Exportados os 500 mais recentes de ${todos.total}. Reduza o período para exportar o restante.`);
    } catch (e: any) { toast.error(e?.message ?? "Falha ao exportar"); }
  };
  const total = lista.data?.total ?? 0;
  const mudar = (fn: () => void) => { fn(); setOffset(0); };

  return (
    <div className="p-4 md:p-6 space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><Mail className="h-6 w-6 text-primary" />E-mails enviados</h1>
          <p className="text-sm text-muted-foreground mt-1">Acompanhe os envios da régua e manuais, veja o conteúdo exato e baixe o comprovante de cada e-mail.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportar}><Download className="mr-1.5 h-4 w-4" />Exportar planilha</Button>
          <Button variant="outline" size="icon" aria-label="Atualizar" onClick={() => { lista.refetch(); resumo.refetch(); }}>
            <RefreshCw className={`h-4 w-4 ${lista.isFetching ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {([["Total no período", resumo.data?.total, "todos", "text-foreground"], ["Enviados", resumo.data?.enviado, "enviado", "text-emerald-600"],
          ["Com erro", resumo.data?.erro, "erro", "text-rose-600"], ["Pendentes", resumo.data?.pendente, "pendente", "text-amber-600"]] as const).map(([l, v, s, cor]) => (
          <button key={l} onClick={() => mudar(() => setStatus(s))}
            className={`rounded-xl border bg-card p-4 text-left transition hover:border-primary/40 ${status === s ? "ring-2 ring-primary/30" : ""}`}>
            <p className="text-xs text-muted-foreground">{l}</p>
            <p className={`mt-1 text-2xl font-semibold ${cor}`}>{v ?? "—"}</p>
          </button>
        ))}
      </div>

      <Card>
        <CardContent className="pt-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-medium text-muted-foreground space-y-1">De<Input type="date" value={de} onChange={e => mudar(() => setDe(e.target.value))} className="h-9 w-40" /></label>
            <label className="text-xs font-medium text-muted-foreground space-y-1">Até<Input type="date" value={ate} onChange={e => mudar(() => setAte(e.target.value))} className="h-9 w-40" /></label>
            <Select value={status} onValueChange={v => mudar(() => setStatus(v))}>
              <SelectTrigger className="h-9 w-36"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todos">Todos os status</SelectItem><SelectItem value="enviado">Enviados</SelectItem><SelectItem value="erro">Com erro</SelectItem><SelectItem value="pendente">Pendentes</SelectItem></SelectContent>
            </Select>
            <Select value={origem} onValueChange={v => mudar(() => setOrigem(v))}>
              <SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todas">Todas as origens</SelectItem><SelectItem value="regua">Régua</SelectItem><SelectItem value="manual">Manual</SelectItem><SelectItem value="reenvio">Reenvio</SelectItem><SelectItem value="teste">Teste</SelectItem></SelectContent>
            </Select>
            <Select value={condominioId} onValueChange={v => mudar(() => setCondominioId(v))}>
              <SelectTrigger className="h-9 w-56"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="todos">Todos os condomínios</SelectItem>{condominios?.map(c => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
            <form className="relative flex-1 min-w-[220px]" onSubmit={e => { e.preventDefault(); mudar(() => setBuscaAplicada(busca.trim())); }}>
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Devedor, e-mail ou assunto (Enter)" className="h-9 pl-9" />
            </form>
            {(status !== "todos" || origem !== "todas" || condominioId !== "todos" || buscaAplicada) && (
              <Button variant="ghost" size="sm" onClick={() => mudar(() => { setStatus("todos"); setOrigem("todas"); setCondominioId("todos"); setBusca(""); setBuscaAplicada(""); })}>
                <X className="mr-1 h-4 w-4" />Limpar
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {lista.isError ? <p role="alert" className="p-6 text-sm text-destructive">{lista.error.message}</p>
            : lista.isLoading ? <p role="status" className="p-10 text-center text-sm text-muted-foreground">Carregando…</p>
              : !lista.data?.rows.length ? <p className="p-10 text-center text-sm text-muted-foreground">Nenhum e-mail neste filtro.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-xs text-muted-foreground"><tr>
                      <th className="px-4 py-2 text-left">Data/hora</th><th className="px-3 py-2 text-left">Status</th><th className="px-3 py-2 text-left">Devedor</th>
                      <th className="px-3 py-2 text-left">Destinatário</th><th className="px-3 py-2 text-left">Assunto</th><th className="px-3 py-2 text-left">Origem</th>
                      <th className="px-3 py-2 text-right">Comprovante</th>
                    </tr></thead>
                    <tbody>
                      {lista.data.rows.map(r => (
                        <tr key={r.id} className="border-t hover:bg-muted/30 cursor-pointer" onClick={() => setDetalheId(r.id)}>
                          <td className="px-4 py-2 whitespace-nowrap">{dataHora(r.enviadoEm ?? r.createdAt)}</td>
                          <td className="px-3 py-2"><Badge variant="outline" className={`gap-1 ${STATUS[r.status]?.cls}`}>{STATUS[r.status]?.icon}{STATUS[r.status]?.label ?? r.status}</Badge></td>
                          <td className="px-3 py-2"><p className="font-medium">{r.devedorNome ?? (r.origem === "teste" ? "— (teste)" : "—")}</p><p className="text-xs text-muted-foreground">{r.condominioNome ?? ""}{r.devedorUnidade ? ` · Un. ${r.devedorUnidade}` : ""}</p></td>
                          <td className="px-3 py-2 text-xs">{r.destinatario}</td>
                          <td className="px-3 py-2 max-w-[280px]"><p className="truncate" title={r.assunto}>{r.assunto}</p>{r.status === "erro" && <p className="truncate text-xs text-rose-600" title={r.erro ?? ""}>{r.erro}</p>}</td>
                          <td className="px-3 py-2 text-xs"><p>{ORIGEM[r.origem ?? "manual"] ?? r.origem}</p>{r.reguaNome && <p className="text-muted-foreground truncate max-w-[160px]">{r.reguaNome}{r.etapaTitulo ? ` · ${r.etapaTitulo}` : ""}</p>}</td>
                          <td className="px-3 py-2 text-right">
                            <Button size="sm" variant="ghost" title="Baixar comprovante (PDF)" disabled={comprovante.isPending}
                              onClick={e => { e.stopPropagation(); comprovante.mutate({ id: r.id }); }}>
                              <FileDown className="h-4 w-4" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
        </CardContent>
      </Card>
      {total > POR_PAGINA && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{offset + 1}–{Math.min(offset + POR_PAGINA, total)} de {total}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={!offset} onClick={() => setOffset(o => Math.max(0, o - POR_PAGINA))}>Anterior</Button>
            <Button size="sm" variant="outline" disabled={offset + POR_PAGINA >= total} onClick={() => setOffset(o => o + POR_PAGINA)}>Próxima</Button>
          </div>
        </div>
      )}
      {detalheId != null && <DetalheEmail id={detalheId} onClose={() => setDetalheId(null)} />}
    </div>
  );
}

function DetalheEmail({ id, onClose }: { id: number; onClose: () => void }) {
  const utils = trpc.useUtils();
  const d = trpc.email.gestaoDetalhe.useQuery({ id });
  const comprovante = useComprovante();
  const reenviar = trpc.email.reenviar.useMutation({
    onSuccess: () => { toast.success("E-mail reenviado."); utils.email.invalidate(); onClose(); },
    onError: e => toast.error(e.message),
  });
  const r = d.data;
  const linha = (rotulo: string, valor: React.ReactNode) => (
    <div className="grid grid-cols-[150px_1fr] gap-2 py-1.5 border-b last:border-0 text-sm">
      <span className="text-muted-foreground text-xs uppercase tracking-wide pt-0.5">{rotulo}</span><span className="break-all">{valor || "—"}</span>
    </div>
  );
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>E-mail nº {id}</DialogTitle>
          <DialogDescription>Registro do envio e conteúdo exatamente como saiu.</DialogDescription>
        </DialogHeader>
        {d.isLoading ? <div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
          : d.isError ? <p role="alert" className="text-sm text-destructive">{d.error.message}</p> : r && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className={`gap-1 ${STATUS[r.status]?.cls}`}>{STATUS[r.status]?.icon}{STATUS[r.status]?.label}</Badge>
                {r.integridade === "integro" && <Badge variant="outline" className="gap-1 border-emerald-200 text-emerald-700"><ShieldCheck className="h-3 w-3" />Conteúdo íntegro</Badge>}
                {r.integridade === "divergente" && <Badge variant="outline" className="gap-1 border-rose-300 text-rose-700"><ShieldAlert className="h-3 w-3" />Conteúdo alterado após o envio</Badge>}
                {r.integridade === "sem_hash" && <Badge variant="outline" className="text-muted-foreground">Envio anterior ao comprovante</Badge>}
                <div className="ml-auto flex gap-2">
                  {r.status === "erro" && r.origem !== "regua" && (
                    <Button size="sm" variant="outline" disabled={reenviar.isPending} onClick={() => reenviar.mutate({ id })}>
                      <RotateCcw className="mr-1.5 h-4 w-4" />Reenviar
                    </Button>
                  )}
                  <Button size="sm" disabled={comprovante.isPending} onClick={() => comprovante.mutate({ id })}>
                    {comprovante.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <FileDown className="mr-1.5 h-4 w-4" />}Comprovante PDF
                  </Button>
                </div>
              </div>
              <div className="rounded-lg border px-3">
                {linha("Data/hora", dataHora(r.enviadoEm ?? r.createdAt))}
                {linha("Remetente", r.remetente)}
                {linha("Destinatários", r.destinatarios.join(", "))}
                {linha("Assunto", r.assunto)}
                {linha("Devedor", [r.devedorNome, r.devedorUnidade ? `Unidade ${r.devedorUnidade}` : null, r.condominioNome].filter(Boolean).join(" · "))}
                {linha("Origem", [ORIGEM[r.origem ?? "manual"] ?? r.origem, r.reguaNome, r.etapaTitulo, r.enviadoPorNome ? `por ${r.enviadoPorNome}` : null].filter(Boolean).join(" · "))}
                {r.status === "erro" && linha("Erro", <span className="text-rose-700">{r.erro}</span>)}
                {linha("Message-ID", r.internetMessageId ?? <span className="text-muted-foreground">não disponível (permissão Mail.ReadWrite ausente no Azure)</span>)}
                {linha("ID do envio", r.envioId)}
                {linha("Hash SHA-256", <span className="font-mono text-xs">{r.conteudoHash}</span>)}
              </div>
              {r.status === "erro" && r.origem === "regua" && (
                <p className="text-xs text-muted-foreground">A régua tenta de novo automaticamente, até 3 vezes, nas próximas execuções.</p>
              )}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Conteúdo enviado</p>
                <iframe title="Conteúdo do e-mail" sandbox="" srcDoc={r.corpo} className="h-[380px] w-full rounded-lg border bg-white" />
              </div>
            </div>
          )}
      </DialogContent>
    </Dialog>
  );
}
