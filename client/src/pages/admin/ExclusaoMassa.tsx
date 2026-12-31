import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Loader2, Search, Trash2 } from "lucide-react";
import { getDevedorIdentificador } from "@/lib/devedorUtils";
import { formatarMoeda } from "../../../../shared/calculos";

const LOTE = 200;
const PALAVRA_CONFIRMACAO = "EXCLUIR";

const statusLabel: Record<string, string> = {
  pendente: "Pendente", em_cobranca: "Em cobrança", pago: "Pago", acordo: "Acordo",
  em_acordo: "Em acordo", acordo_atrasado: "Acordo atrasado", em_negociacao: "Em negociação",
  suspenso: "Suspenso", judicial: "Judicial", cancelado: "Cancelado",
};

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function dataBR(d: string | Date | null | undefined) {
  if (!d) return "—";
  const iso = new Date(d).toISOString().slice(0, 10);
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

function dividir<T>(lista: T[], tamanho: number): T[][] {
  const partes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) partes.push(lista.slice(i, i + tamanho));
  return partes;
}

type Modo = "devedores" | "cobrancas";

/**
 * Exclusão em massa por condomínio. O servidor confere as travas de novo no
 * momento da exclusão; aqui elas só desabilitam a seleção e explicam o motivo.
 */
export default function ExclusaoMassa() {
  const utils = trpc.useUtils();
  const [condominioId, setCondominioId] = useState<number | null>(null);
  const [modo, setModo] = useState<Modo>("devedores");
  const [busca, setBusca] = useState("");
  const [somenteExcluiveis, setSomenteExcluiveis] = useState(false);
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [selDevedores, setSelDevedores] = useState<Set<number>>(new Set());
  const [selCobrancas, setSelCobrancas] = useState<Set<number>>(new Set());
  const [confirmar, setConfirmar] = useState(false);
  const [textoConfirmacao, setTextoConfirmacao] = useState("");
  const [excluindo, setExcluindo] = useState(false);

  const { data: condominios } = trpc.condominios.list.useQuery();
  const habilitado = condominioId !== null;
  const devedoresQ = trpc.devedores.listarParaExclusao.useQuery({ condominioId: condominioId ?? 0 }, { enabled: habilitado });
  const cobrancasQ = trpc.cobrancas.listarParaExclusao.useQuery({ condominioId: condominioId ?? 0 }, { enabled: habilitado });
  const excluirDevedores = trpc.devedores.excluirVarios.useMutation();
  const excluirCobrancas = trpc.cobrancas.excluirVarias.useMutation();

  const termo = normalizar(busca.trim());

  const devedoresFiltrados = useMemo(() => (devedoresQ.data ?? []).filter((d) => {
    if (somenteExcluiveis && d.motivoBloqueio) return false;
    if (!termo) return true;
    return normalizar(`${d.name ?? ""} ${d.cpfCnpj ?? ""} ${d.bloco ?? ""} ${d.unitNumber}`).includes(termo);
  }), [devedoresQ.data, somenteExcluiveis, termo]);

  const cobrancasFiltradas = useMemo(() => (cobrancasQ.data ?? []).filter((c) => {
    if (somenteExcluiveis && c.motivoBloqueio) return false;
    if (filtroStatus !== "todos" && c.status !== filtroStatus) return false;
    if (!termo) return true;
    return normalizar(`${c.devedorNome ?? ""} ${c.bloco ?? ""} ${c.unitNumber} ${c.description ?? ""} ${c.monthReference ?? ""}`).includes(termo);
  }), [cobrancasQ.data, somenteExcluiveis, filtroStatus, termo]);

  const selecao = modo === "devedores" ? selDevedores : selCobrancas;
  const setSelecao = modo === "devedores" ? setSelDevedores : setSelCobrancas;
  const visiveisExcluiveis = (modo === "devedores" ? devedoresFiltrados : cobrancasFiltradas)
    .filter((x) => !x.motivoBloqueio).map((x) => x.id);
  const todosMarcados = visiveisExcluiveis.length > 0 && visiveisExcluiveis.every((id) => selecao.has(id));

  const alternar = (id: number) => setSelecao((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const marcarTodos = (marcar: boolean) => setSelecao((prev) => {
    const next = new Set(prev);
    visiveisExcluiveis.forEach((id) => (marcar ? next.add(id) : next.delete(id)));
    return next;
  });

  const resumoSelecao = useMemo(() => {
    if (modo === "devedores") {
      const sel = (devedoresQ.data ?? []).filter((d) => selDevedores.has(d.id));
      return {
        qtd: sel.length,
        detalhe: `${sel.reduce((s, d) => s + d.qtdCobrancas, 0)} cobrança(s), valor original ${formatarMoeda(sel.reduce((s, d) => s + d.valorOriginalCentavos, 0) / 100)}`,
      };
    }
    const sel = (cobrancasQ.data ?? []).filter((c) => selCobrancas.has(c.id));
    return { qtd: sel.length, detalhe: `valor original ${formatarMoeda(sel.reduce((s, c) => s + c.amount, 0) / 100)}` };
  }, [modo, devedoresQ.data, cobrancasQ.data, selDevedores, selCobrancas]);

  const trocarCondominio = (v: string) => {
    setCondominioId(Number(v));
    setSelDevedores(new Set());
    setSelCobrancas(new Set());
  };

  const executarExclusao = async () => {
    setExcluindo(true);
    const ids = Array.from(selecao);
    let excluidos = 0;
    let cobrancasJunto = 0;
    const bloqueados: { id: number; motivo: string }[] = [];
    try {
      for (const lote of dividir(ids, LOTE)) {
        if (modo === "devedores") {
          const r = await excluirDevedores.mutateAsync({ ids: lote });
          excluidos += r.excluidos.length;
          cobrancasJunto += r.cobrancasExcluidas;
          bloqueados.push(...r.bloqueados);
        } else {
          const r = await excluirCobrancas.mutateAsync({ ids: lote });
          excluidos += r.excluidos.length;
          bloqueados.push(...r.bloqueados);
        }
      }
      if (excluidos) {
        toast.success(modo === "devedores"
          ? `${excluidos} devedor(es) excluído(s), com ${cobrancasJunto} cobrança(s).`
          : `${excluidos} cobrança(s) excluída(s).`);
      }
      if (bloqueados.length) {
        toast.warning(`${bloqueados.length} não excluído(s): ` +
          bloqueados.slice(0, 3).map((b) => `#${b.id} (${b.motivo})`).join("; ") +
          (bloqueados.length > 3 ? "…" : ""), { duration: 12000 });
      }
    } catch (e) {
      toast.error((e as Error).message || "Erro ao excluir.");
    } finally {
      setSelecao(new Set());
      setConfirmar(false);
      setTextoConfirmacao("");
      setExcluindo(false);
      utils.devedores.invalidate();
      utils.cobrancas.invalidate();
    }
  };

  const carregando = modo === "devedores" ? devedoresQ.isLoading : cobrancasQ.isLoading;
  const erro = modo === "devedores" ? devedoresQ.error : cobrancasQ.error;

  return (
    <div className="container mx-auto max-w-6xl space-y-6 py-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Trash2 className="h-6 w-6" /> Exclusão em massa</h1>
        <p className="text-sm text-muted-foreground">
          Escolha o condomínio e marque os devedores (com todas as cobranças deles) ou cobranças específicas para excluir.
          Itens pagos, em acordo, com boleto registrado, custas ou demanda jurídica não podem ser excluídos.
        </p>
      </div>

      <Card>
        <CardContent className="grid gap-4 pt-6 md:grid-cols-[2fr_3fr]">
          <div className="space-y-2">
            <Label htmlFor="campo-condominio">Condomínio</Label>
            <Select value={condominioId?.toString() ?? ""} onValueChange={trocarCondominio}>
              <SelectTrigger id="campo-condominio"><SelectValue placeholder="Selecione o condomínio" /></SelectTrigger>
              <SelectContent>
                {condominios?.map((c: any) => (
                  <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Buscar</Label>
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" placeholder="Nome, CPF/CNPJ, bloco, unidade, descrição…" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
          </div>
        </CardContent>
      </Card>

      {!habilitado ? (
        <p className="py-10 text-center text-muted-foreground">Selecione um condomínio para começar.</p>
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <Tabs value={modo} onValueChange={(v) => setModo(v as Modo)}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <TabsList>
                  <TabsTrigger value="devedores">Devedores ({devedoresQ.data?.length ?? "…"})</TabsTrigger>
                  <TabsTrigger value="cobrancas">Cobranças ({cobrancasQ.data?.length ?? "…"})</TabsTrigger>
                </TabsList>
                <div className="flex flex-wrap items-center gap-4">
                  {modo === "cobrancas" && (
                    <Select value={filtroStatus} onValueChange={setFiltroStatus}>
                      <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="todos">Todos os status</SelectItem>
                        {Object.entries(statusLabel).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={somenteExcluiveis} onCheckedChange={setSomenteExcluiveis} />
                    Só os que podem ser excluídos
                  </label>
                </div>
              </div>
              <CardDescription className="mt-2">
                {modo === "devedores"
                  ? "Excluir um devedor apaga o cadastro, as cobranças e as tentativas de contato dele, e cancela envios pendentes."
                  : "Exclui somente as cobranças marcadas; os devedores continuam cadastrados."}
              </CardDescription>

              {selecao.size > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2">
                  <span className="text-sm"><strong>{resumoSelecao.qtd}</strong> {modo === "devedores" ? "devedor(es)" : "cobrança(s)"} selecionado(s) — {resumoSelecao.detalhe}</span>
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" onClick={() => setSelecao(new Set())}>Limpar seleção</Button>
                    <Button variant="destructive" size="sm" onClick={() => setConfirmar(true)}>
                      <Trash2 className="mr-1 h-4 w-4" /> Excluir selecionados
                    </Button>
                  </div>
                </div>
              )}

              <TabsContent value="devedores" className="mt-3">
                {carregando ? <Carregando /> : erro ? <Erro mensagem={erro.message} /> : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8">
                          <Checkbox checked={todosMarcados} disabled={visiveisExcluiveis.length === 0} onCheckedChange={(v) => marcarTodos(!!v)} aria-label="Selecionar todos" />
                        </TableHead>
                        <TableHead>Devedor</TableHead>
                        <TableHead>Bloco / Unidade</TableHead>
                        <TableHead className="text-right">Cobranças</TableHead>
                        <TableHead className="text-right">Valor original</TableHead>
                        <TableHead>Situação</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {devedoresFiltrados.length === 0 && <Vazio colunas={6} />}
                      {devedoresFiltrados.map((d) => (
                        <TableRow key={d.id} className={selDevedores.has(d.id) ? "bg-destructive/5" : ""}>
                          <TableCell>
                            <Checkbox checked={selDevedores.has(d.id)} disabled={!!d.motivoBloqueio} onCheckedChange={() => alternar(d.id)} aria-label={`Selecionar devedor ${d.id}`} />
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{getDevedorIdentificador(d)}</div>
                            {d.cpfCnpj && <div className="text-xs text-muted-foreground">{d.cpfCnpj}</div>}
                          </TableCell>
                          <TableCell>{d.bloco ? `${d.bloco} / ` : ""}{d.unitNumber}</TableCell>
                          <TableCell className="text-right">{d.qtdCobrancas}</TableCell>
                          <TableCell className="text-right">{formatarMoeda(d.valorOriginalCentavos / 100)}</TableCell>
                          <TableCell><Situacao motivo={d.motivoBloqueio} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </TabsContent>

              <TabsContent value="cobrancas" className="mt-3">
                {carregando ? <Carregando /> : erro ? <Erro mensagem={erro.message} /> : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-8">
                          <Checkbox checked={todosMarcados} disabled={visiveisExcluiveis.length === 0} onCheckedChange={(v) => marcarTodos(!!v)} aria-label="Selecionar todas" />
                        </TableHead>
                        <TableHead>Devedor</TableHead>
                        <TableHead>Descrição</TableHead>
                        <TableHead>Vencimento</TableHead>
                        <TableHead className="text-right">Valor original</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Situação</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {cobrancasFiltradas.length === 0 && <Vazio colunas={7} />}
                      {cobrancasFiltradas.map((c) => (
                        <TableRow key={c.id} className={selCobrancas.has(c.id) ? "bg-destructive/5" : ""}>
                          <TableCell>
                            <Checkbox checked={selCobrancas.has(c.id)} disabled={!!c.motivoBloqueio} onCheckedChange={() => alternar(c.id)} aria-label={`Selecionar cobrança ${c.id}`} />
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{getDevedorIdentificador({ name: c.devedorNome, bloco: c.bloco, unitNumber: c.unitNumber })}</div>
                            <div className="text-xs text-muted-foreground">{c.bloco ? `${c.bloco} / ` : ""}{c.unitNumber}</div>
                          </TableCell>
                          <TableCell>
                            <div>{c.description || "—"}</div>
                            {c.monthReference && <div className="text-xs text-muted-foreground">Ref. {c.monthReference}</div>}
                          </TableCell>
                          <TableCell>{dataBR(c.dueDate)}</TableCell>
                          <TableCell className="text-right">{formatarMoeda(c.amount / 100)}</TableCell>
                          <TableCell><Badge variant="outline">{statusLabel[c.status] ?? c.status}</Badge></TableCell>
                          <TableCell><Situacao motivo={c.motivoBloqueio} /></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </TabsContent>
            </Tabs>
          </CardHeader>
        </Card>
      )}

      <AlertDialog open={confirmar} onOpenChange={(v) => { if (!excluindo) { setConfirmar(v); setTextoConfirmacao(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Excluir {resumoSelecao.qtd} {modo === "devedores" ? "devedor(es)" : "cobrança(s)"}?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>{resumoSelecao.detalhe}.</p>
                {modo === "devedores" && <p>O cadastro, as cobranças e as tentativas de contato desses devedores serão apagados.</p>}
                <p>A exclusão é definitiva e fica registrada na auditoria. Para confirmar, digite <strong>{PALAVRA_CONFIRMACAO}</strong>:</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input value={textoConfirmacao} onChange={(e) => setTextoConfirmacao(e.target.value)} placeholder={PALAVRA_CONFIRMACAO} autoFocus />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluindo}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={excluindo || textoConfirmacao.trim().toUpperCase() !== PALAVRA_CONFIRMACAO}
              onClick={(e) => { e.preventDefault(); void executarExclusao(); }}
            >
              {excluindo ? <Loader2 className="h-4 w-4 animate-spin" /> : "Excluir definitivamente"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Situacao({ motivo }: { motivo: string | null }) {
  return motivo
    ? <span className="text-xs text-amber-700 dark:text-amber-400">Bloqueado: {motivo}</span>
    : <span className="text-xs text-green-700 dark:text-green-400">Pode excluir</span>;
}

function Carregando() {
  return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;
}

function Erro({ mensagem }: { mensagem: string }) {
  return <p className="py-6 text-center text-sm text-destructive">Erro ao carregar: {mensagem}</p>;
}

function Vazio({ colunas }: { colunas: number }) {
  return (
    <TableRow>
      <TableCell colSpan={colunas} className="py-8 text-center text-muted-foreground">Nenhum item com estes filtros.</TableCell>
    </TableRow>
  );
}
