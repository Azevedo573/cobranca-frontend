import { useMemo, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { Button } from "@/components/ui/button";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Gavel,
  ListTodo,
  Newspaper,
  Scale,
  Sun,
  Timer,
} from "lucide-react";
import { TarefaPainel } from "@/components/juridico/TarefaPainel";
import { POLLING_TRABALHO, aberta, type TarefaTrabalho } from "@/components/juridico/trabalho";
import { CabecalhoPagina, Indicador, Secao, TIPO_ITEM, URGENCIA, Vazio, nivelUrgencia, type NivelUrgencia } from "@/components/juridico/ui";
import { paraDia, somarDias } from "@shared/dias-uteis";
import { cn } from "@/lib/utils";

type Tipo = keyof typeof TIPO_ITEM;
type Item = {
  chave: string;
  tipo: Tipo;
  dia: string;
  hora?: string | null;
  titulo: string;
  contexto?: string | null;
  urgencia: NivelUrgencia;
  href?: string;
  tarefaId?: number;
};

const hojeLocal = () => new Date().toLocaleDateString("sv-SE");
const dataCurta = (dia: string) =>
  new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "2-digit" });
const saudacao = () => {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};

/** Página inicial do advogado: o que vence, o que fazer agora e o que chegou de novo. */
export default function MeuDia() {
  const { user } = useAuth();
  const { can } = usePermissions();
  const admin = user?.role === "admin";
  const veProcessos = admin || can("juridico_prazos", "visualizar");
  const vePublicacoes = admin || can("juridico_publicacoes", "visualizar");
  const [tarefaId, setTarefaId] = useState<number | null>(null);
  const [filtro, setFiltro] = useState<NivelUrgencia | "todos">("todos");

  const tarefas = trpc.juridicoDemandas.tarefas.minhasTarefas.useQuery({ status: "todas", prioridade: "todas" }, POLLING_TRABALHO);
  const prazos = trpc.prazos.listar.useQuery(undefined, { ...POLLING_TRABALHO, enabled: veProcessos });
  const assembleias = trpc.juridicoDemandas.listarAssembleias.useQuery({ status: "agendada" }, POLLING_TRABALHO);
  const publicacoes = trpc.pjePublicacoes.listar.useQuery({ lida: "nao_lidas", limite: 5, offset: 0 }, { ...POLLING_TRABALHO, enabled: vePublicacoes });

  const hoje = hojeLocal();
  const em7 = somarDias(hoje, 7);

  const itens = useMemo<Item[]>(() => {
    const lista: Item[] = [];
    for (const t of (tarefas.data ?? []) as TarefaTrabalho[]) {
      if (!aberta(t) || !t.prazo) continue;
      const dia = paraDia(t.prazo as any);
      lista.push({ chave: `t${t.id}`, tipo: "tarefa", dia, titulo: t.titulo, tarefaId: t.id, urgencia: nivelUrgencia(dia, hoje, em7),
        contexto: [t.demandaAssunto, t.demandaCondominioNome].filter(Boolean).join(" · ") });
    }
    for (const p of (prazos.data ?? []) as any[]) {
      if (p.status !== "pendente" && p.status !== "atrasado") continue;
      if (!admin && p.responsavelId && p.responsavelId !== user?.id) continue;
      const dia = paraDia(p.dataLimite);
      lista.push({ chave: `p${p.id}`, tipo: "prazo", dia, titulo: p.titulo, urgencia: nivelUrgencia(dia, hoje, em7),
        contexto: [p.condominioNome, p.responsavelNome].filter(Boolean).join(" · "),
        href: p.processoId ? `/admin/juridico/processos/${p.processoId}` : "/admin/juridico/prazos" });
    }
    for (const a of (assembleias.data ?? []) as any[]) {
      const dia = paraDia(a.data);
      if (dia < hoje) continue;
      lista.push({ chave: `a${a.id}`, tipo: "audiencia", dia, hora: a.hora, urgencia: nivelUrgencia(dia, hoje, em7),
        titulo: String(a.pauta ?? "").split("\n")[0]?.slice(0, 120) || "Assembleia",
        contexto: [a.condominioNome, a.endereco].filter(Boolean).join(" · "), href: "/admin/juridico/assembleias" });
    }
    return lista.sort((x, y) => (x.dia + (x.hora ?? "")).localeCompare(y.dia + (y.hora ?? "")));
  }, [tarefas.data, prazos.data, assembleias.data, hoje, em7, admin, user?.id]);

  const conta = (n: NivelUrgencia) => itens.filter(i => i.urgencia === n).length;
  const fazerAgora = itens.filter(i => i.urgencia === "vencido" || i.urgencia === "hoje");
  const semana = itens.filter(i => i.urgencia === "semana");
  const filtrados = filtro === "todos" ? null : itens.filter(i => i.urgencia === filtro);
  const emRevisao = ((tarefas.data ?? []) as TarefaTrabalho[]).filter(t => t.status === "em_revisao").length;
  const novasPublicacoes = (publicacoes.data as any)?.totalNaoLidas ?? 0;
  const carregando = tarefas.isLoading || (veProcessos && prazos.isLoading);

  const Linha = ({ item }: { item: Item }) => {
    const u = URGENCIA[item.urgencia];
    const tipo = TIPO_ITEM[item.tipo];
    const conteudo = (
      <div className={cn("group flex items-center gap-3 rounded-lg border-l-4 px-3 py-2.5 transition hover:bg-muted/60", u.barra)}>
        <div className="w-20 shrink-0">
          <p className={cn("text-xs font-semibold", u.texto)}>{item.urgencia === "hoje" ? "Hoje" : dataCurta(item.dia)}</p>
          {item.hora && <p className="text-xs text-muted-foreground">{item.hora}</p>}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{item.titulo}</p>
          {item.contexto && <p className="truncate text-xs text-muted-foreground">{item.contexto}</p>}
        </div>
        <span className={cn("hidden shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium sm:inline", tipo.fundo, tipo.texto)}>{tipo.label}</span>
        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition group-hover:opacity-100" />
      </div>
    );
    if (item.tarefaId) return <button className="block w-full text-left" onClick={() => setTarefaId(item.tarefaId!)}>{conteudo}</button>;
    return item.href ? <Link href={item.href}>{conteudo}</Link> : conteudo;
  };

  return (
    <div className="min-h-screen space-y-6 bg-background p-6">
      <CabecalhoPagina
        icone={Sun}
        cor="text-amber-500"
        titulo={`${saudacao()}${user?.name ? `, ${user.name.split(" ")[0]}` : ""}`}
        subtitulo={new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}
        acoes={
          <>
            <Link href="/admin/juridico/agenda"><Button variant="outline" size="sm"><CalendarDays className="mr-1 h-4 w-4" />Agenda</Button></Link>
            <Link href="/minhas-tarefas"><Button variant="outline" size="sm"><ListTodo className="mr-1 h-4 w-4" />Minhas tarefas</Button></Link>
            {veProcessos && <Link href="/admin/juridico/prazos"><Button size="sm"><Timer className="mr-1 h-4 w-4" />Novo prazo</Button></Link>}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Indicador rotulo="Vencidos" valor={conta("vencido")} icone={AlertTriangle} tom={URGENCIA.vencido} ativo={filtro === "vencido"} onClick={() => setFiltro(f => (f === "vencido" ? "todos" : "vencido"))} />
        <Indicador rotulo="Vencem hoje" valor={conta("hoje")} icone={CalendarClock} tom={URGENCIA.hoje} ativo={filtro === "hoje"} onClick={() => setFiltro(f => (f === "hoje" ? "todos" : "hoje"))} />
        <Indicador rotulo="Próximos 7 dias" valor={conta("semana")} icone={CalendarDays} tom={URGENCIA.semana} ativo={filtro === "semana"} onClick={() => setFiltro(f => (f === "semana" ? "todos" : "semana"))} />
        <Indicador rotulo="Em revisão" valor={emRevisao} icone={ClipboardCheck} tom={TIPO_ITEM.tarefa} />
        {vePublicacoes ? (
          <Link href="/admin/juridico/publicacoes"><Indicador rotulo="Publicações não lidas" valor={novasPublicacoes} icone={Newspaper} tom={TIPO_ITEM.publicacao} onClick={() => undefined} /></Link>
        ) : (
          <Indicador rotulo="Audiências e assembleias" valor={itens.filter(i => i.tipo === "audiencia").length} icone={Gavel} tom={TIPO_ITEM.audiencia} />
        )}
      </div>

      {carregando ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Carregando seu dia…</p>
      ) : filtrados ? (
        <Secao titulo={`${URGENCIA[filtro as NivelUrgencia].label} (${filtrados.length})`} acao={<Button variant="ghost" size="sm" onClick={() => setFiltro("todos")}>Ver tudo</Button>}>
          {filtrados.length ? filtrados.map(i => <Linha key={i.chave} item={i} />) : <Vazio>Nada aqui.</Vazio>}
        </Secao>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
          <div className="space-y-6">
            <Secao titulo="Fazer agora" icone={AlertTriangle}>
              {fazerAgora.length ? fazerAgora.map(i => <Linha key={i.chave} item={i} />) : (
                <Vazio><CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-500" />Nada vencido nem vencendo hoje.</Vazio>
              )}
            </Secao>
            <Secao titulo="Próximos 7 dias" icone={CalendarDays} acao={<Link href="/admin/juridico/agenda" className="text-xs text-primary hover:underline dark:text-sky-300">Abrir agenda</Link>}>
              {semana.length ? semana.map(i => <Linha key={i.chave} item={i} />) : <Vazio>Semana livre por enquanto.</Vazio>}
            </Secao>
          </div>
          <div className="space-y-6">
            {vePublicacoes && (
              <Secao titulo="Publicações não lidas" icone={Newspaper} acao={<Link href="/admin/juridico/publicacoes" className="text-xs text-primary hover:underline dark:text-sky-300">Ver todas</Link>}>
                {((publicacoes.data as any)?.publicacoes ?? []).length === 0 ? <Vazio>Nenhuma publicação nova.</Vazio> :
                  ((publicacoes.data as any).publicacoes as any[]).map(p => (
                    <Link key={p.id} href={`/admin/juridico/publicacoes/${p.id}`}>
                      <div className="rounded-lg px-3 py-2.5 transition hover:bg-muted/60">
                        <p className="truncate text-sm font-medium text-foreground">{p.tipoComunicacao || "Publicação"} · {p.numeroProcessoMascara || p.numeroProcesso}</p>
                        <p className="truncate text-xs text-muted-foreground">{p.siglaTribunal} · {p.nomeOrgao} · {String(p.dataDisponibilizacao).split("-").reverse().join("/")}</p>
                      </div>
                    </Link>
                  ))}
              </Secao>
            )}
            <Secao titulo="Atalhos" icone={Scale}>
              <div className="grid grid-cols-2 gap-2 p-1">
                {[
                  { href: "/admin/juridico/processos", label: "Processos", icon: Scale, ok: veProcessos },
                  { href: "/admin/juridico/prazos", label: "Prazos", icon: Timer, ok: veProcessos },
                  { href: "/admin/juridico", label: "Demandas", icon: ListTodo, ok: true },
                  { href: "/admin/juridico/fluxos-tarefas", label: "Fluxos de tarefas", icon: ClipboardCheck, ok: true },
                ].filter(a => a.ok).map(a => (
                  <Link key={a.href} href={a.href}>
                    <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-foreground transition hover:border-primary/40 hover:bg-muted/50">
                      <a.icon className="h-4 w-4 text-muted-foreground" />{a.label}
                    </div>
                  </Link>
                ))}
              </div>
            </Secao>
          </div>
        </div>
      )}

      {tarefaId != null && <TarefaPainel key={tarefaId} tarefaId={tarefaId} onClose={() => setTarefaId(null)} />}
    </div>
  );
}
