import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Building2,
  Users,
  UserCircle,
  FileText,
  AlertCircle,
  BarChart3,
  Phone,
  HandshakeIcon,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Upload,
  Calendar,
  Zap,
  History as HistoryIcon,
  Landmark,
  ClipboardList,
  Settings,
  Briefcase,
  Bot,
  FolderOpen,
  PhoneCall,
  PhoneIncoming,
  Download,
  Sun,
  Moon,
  LogOut,
  Shield,
  TrendingUp,
  Trash2,
  ScrollText,
  Scale,
  MessageSquare,
  Plus,
  Kanban,
  BarChart2,
  UserCog,
  KeyRound,
  Mail,
  MessageCircle,
  Headphones,
  GitBranch,
  Timer,
  Search,
  Bell,
  Settings2,
  Newspaper,
  AlertTriangle,
  Activity,
  ListTodo,
  Workflow,
  CalendarDays,
  LifeBuoy,
  X,
} from "lucide-react";
import { Button } from "./ui/button";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "./ui/command";
import { useSidebarContext } from "./Layout";
import { useTheme } from "@/contexts/ThemeContext";
import { useState, useEffect, useRef, Fragment } from "react";
import { trpc } from "@/lib/trpc";
import { usePermissions, type Modulo } from "@/hooks/usePermissions";

interface MenuItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: string[];
  /** Submódulo RBAC: se definido, o item só aparece para colaborador/advogado se tiver permissão */
  rbacModulo?: string;
}

interface SubGroup {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: string[];
  items: MenuItem[];
  rbacModulo?: string;
}

interface MenuGroup {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: string[];
  items: MenuItem[];
  modulo?: string; // se definido, só aparece quando esse módulo está ativo no condomínio
  subGroups?: SubGroup[]; // sub-grupos aninhados (nível 3)
}

