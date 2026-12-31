import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ConfirmarProvider } from "@/components/ConfirmarProvider";
import NotFound from "@/pages/NotFound";
import { lazy, Suspense } from "react";
import { Route, Switch, Redirect } from "wouter";
import { useTituloDaPagina } from "@/hooks/useTituloDaPagina";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Layout from "./components/Layout";
import { useAuth } from "./_core/hooks/useAuth";
import Login from "./pages/Login";
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const SindicoDashboard = lazy(() => import("./pages/SindicoDashboard"));
const SindicoSelecionarCondominio = lazy(() => import("./pages/SindicoSelecionarCondominio"));
const CobradorDashboard = lazy(() => import("./pages/CobradorDashboard"));
const Condominios = lazy(() => import("./pages/admin/Condominios"));
const CondominioForm = lazy(() => import("./pages/admin/CondominioForm"));
const UserForm = lazy(() => import("./pages/admin/UserForm"));
const Devedores = lazy(() => import("./pages/Devedores"));
const DevedorForm = lazy(() => import("./pages/DevedorForm"));
const DevedorDetalhes = lazy(() => import("./pages/DevedorDetalhes"));
const ImportarDividas = lazy(() => import("./pages/ImportarDividas"));
const TentativaForm = lazy(() => import("./pages/TentativaForm"));
const TentativaRapida = lazy(() => import("./pages/TentativaRapida"));
const ProcessosCobranca = lazy(() => import("./pages/ProcessosCobranca"));
const ProcessoCobrancaForm = lazy(() => import("./pages/ProcessoCobrancaForm"));
const ProcessoCobrancaDetalhes = lazy(() => import("./pages/ProcessoCobrancaDetalhes"));
const RelatorioProdutividade = lazy(() => import("./pages/admin/RelatorioProdutividade"));
const Relatorios = lazy(() => import("./pages/Relatorios"));
const RelatorioInadimplencia = lazy(() => import("./pages/RelatorioInadimplencia"));
const RelatorioCobranca = lazy(() => import("./pages/RelatorioCobranca"));
const RelatorioAcordosDetalhado = lazy(() => import("./pages/RelatorioAcordosDetalhado"));
const ImportarDevedores = lazy(() => import("./pages/admin/ImportarDevedores"));
const ImportarCondominios = lazy(() => import("./pages/admin/ImportarCondominios"));
const ReguaCobranca = lazy(() => import("./pages/admin/ReguaCobranca"));
const EmailsEnviados = lazy(() => import("./pages/admin/EmailsEnviados"));
const Chamados = lazy(() => import("./pages/chamados/Chamados"));
const ChamadoDetalhe = lazy(() => import("./pages/chamados/ChamadoDetalhe"));
const HistoricoDisparos = lazy(() => import("./pages/admin/HistoricoDisparos"));
const CNAB240 = lazy(() => import("./pages/admin/CNAB240"));
const HistoricoImportacoes = lazy(() => import("./pages/admin/HistoricoImportacoes"));
const CasosPrioritarios = lazy(() => import("./pages/CasosPrioritarios"));
const Acordos = lazy(() => import("./pages/Acordos"));
const AcordosAcompanhamento = lazy(() => import("./pages/AcordosAcompanhamento"));
const AcordoDetalhes = lazy(() => import("./pages/AcordoDetalhes"));
const TentativasCobranca = lazy(() => import("./pages/TentativasCobranca"));
const Vencimentos = lazy(() => import("./pages/Vencimentos"));
const CobrancaAtiva = lazy(() => import("./pages/operacoes/CobrancaAtiva"));
const CobrancaPassiva = lazy(() => import("./pages/operacoes/CobrancaPassiva"));
const Operacoes = lazy(() => import("./pages/operacoes/Operacoes"));
const TarefasCobranca = lazy(() => import("./pages/cobranca/TarefasCobranca"));
const ConfiguracaoBoleto = lazy(() => import("./pages/admin/ConfiguracaoBoleto"));
const EmailConfig = lazy(() => import("./pages/configuracoes/EmailConfig"));
const RetornoCNAB = lazy(() => import("./pages/admin/RetornoCNAB"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const SindicoPipeline = lazy(() => import("./pages/SindicoPipeline"));
const SindicoAcordos = lazy(() => import("./pages/SindicoAcordos"));
const ExecutivoDashboard = lazy(() => import("./pages/admin/ExecutivoDashboard"));
const Auditoria = lazy(() => import("./pages/admin/Auditoria"));
const Agendamentos = lazy(() => import("./pages/admin/Agendamentos"));
const ModelosDocumento = lazy(() => import("./pages/ModelosDocumento"));
const ModeloEditor = lazy(() => import("./pages/ModeloEditor"));
const PreencherModeloJuridico = lazy(() => import("./pages/PreencherModeloJuridico"));
const TicketDetalhes = lazy(() => import("./pages/juridico/TicketDetalhes"));
const KanbanJuridico = lazy(() => import("./pages/juridico/KanbanJuridico"));
const ProfileEditor = lazy(() => import("./pages/admin/ProfileEditor"));
const UsuariosPerfis = lazy(() => import("./pages/admin/UsuariosPerfis"));
const ColaboradorDashboard = lazy(() => import("./pages/colaborador/ColaboradorDashboard"));
const AdvogadoDashboard = lazy(() => import("./pages/advogado/AdvogadoDashboard"));
const WhatsApp = lazy(() => import("./pages/WhatsApp"));
const WhatsAppGrupos = lazy(() => import("./pages/WhatsAppGrupos"));
const WhatsAppConfig = lazy(() => import("./pages/configuracoes/WhatsAppConfig"));
const WhatsAppFilaConfig = lazy(() => import("./pages/configuracoes/WhatsAppFilaConfig"));
const Atendimento = lazy(() => import("./pages/Atendimento"));
const AtendimentoConfig = lazy(() => import("./pages/AtendimentoConfig"));
const FluxosAtendimento = lazy(() => import("./pages/FluxosAtendimento"));
const BTGConfig = lazy(() => import("./pages/configuracoes/BTGConfig"));
const IndicesCorrecao = lazy(() => import("./pages/configuracoes/IndicesCorrecao"));
const ExclusaoMassa = lazy(() => import("./pages/admin/ExclusaoMassa"));
const BTGConciliacao = lazy(() => import("./pages/admin/BTGConciliacao"));
const BTGRemessas = lazy(() => import("./pages/admin/BTGRemessas"));
const CentralDemandas = lazy(() => import("./pages/admin/juridico/CentralDemandas"));
const KanbanDemandas = lazy(() => import("./pages/admin/juridico/KanbanDemandas"));
const MinhasTarefas = lazy(() => import("./pages/MinhasTarefas"));
const MonitoramentoDOERJ = lazy(() => import("./pages/MonitoramentoDOERJ"));
const DemandaDetalhes = lazy(() => import("./pages/admin/juridico/DemandaDetalhes"));
const Assembleias = lazy(() => import("./pages/admin/juridico/Assembleias"));
const DashboardJuridico = lazy(() => import("./pages/admin/juridico/DashboardJuridico"));
const ProcessosJudiciais = lazy(() => import("./pages/admin/juridico/ProcessosJudiciais"));
const ProcessoDetalhes = lazy(() => import("./pages/admin/juridico/ProcessoDetalhes"));
const PrazosJuridicos = lazy(() => import("./pages/admin/juridico/PrazosJuridicos"));
const FluxosTarefas = lazy(() => import("./pages/admin/juridico/FluxosTarefas"));
const AgendaJuridica = lazy(() => import("./pages/admin/juridico/AgendaJuridica"));
const MeuDia = lazy(() => import("./pages/juridico/MeuDia"));
const BuscaAdvogado = lazy(() => import("./pages/admin/juridico/BuscaAdvogado"));
const CentralIntimacoes = lazy(() => import("./pages/admin/juridico/CentralIntimacoes"));
const ConfiguracoesMNI = lazy(() => import("./pages/admin/juridico/ConfiguracoesMNI"));
const CondominiosJuridico = lazy(() => import("./pages/admin/juridico/CondominiosJuridico"));
const DashboardJuridicoCondominio = lazy(() => import("./pages/admin/juridico/DashboardJuridicoCondominio"));
const DashboardPublicacoes = lazy(() => import("./pages/admin/juridico/DashboardPublicacoes"));
const MonitoramentosPublicacoes = lazy(() => import("./pages/admin/juridico/MonitoramentosPublicacoes"));
const KanbanPublicacoes = lazy(() => import("./pages/admin/juridico/KanbanPublicacoes"));
const PublicacaoDetalhes = lazy(() => import("./pages/admin/juridico/PublicacaoDetalhes"));
const AlertasInadimplencia = lazy(() => import("./pages/AlertasInadimplencia"));
import PermissionRoute from "./components/PermissionRoute";

// Cada tela vira um arquivo separado, baixado só quando é aberta (login e
// estrutura de navegação continuam no carregamento inicial).
function CarregandoTela() {
  return (
    <div role="status" aria-live="polite" className="flex-1 flex items-center justify-center py-24">
      <div className="text-center">
        <div aria-hidden="true" className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary mx-auto"></div>
        <p className="mt-4 text-sm text-muted-foreground">Carregando tela...</p>
      </div>
    </div>
  );
}

function ProtectedRoute({ component: Component, allowedRoles }: { component: React.ComponentType; allowedRoles?: string[] }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Redirect to="/login" />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Redirect to="/" />;
  }

  return <Component />;
}

function Router() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  return (
    <Suspense fallback={<CarregandoTela />}>
    <Switch>
      <Route path="/login" component={Login} />
      {/* Endereços antigos: todos levam à tela única de login */}
      <Route path="/login-condominio">{() => <Redirect to="/login" />}</Route>
      <Route path="/login-colaborador">{() => <Redirect to="/login" />}</Route>
      <Route path="/login-admin">{() => <Redirect to="/login" />}</Route>
      <Route path="/esqueci-senha" component={ForgotPassword} />
      <Route path="/reset-password" component={ResetPassword} />
      
      {/* Rota raiz redireciona baseado no role */}
      <Route path="/">
        {() => {
          if (!user) return <Redirect to="/login" />;
          if (user.role === "admin") return <Redirect to="/admin/dashboard" />;
          if (user.role === "sindico") return <Redirect to="/sindico/selecionar-condominio" />;
          if (user.role === "cobrador") return <Redirect to="/cobrador/dashboard" />;
          if (user.role === "colaborador") return <Redirect to="/colaborador/dashboard" />;
          if (user.role === "advogado") return <Redirect to="/juridico/hoje" />;
          return <Redirect to="/login" />;
        }}
      </Route>

      {/* Rotas do Admin */}
      <Route path="/admin/dashboard">
        {() => <ProtectedRoute component={AdminDashboard} allowedRoles={["admin"]} />}
      </Route>

      {/* Rotas do Síndico */}
      <Route path="/sindico/selecionar-condominio">
        {() => <ProtectedRoute component={SindicoSelecionarCondominio} allowedRoles={["sindico"]} />}
      </Route>
      <Route path="/sindico/dashboard">
        {() => <ProtectedRoute component={SindicoDashboard} allowedRoles={["sindico"]} />}
      </Route>
      <Route path="/sindico/pipeline">
        {() => <ProtectedRoute component={SindicoPipeline} allowedRoles={["sindico", "admin"]} />}
      </Route>
      <Route path="/sindico/acordos">
        {() => <ProtectedRoute component={SindicoAcordos} allowedRoles={["sindico", "admin"]} />}
      </Route>

      {/* Rotas do Cobrador */}
      <Route path="/cobrador/dashboard">
        {() => <ProtectedRoute component={CobradorDashboard} allowedRoles={["cobrador"]} />}
      </Route>

      {/* Rotas do Colaborador Interno */}
      <Route path="/colaborador/dashboard">
        {() => <ProtectedRoute component={ColaboradorDashboard} allowedRoles={["colaborador"]} />}
      </Route>

      {/* Rotas do Advogado */}
      <Route path="/advogado/dashboard">
        {() => <ProtectedRoute component={AdvogadoDashboard} allowedRoles={["advogado"]} />}
      </Route>

      {/* Rotas de Condomínios (Admin) */}
      <Route path="/admin/condominios">
        {() => <ProtectedRoute component={Condominios} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/admin/condominios/:id">
        {() => <ProtectedRoute component={CondominioForm} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/admin/importar-devedores">
        {() => <PermissionRoute component={ImportarDevedores} allowedRoles={["admin", "colaborador"]} requiredModulo="importacoes" />}
      </Route>
      <Route path="/admin/importar-condominios">
        {() => <ProtectedRoute component={ImportarCondominios} allowedRoles={["admin"]} />}
      </Route>

      {/* Rotas de Usuários (Admin) */}
      <Route path="/admin/usuarios">
        {() => <ProtectedRoute component={UsuariosPerfis} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/admin/usuarios/:id">
        {() => <ProtectedRoute component={UserForm} allowedRoles={["admin"]} />}
      </Route>

      {/* Dashboard Executivo - Centro de Inteligência Operacional */}
      <Route path="/admin/executivo">
        {() => <ProtectedRoute component={ExecutivoDashboard} allowedRoles={["admin"]} />}
      </Route>

      {/* Agendamentos */}
      <Route path="/admin/agendamentos">
        {() => <ProtectedRoute component={Agendamentos} allowedRoles={["admin"]} />}
      </Route>
      {/* Auditoria do Sistema */}
      <Route path="/admin/auditoria">
        {() => <ProtectedRoute component={Auditoria} allowedRoles={["admin"]} />}
      </Route>

      {/* Rotas de Relatórios (Admin) */}
      <Route path="/admin/relatorios/produtividade">
        {() => <ProtectedRoute component={RelatorioProdutividade} allowedRoles={["admin"]} />}
      </Route>

      {/* Relatórios Consolidados */}
      <Route path="/relatorios">
        {() => <PermissionRoute component={Relatorios} allowedRoles={["admin", "colaborador", "advogado"]} requiredModulo="relatorios" />}
      </Route>
      <Route path="/relatorios/inadimplencia">
        {() => <PermissionRoute component={RelatorioInadimplencia} allowedRoles={["admin", "colaborador", "advogado"]} requiredModulo="relatorios" />}
      </Route>
      <Route path="/relatorios/cobranca">
        {() => <PermissionRoute component={RelatorioCobranca} allowedRoles={["admin", "colaborador"]} requiredModulo="relatorios" />}
      </Route>
      <Route path="/relatorios/acordos-detalhado">
        {() => <PermissionRoute component={RelatorioAcordosDetalhado} allowedRoles={["admin", "colaborador"]} requiredModulo="relatorios" />}
      </Route>

      {/* Central de Chamados: síndicos/condomínios ↔ escritório */}
      <Route path="/chamados">
        {() => <PermissionRoute component={Chamados} allowedRoles={["admin", "sindico", "cobrador", "colaborador", "advogado"]} requiredModulo="chamados" />}
      </Route>
      <Route path="/chamados/:id">
        {() => <PermissionRoute component={ChamadoDetalhe} allowedRoles={["admin", "sindico", "cobrador", "colaborador", "advogado"]} requiredModulo="chamados" />}
      </Route>
      {/* E-mails enviados: gestão e comprovantes */}
      <Route path="/admin/emails-enviados">
        {() => <ProtectedRoute component={EmailsEnviados} allowedRoles={["admin"]} />}
      </Route>
      {/* Régua de Cobrança */}
      <Route path="/admin/regua-cobranca">
        {() => <PermissionRoute component={ReguaCobranca} allowedRoles={["admin", "colaborador"]} requiredModulo="automacao" />}
      </Route>

      {/* Histórico de Disparos */}
      <Route path="/admin/historico-disparos">
        {() => <PermissionRoute component={HistoricoDisparos} allowedRoles={["admin", "colaborador"]} requiredModulo="automacao" />}
      </Route>
      {/* CNAB 240 */}
      <Route path="/admin/cnab240">
        {() => <PermissionRoute component={CNAB240} allowedRoles={["admin", "colaborador"]} requiredModulo="banco" />}
      </Route>
      {/* Configuração de Boleto */}
      <Route path="/admin/configuracao-boleto">
        {() => <ProtectedRoute component={ConfiguracaoBoleto} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/admin/email-config">
        {() => <ProtectedRoute component={EmailConfig} allowedRoles={["admin"]} />}
      </Route>
      {/* Histórico de Importações */}
      <Route path="/admin/historico-importacoes">
        {() => <PermissionRoute component={HistoricoImportacoes} allowedRoles={["admin", "sindico", "colaborador"]} requiredModulo="importacoes" />}
      </Route>
      {/* Retorno CNAB 240 */}
      <Route path="/admin/retorno-cnab">
        {() => <PermissionRoute component={RetornoCNAB} allowedRoles={["admin", "colaborador"]} requiredModulo="banco" />}
      </Route>

      {/* Rota de Casos Prioritários */}
      <Route path="/casos-prioritarios">
        {() => <ProtectedRoute component={CasosPrioritarios} />}
      </Route>

      {/* Rotas de Devedores */}
      <Route path="/devedores">
        {() => <PermissionRoute component={Devedores} requiredModulo="devedores" />}
      </Route>
      <Route path="/devedores/:id/detalhes">
        {() => <PermissionRoute component={DevedorDetalhes} requiredModulo="devedores" />}
      </Route>
      <Route path="/devedores/:id/importar-dividas">
        {() => <PermissionRoute component={ImportarDividas} requiredModulo="devedores" />}
      </Route>
      <Route path="/devedores/:devedorId/tentativa/nova">
        {() => <PermissionRoute component={TentativaForm} requiredModulo="tentativas" />}
      </Route>
      <Route path="/tentativas/nova">
        {() => <ProtectedRoute component={TentativaRapida} allowedRoles={["cobrador", "sindico"]} />}
      </Route>
      <Route path="/devedores/novo">
        {() => <PermissionRoute component={DevedorForm} requiredModulo="devedores" somenteEscritorio />}
      </Route>
      <Route path="/devedores/:id/editar">
        {() => <PermissionRoute component={DevedorForm} requiredModulo="devedores" somenteEscritorio />}
      </Route>

      {/* Rotas de Processos de Cobrança */}
      <Route path="/processos">
        {() => <ProtectedRoute component={ProcessosCobranca} allowedRoles={["admin", "sindico", "cobrador"]} />}
      </Route>
      <Route path="/processos/novo">
        {() => <ProtectedRoute component={ProcessoCobrancaForm} allowedRoles={["admin", "sindico"]} />}
      </Route>
      <Route path="/processos/:id/editar">
        {() => <PermissionRoute component={ProcessoCobrancaForm} allowedRoles={["admin", "sindico", "cobrador", "colaborador"]} requiredModulo="cobrancas" />}
      </Route>
      <Route path="/processos/:id">
        {() => <ProtectedRoute component={ProcessoCobrancaDetalhes} allowedRoles={["admin", "sindico", "cobrador"]} />}
      </Route>

      {/* Rotas de Acordos */}
      <Route path="/acordos">
        {() => <PermissionRoute component={Acordos} requiredModulo="acordos" />}
      </Route>
      <Route path="/acordos/acompanhamento">
        {() => <PermissionRoute component={AcordosAcompanhamento} requiredModulo="acordos" />}
      </Route>
      <Route path="/acordos/:id">
        {() => <PermissionRoute component={AcordoDetalhes} requiredModulo="acordos" />}
      </Route>
      
      {/* Rotas de Vencimentos */}
      <Route path="/vencimentos">
        {() => <PermissionRoute component={Vencimentos} requiredModulo="cobrancas" />}
      </Route>
      <Route path="/alertas-inadimplencia">
        {() => <PermissionRoute component={AlertasInadimplencia} allowedRoles={["admin", "cobrador", "colaborador", "advogado"]} requiredModulo="cobrancas" />}
      </Route>

      {/* Rotas de Operações de Cobrança */}
      <Route path="/operacoes">
        {() => <PermissionRoute component={Operacoes} allowedRoles={["admin", "cobrador", "colaborador", "advogado"]} requiredModulo="cobrancas" />}
      </Route>
      <Route path="/cobranca/tarefas">
        {() => <PermissionRoute component={TarefasCobranca} allowedRoles={["admin", "cobrador", "colaborador", "advogado"]} requiredModulo="cobrancas" />}
      </Route>
      {/* Rotas legadas — redirecionam para a tela unificada */}
      <Route path="/operacoes/cobranca-ativa">
        {() => <PermissionRoute component={Operacoes} allowedRoles={["admin", "cobrador", "colaborador", "advogado"]} requiredModulo="cobrancas" />}
      </Route>
      <Route path="/operacoes/cobranca-passiva">
        {() => <PermissionRoute component={Operacoes} allowedRoles={["admin", "cobrador", "colaborador", "advogado"]} requiredModulo="cobrancas" />}
      </Route>

      {/* Rotas de Tentativas */}
      <Route path="/tentativas">
        {() => <PermissionRoute component={TentativasCobranca} allowedRoles={["admin", "sindico", "cobrador", "colaborador"]} requiredModulo="tentativas" />}
      </Route>

      {/* Rotas de Modelos de Documentos */}
      <Route path="/modelos-documento">
        {() => <PermissionRoute component={ModelosDocumento} allowedRoles={["admin", "cobrador", "colaborador", "advogado"]} requiredModulo="modelos_documento" />}
      </Route>
      <Route path="/modelos-documento/novo">
        {() => <PermissionRoute component={ModeloEditor} allowedRoles={["admin", "cobrador", "colaborador"]} requiredModulo="modelos_documento" />}
      </Route>
      <Route path="/modelos-documento/:id/editar">
        {() => <PermissionRoute component={ModeloEditor} allowedRoles={["admin", "cobrador", "colaborador"]} requiredModulo="modelos_documento" />}
      </Route>
      <Route path="/modelos-documento/:id/preencher">
        {() => <PermissionRoute component={PreencherModeloJuridico} allowedRoles={["admin", "cobrador", "colaborador", "advogado"]} requiredModulo="modelos_documento" />}
      </Route>

      {/* Módulo Jurídico — Central de Demandas */}
      <Route path="/admin/juridico">
        {() => <PermissionRoute component={CentralDemandas} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_demandas" />}
      </Route>
      <Route path="/admin/juridico/kanban">
        {() => <PermissionRoute component={KanbanDemandas} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_demandas" />}
      </Route>
      <Route path="/admin/juridico/demanda/:id">
        {() => <PermissionRoute component={DemandaDetalhes} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_demandas" />}
      </Route>
      <Route path="/admin/juridico/assembleias">
        {() => <PermissionRoute component={Assembleias} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_assembleias" />}
      </Route>
      <Route path="/admin/juridico/dashboard">
        {() => <ProtectedRoute component={DashboardJuridico} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/admin/juridico/processos">
        {() => <PermissionRoute component={ProcessosJudiciais} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_processos" />}
      </Route>
      <Route path="/admin/juridico/processos/:id">
        {() => <PermissionRoute component={ProcessoDetalhes} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_processos" />}
      </Route>
      <Route path="/juridico/hoje">
        {() => <ProtectedRoute component={MeuDia} allowedRoles={["admin", "advogado", "colaborador"]} />}
      </Route>
      <Route path="/admin/juridico/agenda">
        {() => <PermissionRoute component={AgendaJuridica} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_demandas" />}
      </Route>
      <Route path="/admin/juridico/fluxos-tarefas">
        {() => <PermissionRoute component={FluxosTarefas} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_demandas" />}
      </Route>
      <Route path="/admin/juridico/prazos">
        {() => <PermissionRoute component={PrazosJuridicos} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_prazos" />}
      </Route>
      <Route path="/admin/juridico/intimacoes">
        {() => <PermissionRoute component={CentralIntimacoes} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_intimacoes" />}
      </Route>
      <Route path="/admin/juridico/mni-config">
        {() => <PermissionRoute component={ConfiguracoesMNI} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_config" />}
      </Route>
      <Route path="/admin/juridico/busca-advogado">
        {() => <ProtectedRoute component={BuscaAdvogado} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/admin/juridico/condominios">
        {() => <ProtectedRoute component={CondominiosJuridico} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/admin/juridico/condominios/:id">
        {() => <ProtectedRoute component={DashboardJuridicoCondominio} allowedRoles={["admin"]} />}
      </Route>

      {/* Publicações Jurídicas */}
      <Route path="/admin/juridico/publicacoes">
        {() => <PermissionRoute component={DashboardPublicacoes} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_publicacoes" />}
      </Route>
      <Route path="/admin/juridico/publicacoes/monitoramentos">
        {() => <PermissionRoute component={MonitoramentosPublicacoes} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_publicacoes" />}
      </Route>
      <Route path="/admin/juridico/publicacoes/:id">
        {() => <PermissionRoute component={PublicacaoDetalhes} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_publicacoes" />}
      </Route>
      <Route path="/admin/juridico/publicacoes/kanban">
        {() => <PermissionRoute component={KanbanPublicacoes} allowedRoles={["admin", "advogado", "colaborador"]} requiredModulo="juridico_publicacoes" />}
      </Route>

      {/* Rotas do Módulo Jurídico (legado) */}
      {/* Solicitações antigas: substituídas pela Central de Chamados */}
      <Route path="/juridico/solicitacoes">{() => <Redirect to="/chamados" />}</Route>
      <Route path="/juridico/solicitacoes/novo">{() => <Redirect to="/chamados" />}</Route>
      <Route path="/juridico/solicitacoes/:id">
        {() => <ProtectedRoute component={TicketDetalhes} />}
      </Route>
      <Route path="/juridico/kanban">
        {() => <ProtectedRoute component={KanbanJuridico} allowedRoles={["admin"]} />}
      </Route>

      {/* Perfis e Permissões */}
      <Route path="/admin/perfis">
        {() => <ProtectedRoute component={UsuariosPerfis} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/admin/perfis/:id">
        {() => <ProtectedRoute component={ProfileEditor} allowedRoles={["admin"]} />}
      </Route>
      {/* Antiga tela de atribuição: agora fica na aba Usuários de /admin/usuarios */}
      <Route path="/admin/usuarios-perfis">
        {() => <Redirect to="/admin/usuarios" />}
      </Route>

      <Route path="/whatsapp/grupos">
        {() => <ProtectedRoute component={WhatsAppGrupos} allowedRoles={["admin", "cobrador", "colaborador"]} />}
      </Route>
      <Route path="/whatsapp">
        {() => { window.location.replace("/atendimento"); return null; }}
      </Route>
      <Route path="/configuracoes/whatsapp">
        {() => <ProtectedRoute component={WhatsAppConfig} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/configuracoes/whatsapp-fila">
        {() => <ProtectedRoute component={WhatsAppFilaConfig} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/atendimento">
        {() => <PermissionRoute component={Atendimento} allowedRoles={["admin", "cobrador", "colaborador"]} requiredModulo="whatsapp" />}
      </Route>
      <Route path="/configuracoes/atendimento">
        {() => <ProtectedRoute component={AtendimentoConfig} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/configuracoes/fluxos">
        {() => <ProtectedRoute component={FluxosAtendimento} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/admin/exclusao-em-massa">
        {() => <ProtectedRoute component={ExclusaoMassa} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/configuracoes/indices">
        {() => <ProtectedRoute component={IndicesCorrecao} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/configuracoes/btg">
        {() => <ProtectedRoute component={BTGConfig} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/admin/btg-conciliacao">
        {() => <ProtectedRoute component={BTGConciliacao} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/admin/remessas-btg">
        {() => <ProtectedRoute component={BTGRemessas} allowedRoles={["admin"]} />}
      </Route>
      <Route path="/minhas-tarefas">
        {() => <ProtectedRoute component={MinhasTarefas} allowedRoles={["admin", "colaborador", "advogado", "sindico", "cobrador"]} />}
      </Route>
      <Route path="/doerj">
        {() => <ProtectedRoute component={MonitoramentoDOERJ} allowedRoles={["admin", "advogado"]} />}
      </Route>
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
    </Suspense>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function TituloDaPagina() {
  useTituloDaPagina();
  return null;
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider
        defaultTheme="light"
        switchable
      >
        <TooltipProvider>
          <ConfirmarProvider>
            <Toaster />
            <TituloDaPagina />
            <Layout>
              <div className="flex-1 min-h-0 flex flex-col">
                <Router />
              </div>
            </Layout>
          </ConfirmarProvider>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
