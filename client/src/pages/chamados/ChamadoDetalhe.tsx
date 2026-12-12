import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "wouter";
import { toast } from "sonner";
import {
  ArrowLeft, Building2, CheckCircle2, Hourglass, Loader2, Lock, Paperclip, Send, User, XCircle, Info,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AREAS_CHAMADO, CANAIS_CHAMADO, STATUS_CHAMADO, type AreaChamado, type StatusChamado } from "@shared/chamados";
import {
  AreaBadge, EXTENSOES_ACEITAS, LinkAnexo, ListaArquivos, PrazoBadge, StatusBadge, dataHora, lerArquivos,
  useBaixarAnexo, type ArquivoSelecionado,
} from "@/components/chamados/comum";
import { TrabalhoDoChamado } from "@/components/chamados/TrabalhoDoChamado";

export default function ChamadoDetalhe() {
  const { id } = useParams<{ id: string }>();
  const chamadoId = Number(id);
  const { user } = useAuth();
  const visaoCondominio = user?.role === "sindico";
  const utils = trpc.useUtils();
  const detalhe = trpc.chamados.detalhe.useQuery({ id: chamadoId }, { enabled: Number.isInteger(chamadoId) && chamadoId > 0, refetchInterval: 30_000 });
  const responsaveis = trpc.chamados.responsaveis.useQuery(undefined, { enabled: !visaoCondominio });
  const baixar = useBaixarAnexo();

  const [texto, setTexto] = useState("");
  const [interna, setInterna] = useState(false);
  const [arquivos, setArquivos] = useState<ArquivoSelecionado[]>([]);
  const [confirmarCancelar, setConfirmarCancelar] = useState(false);
  const inputArquivo = useRef<HTMLInputElement>(null);
  const fimConversa = useRef<HTMLDivElement>(null);

  const recarregar = () => {
    void utils.chamados.detalhe.invalidate({ id: chamadoId });
    void utils.chamados.listar.invalidate();
    void utils.chamados.resumo.invalidate();
  };
  const responder = trpc.chamados.responder.useMutation({
    onSuccess: () => { setTexto(""); setArquivos([]); setInterna(false); recarregar(); },
    onError: (e) => toast.error(e.message),
  });
  const atualizar = trpc.chamados.atualizar.useMutation({
    onSuccess: () => { toast.success("Chamado atualizado."); recarregar(); },
    onError: (e) => toast.error(e.message),
  });
  const cancelar = trpc.chamados.cancelar.useMutation({
    onSuccess: () => { toast.success("Chamado cancelado."); setConfirmarCancelar(false); recarregar(); },
    onError: (e) => toast.error(e.message),
  });

  const qtdMensagens = detalhe.data?.mensagens.length ?? 0;
  useEffect(() => { fimConversa.current?.scrollIntoView({ block: "end" }); }, [qtdMensagens]);

  if (detalhe.isLoading) return <div className="p-6 text-sm text-muted-foreground">Carregando…</div>;
  if (detalhe.error || !detalhe.data) {
    return (
      <div className="p-6">
        <p className="mb-4">{detalhe.error?.message ?? "Chamado não encontrado."}</p>
        <Link href="/chamados"><Button variant="outline"><ArrowLeft className="mr-1 h-4 w-4" />Voltar</Button></Link>
      </div>
    );
  }
  const c = detalhe.data;
  const encerrado = c.status === "resolvido" || c.status === "cancelado";
  const podeResponder = c.status !== "cancelado" || (!visaoCondominio && interna);

  const enviar = () => {
    if (!texto.trim()) return;
    responder.mutate({ id: c.id, conteudo: texto, interna: !visaoCondominio && interna, anexos: arquivos.map((a) => ({ nome: a.nome, base64: a.base64 })) });
  };
  const mudarStatus = (status: StatusChamado) => atualizar.mutate({ id: c.id, status });

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <Link href="/chamados" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="mr-1 h-4 w-4" />Chamados
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm text-muted-foreground">{c.protocolo}</span>
            <StatusBadge status={c.status} visaoCondominio={visaoCondominio} />
            <AreaBadge area={c.area} />
            {c.prioridade === "urgente" && <Badge variant="outline" className="border-rose-200 bg-rose-50 text-rose-700">Urgente</Badge>}
          </div>
          <h1 className="mt-1 text-xl font-bold">{c.titulo}</h1>
          <p className="text-sm text-muted-foreground">
            {c.assuntoLabel}{c.unidade ? ` · ${c.unidade}` : ""} · {c.condominioNome}
          </p>
        </div>
        {visaoCondominio && !encerrado && (
          <Button variant="outline" size="sm" onClick={() => setConfirmarCancelar(true)}><XCircle className="mr-1 h-4 w-4" />Cancelar chamado</Button>
        )}
      </div>

      {visaoCondominio && c.status === "aguardando_condominio" && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-200">
          <Hourglass className="h-4 w-4" />O escritório aguarda sua resposta para continuar.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        {/* Conversa */}
        <Card className="flex flex-col gap-0 py-0">
          <CardContent className="space-y-4 p-4">
            {/* Abertura */}
            <div className="rounded-lg border bg-muted/30 p-4">
              <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
                <User className="h-3 w-3" /><strong className="text-foreground">{c.abertoPorNome}</strong> abriu o chamado · {dataHora(c.createdAt)}
                {c.canal !== "portal" && <span>· via {CANAIS_CHAMADO[c.canal]}</span>}
              </div>
              <p className="whitespace-pre-wrap text-sm">{c.descricao}</p>
              {c.anexosAbertura.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">{c.anexosAbertura.map((a) => <LinkAnexo key={a.id} anexo={a} onBaixar={(id) => baixar.mutate({ anexoId: id })} />)}</div>
              )}
            </div>

            {c.mensagens.map((m) => {
              if (m.lado === "sistema") {
                return (
                  <div key={m.id} className={`flex items-start gap-2 px-2 text-xs ${m.interna ? "text-amber-700" : "text-muted-foreground"}`}>
                    {m.interna ? <Lock className="mt-0.5 h-3 w-3 shrink-0" /> : <Info className="mt-0.5 h-3 w-3 shrink-0" />}
                    <span>{m.conteudo} · {dataHora(m.createdAt)}</span>
                  </div>
                );
              }
              const meu = (m.lado === "condominio") === visaoCondominio;
              return (
                <div key={m.id} className={`flex ${meu ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] rounded-lg border p-3 ${m.interna
                    ? "border-amber-200 bg-amber-50 dark:bg-amber-900/20"
                    : m.lado === "escritorio" ? "bg-primary/5" : "bg-background"}`}>
                    <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                      {m.interna && <span className="inline-flex items-center gap-1 font-medium text-amber-700"><Lock className="h-3 w-3" />Nota interna</span>}
                      {m.lado === "escritorio" ? <Building2 className="h-3 w-3" /> : <User className="h-3 w-3" />}
                      <strong className="text-foreground">{m.autorNome}</strong>
                      {m.lado === "escritorio" && visaoCondominio && <span>· Escritório</span>}
                      <span>· {dataHora(m.createdAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm">{m.conteudo}</p>
                    {m.anexos.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">{m.anexos.map((a) => <LinkAnexo key={a.id} anexo={a} onBaixar={(id) => baixar.mutate({ anexoId: id })} />)}</div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={fimConversa} />
          </CardContent>

          {/* Resposta */}
          <div className="mt-auto border-t p-4">
            {c.status === "cancelado" && visaoCondominio ? (
              <p className="text-sm text-muted-foreground">Este chamado foi cancelado. Abra um novo chamado se precisar.</p>
            ) : (
              <div className="space-y-2">
                {visaoCondominio && c.status === "resolvido" && (
                  <p className="text-xs text-muted-foreground">Chamado resolvido. Se escrever aqui, ele será reaberto.</p>
                )}
                <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={10000}
                  placeholder={interna ? "Nota interna — o condomínio não vê." : visaoCondominio ? "Escreva sua mensagem ao escritório" : "Resposta ao condomínio"}
                  className={interna ? "border-amber-300 bg-amber-50/50" : ""}
                  onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) enviar(); }} />
                <ListaArquivos arquivos={arquivos} onRemover={(i) => setArquivos(arquivos.filter((_, j) => j !== i))} />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <input ref={inputArquivo} type="file" multiple accept={EXTENSOES_ACEITAS} className="hidden"
                      onChange={async (e) => { setArquivos(await lerArquivos(e.target.files, arquivos)); e.target.value = ""; }} />
                    <Button type="button" variant="ghost" size="sm" onClick={() => inputArquivo.current?.click()}>
                      <Paperclip className="mr-1 h-4 w-4" />Anexar
                    </Button>
                    {!visaoCondominio && (
                      <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <Switch checked={interna} onCheckedChange={setInterna} />
                        <Lock className="h-3 w-3" />Nota interna
                      </label>
                    )}
                  </div>
                  <Button onClick={enviar} disabled={!texto.trim() || responder.isPending || !podeResponder}>
                    {responder.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
                    {interna ? "Salvar nota" : "Enviar"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Card>

        {/* Painel lateral */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Detalhes</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              <Linha rotulo="Aberto em" valor={dataHora(c.createdAt)} />
              <Linha rotulo="Responsável" valor={c.responsavelNome ?? (visaoCondominio ? "Em triagem" : "Sem responsável")} />
              {!visaoCondominio && <Linha rotulo="1ª resposta" valor={<PrazoBadge situacao={c.situacaoPrazo} prazo={c.prazoResposta} />} />}
              {c.primeiraRespostaEm && <Linha rotulo="Respondido em" valor={dataHora(c.primeiraRespostaEm)} />}
              {c.resolvidoEm && <Linha rotulo="Resolvido em" valor={dataHora(c.resolvidoEm)} />}
            </CardContent>
          </Card>

          {!visaoCondominio && <TrabalhoDoChamado chamadoId={c.id} condominioId={c.condominioId} encerrado={encerrado} />}

          {!visaoCondominio && (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm">Gerenciar</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-2">
                  {c.status !== "aguardando_condominio" && !encerrado && (
                    <Button variant="outline" size="sm" disabled={atualizar.isPending} onClick={() => mudarStatus("aguardando_condominio")}>
                      <Hourglass className="mr-1 h-4 w-4" />Aguardar condomínio
                    </Button>
                  )}
                  {c.status !== "resolvido" && (
                    <Button size="sm" disabled={atualizar.isPending} onClick={() => mudarStatus("resolvido")}>
                      <CheckCircle2 className="mr-1 h-4 w-4" />Marcar como resolvido
                    </Button>
                  )}
                </div>
                <Campo rotulo="Status">
                  <Select value={c.status} onValueChange={(v) => mudarStatus(v as StatusChamado)} disabled={atualizar.isPending}>
                    <SelectTrigger className="h-8 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(Object.keys(STATUS_CHAMADO) as StatusChamado[]).map((s) => <SelectItem key={s} value={s}>{STATUS_CHAMADO[s].label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Campo>
                <Campo rotulo="Responsável">
                  <Select value={c.responsavelId ? String(c.responsavelId) : "sem"} disabled={atualizar.isPending}
                    onValueChange={(v) => atualizar.mutate({ id: c.id, responsavelId: v === "sem" ? null : Number(v) })}>
                    <SelectTrigger className="h-8 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sem">Sem responsável (triagem)</SelectItem>
                      {(responsaveis.data ?? []).map((u) => <SelectItem key={u.id} value={String(u.id)}>{u.name ?? `#${u.id}`}{u.id === user?.id ? " (eu)" : ""}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Campo>
                <Campo rotulo="Prioridade">
                  <Select value={c.prioridade} disabled={atualizar.isPending}
                    onValueChange={(v) => atualizar.mutate({ id: c.id, prioridade: v as "normal" | "urgente" })}>
                    <SelectTrigger className="h-8 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="normal">Normal</SelectItem>
                      <SelectItem value="urgente">Urgente</SelectItem>
                    </SelectContent>
                  </Select>
                </Campo>
                <Campo rotulo="Área">
                  <Select value={c.area} disabled={atualizar.isPending}
                    onValueChange={(v) => atualizar.mutate({ id: c.id, area: v as AreaChamado })}>
                    <SelectTrigger className="h-8 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(Object.keys(AREAS_CHAMADO) as AreaChamado[]).map((a) => <SelectItem key={a} value={a}>{AREAS_CHAMADO[a].label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Campo>
                <Campo rotulo="Assunto">
                  <Select value={c.assunto} disabled={atualizar.isPending}
                    onValueChange={(v) => atualizar.mutate({ id: c.id, assunto: v })}>
                    <SelectTrigger className="h-8 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(AREAS_CHAMADO[c.area as AreaChamado].assuntos).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Campo>
                <p className="text-xs text-muted-foreground">
                  Mudanças de status “Aguardando condomínio”, “Resolvido” e “Cancelado” e cada resposta avisam o condomínio por e-mail.
                  Notas internas não são enviadas.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <AlertDialog open={confirmarCancelar} onOpenChange={setConfirmarCancelar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar este chamado?</AlertDialogTitle>
            <AlertDialogDescription>O escritório deixa de tratar o pedido. Se precisar de novo, abra outro chamado.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={() => cancelar.mutate({ id: c.id })}>Cancelar chamado</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Linha({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-2"><span className="text-muted-foreground">{rotulo}</span><span className="text-right">{valor}</span></div>;
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return <div className="space-y-1"><Label className="text-xs">{rotulo}</Label>{children}</div>;
}