const menuGroups: MenuGroup[] = [
  // ── Visão Geral (item único por role, sem grupo colapsável) ──
  // tratado separadamente abaixo

  // ── Chamados (síndicos/condomínios ↔ escritório) ──
  {
    label: "Chamados",
    icon: LifeBuoy,
    roles: ["admin", "sindico", "cobrador", "colaborador", "advogado"],
    items: [
      { label: "Central de Chamados", href: "/chamados", icon: LifeBuoy, roles: ["admin", "cobrador", "colaborador", "advogado"], rbacModulo: "chamados" },
      { label: "Meus chamados", href: "/chamados", icon: LifeBuoy, roles: ["sindico"] },
    ],
  },

  // ── Configurações ──
  {
    label: "Configurações",
    icon: Settings,
    roles: ["admin"],
    items: [
      { label: "Condomínios", href: "/admin/condominios", icon: Building2, roles: ["admin"] },
      { label: "Usuários e Perfis", href: "/admin/usuarios", icon: UserCog, roles: ["admin"] },
      { label: "Modelos de Documentos", href: "/modelos-documento", icon: ScrollText, roles: ["admin", "cobrador", "colaborador", "advogado"], rbacModulo: "modelos_documento" },
      { label: "Índices de correção", href: "/configuracoes/indices", icon: TrendingUp, roles: ["admin"] },
      { label: "Exclusão em massa", href: "/admin/exclusao-em-massa", icon: Trash2, roles: ["admin"] },
      { label: "Configuração de E-mail", href: "/admin/email-config", icon: Mail, roles: ["admin"] },
      { label: "Auditoria do Sistema", href: "/admin/auditoria", icon: Shield, roles: ["admin"] },
      { label: "Agendamentos", href: "/admin/agendamentos", icon: Timer, roles: ["admin"] },
    ],
  },

  // ── Cobrança ──
  {
    label: "Cobrança",
    icon: Briefcase,
    roles: ["admin", "sindico", "cobrador", "colaborador", "advogado"],
    // modulo removido: controle granular agora é feito por item via rbacModulo
    items: [
      { label: "Operações", href: "/operacoes", icon: PhoneCall, roles: ["admin", "cobrador", "colaborador", "advogado"], rbacModulo: "cobrancas" },
      { label: "Tarefas da cobrança", href: "/cobranca/tarefas", icon: ListTodo, roles: ["admin", "cobrador", "colaborador", "advogado"], rbacModulo: "cobrancas" },
      { label: "Devedores", href: "/devedores", icon: UserCircle, roles: ["admin", "sindico", "cobrador", "colaborador", "advogado"], rbacModulo: "devedores" },
      { label: "Acordos", href: "/acordos", icon: HandshakeIcon, roles: ["admin", "sindico", "cobrador", "colaborador", "advogado"], rbacModulo: "acordos" },
      { label: "Vencimentos Próximos", href: "/vencimentos", icon: Calendar, roles: ["admin", "sindico", "cobrador", "colaborador", "advogado"], rbacModulo: "cobrancas" },
      { label: "Alertas de Inadimplência", href: "/alertas-inadimplencia", icon: AlertTriangle, roles: ["admin", "cobrador", "colaborador", "advogado"], rbacModulo: "cobrancas" },
      { label: "Histórico de Contatos", href: "/tentativas", icon: Phone, roles: ["admin", "sindico", "cobrador", "colaborador", "advogado"], rbacModulo: "tentativas" },
    ],
  },

  // ── Jurídico ──
  {
    label: "Jurídico",
    icon: Scale,
    roles: ["admin", "colaborador", "advogado"],
    modulo: "juridico",
    items: [], // items vazios — navegação via subGroups
    subGroups: [
      // Menu jurídico em 4 grupos: o dia a dia primeiro, configurações por último.
      {
        label: "Hoje",
        icon: Sun,
        roles: ["admin", "colaborador", "advogado"],
        items: [
          { label: "Meu dia", href: "/juridico/hoje", icon: Sun, roles: ["admin", "colaborador", "advogado"] },
          { label: "Agenda", href: "/admin/juridico/agenda", icon: CalendarDays, roles: ["admin", "colaborador", "advogado"], rbacModulo: "juridico_demandas" },
          { label: "Minhas tarefas", href: "/minhas-tarefas", icon: ListTodo, roles: ["admin", "colaborador", "advogado"], rbacModulo: "juridico_demandas" },
          { label: "Dashboard Jurídico", href: "/admin/juridico/dashboard", icon: BarChart2, roles: ["admin"] },
        ],
      },
      {
        label: "Trabalho",
        icon: FolderOpen,
        roles: ["admin", "colaborador", "advogado"],
        rbacModulo: "juridico_demandas",
        items: [
          { label: "Demandas", href: "/admin/juridico", icon: FileText, roles: ["admin", "colaborador", "advogado"], rbacModulo: "juridico_demandas" },
          { label: "Kanban de demandas", href: "/admin/juridico/kanban", icon: Kanban, roles: ["admin", "colaborador", "advogado"], rbacModulo: "juridico_demandas" },
          { label: "Assembleias", href: "/admin/juridico/assembleias", icon: Calendar, roles: ["admin", "colaborador", "advogado"], rbacModulo: "juridico_assembleias" },
          { label: "Condomínios jurídicos", href: "/admin/juridico/condominios", icon: Building2, roles: ["admin"] },
        ],
      },
      {
        label: "Processos",
        icon: Scale,
        roles: ["admin", "colaborador", "advogado"],
        items: [
          { label: "Processos judiciais", href: "/admin/juridico/processos", icon: Scale, roles: ["admin", "advogado", "colaborador"], rbacModulo: "juridico_processos" },
          { label: "Prazos", href: "/admin/juridico/prazos", icon: Timer, roles: ["admin", "advogado", "colaborador"], rbacModulo: "juridico_prazos" },
          { label: "Publicações", href: "/admin/juridico/publicacoes", icon: Newspaper, roles: ["admin", "colaborador", "advogado"], rbacModulo: "juridico_publicacoes" },
          { label: "Intimações (MNI)", href: "/admin/juridico/intimacoes", icon: Bell, roles: ["admin", "colaborador", "advogado"], rbacModulo: "juridico_intimacoes" },
          { label: "Monitoramento DOERJ", href: "/doerj", icon: Newspaper, roles: ["admin", "advogado"] },
          { label: "Busca por advogado", href: "/admin/juridico/busca-advogado", icon: Search, roles: ["admin"] },
        ],
      },
      {
        label: "Configurações",
        icon: Settings2,
        roles: ["admin", "colaborador", "advogado"],
        items: [
          { label: "Fluxos de tarefas", href: "/admin/juridico/fluxos-tarefas", icon: Workflow, roles: ["admin", "colaborador", "advogado"], rbacModulo: "juridico_demandas" },
          { label: "Configurações MNI", href: "/admin/juridico/mni-config", icon: Settings2, roles: ["admin", "colaborador", "advogado"], rbacModulo: "juridico_config" },
        ],
      },
    ],
  },

  // ── Automação ──
  {
    label: "Automação",
    icon: Bot,
    roles: ["admin", "colaborador"],
    items: [
      { label: "Régua de Cobrança", href: "/admin/regua-cobranca", icon: Zap, roles: ["admin", "colaborador"], rbacModulo: "automacao" },
      { label: "E-mails enviados", href: "/admin/emails-enviados", icon: Mail, roles: ["admin"] },
      { label: "Histórico de Disparos", href: "/admin/historico-disparos", icon: HistoryIcon, roles: ["admin", "colaborador"], rbacModulo: "automacao" },
    ],
  },

  // ── Banco ──
  {
    label: "Banco",
    icon: Landmark,
    roles: ["admin", "colaborador"],
    items: [
      { label: "Configuração de Boleto", href: "/admin/configuracao-boleto", icon: Settings, roles: ["admin"] },
      { label: "Remessa CNAB 240", href: "/admin/cnab240", icon: FolderOpen, roles: ["admin", "colaborador"], rbacModulo: "banco" },
      { label: "Retorno CNAB 240", href: "/admin/retorno-cnab", icon: Download, roles: ["admin", "colaborador"], rbacModulo: "banco" },
      { label: "BTG — Configuração", href: "/configuracoes/btg", icon: Settings, roles: ["admin"] },
      { label: "Remessas BTG", href: "/admin/remessas-btg", icon: Upload, roles: ["admin"] },
      { label: "BTG — Conciliação", href: "/admin/btg-conciliacao", icon: Landmark, roles: ["admin"] },
    ],
  },

  // ── Importações ──
  {
    label: "Importações",
    icon: Download,
    roles: ["admin", "colaborador"],
    items: [
      { label: "Importar Devedores", href: "/admin/importar-devedores", icon: Upload, roles: ["admin", "colaborador"], rbacModulo: "importacoes" },
      { label: "Importar Condomínios", href: "/admin/importar-condominios", icon: Building2, roles: ["admin"] },
      { label: "Histórico de Importações", href: "/admin/historico-importacoes", icon: ClipboardList, roles: ["admin", "colaborador"], rbacModulo: "importacoes" },
    ],
  },

  // ── WhatsApp ──
  {
    label: "WhatsApp",
    icon: MessageCircle,
    roles: ["admin", "cobrador", "colaborador"],
    items: [
      { label: "Central de Atendimento", href: "/atendimento", icon: Headphones, roles: ["admin", "cobrador", "colaborador"], rbacModulo: "whatsapp" },
      { label: "Grupos WhatsApp", href: "/whatsapp/grupos", icon: Users, roles: ["admin"] },
      { label: "Configurar Instâncias", href: "/configuracoes/whatsapp", icon: Settings, roles: ["admin"] },
      { label: "Fila de Envio", href: "/configuracoes/whatsapp-fila", icon: Activity, roles: ["admin"] },
      { label: "Config. Atendimento", href: "/configuracoes/atendimento", icon: Settings, roles: ["admin"] },
      { label: "Fluxos de Atendimento", href: "/configuracoes/fluxos", icon: GitBranch, roles: ["admin"] },
    ],
  },

  // ── Relatórios ──
  {
    label: "Relatórios",
    icon: BarChart3,
    roles: ["admin", "colaborador"],
    items: [], // navegação via subGroups
    subGroups: [
      {
        label: "Relatórios de Cobrança",
        icon: FileText,
        roles: ["admin", "colaborador"],
        items: [
          { label: "Painel de Relatórios", href: "/relatorios", icon: BarChart3, roles: ["admin", "colaborador"], rbacModulo: "relatorios" },
        ],
      },
      {
        label: "Relatórios de Produtividade",
        icon: BarChart3,
        roles: ["admin"],
        items: [
          { label: "Produtividade", href: "/admin/relatorios/produtividade", icon: Users, roles: ["admin"] },
        ],
      },
      {
        label: "Centro de Inteligência",
        icon: TrendingUp,
        roles: ["admin"],
        items: [
          { label: "Dashboard Executivo", href: "/admin/executivo", icon: TrendingUp, roles: ["admin"] },
        ],
      },
    ],
  },
];

