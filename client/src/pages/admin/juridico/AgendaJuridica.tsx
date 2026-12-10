import { useMemo, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CalendarPlus, CalendarDays, ChevronLeft, ChevronRight, Gavel, ListTodo, Timer, Users } from "lucide-react";
import { TarefaPainel } from "@/components/juridico/TarefaPainel";
import { AssinarAgendaDialog } from "@/components/juridico/AssinarAgendaDialog";
import { POLLING_TRABALHO, aberta, type TarefaTrabalho } from "@/components/juridico/trabalho";
import { paraDia, somarDias } from "@shared/dias-uteis";

type Tipo = "tarefa" | "prazo" | "audiencia";
type Item = {
  chave: string;
  tipo: Tipo;
  dia: string;
  hora?: string | null;
  titulo: string;
  detalhe?: string | null;
  atrasado: boolean;
  href?: string;
  tarefaId?: number;
};

const TIPO_INFO: Record<Tipo, { label: string; cor: string; ponto: string; icon: typeof ListTodo }> = {
  tarefa: { label: "Tarefas", cor: "border-l-indigo-500 bg-indigo-50/60", ponto: "bg-indigo-500", icon: ListTodo },
  prazo: { label: "Prazos fatais", cor: "border-l-rose-500 bg-rose-50/60", ponto: "bg-rose-500", icon: Timer },
  audiencia: { label: "Audiências e assembleias", cor: "border-l-amber-500 bg-amber-50/60", ponto: "bg-amber-500", icon: Gavel },
};
const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const hojeDia = () => new Date().toLocaleDateString("sv-SE");
const inicioSemana = (dia: string) => somarDias(dia, -new Date(`${dia}T12:00:00Z`).getUTCDay());
const fmt = (dia: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", ...opts });

/** Agenda única do jurídico: tarefas, prazos fatais, audiências e assembleias no mesmo lugar. */
export default function AgendaJuridica() {
  const { user } = useAuth();
  const [visao, setVisao] = useState<"semana" | "mes">("semana");
  const [referencia, setReferencia] = useState(hojeDia());
  const [tipos, setTipos] = useState<Record<Tipo, boolean>>({ tarefa: true, prazo: true, audiencia: true });
  const [equipe, setEquipe] = useState(false);
  const [tarefaId, setTarefaId] = useState<number | null>(null);
  const [outlook, setOutlook] = useState(false);

  const permissoes = trpc.juridicoEquipes.minhas.useQuery(undefined, POLLING_TRABALHO);
  const canManage = !!permissoes.data?.canManage;
  const minhas = trpc.juridicoDemandas.tarefas.minhasTarefas.useQuery({ status: "todas", prioridade: "todas" }, { ...POLLING_TRABALHO, enabled: !equipe });
  const daEquipe = trpc.juridicoDemandas.tarefas.listarEquipe.useQuery(
    { status: "todas", prioridade: "todas", limit: 200, offset: 0 },
    { ...POLLING_TRABALHO, enabled: equipe && canManage }
  );
  const prazos = trpc.prazos.listar.useQuery(undefined, POLLING_TRABALHO);
  const assembleias = trpc.juridicoDemandas.listarAssembleias.useQuery({}, POLLING_TRABALHO);

  const hoje = hojeDia();
  const itens = useMemo<Item[]>(() => {
    const lista: Item[] = [];
    const tarefas = ((equipe ? daEquipe.data?.tarefas : minhas.data) ?? []) as TarefaTrabalho[];
    for (const t of tarefas) {
      if (!t.prazo || !aberta(t)) continue;
      const dia = paraDia(t.prazo as any);
      lista.push({
        chave: `t${t.id}`, tipo: "tarefa", dia, titulo: t.titulo, tarefaId: t.id, atrasado: dia < hoje,
        detalhe: [equipe ? t.responsavelNome || "Sem responsável" : null, t.demandaAssunto].filter(Boolean).join(" · "),
      });
    }
    for (const p of (prazos.data ?? []) as any[]) {
      if (p.status !== "pendente" && p.status !== "atrasado") continue;
      const dia = paraDia(p.dataLimite);
      if (equipe === false && canManage && p.responsavelId && p.responsavelId !== user?.id) continue;
      lista.push({
        chave: `p${p.id}`, tipo: "prazo", dia, titulo: p.titulo, atrasado: dia < hoje,
        detalhe: [p.condominioNome, p.responsavelNome].filter(Boolean).join(" · "),
        href: p.processoId ? `/admin/juridico/processos/${p.processoId}` : "/admin/juridico/prazos",
      });
    }
    for (const a of (assembleias.data ?? []) as any[]) {
      if (a.status === "cancelada" || a.status === "realizada") continue;
      const dia = paraDia(a.data);
      lista.push({
        chave: `a${a.id}`, tipo: "audiencia", dia, hora: a.hora, atrasado: false,
        titulo: a.pauta?.split("\n")[0]?.slice(0, 120) || `Assembleia ${a.tipo ?? ""}`.trim(),
        detalhe: [a.condominioNome, a.endereco].filter(Boolean).join(" · "), href: "/admin/juridico/assembleias",
      });
    }
    return lista.filter(i => tipos[i.tipo]).sort((a, b) => (a.dia + (a.hora ?? "")).localeCompare(b.dia + (b.hora ?? "")));
  }, [equipe, daEquipe.data, minhas.data, prazos.data, assembleias.data, tipos, hoje, canManage, user?.id]);

  const porDia = useMemo(() => {
    const mapa = new Map<string, Item[]>();
    for (const i of itens) mapa.set(i.dia, [...(mapa.get(i.dia) ?? []), i]);
    return mapa;
  }, [itens]);
  const atrasados = itens.filter(i => i.atrasado);

  const dias = useMemo(() => {
    if (visao === "semana") {
      const ini = inicioSemana(referencia);
      return Array.from({ length: 7 }, (_, i) => somarDias(ini, i));
    }
    const primeiro = `${referencia.slice(0, 7)}-01`;
    const ini = inicioSemana(primeiro);
    return Array.from({ length: 42 }, (_, i) => somarDias(ini, i));
  }, [visao, referencia]);

  const navegar = (direcao: -1 | 1) => {
    if (visao === "semana") setReferencia(r => somarDias(r, 7 * direcao));
    else {
      const d = new Date(`${referencia.slice(0, 7)}-15T12:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + direcao);
      setReferencia(d.toISOString().slice(0, 10));
    }
  };
  const titulo = visao === "semana"
    ? `${fmt(dias[0], { day: "2-digit", month: "short" })} a ${fmt(dias[6], { day: "2-digit", month: "short", year: "numeric" })}`
    : fmt(`${referencia.slice(0, 7)}-15`, { month: "long", year: "numeric" });
  const carregando = minhas.isLoading || prazos.isLoading || assembleias.isLoading;

  const Cartao = ({ item, compacto = false }: { item: Item; compacto?: boolean }) => {
    const info = TIPO_INFO[item.tipo];
    const corpo = (
      <div className={`rounded-md border-l-4 ${info.cor} ${compacto ? "px-1.5 py-0.5" : "px-2.5 py-2"} text-left hover:shadow-sm transition`}>
        <p className={`${compacto ? "text-[11px] truncate" : "text-sm font-medium"} text-slate-800`}>
          {item.hora && <span className="mr-1 text-slate-500">{item.hora}</span>}
          {item.titulo}
        </p>
        {!compacto && item.detalhe && <p className="mt-0.5 text-xs text-slate-500 line-clamp-1">{item.detalhe}</p>}
      </div>
    );
    if (item.tarefaId) return <button className="block w-full" onClick={() => setTarefaId(item.tarefaId!)}>{corpo}</button>;
    return item.href ? <Link href={item.href}>{corpo}</Link> : corpo;
  };

  return (
    <div className="min-h-screen bg-slate-50/50 p-6 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/10">
            <CalendarDays className="h-5 w-5 text-indigo-600" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Agenda jurídica</h1>
            <p className="text-sm text-slate-500">Tarefas, prazos fatais, audiências e assembleias em um só lugar.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" className="h-8" onClick={() => setOutlook(true)}>
            <CalendarPlus className="mr-1 h-4 w-4 text-sky-600" /> Ver no Outlook
          </Button>
          {canManage && (
            <div className="flex rounded-lg bg-slate-100 p-1">
              {[["Minha agenda", false], ["Equipe", true]].map(([label, valor]) => (
                <button key={String(valor)} onClick={() => setEquipe(valor as boolean)}
                  className={`rounded-md px-3 py-1 text-xs font-medium ${equipe === valor ? "bg-white shadow-sm text-slate-900" : "text-slate-500"}`}>
                  {valor ? <Users className="mr-1 inline h-3.5 w-3.5" /> : null}{label as string}
                </button>
              ))}
            </div>
          )}
          <div className="flex rounded-lg bg-slate-100 p-1">
            {(["semana", "mes"] as const).map(v => (
              <button key={v} onClick={() => setVisao(v)}
                className={`rounded-md px-3 py-1 text-xs font-medium ${visao === v ? "bg-white shadow-sm text-slate-900" : "text-slate-500"}`}>
                {v === "semana" ? "Semana" : "Mês"}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => navegar(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="outline" size="sm" className="h-8" onClick={() => setReferencia(hojeDia())}>Hoje</Button>
          <Button variant="outline" size="sm" className="h-8 w-8 p-0" onClick={() => navegar(1)}><ChevronRight className="h-4 w-4" /></Button>
          <span className="ml-2 text-sm font-semibold capitalize text-slate-800">{titulo}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(TIPO_INFO) as Tipo[]).map(t => {
            const info = TIPO_INFO[t];
            return (
              <button key={t} onClick={() => setTipos(x => ({ ...x, [t]: !x[t] }))}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${tipos[t] ? "bg-white text-slate-800 shadow-sm" : "bg-transparent text-slate-400"}`}>
                <span className={`h-2 w-2 rounded-full ${tipos[t] ? info.ponto : "bg-slate-300"}`} />
                {info.label}
              </button>
            );
          })}
        </div>
      </div>

      {atrasados.length > 0 && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
          <p className="text-sm font-semibold text-rose-800">{atrasados.length} item(ns) vencido(s)</p>
          <div className="mt-2 grid gap-1.5 md:grid-cols-2 lg:grid-cols-3">
            {atrasados.slice(0, 6).map(i => (
              <div key={i.chave} className="flex items-center gap-2">
                <Badge variant="outline" className="shrink-0 border-rose-300 text-rose-700">{fmt(i.dia, { day: "2-digit", month: "2-digit" })}</Badge>
                <div className="min-w-0 flex-1"><Cartao item={i} compacto /></div>
              </div>
            ))}
          </div>
        </div>
      )}

      {carregando ? (
        <p className="py-10 text-center text-sm text-slate-500">Carregando agenda…</p>
      ) : visao === "semana" ? (
        <div className="grid gap-3 md:grid-cols-7">
          {dias.map(dia => {
            const lista = porDia.get(dia) ?? [];
            const ehHoje = dia === hoje;
            return (
              <div key={dia} className={`min-h-40 rounded-xl border bg-white p-2 ${ehHoje ? "ring-2 ring-indigo-400" : ""}`}>
                <p className={`mb-2 text-xs font-semibold ${ehHoje ? "text-indigo-700" : "text-slate-500"}`}>
                  {SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()]} {fmt(dia, { day: "2-digit", month: "2-digit" })}
                </p>
                <div className="space-y-1.5">
                  {lista.map(i => <Cartao key={i.chave} item={i} />)}
                  {!lista.length && <p className="text-[11px] text-slate-300">Livre</p>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-white">
          <div className="grid grid-cols-7 border-b bg-slate-50 text-center text-xs font-medium text-slate-500">
            {SEMANA.map(d => <div key={d} className="py-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {dias.map(dia => {
              const lista = porDia.get(dia) ?? [];
              const foraDoMes = dia.slice(0, 7) !== referencia.slice(0, 7);
              return (
                <div key={dia} className={`min-h-28 border-b border-r p-1.5 ${foraDoMes ? "bg-slate-50/60" : ""}`}>
                  <p className={`mb-1 text-xs ${dia === hoje ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white" : foraDoMes ? "text-slate-300" : "text-slate-600"}`}>
                    {Number(dia.slice(8))}
                  </p>
                  <div className="space-y-0.5">
                    {lista.slice(0, 3).map(i => <Cartao key={i.chave} item={i} compacto />)}
                    {lista.length > 3 && (
                      <button className="text-[11px] text-indigo-600" onClick={() => { setReferencia(dia); setVisao("semana"); }}>
                        +{lista.length - 3} mais
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {outlook && <AssinarAgendaDialog open onClose={() => setOutlook(false)} />}
      {tarefaId != null && <TarefaPainel key={tarefaId} tarefaId={tarefaId} onClose={() => setTarefaId(null)} />}
    </div>
  );
}