// Itens de dashboard (um por role, aparecem sem grupo)
const dashboardItems: MenuItem[] = [
  { label: "Dashboard Admin", href: "/admin/dashboard", icon: LayoutDashboard, roles: ["admin"] },
  { label: "Dashboard Síndico", href: "/sindico/dashboard", icon: LayoutDashboard, roles: ["sindico"] },
  { label: "Dashboard Cobrador", href: "/cobrador/dashboard", icon: LayoutDashboard, roles: ["cobrador"] },
  { label: "Meu Painel", href: "/colaborador/dashboard", icon: LayoutDashboard, roles: ["colaborador"] },
  { label: "Painel Jurídico", href: "/advogado/dashboard", icon: LayoutDashboard, roles: ["advogado"] },
];

/** Busca sem diferenciar maiúsculas e acentos ("juridico" acha "Jurídico"). */
const normalizar = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Ordem e blocos do menu: o que se usa no dia a dia primeiro, a gestão depois. */
const BLOCOS: Array<{ titulo: string; grupos: string[] }> = [
  { titulo: "Dia a dia", grupos: ["Cobrança", "Jurídico", "Chamados", "WhatsApp"] },
  { titulo: "Gestão", grupos: ["Automação", "Banco", "Importações", "Relatórios", "Configurações"] },
];
const posicaoGrupo = (label: string) => {
  const i = BLOCOS.flatMap((b) => b.grupos).indexOf(label);
  return i === -1 ? 99 : i;
};
const blocoDoGrupo = (label: string) => BLOCOS.find((b) => b.grupos.includes(label))?.titulo ?? "Gestão";

type TomContador = "vencido" | "hoje" | "neutro";
type ContadorMenu = { n: number; tom: TomContador; dica: string };
const PESO_TOM: Record<TomContador, number> = { vencido: 3, hoje: 2, neutro: 1 };
const CLASSE_TOM: Record<TomContador, string> = {
  vencido: "bg-st-critico/12 text-st-critico",
  hoje: "bg-st-vencendo/15 text-st-vencendo",
  neutro: "bg-muted text-muted-foreground",
};

/** Soma os contadores de várias telas, com o tom da mais urgente. */
function somarContadores(lista: Array<ContadorMenu | undefined>): ContadorMenu | undefined {
  const validos = lista.filter((c): c is ContadorMenu => !!c);
  if (!validos.length) return undefined;
  const tom = validos.reduce((t, c) => (PESO_TOM[c.tom] > PESO_TOM[t] ? c.tom : t), validos[0].tom);
  return { n: validos.reduce((s, c) => s + c.n, 0), tom, dica: validos.map((c) => c.dica).join("; ") };
}

/** Número de pendências ao lado de uma tela ou grupo. */
function Contagem({ c, className }: { c?: ContadorMenu; className?: string }) {
  if (!c) return null;
  return (
    <span
      title={c.dica}
      className={cn("ml-auto shrink-0 rounded-full px-1.5 py-px text-[11px] font-semibold leading-4 tabular-nums", CLASSE_TOM[c.tom], className)}
    >
      <span aria-hidden="true">{c.n > 99 ? "99+" : c.n}</span>
      <span className="sr-only">{c.dica}</span>
    </span>
  );
}

export default function Sidebar() {
  const { user, logout } = useAuth();
  const [location, navigate] = useLocation();
  const { collapsed, setCollapsed, mobile, mobileOpen, setMobileOpen } = useSidebarContext();
  const { theme, toggleTheme } = useTheme();

  // Buscar módulos ativos do condomínio do usuário
  const { data: modulosAtivos } = trpc.condominios.getModulosAtivos.useQuery(
    { condominioId: user?.condominioId ?? undefined },
    { enabled: !!user, staleTime: 5 * 60 * 1000 }
  );
  // Pendências por tela (números ao lado dos itens). Atualiza a cada 2 minutos.
  const { data: contadores } = trpc.menu.contadores.useQuery(undefined, {
    enabled: !!user,
    staleTime: 60 * 1000,
    refetchInterval: 2 * 60 * 1000,
  });
  const contadorDe = (href: string) => (contadores as Record<string, ContadorMenu> | undefined)?.[href];

  // Admin sempre vê todos os módulos (independente de ter ou não condominioId)
  // Advogado sempre vê o módulo jurídico independentemente do condomínio
  const modulosEfetivos = user?.role === "admin"
    ? ["cobranca", "juridico", "automacao", "banco", "relatorios"]
    : user?.role === "advogado"
    ? ["juridico", ...(modulosAtivos ?? [])]
    : (modulosAtivos ?? ["cobranca"]);

  // Permissões RBAC do colaborador logado
  const { can, profileLabel } = usePermissions();

  // Verifica se o colaborador/advogado tem permissão de visualizar um módulo
  const colaboradorPodeVer = (modulo: string) => {
    // Para roles com bypass total, sempre permitir
    if (user?.role === "admin" || user?.role === "sindico" || user?.role === "cobrador") return true;
    return can(modulo as Modulo, "visualizar");
  };

  // Estado de abertura de cada grupo — persiste no localStorage
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem("sidebar-open-groups");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Abrir automaticamente o grupo/sub-grupo que contém a rota ativa
  useEffect(() => {
    if (!user) return;
    const autoOpen: Record<string, boolean> = {};
    menuGroups.forEach((group) => {
      const hasActive = group.items.some(
        (item) => location === item.href || location.startsWith(item.href + "/")
      );
      // Verificar sub-grupos
      if (group.subGroups) {
        group.subGroups.forEach((sg) => {
          const sgActive = sg.items.some(
            (item) => location === item.href || location.startsWith(item.href + "/")
          );
          if (sgActive) {
            autoOpen[group.label] = true;
          }
        });
      }
      if (hasActive) autoOpen[group.label] = true;
    });
    if (Object.keys(autoOpen).length > 0) {
      setOpenGroups((prev) => {
        const next = { ...prev, ...autoOpen };
        localStorage.setItem("sidebar-open-groups", JSON.stringify(next));
        return next;
      });
    }
  }, [location, user]);

  // Busca rápida de telas (Ctrl+K / ⌘K)
  const [buscaAberta, setBuscaAberta] = useState(false);
  // Ao fechar sem escolher tela, o foco volta ao botão "Buscar tela" (navegação por teclado).
  const botaoBuscaRef = useRef<HTMLButtonElement>(null);
  const navegouPelaBusca = useRef(false);
  const buscaJaAbriu = useRef(false);
  useEffect(() => {
    if (buscaAberta) { buscaJaAbriu.current = true; navegouPelaBusca.current = false; return; }
    if (!buscaJaAbriu.current || navegouPelaBusca.current) return;
    const id = window.setTimeout(() => {
      const botao = botaoBuscaRef.current;
      if (botao && botao.offsetParent !== null) botao.focus();
    }, 0);
    return () => window.clearTimeout(id);
  }, [buscaAberta]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setBuscaAberta((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!user) return null;

  const itemVisivel = (item: { roles: string[]; rbacModulo?: string }) => {
    if (!item.roles.includes(user.role)) return false;
    if ((user.role === "colaborador" || user.role === "advogado") && item.rbacModulo) {
      return colaboradorPodeVer(item.rbacModulo);
    }
    return true;
  };

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [label]: !prev[label] };
      localStorage.setItem("sidebar-open-groups", JSON.stringify(next));
      return next;
    });
  };

  const isItemActive = (href: string) =>
    location === href ||
    // "/admin/juridico" é a lista de demandas: não deve acender em todas as telas jurídicas.
    (href === "/admin/juridico" ? location.startsWith("/admin/juridico/demanda/") : location.startsWith(href + "/")) ||
    // Perfis de acesso é uma aba da tela "Usuários e Perfis"
    (href === "/admin/usuarios" && location.startsWith("/admin/perfis"));

  const isGroupActive = (group: MenuGroup) =>
    group.items.some((item) => isItemActive(item.href)) ||
    (group.subGroups ?? []).some((sg) => sg.items.some((item) => isItemActive(item.href)));

  /** Telas do grupo que este usuário vê (itens diretos e de sub-grupos), sem repetir rota. */
  const telasDoGrupo = (group: MenuGroup) => {
    const subs = (group.subGroups ?? [])
      .filter((sg) => sg.roles.includes(user.role))
      .filter((sg) => !((user.role === "colaborador" || user.role === "advogado") && sg.rbacModulo) || colaboradorPodeVer(sg.rbacModulo!))
      .flatMap((sg) => sg.items.filter(itemVisivel));
    const vistos = new Set<string>();
    return [...subs, ...group.items.filter(itemVisivel)].filter((i) => (vistos.has(i.href) ? false : (vistos.add(i.href), true)));
  };

  // Dashboard item para o role atual
  const dashboardItem = dashboardItems.find((d) => d.roles.includes(user.role));

  // Telas que o usuário pode abrir, para a busca rápida
  const gruposVisiveis = menuGroups
    .filter((group) => group.roles.includes(user.role))
    .filter((group) => !group.modulo || modulosEfetivos.includes(group.modulo))
    .filter((group) => !group.modulo || group.modulo === "juridico" || colaboradorPodeVer(group.modulo));
  const atalhos = gruposVisiveis
    .map((group) => {
      const itens = [
        ...(group.subGroups ?? [])
          .filter((sg) => sg.roles.includes(user.role) && (!sg.rbacModulo || itemVisivel({ roles: sg.roles, rbacModulo: sg.rbacModulo })))
          .flatMap((sg) => sg.items.filter(itemVisivel)),
        ...group.items.filter(itemVisivel),
      ];
      // a mesma rota pode aparecer duas vezes no menu (ex.: chamados)
      const vistos = new Set<string>();
      return { label: group.label, itens: itens.filter((i) => (vistos.has(i.href) ? false : (vistos.add(i.href), true))) };
    })
    .filter((g) => g.itens.length > 0);

  const abrirTela = (href: string) => {
    navegouPelaBusca.current = true;
    setBuscaAberta(false);
    navigate(href);
  };

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 h-screen bg-card border-r border-border transition-all duration-300 z-40 flex flex-col",
        collapsed ? "w-16" : "w-64",
        mobile && (mobileOpen ? "translate-x-0 shadow-xl" : "-translate-x-full invisible")
      )}
    >
      {/* Header */}
      <div className="h-16 flex items-center justify-between px-4 border-b border-border">
        {!collapsed && (
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
              style={{ fontFamily: "'Playfair Display', serif" }}
            >
              GS
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-semibold text-primary">Gomes & Silva</span>
              <span className="block truncate text-xs text-muted-foreground">Cobrança e jurídico</span>
            </span>
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => (mobile ? setMobileOpen(false) : setCollapsed(!collapsed))}
          className="ml-auto flex-shrink-0"
          aria-label={mobile ? "Fechar menu" : collapsed ? "Expandir menu" : "Recolher menu"}
        >
          {mobile ? (
            <X className="h-4 w-4" />
          ) : collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </Button>
      </div>

      {/* Busca rápida */}
      <div className="px-2 pt-3">
        <button
          type="button"
          ref={botaoBuscaRef}
          onClick={() => setBuscaAberta(true)}
          className={cn(
            "w-full flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
            collapsed && "justify-center px-0"
          )}
          title="Buscar tela (Ctrl+K)"
          aria-label={collapsed ? "Buscar tela" : undefined}
          aria-keyshortcuts="Control+K Meta+K"
        >
          <Search className="h-4 w-4 flex-shrink-0" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">Buscar tela</span>
              <kbd className="hidden md:inline rounded border border-border px-1.5 text-[11px] font-medium">Ctrl K</kbd>
            </>
          )}
        </button>
      </div>
      <CommandDialog
        open={buscaAberta}
        onOpenChange={setBuscaAberta}
        title="Buscar tela"
        description="Digite o nome da tela que quer abrir"
        filter={(value, busca) => (normalizar(value).includes(normalizar(busca)) ? 1 : 0)}
      >
        <CommandInput placeholder="Digite o nome da tela, por exemplo Acordos" />
        <CommandList>
          <CommandEmpty>Nenhuma tela com esse nome.</CommandEmpty>
          {dashboardItem && (
            <CommandGroup heading="Início">
              <CommandItem value={dashboardItem.label} onSelect={() => abrirTela(dashboardItem.href)}>
                <dashboardItem.icon className="h-4 w-4" />
                {dashboardItem.label}
              </CommandItem>
            </CommandGroup>
          )}
          {atalhos.map((g) => (
            <CommandGroup key={g.label} heading={g.label}>
              {g.itens.map((item) => (
                <CommandItem key={item.href + item.label} value={`${g.label} ${item.label}`} onSelect={() => abrirTela(item.href)}>
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </CommandDialog>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-3">
        <ul className="space-y-0.5 px-2">

          {/* Dashboard — item direto sem grupo */}
          {dashboardItem && (() => {
            const Icon = dashboardItem.icon;
            const active = isItemActive(dashboardItem.href);
            return (
              <li key={dashboardItem.href} className="mb-2">
                <Link
                  href={dashboardItem.href}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors",
                    "hover:bg-muted",
                    active && "bg-accent text-accent-foreground font-semibold hover:bg-accent",
                    collapsed && "justify-center"
                  )}
                  title={collapsed ? dashboardItem.label : undefined}
                >
                  <Icon className="h-5 w-5 flex-shrink-0" />
                  {!collapsed && (
                    <span className="text-sm">{dashboardItem.label}</span>
                  )}
                </Link>
              </li>
            );
          })()}

          {/* Grupos colapsáveis */}
          {[...menuGroups]
            .sort((a, b) => posicaoGrupo(a.label) - posicaoGrupo(b.label))
            .filter((group) => group.roles.includes(user.role))
            .filter((group) => !group.modulo || modulosEfetivos.includes(group.modulo))
            // Para colaborador: filtrar grupos pelo módulo RBAC
            .filter((group) => !group.modulo || (group.modulo === "juridico" ? group.subGroups?.some((sg) => sg.items.some((item) => item.roles.includes(user.role) && (!item.rbacModulo || colaboradorPodeVer(item.rbacModulo)))) : colaboradorPodeVer(group.modulo)))
            .filter((group) => telasDoGrupo(group).length > 0)
            .map((group, indice, lista) => {
              const GroupIcon = group.icon;
              const bloco = blocoDoGrupo(group.label);
              const abreBloco = indice === 0 || blocoDoGrupo(lista[indice - 1].label) !== bloco;
              const contadorGrupo = somarContadores(telasDoGrupo(group).map((i) => contadorDe(i.href)));
              const isOpen = openGroups[group.label] ?? false;
              const groupActive = isGroupActive(group);

              // Filtrar itens do grupo pelo role e pelo submódulo RBAC
              const visibleItems = group.items.filter((item) => {
                if (!item.roles.includes(user.role)) return false;
                // Para colaborador e advogado: verificar permissão RBAC por item
                if ((user.role === "colaborador" || user.role === "advogado") && item.rbacModulo) {
                  return colaboradorPodeVer(item.rbacModulo);
                }
                return true;
              });
              // Verificar se o grupo tem sub-grupos com itens visíveis
              const hasVisibleSubGroups = group.subGroups && group.subGroups.some((sg) =>
                sg.roles.includes(user.role) &&
                sg.items.some((item) => {
                  if (!item.roles.includes(user.role)) return false;
                  if ((user.role === "colaborador" || user.role === "advogado") && item.rbacModulo) {
                    return colaboradorPodeVer(item.rbacModulo);
                  }
                  return true;
                })
              );
              if (visibleItems.length === 0 && !hasVisibleSubGroups) return null;

              return (
                <Fragment key={group.label}>
                {abreBloco && (
                  collapsed ? (
                    <li aria-hidden="true" className="mx-3 my-2 border-t border-border" />
                  ) : (
                    <li className="px-3 pt-4 pb-1 text-xs font-medium text-muted-foreground">{bloco}</li>
                  )
                )}
                <li className="mb-0.5">
                  {/* Cabeçalho do grupo */}
                  <button
                    onClick={() => !collapsed && toggleGroup(group.label)}
                    aria-expanded={collapsed ? undefined : isOpen}
                    className={cn(
                      "relative w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors text-left",
                      "hover:bg-muted",
                      groupActive && "text-primary font-semibold",
                      collapsed && "justify-center"
                    )}
                    title={collapsed ? (contadorGrupo ? `${group.label}: ${contadorGrupo.dica}` : group.label) : undefined}
                  >
                    <GroupIcon className={cn(
                      "h-5 w-5 flex-shrink-0",
                      groupActive ? "text-primary" : "text-muted-foreground"
                    )} />
                    {collapsed && contadorGrupo && contadorGrupo.tom !== "neutro" && (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "absolute right-2.5 top-1.5 h-2 w-2 rounded-full ring-2 ring-card",
                          contadorGrupo.tom === "vencido" ? "bg-st-critico" : "bg-st-vencendo",
                        )}
                      />
                    )}
                    {!collapsed && (
                      <>
                        <span className="text-sm flex-1">{group.label}</span>
                        {!isOpen && <Contagem c={contadorGrupo} />}
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 flex-shrink-0 transition-transform duration-200 text-muted-foreground",
                            isOpen && "rotate-180"
                          )}
                        />
                      </>
                    )}
                  </button>

                  {/* Submenus ou Sub-grupos aninhados */}
                  {!collapsed && isOpen && (
                    <ul className="mt-0.5 ml-3 pl-3 border-l border-border space-y-0.5">
                      {/* Sub-grupos aninhados (nível 3) */}
                      {group.subGroups && group.subGroups
                        .filter((sg) => sg.roles.includes(user.role))
                        .filter((sg) => {
                          if ((user.role === "colaborador" || user.role === "advogado") && sg.rbacModulo) {
                            return colaboradorPodeVer(sg.rbacModulo);
                          }
                          return true;
                        })
                        .map((sg) => {
                          const sgKey = `${group.label}::${sg.label}`;
                          const sgVisibleItems = sg.items.filter((item) => {
                            if (!item.roles.includes(user.role)) return false;
                            if ((user.role === "colaborador" || user.role === "advogado") && item.rbacModulo) {
                              return colaboradorPodeVer(item.rbacModulo);
                            }
                            return true;
                          });
                          if (sgVisibleItems.length === 0) return null;
                          // Dois níveis só: o sub-grupo vira um título de seção dentro do grupo.
                          return (
                            <Fragment key={sgKey}>
                              <li className="px-2.5 pt-2.5 pb-0.5 text-xs font-medium text-muted-foreground" aria-hidden>
                                {sg.label}
                              </li>
                              {sgVisibleItems.map((item) => {
                                const ItemIcon = item.icon;
                                const active = isItemActive(item.href);
                                return (
                                  <li key={item.href}>
                                    <Link
                                      href={item.href}
                                      aria-current={active ? "page" : undefined}
                                      className={cn(
                                        "flex items-center gap-2.5 px-2.5 py-2 rounded-lg transition-colors",
                                        "hover:bg-muted",
                                        active && "bg-accent text-accent-foreground font-semibold hover:bg-accent"
                                      )}
                                    >
                                      <ItemIcon className="h-4 w-4 flex-shrink-0" />
                                      <span className="text-sm min-w-0">{item.label}</span>
                                      <Contagem c={contadorDe(item.href)} />
                                    </Link>
                                  </li>
                                );
                              })}
                            </Fragment>
                          );
                        })
                      }
                      {/* Itens diretos do grupo (sem sub-grupos) */}
                      {visibleItems.map((item) => {
                        const ItemIcon = item.icon;
                        const active = isItemActive(item.href);
                        return (
                          <li key={item.href}>
                            <Link
                              href={item.href}
                              aria-current={active ? "page" : undefined}
                              className={cn(
                                "flex items-center gap-2.5 px-2.5 py-2 rounded-lg transition-colors",
                                "hover:bg-muted",
                                active && "bg-accent text-accent-foreground font-semibold hover:bg-accent"
                              )}
                            >
                              <ItemIcon className="h-4 w-4 flex-shrink-0" />
                              <span className="text-sm min-w-0">{item.label}</span>
                              <Contagem c={contadorDe(item.href)} />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {/* No modo colapsado: tooltip com submenus ao hover (via title no botão) */}
                </li>
                </Fragment>
              );
            })}
        </ul>
      </nav>

      {/* User Info + Theme Toggle + Logout */}
      <div className="border-t border-border p-3 space-y-2">
        {/* Botão de tema */}
        <button
          onClick={toggleTheme}
          title={theme === "dark" ? "Mudar para o modo claro" : "Mudar para o modo escuro"}
          className={cn(
            "w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors text-sm",
            "hover:bg-muted text-muted-foreground",
            collapsed && "justify-center"
          )}
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4 flex-shrink-0 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4 flex-shrink-0 text-slate-500" />
          )}
          {!collapsed && (
            <span className="font-medium">
              {theme === "dark" ? "Modo claro" : "Modo escuro"}
            </span>
          )}
        </button>

        {/* Usuário + Logout */}
        <div className={cn("flex items-center gap-2 rounded-lg", !collapsed && "bg-muted/60 p-1.5", collapsed && "justify-center")}>
          <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
            <span className="text-sm font-medium text-primary">
              {user.name?.charAt(0).toUpperCase() || "U"}
            </span>
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{user.name}</p>
              <p className="text-xs text-muted-foreground truncate">
                {user.role === "admin" && "Administrador"}
                {user.role === "sindico" && "Síndico"}
                {user.role === "cobrador" && "Cobrador"}
                {user.role === "advogado" && "Advogado"}
                {user.role === "colaborador" && (profileLabel())}
              </p>
            </div>
          )}
          {!collapsed && (
            <button
              onClick={logout}
              title="Sair"
              aria-label="Sair"
              className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-destructive/10 hover:text-destructive transition-colors flex-shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Logout no modo colapsado */}
        {collapsed && (
          <button
            onClick={logout}
            title="Sair"
            className="w-full flex items-center justify-center px-3 py-2 rounded-lg hover:bg-destructive/10 hover:text-destructive transition-colors text-muted-foreground"
          >
            <LogOut className="h-4 w-4" />
          </button>
        )}
      </div>
    </aside>
  );
}
