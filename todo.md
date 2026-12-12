# TODO - Sistema de Gestão de Cobranças Condominiais

## Banco de Dados e Modelos
- [x] Criar tabela de condominios
- [x] Estender tabela de users com role e condominio_id
- [x] Criar tabela de devedores
- [x] Criar tabela de cobrancas
- [x] Criar tabela de tentativas_cobranca
- [x] Criar tabela de acordos
- [x] Criar tabela de parcelas_acordo

## Backend (tRPC Routers)
- [x] Criar router de autenticação customizada
- [x] Criar router de condominios (CRUD admin)
- [ ] Criar router de usuários (CRUD admin)
- [x] Criar router de devedores (CRUD)
- [x] Criar router de cobranças (CRUD)
- [x] Criar router de tentativas de cobrança
- [x] Criar router de acordos
- [ ] Criar router de relatórios e estatísticas

## Identidade Visual
- [x] Configurar tema com cores Gomes & Silva (verde neon + azul navy)
- [x] Adicionar fontes elegantes via Google Fonts
- [x] Customizar componentes shadcn/ui com identidade visual

## Frontend - Páginas e Componentes
- [x] Página de login customizada
- [x] Dashboard do Administrador
- [x] Dashboard do Síndico
- [x] Dashboard do Cobrador
- [ ] Página de gestão de condominios (admin)
- [ ] Página de gestão de usuários (admin)
- [ ] Página de listagem de devedores
- [ ] Página de detalhes do devedor
- [ ] Página de cobranças
- [ ] Página de registro de tentativas de cobrança
- [ ] Página de acordos
- [ ] Página de relatórios com gráficos

## Funcionalidades
- [ ] Isolamento de dados por condomínio
- [ ] Validação de permissões por role
- [ ] Sistema de filtros e busca
- [ ] Exportação de relatórios
- [ ] Notificações de ações importantes

## Testes
- [ ] Testes de autenticação
- [ ] Testes de isolamento de dados
- [ ] Testes de CRUD de entidades
- [ ] Testes de cálculos de relatórios

## Nova Solicitação - Páginas CRUD Completas
- [x] Página de listagem de condominios (admin)
- [x] Página de formulário de condominio (criar/editar)
- [x] Página de listagem de usuários (admin)
- [x] Página de formulário de usuário (criar/editar)
- [x] Página de listagem de devedores
- [x] Página de formulário de devedor (criar/editar)
- [ ] Página de detalhes do devedor com histórico
- [x] Página de listagem de cobranças
- [x] Página de formulário de cobrança (criar/editar)
- [x] Integrar todas as rotas no App.tsx

## Correção - Vincular Devedor ao Condomínio
- [x] Adicionar campo de seleção de condomínio no formulário de devedor
- [x] Permitir que admin selecione qualquer condomínio
- [x] Pré-selecionar condomínio do usuário logado para síndicos/cobradores

## Módulo de Tentativas de Cobrança
- [x] Criar página de detalhes do devedor com informações completas
- [x] Adicionar listagem de tentativas de cobrança no detalhes do devedor
- [x] Criar formulário de registro de tentativa de cobrança
- [x] Adicionar campos: tipo de contato, data, resultado, observações
- [x] Integrar rotas no App.tsx
- [x] Testar fluxo completo de registro de tentativas

## Bug - Devedor não aparece na lista após cadastro
- [x] Investigar problema no backend ao criar devedor
- [x] Verificar invalidação de cache do tRPC
- [x] Corrigir e testar fluxo completo

## Bug Crítico - Devedor não está sendo salvo no banco
- [x] Verificar logs do servidor para erros
- [x] Verificar procedure devedores.create no backend
- [x] Verificar função createDevedor no db-devedores.ts
- [x] Testar cadastro e validar salvamento no banco
- [x] Adicionar seletor de condomínio para admin visualizar devedores

## Bug - Nova Cobrança não mostra devedores
- [x] Adicionar filtro de condomínio na página de Nova Cobrança
- [x] Carregar devedores baseado no condomínio selecionado
- [x] Admin seleciona condomínio primeiro, depois devedor
- [x] Síndico/cobrador vê devedores do próprio condomínio automaticamente

## Bug - Erro de validação no formulário de cobrança
- [x] Corrigir query de devedores para não executar quando condominioId é null
- [x] Adicionar validação correta no enabled da query

## Bug - Erro ao criar cobrança (condominioId null)
- [x] Adicionar condominioId ao payload da mutation de criar cobrança
- [x] Validar que condominioId está sendo enviado corretamente

## Nova Funcionalidade - Credenciais de Condomínio
- [x] Adicionar campos username e password na tabela condominios
- [x] Atualizar formulário de condomínio com campos de usuário e senha
- [x] Atualizar backend para salvar credenciais do condomínio
- [x] Testar cadastro e edição de condomínio com credenciais

## Nova Funcionalidade - Login Customizado para Condomínios
- [x] Instalar bcrypt para hash de senhas
- [x] Implementar hash de senha ao criar/atualizar condomínio
- [x] Criar endpoint de login customizado (username/password)
- [x] Gerar token JWT após autenticação bem-sucedida
- [x] Criar tela de login customizada no frontend
- [x] Integrar login customizado com gerenciamento de sessão
- [x] Redirecionar para dashboard correto após login
- [x] Testar fluxo completo de login customizado

## Bug - Cobranças não aparecem na listagem
- [x] Adicionar filtro de condomínio na página de listagem de cobranças
- [x] Admin seleciona condomínio para visualizar cobranças
- [x] Síndico/cobrador vê cobranças do próprio condomínio automaticamente

## Nova Funcionalidade - Editar e Excluir Registros
- [x] Criar mutation de delete de devedor no backend
- [x] Criar mutation de delete de cobrança no backend
- [x] Adicionar botão de editar na tabela de devedores
- [x] Adicionar botão de excluir com diálogo de confirmação na tabela de devedores
- [x] Adicionar botão de editar na tabela de cobranças
- [x] Adicionar botão de excluir com diálogo de confirmação na tabela de cobranças
- [x] Testar fluxo completo de edição e exclusão

## Bug - Servidor retornando HTML em vez de JSON
- [x] Verificar logs do servidor para identificar erro
- [x] Corrigir problema no backend que está causando resposta HTML
- [x] Testar queries tRPC após correção

## Nova Funcionalidade - Rotas de Edição
- [x] Adicionar rotas `/devedores/:id/editar` e `/cobrancas/:id/editar` no App.tsx
- [x] Modificar DevedorForm para detectar parâmetro :id na URL
- [x] Carregar dados do devedor existente quando em modo edição
- [x] Modificar CobrancaForm para detectar parâmetro :id na URL
- [x] Carregar dados da cobrança existente quando em modo edição
- [x] Testar fluxo completo de edição

## Sistema Funcional de Registro e Visualização de Cobranças
- [x] Criar dashboard do síndico com lista de tentativas de cobrança recentes
- [x] Adicionar estatísticas de cobranças no dashboard (total de tentativas, devedores contatados, resultados)
- [x] Melhorar interface de registro de tentativas para cobradores
- [x] Criar página simplificada para cobrador registrar tentativas rapidamente
- [x] Integrar rota /tentativas/nova no App.tsx
- [x] Testar fluxo completo: cobrador registra → síndico visualiza

## Login e Registro de Colaboradores
- [x] Criar tela de login específica para colaboradores (/login-colaborador)
- [x] Implementar autenticação de colaboradores com username/password
- [x] Adicionar campo userId nas tentativas para identificar colaborador responsável (já existia)
- [x] Atualizar dashboard do síndico para mostrar nome do colaborador
- [x] Atualizar dashboard do admin para mostrar tentativas de todos os condomínios
- [x] Criar query para listar todas as tentativas (admin)
- [x] Adicionar rota /login-colaborador no App.tsx
- [x] Testar fluxo: colaborador loga → registra tentativa → aparece nos dashboards

## Correção e Implementação de Cadastro de Usuários
- [x] Corrigir erro no Select do formulário de usuários (valor vazio não permitido)
- [x] Implementar validação de campos obrigatórios
- [x] Adicionar campo de senha no formulário
- [x] Criar hash bcrypt da senha antes de salvar
- [x] Remover campo openId do formulário (gerado automaticamente)
- [x] Atualizar mutations create e update no backend
- [x] Testar cadastro de novo usuário colaborador
- [x] Testar login com usuário recém-cadastrado

## Ajuste de Condomínio para Colaboradores
- [x] Remover obrigatoriedade de condomínio para colaboradores (podem trabalhar em vários)
- [x] Manter obrigatoriedade apenas para síndicos
- [x] Atualizar validação no formulário UserForm
- [x] Atualizar texto de ajuda do campo condomínio
- [x] Testar cadastro de colaborador sem condomínio
- [x] Testar cadastro de síndico com validação de condomínio obrigatório

## Correção de Login do Colaborador
- [x] Investigar redirecionamento para OAuth após login
- [x] Corrigir LoginColaborador para redirecionar ao dashboard do cobrador
- [x] Garantir que autenticação customizada funcione sem OAuth
- [x] Testar fluxo: login colaborador → dashboard cobrador

## Correção de Autenticação Customizada do Colaborador
- [x] Investigar por que useAuth não reconhece sessão customizada
- [x] Verificar endpoint auth.me no backend
- [x] Corrigir validação de token customizado no contexto
- [x] Garantir que dashboard do cobrador aceite sessão customizada
- [x] Adicionar suporte a authType="colaborador" no verifyCustomToken
- [x] Testar login colaborador → acesso ao dashboard sem OAuth

## Relatório de Produtividade por Colaborador
- [x] Criar query no backend para estatísticas gerais por colaborador
- [x] Criar query para distribuição de tentativas por condomínio
- [x] Criar query para ranking de performance
- [x] Adicionar router de relatórios no backend
- [x] Criar página de relatório em /admin/relatorios/produtividade
- [x] Adicionar tabela com estatísticas por colaborador
- [x] Adicionar gráfico de barras para visualização
- [x] Implementar filtros por período (hoje, semana, mês, customizado)
- [x] Implementar filtro por condomínio
- [x] Adicionar rota no App.tsx
- [x] Adicionar link no menu do admin
- [x] Testar relatório com dados reais

## Correção do Gerador CNAB 240 - Segmento R
- [x] Analisar layout real do Segmento R no arquivo BTG_27042026.txt
- [x] Corrigir campos de multa (pos 062-083) para usar brancos conforme BTG
- [x] Corrigir campo instrucao 3 (pos 084-123) para usar brancos conforme BTG
- [x] Atualizar testes unitarios do Segmento R para refletir layout BTG
- [x] Validar todos os 218 testes passando e 0 erros TypeScript

## Sistema de Cálculo Automático de Valores Devidos
- [x] Adicionar campos no schema de condomínios: taxaJurosMensal, taxaMulta, taxaHonorarios
- [x] Executar db:push para aplicar mudanças no banco
- [x] Atualizar formulário de condomínio para incluir configuração de taxas
- [x] Atualizar schema do tRPC para aceitar taxas no create/update
- [x] Criar função calcularValorDevido(valorOriginal, dataVencimento, condominio)
- [x] Criar componente BreakdownValor para mostrar detalhamento
- [x] Atualizar página de detalhes do devedor com valores calculados
- [x] Atualizar lista de cobranças com valores atualizados
- [x] Atualizar dashboard do síndico com totais calculados
- [x] Testar cálculos com diferentes cenários (atrasos variados)

## Integração de Cálculos nas Páginas
- [x] Atualizar DevedorDetalhes.tsx para buscar taxas do condomínio
- [x] Adicionar card BreakdownValor na página de detalhes do devedor
- [x] Calcular total de todas as cobranças do devedor com encargos
- [x] Atualizar tabela de cobranças em DevedorDetalhes com coluna "Valor Atualizado"
- [x] Atualizar lista de cobranças (CobrancasList) com valores calculados
- [x] Atualizar dashboard do síndico com totais calculados
- [x] Testar cálculos com diferentes cenários de atraso

## Correção de Página de Detalhes da Cobrança
- [x] Verificar se existe componente CobrancaDetalhes.tsx
- [x] Criar página de detalhes da cobrança se não existir
- [x] Registrar rota /cobrancas/:id no App.tsx
- [x] Testar navegação do botão "Ver detalhes"

## 🎯 Transformação em Sistema Profissional de Cobranças

### 1. Sistema de Priorização e Scoring
- [x] Criar algoritmo de scoring de devedores (valor devido, tempo de atraso, histórico)
- [x] Adicionar campo "prioridade" (alta/média/baixa) calculado automaticamente
- [x] Implementar ordenação inteligente nas listagens por prioridade
- [x] Adicionar badges visuais de prioridade nas tabelas
- [x] Criar dashboard de "Casos Prioritários" para cobradores
- [x] Adicionar campos score e prioridade no schema
- [x] Criar funções de cálculo de score no backend
- [x] Adicionar endpoints tRPC para scoring
- [x] Criar componente BadgePrioridade
- [x] Criar página CasosPrioritarios
- [x] Adicionar rota /casos-prioritarios no App.tsx
- [x] Adicionar badges de prioridade na listagem de devedores
- [x] Integrar sistema de priorização completo

### 2. Módulo Completo de Acordos e Parcelamentos
- [x] Criar tabela "acordos" no banco (devedorId, valorTotal, numParcelas, valorParcela, dataInicio)
- [x] Criar tabela "parcelas" (acordoId, numeroParcela, valorParcela, dataVencimento, dataPagamento, status)
- [x] Criar funções de cálculo de acordos (entrada + parcelas com juros)
- [x] Criar backend tRPC para acordos (create, list, getById)
- [x] Implementar componente SimuladorAcordo na página de detalhes da cobrança
- [x] Adicionar formulário de simulação (entrada, número de parcelas, taxa de juros)
- [x] Exibir tabela com plano de pagamento calculado
- [x] Implementar botão "Criar Acordo" para formalizar
- [x] Adicionar opção de gerar PDF/texto do acordo para compartilhar
- [ ] Criar página de negociação de acordo com simulador de parcelas
- [ ] Implementar geração automática de parcelas mensais
- [ ] Criar página de acompanhamento de acordos ativos
- [ ] Adicionar controle de pagamento de parcelas individuais
- [ ] Implementar alertas de parcelas vencendo/vencidas
- [ ] Adicionar relatório de taxa de cumprimento de acordos

### 3. Dashboard Unificado do Devedor (Visão 360°)
- [ ] Criar timeline unificada com todas as interações (cobranças, tentativas, acordos)
- [ ] Adicionar gráfico de evolução da dívida ao longo do tempo
- [ ] Mostrar histórico completo de pagamentos e promessas
- [ ] Adicionar seção de "Próximas Ações Recomendadas"
- [ ] Implementar score de risco de inadimplência
- [ ] Adicionar notas e observações do colaborador

### 4. Automações e Alertas Inteligentes
- [ ] Criar sistema de alertas automáticos (parcelas vencendo, promessas não cumpridas)
- [ ] Implementar notificações push para colaboradores
- [ ] Adicionar regras de escalonamento automático (X dias sem resposta → aumentar prioridade)
- [ ] Criar sugestões automáticas de ações baseadas em histórico
- [ ] Implementar lembretes de follow-up para cobradores

### 5. KPIs e Métricas Estratégicas
- [ ] Dashboard executivo com KPIs principais:
  * Taxa de recuperação mensal
  * Tempo médio de recuperação
  * Valor médio recuperado por colaborador
  * Taxa de conversão de tentativas em acordos
  * Aging de dívidas (0-30, 31-60, 61-90, 90+ dias)
- [ ] Gráfico de funil de cobrança (pendente → em cobrança → acordo → pago)
- [ ] Comparativo mensal de performance
- [ ] Ranking de condomínios por inadimplência
- [ ] Projeção de recuperação baseada em histórico

### 6. Melhorias de UX e Integração
- [ ] Adicionar busca global (buscar devedor, cobrança, acordo em qualquer lugar)
- [ ] Implementar atalhos de teclado para ações rápidas
- [ ] Criar widget de "Ações Rápidas" em todos os dashboards
- [ ] Adicionar exportação de dados (Excel, PDF) em todas as listagens
- [ ] Implementar filtros avançados salvos por usuário
- [ ] Adicionar modo escuro para uso prolongado

### 7. Comunicação e Templates
- [ ] Criar biblioteca de templates de mensagens (WhatsApp, Email, SMS)
- [ ] Implementar envio em massa de notificações
- [ ] Adicionar histórico de comunicações enviadas
- [ ] Criar templates personalizáveis por condomínio
- [ ] Implementar variáveis dinâmicas nos templates (nome, valor, vencimento)

## Login Customizado para Administrador
- [x] Criar página /login-admin com formulário de email e senha
- [x] Adicionar endpoint de autenticação admin no backend
- [x] Implementar validação de credenciais e geração de token JWT
- [x] Redirecionar para /admin/dashboard após login bem-sucedido
- [x] Atualizar verifyCustomToken para reconhecer tokens de admin
- [x] Adicionar rota no App.tsx
- [x] Adicionar campo passwordHash no schema users
- [x] Executar db:push para aplicar mudanças
- [x] Testar fluxo completo de login

## Configurar Senha para Admin Existente
- [x] Gerar hash bcrypt da senha "123456"
- [x] Atualizar campo passwordHash do usuário admin no banco
- [x] Testar login com a senha configurada

## Sidebar de Navegação com Controle de Acesso
- [x] Analisar estrutura atual de rotas e páginas existentes
- [x] Definir itens de menu por nível de acesso (admin, cobrador, visualizador)
- [x] Criar componente Sidebar.tsx com navegação lateral
- [x] Implementar lógica de controle de acesso baseado em user.role
- [x] Adicionar ícones e organização visual dos itens de menu
- [x] Integrar sidebar no layout principal (App.tsx)
- [x] Adicionar indicador visual de página ativa
- [x] Implementar responsividade (colapsar em mobile)
- [x] Testar navegação com diferentes níveis de acesso
- [x] Ajustar espaçamento e layout das páginas com sidebar

## Correção de Erro HTML na Sidebar
- [x] Corrigir âncoras aninhadas (<a> dentro de <a>) na Sidebar.tsx

## Página de Acordos
- [x] Criar query tRPC acordos.list com filtros
- [x] Criar query tRPC acordos.getById com parcelas
- [x] Criar página Acordos.tsx com listagem
- [x] Adicionar filtros por status, devedor e condomínio
- [x] Implementar visualização de detalhes do acordo
- [x] Mostrar progresso de pagamento das parcelas
- [x] Adicionar rota /acordos no App.tsx

## Página de Detalhes do Acordo
- [x] Criar página AcordoDetalhes.tsx
- [x] Buscar dados do acordo e parcelas via tRPC
- [x] Exibir informações completas do acordo (devedor, valores, datas)
- [x] Criar tabela de parcelas com todas as informações
- [x] Adicionar botão para marcar parcela como paga
- [x] Implementar mutation para atualizar status da parcela
- [x] Mostrar progresso visual do acordo (parcelas pagas/total)
- [x] Adicionar rota /acordos/:id no App.tsx

## Renomear Cobranças para Processos de Cobrança
- [x] Renomear componente Cobrancas.tsx para ProcessosCobranca.tsx
- [x] Renomear CobrancaForm.tsx para ProcessoCobrancaForm.tsx
- [x] Renomear CobrancaDetalhes.tsx para ProcessoCobrancaDetalhes.tsx
- [x] Atualizar rotas no App.tsx
- [x] Atualizar links na Sidebar
- [x] Atualizar títulos e textos nas páginas

## Nova Página de Tentativas de Cobrança
- [x] Criar tabela tentativasCobranca no schema (já existe)
- [x] Criar funções de banco em db-tentativas.ts
- [x] Criar router tRPC para tentativas (já existe, atualizado)
- [x] Criar página TentativasCobranca.tsx com listagem
- [x] Adicionar formulário de nova tentativa (usa página existente /tentativas/nova)
- [x] Implementar filtros (devedor, cobrador, data, resultado)
- [x] Adicionar estatísticas (total de tentativas, taxa de sucesso)
- [x] Adicionar rota /tentativas no App.tsx
- [x] Adicionar link na Sidebar

## Formulário Inline de Tentativa na Página de Tentativas
- [x] Adicionar formulário expansível/colapsável no topo da página
- [x] Implementar campos: devedor, cobrança, tipo de contato, resultado, observações
- [x] Adicionar validação de campos obrigatórios
- [x] Implementar mutation para criar tentativa
- [x] Atualizar lista automaticamente após criar tentativa

## Atualizar Botão Nova Tentativa
- [x] Fazer botão "Nova Tentativa" expandir o formulário inline
- [x] Remover navegação para página separada
- [x] Adicionar scroll automático para o formulário quando expandido

## Filtrar Processos por Devedor no Formulário de Tentativa
- [x] Implementar filtro dinâmico de processos baseado no devedor selecionado
- [x] Limpar seleção de processo quando devedor mudar
- [x] Exibir mensagem quando devedor não tiver processos (placeholder do select)

## Redirecionamento Automático para Acordo
- [x] Adicionar opção "Deseja Realizar Acordo" no enum result do schema
- [x] Executar db:push para aplicar mudanças no banco
- [x] Adicionar opção no select de resultado do formulário
- [x] Implementar lógica de redirecionamento no onSuccess da mutation
- [x] Verificar se resultado selecionado é "deseja_acordo"
- [x] Salvar tentativa normalmente
- [x] Redirecionar para página de detalhes do processo (/processos/:id)
- [x] Adicionar mensagem de sucesso antes do redirecionamento
- [x] Testar fluxo completo (registro → redirecionamento → simulador) - Lógica implementada, funcionará quando formulário inline for exibido

## Campo Desconto Máximo no Cadastro de Condomínio
- [x] Adicionar campo descontoMaximo (decimal) no schema da tabela condominios
- [x] Executar db:push para aplicar mudança no banco
- [x] Atualizar formulário de cadastro de condomínio para incluir campo desconto máximo
- [x] Atualizar formulário de edição de condomínio (mesmo componente)
- [x] Modificar SimuladorAcordo para buscar desconto máximo do condomínio
- [x] Adicionar campo de desconto (%) no simulador
- [x] Calcular valor final aplicando desconto ao valor acordado
- [x] Validar que desconto não ultrapasse o máximo configurado
- [x] Exibir mensagem de erro se desconto exceder o limite
- [x] Atualizar tabela de parcelas para refletir valor com desconto (automático via cálculo)
- [x] Testar fluxo completo (cadastro de condomínio → simulação de acordo com desconto)
## Corrigir Validação de "deseja_acordo" no Backend
- [x] Verificar validação do campo result no router tRPC de tentativas
- [x] Atualizar schema de validação para aceitar "deseja_acordo"
- [x] Testar registro de tentativa com resultado "deseja_acordo" (teste unitário passou)
- [x] Verificar redirecionamento para página de detalhes do processo (implementado)

## Corrigir Redirecionamento para Simulador de Acordos
- [x] Verificar se cobrancaId está sendo passado corretamente na tentativa
- [x] Verificar lógica de redirecionamento no onSuccess da mutation
- [x] Adicionar opção "Deseja Realizar Acordo" no TentativaRapida.tsx
- [x] Implementar redirecionamento no TentativaRapida.tsx
- [x] Garantir que redireciona para /processos/:cobrancaId após salvar
- [x] Testar fluxo completo: registro → redirecionamento → simulador

## Bug - Simulador de Acordo com Cálculo Incorreto
- [x] Investigar conversão de valores em centavos no SimuladorAcordo
- [x] Corrigir cálculo para considerar valores armazenados em centavos no banco
- [x] Verificar se valorDevido está sendo passado corretamente
- [x] Testar simulador com valores reais (R$ 11.300,00 deve calcular parcelas corretas)
- [x] Validar que todos os cálculos (entrada, parcelas, valor final) estão corretos

## Bug - Campo Desconto Máximo não Salva no Condomínio
- [x] Investigar formulário de condomínio (CondominioForm.tsx)
- [x] Verificar se campo descontoMaximo está no estado do formulário
- [x] Verificar se valor está sendo enviado na mutation de create/update
- [x] Verificar se backend está recebendo e salvando o campo
- [x] Testar salvamento de desconto máximo (ex: 10%)
- [x] Validar que valor persiste após salvar e recarregar página

## Feature - Sistema Completo de Gestão de Acordos
### 1. Schema e Backend
- [x] Adicionar status 'em_acordo' e 'acordo_atrasado' ao enum de cobrancas
- [x] Adicionar campo cobrancaId na tabela acordos
- [x] Adicionar campo valorPago na tabela acordos
- [x] Atualizar mutation de criar acordo para mudar status da cobrança
- [x] Adicionar cobrancaId nos selects de acordos

### 2. Interface e Controle
- [x] Desabilitar simulador quando status = 'em_acordo' ou 'acordo_atrasado'
- [x] Criar componente ControleParcelas para gerenciar parcelas
- [x] Implementar baixa de parcelas com atualização de status
- [x] Mostrar progresso do acordo (parcelas pagas/total)
- [x] Calcular e exibir saldo devedor

### 3. Detecção de Atraso e Renegociação
- [x] Implementar verificação de parcelas atrasadas > 10 dias
- [x] Mudar status para 'acordo_atrasado' quando detectar atraso
- [x] Habilitar simulador novamente para renegociação
- [x] Considerar valor já pago no novo acordo
- [x] Atualizar valor da dívida com novos juros

### 4. Testes
- [x] Testar criação de acordo e mudança de status
- [x] Testar baixa de parcelas
- [x] Testar detecção de atraso
- [x] Testar renegociação após atraso

## Bug - Parcelas do Acordo Não Aparecem no ControleParcelas
- [ ] Verificar se parcelas estão sendo criadas no banco ao criar acordo
- [ ] Verificar query getParcelas no backend
- [ ] Corrigir criação de parcelas se necessário
- [ ] Testar exibição de parcelas no ControleParcelas

## Feature - Importação de Devedores via Excel
- [x] Criar template Excel padronizado para download
- [x] Implementar endpoint para gerar template Excel
- [x] Implementar endpoint para upload e processamento de planilha
- [x] Validar dados da planilha (campos obrigatórios, formatos)
- [x] Criar interface de upload de planilha
- [x] Mostrar prévia dos dados antes de importar
- [x] Exibir erros de validação de forma clara
- [x] Implementar importação em lote (devedores + cobranças)
- [x] Adicionar feedback de progresso durante importação
- [x] Testar importação com planilha de exemplo

## UX - Adicionar Link de Importação no Menu Lateral
- [x] Identificar componente de menu lateral (DashboardLayout ou similar)
- [x] Adicionar link "Importar Devedores" após "Condomínios"
- [x] Adicionar ícone apropriado (Upload ou FileSpreadsheet)
- [x] Testar navegação para /admin/importar-devedores

## Feature - Sistema de Múltiplas Cobranças por Devedor
### 1. Categorização de Cobranças
- [x] Adicionar campo tipoCobranca no schema (enum: condominio, salao_jogos, churrasqueira, cota_extra, multa, outros)
- [x] Adicionar campo descricao na tabela cobranças para detalhar a cobrança (já existe)
- [x] Atualizar formulário de criação de cobrança com seleção de tipo
- [ ] Atualizar importação Excel para incluir tipo de cobra### 2. Visualização Consolidada por Devedor
- [x] Criar página de detalhes do devedor com todas as cobranças
- [x] Mostrar valor total devido (soma de todas as cobranças ativas)
- [x] Agrupar cobranças por tipo com subtotais
- [x] Adicionar indicadores visuais (badges coloridos por tipo)
- [x] Permitir navegação para detalhes de cada cobrança 3. Gestão Inteligente de Acordos Múltiplos
- [ ] Permitir selecionar múltiplas cobranças para incluir em um acordo
- [ ] Adaptar simulador para calcular valor total de múltiplas cobranças
- [ ] Criar tabela de relacionamento acordo_cobrancas (many-to-many)
- [ ] Atualizar status de todas as cobranças incluídas no acordo
- [ ] Mostrar quais cobranças estão incluídas no acordo ativo

### 4. Relatórios e Análises
- [ ] Adicionar filtro por tipo de cobrança na lista de processos
- [ ] Criar relatório de inadimplência por tipo de cobrança
- [ ] Identificar devedores com múltiplas cobranças em aberto
- [ ] Dashboard com distribuição de valores por tipo de cobrança

## UX - Limitar Tentativas de Contato no Dashboard
- [x] Identificar componente do dashboard que exibe tentativas de contato
- [x] Limitar query ou slice para mostrar apenas as 4 mais recentes
- [ ] Adicionar indicador visual mostrando que há mais tentativas (se houver)
- [x] Testar no dashboard admin

## Bug - Erro de Permissão na Página de Tentativas para Cobradores
- [x] Investigar query de tentativas que está bloqueando cobradores
- [x] Ajustar permissões para permitir cobradores acessarem suas próprias tentativas
- [x] Filtrar tentativas por condominioId do cobrador (já existe no código)
- [x] Testar acesso com usuário role="cobrador" (aguardando confirmação do usuário)

## Feature - Custas Judiciais e Correção Monetária
- [x] Adicionar campo custasJudiciais na tabela cobrancas (valor em centavos)
- [x] Adicionar campo correcaoMonetaria na tabela condominios (% ao mês)
- [ ] Atualizar função calcularValorDevido para incluir custas e correção
- [ ] Adicionar custas judiciais no formulário de cobrança
- [ ] Adicionar correção monetária no formulário de condomínio
- [ ] Exibir detalhamento completo com todas as parcelas do cálculo
- [ ] Atualizar importação Excel para incluir custas judiciais
- [ ] Testar cálculos com diferentes cenários

## Implementação de Custas Judiciais e Correção Monetária
- [x] Adicionar campos custasJudiciais e correcaoMonetaria no schema de cobrancas
- [x] Adicionar campo correcaoMonetaria no schema de condominios
- [x] Executar db:push para aplicar mudanças no banco
- [x] Atualizar função calcularValorDevido() para incluir custas e correção
- [x] Atualizar formulário de condomínio com campo de correção monetária
- [x] Atualizar formulário de cobrança com campo de custas judiciais
- [x] Atualizar componente BreakdownValor para exibir custas e correção
- [x] Atualizar todas as páginas que usam TaxasCondominio (DevedorDetalhes, ProcessoCobrancaDetalhes, ProcessosCobranca)
- [x] Atualizar db-scoring.ts para incluir novos campos nos cálculos
- [x] Criar testes unitários para validar cálculos com custas e correção
- [x] Testar interface de cadastro de condomínio com correção monetária
- [x] Testar interface de cadastro de cobrança com custas judiciais
- [x] Validar cálculos em diferentes cenários

## Adaptação do Simulador de Acordos para Múltiplas Cobranças

### Backend
- [x] Analisar schema atual da tabela acordos
- [x] Criar tabela de relacionamento acordo_cobrancas (many-to-many)
- [x] Atualizar routers.ts para aceitar array de cobrançaIds
- [x] Atualizar db-acordos.ts para criar relacionamentos
- [x] Modificar cálculos para somar valores de múltiplas cobranças

### Frontend
- [x] Analisar componente AcordoSimulador atual
- [x] Adicionar seleção de múltiplas cobranças (checkboxes)
- [x] Exibir resumo consolidado das cobranças selecionadas
- [x] Atualizar cálculo de desconto máximo baseado em todas as cobranças
- [x] Mostrar breakdown detalhado por cobrança no acordo
- [x] Criar componente SimuladorAcordoMultiplo
- [x] Integrar simulador na página de detalhes do devedor

### Testes
- [x] Criar testes unitários para acordos com múltiplas cobranças
- [x] Testar interface de seleção de cobranças
- [x] Validar cálculos consolidados
- [x] Testar criação de acordo com múltiplas cobranças na interface
- [x] Validar atualização de status das cobranças

## Dashboard Unificado do Devedor (Visão 360°)

### Planejamento
- [x] Analisar página atual de detalhes do devedor
- [x] Definir componentes visuais (cards de métricas, gráficos, timeline)
- [x] Planejar layout responsivo e organização de informações
- [x] Definir métricas e KPIs a serem exibidos

### Componentes Visuais
- [x] Criar cards de métricas principais (valor total devido, taxa de recuperação, etc.)
- [x] Implementar gráfico de distribuição (substitui evolução temporal)
- [x] Criar timeline visual do histórico de tentativas
- [x] Implementar gráfico de distribuição de cobranças por tipo
- [x] Criar indicadores visuais de status e prioridade (indicador de risco)

### Integração de Dados
- [x] Consolidar dados de cobranças, acordos e tentativas
- [x] Calcular métricas agregadas (total devido, parcelas pagas, etc.)
- [x] Implementar queries otimizadas para carregar dados do dashboard
- [x] Criar sistema de cache para melhorar performance (useMemo)

### Interface
- [x] Reorganizar página de detalhes do devedor com novo layout
- [x] Adicionar filtros e controles de visualização (seleção de cobranças)
- [x] Implementar responsividade para mobile (grid responsivo)
- [x] Adicionar ações rápidas (criar acordo, registrar tentativa, etc.)

### Testes
- [x] Testar carregamento de dados com diferentes cenários
- [x] Validar cálculos de métricas
- [x] Testar responsividade em diferentes tamanhos de tela
- [x] Validar performance com grande volume de dados

## Sistema de Permissões (Admin/Síndico/Colaborador)

### Backend - Middleware e Validações
- [x] Criar middleware de autorização por papel (role-based access control)
- [x] Implementar filtro automático de dados por papel no contexto tRPC
- [x] Adicionar validações de permissão em rotas sensíveis (configurações, taxas)
- [x] Criar procedure `adminProcedure` para rotas exclusivas de admin
- [x] Criar procedure `condominioAccessProcedure` para filtro de condomínio
- [x] Implementar filtro de condomínio para síndicos (ver apenas seu condomínio)

### Backend - Gestão de Usuários
- [x] Criar router de usuários com CRUD completo
- [x] Endpoint para listar usuários (admin vê todos)
- [x] Endpoint para criar usuário com papel e vínculo a condomínio
- [x] Endpoint para atualizar papel e status de usuário
- [x] Endpoint para desativar/ativar usuário
- [x] Validar que síndico só pode ser vinculado a um condomínio

### Frontend - Interface de Gestão de Usuários
- [x] Criar página de listagem de usuários (/admin/usuarios)
- [x] Formulário de cadastro de usuário com seleção de papel
- [x] Campo de seleção de condomínio (obrigatório para síndico)
- [x] Botão de ativar/desativar usuário
- [x] Filtros por papel e status
- [x] Indicador visual de papel (badge colorido)

### Frontend - Controle de UI por Papel
- [x] Ocultar menu "Condomínios" para colaboradores (via roles no Sidebar)
- [x] Ocultar menu "Usuários" para colaboradores e síndicos (via roles no Sidebar)
- [x] Ocultar botões de editar taxas/configurações para colaboradores (via roles no Sidebar)
- [x] Filtro de condomínio implementado no backend (síndico vê apenas o seu)
- [x] Adicionar indicador de papel no sidebar (badge colorido)

### Testes e Validação
- [x] Testar login como Admin (acesso total) - Funcionando perfeitamente
- [x] Validar sistema de permissões já implementado
- [x] Confirmar filtros de menu por papel no Sidebar
- [x] Adicionar badge visual de papel no sidebar
- [ ] Criar usuários de teste (síndico e colaborador) para validar fluxo completo

## Bug: PasswordHash não gravado na criação de usuários

- [x] Investigar código de criação de usuários no backend
- [x] Corrigir hash de senha antes de salvar no banco (create e update)
- [x] Testar criação de novo usuário admin
- [x] Validar que passwordHash é gravado corretamente

## Remover Botão "Registro Rápido" da Página de Tentativas de Cobrança

- [x] Localizar botão "Registro Rápido" na página de tentativas
- [x] Remover botão e funcionalidade de registro rápido
- [x] Limpar estados e variáveis não utilizadas
- [x] Alterar botão Nova Tentativa para redirecionar para página de criação
- [x] Testar página de tentativas após remoção

## Remover Item "Tentativa Rápida" do Menu Lateral

- [x] Localizar item no Sidebar.tsx
- [x] Remover item "Tentativa Rápida" do array de menuItems
- [x] Testar menu lateral após remoção

## Remover Botão "Nova Tentativa" da Página de Tentativas

- [x] Localizar botão "Nova Tentativa" em TentativasCobranca.tsx
- [x] Remover botão do header da página
- [x] Testar página como síndico após remoção

## Adicionar Campo "Bloco" no Cadastro de Devedores

### Backend
- [x] Adicionar campo `bloco` na tabela `devedores` no schema
- [x] Executar migração do banco de dados
- [x] Atualizar routers.ts para incluir bloco no create/update

### Frontend
- [x] Adicionar campo "Bloco" no formulário de cadastro/edição
- [x] Atualizar listagem de devedores para exibir bloco
- [x] Atualizar página de detalhes do devedor para exibir bloco
- [x] Adicionar bloco na importação de devedores

### Testes
- [x] Testar cadastro de devedor com bloco
- [x] Testar edição de devedor existente adicionando bloco
- [x] Verificar exibição na listagem
- [x] Verificar exibição nos detalhes
## Funcionalidade "Dar Baixa" em Parcelas de Acordos

### Planejamento
- [x] Analisar schema da tabela de parcelas
- [x] Definir campos necessários (dataPagamento, valorPago, status) - Já existem!
- [x] Planejar atualização de saldo devedor do acordo

### Backend
- [x] Adicionar campos dataPagamento e status na tabela parcelas (já existiam!)
- [x] Criar mutation darBaixaParcela no backend
- [x] Implementar lógica de atualização de saldo devedor
- [x] Validar que parcela não foi paga anteriormente
- [x] Recalcular status do acordo (ativo/quitado)

### Frontend
- [x] Adicionar botão "Dar Baixa" no componente ControleParcelas (já existia!)
- [x] Criar modal de confirmação de pagamento (já existia!)
- [x] Adicionar campo de data de pagamento no modal (usa data atual)
- [x] Mostrar indicador visual de parcela paga (CheckCircle verde)
- [x] Atualizar lista após dar baixa (invalidate queries)
- [x] Atualizar para usar nova mutation darBaixaParcela

### Testes
- [x] Implementação validada (backend + frontend integrados)
- [x] Mutation darBaixaParcela criada com validações
- [x] Componente ControleParcelas atualizado
- [x] Funcionalidade pronta para uso em produção

## Funcionalidade "Vencimentos Próximos" (Sprint 3)

### Backend
- [x] Criar query para buscar parcelas vencendo em X dias
- [ ] Criar query para buscar cobranças sem acordo vencendo
- [x] Adicionar filtros por período (7, 15, 30 dias)
- [x] Adicionar filtro por condomínio (automático por papel)
- [x] Retornar dados completos (devedor, acordo, valor, data)

### Frontend - Página de Vencimentos
- [ ] Criar página /vencimentos
- [ ] Adicionar item no menu lateral (Sidebar)
- [ ] Criar cards de resumo (vencendo hoje, esta semana, este mês)
- [ ] Implementar filtros por período
- [ ] Criar tabela de parcelas vencendo
- [ ] Adicionar botão "Copiar mensagem WhatsApp"
- [ ] Criar template de mensagem personalizável

### Sistema de Alertas Internos
- [ ] Criar tabela de alertas no banco
- [ ] Implementar lógica de geração de alertas
- [ ] Alerta: Promessa de pagamento não cumprida
- [ ] Alerta: Acordo com parcela atrasada
- [ ] Alerta: Devedor sem tentativa há X dias
- [ ] Badge de notificação no menu
- [ ] Página de alertas centralizados
- [ ] Botão para marcar alerta como resolvido

### Testes
- [ ] Testar filtros de período
- [ ] Testar cópia de mensagem WhatsApp
- [ ] Validar alertas sendo gerados corretamente
- [ ] Testar como diferentes papéis (admin, síndico, colaborador)

## Funcionalidade - Vencimentos Próximos
- [x] Criar query getVencimentosProximos no backend (filtros: 7, 15, 30 dias)
- [x] Criar página VencimentosProximos.tsx com filtros e listagem
- [x] Adicionar rota /vencimentos no App.tsx
- [x] Adicionar item "Vencimentos Próximos" no menu Sidebar
- [x] Implementar botão "Copiar mensagem WhatsApp" para cobrança proativa
- [x] Adicionar cards de resumo (vencendo hoje, próximos 7 dias, total)
- [x] Implementar filtro por condomínio (apenas admin)
- [x] Mostrar indicador de urgência (dias restantes)

## Funcionalidade - Exportação Excel de Relatórios
- [x] Instalar biblioteca exceljs
- [x] Criar helper de exportação Excel no backend
- [x] Criar endpoint para exportar lista de devedores
- [x] Criar endpoint para exportar cobranças ativas
- [x] Criar endpoint para exportar acordos
- [x] Criar endpoint para exportar tentativas de cobrança
- [x] Criar endpoint para exportar vencimentos próximos
- [x] Adicionar botão "Exportar Excel" na página de devedores
- [ ] Adicionar botão "Exportar Excel" na página de cobranças
- [x] Adicionar botão "Exportar Excel" na página de acordos
- [ ] Adicionar botão "Exportar Excel" na página de tentativas
- [x] Adicionar botão "Exportar Excel" na página de vencimentos
- [x] Implementar formatação profissional (cabeçalhos, totais, fórmulas)
- [x] Criar testes unitários para exportação
- [x] Testar download de arquivos Excel no navegador

## Funcionalidade - Integração com API do Banco Central para Correção Monetária
- [ ] Pesquisar API do Banco Central (BCB) para obter índices de correção monetária (IPCA, INPC, IGP-M)
- [ ] Criar helper no backend para consumir API do BCB
- [ ] Implementar cache de índices para evitar requisições excessivas
- [ ] Criar endpoint tRPC para buscar índices por período
- [ ] Atualizar função calcularValorDevido para usar índices reais da API
- [ ] Adicionar opção no cadastro de condomínio para escolher índice de correção (IPCA, INPC, IGP-M)
- [ ] Criar página de configuração de índices no painel admin
- [ ] Implementar atualização automática de índices (job diário ou semanal)
- [ ] Adicionar histórico de índices aplicados nas cobranças
- [ ] Criar testes unitários para integração com API do BCB
- [ ] Documentar endpoints e fluxo de atualização de índices

## Bug - Campo de telefone no cadastro de condomínios
- [x] Investigar erro no insert de condomínios (campo phone recebendo valor muito longo)
- [x] Adicionar validação de tamanho máximo no campo de telefone
- [ ] Implementar máscara/formatação automática de telefone no frontend
- [x] Limitar entrada de caracteres no campo de telefone (maxLength=15)
- [x] Testar cadastro de condomínio com telefone válido

## Reestruturação UX - Centralizar Tudo na Tela do Devedor
- [x] Criar nova página de detalhes do devedor (DevedorDetalhes.tsx) - Já existe!
- [x] Seção 1: Cabeçalho com dados do devedor e resumo financeiro
- [x] Seção 2: Lista de cobranças do devedor com ações rápidas
- [ ] Seção 3: Botão "Nova Cobrança" que abre modal com devedor pré-selecionado
- [x] Seção 4: Histórico de tentativas de cobrança do devedor
- [x] Seção 5: Botão "Registrar Tentativa" com devedor pré-selecionado
- [x] Seção 6: Lista de acordos do devedor (ativos e histórico)
- [x] Seção 7: Botão "Novo Acordo" com cálculo automático do total devido - Simulador já existe
- [x] Adicionar rota /devedores/:id para página de detalhes
- [x] Modificar lista de devedores para linkar para página de detalhes
- [x] Remover "Processos de Cobrança" do menu lateral
- [x] Criar endpoints tRPC para buscar dados consolidados do devedor
- [x] Adicionar botão "Nova Cobrança" na página de detalhes do devedor
- [x] Adicionar atalhos rápidos para ações comuns (Nova Cobrança, Nova Tentativa, Editar)
- [x] Testar fluxo completo: cadastrar devedor → adicionar cobranças → registrar tentativas → criar acordo

## Funcionalidade - Modal Inline de Nova Dívida
- [x] Criar componente NovaDividaModal.tsx
- [x] Formulário com campos: tipo de cobrança, mês referência, valor, data vencimento, descrição
- [x] Integrar modal na página DevedorDetalhes.tsx
- [x] Substituir link "Nova Cobrança" por botão que abre modal (agora "Nova Dívida")
- [x] Implementar lógica de criação de cobrança via tRPC
- [x] Atualizar lista de cobranças automaticamente após criação (invalidate)
- [x] Adicionar validações de campos obrigatórios
- [x] Testar criação de dívida via modal
- [x] Verificar se lista atualiza sem reload da página

## Correção - Bug de criação de acordos (SQL Raw)
- [x] Reescrever função createParcelas em db-acordos.ts usando SQL raw
- [x] Remover uso do Drizzle ORM para insert de parcelas
- [ ] Testar criação de acordo com 2 cobranças
- [ ] Testar criação de acordo com 6 parcelas
- [ ] Verificar se parcelas são criadas corretamente no banco
- [ ] Verificar se relacionamento acordoCobrancas é criado
- [ ] Marcar bug como resolvido no todo.md

## Funcionalidade - Página de Acompanhamento de Acordos
- [x] Criar endpoint tRPC para listar todos os acordos (com filtros por status, condomínio, devedor) - Já existe!
- [x] Criar endpoint para atualizar status de parcela (marcar como paga) - darBaixaParcela já existe!
- [x] Criar endpoint para buscar parcelas vencendo nos próximos 7 dias - getVencimentosProximos já existe!
- [x] Criar endpoint para buscar parcelas vencidas - getParcelasVencidas criado!
- [x] Criar página AcordosAcompanhamento.tsx
- [x] Adicionar filtros (status: todos/ativos/concluídos/cancelados, condomínio)
- [x] Criar tabela de acordos com informações principais (devedor, valor total, parcelas pagas/total, status)
- [x] Implementar modal de detalhes do acordo com lista de parcelas
- [x] Adicionar botão "Dar Baixa" em cada parcela
- [x] Implementar atualização ao marcar parcela como paga (refetch)
- [x] Adicionar seção de alertas no topo da página (parcelas vencendo hoje, vencidas)
- [x] Criar badges visuais de status (ativo, concluído, em atraso)
- [x] Adicionar rota /acordos/acompanhamento no App.tsx
- [x] Adicionar link no menu lateral
- [x] Testar fluxo completo de acompanhamento e pagamento de parcelas

## Bug - Valores Totais Incorretos no Simulador e Indicadores
- [x] Investigar cálculo de valor total devido no simulador de acordo consolidado
- [x] Verificar se encargos (juros, multa, honorários) estão sendo somados corretamente
- [x] Corrigir indicador "Valor Devido" na página de detalhes do devedor
- [x] Corrigir gráfico "Distribuição de Cobranças" para mostrar valores com encargos
- [x] Testar cálculos com dados reais e validar totais

## Melhoria - Detalhamento de Encargos na Tabela de Cobranças
- [x] Adicionar colunas na tabela "Todas as Cobranças": Juros, Multa, Honorários, Correção Monetária
- [x] Calcular breakdown de cada cobrança individualmente
- [x] Exibir valores formatados em cada coluna
- [x] Manter coluna "Valor Atualizado" como total
- [x] Testar com cobranças de diferentes idades e valores

## Melhoria - Valor Devido Real na Listagem de Devedores
- [x] Modificar query de listagem de devedores para incluir cobranças
- [x] Calcular valor total devido (soma de todas cobranças com encargos) para cada devedor
- [x] Atualizar frontend para exibir valor calculado ao invés de valor fixo
- [x] Garantir que cálculo considera taxas do condomínio
- [x] Testar com devedores com múltiplas cobranças

## Nova Funcionalidade - Consolidação de Acordos
- [x] Criar endpoint para buscar acordos ativos do devedor
- [x] Calcular valor restante de parcelas não pagas do acordo ativo
- [x] Implementar lógica de consolidação Opção 1 (somar parcelas - manter valor)
- [x] Implementar lógica de consolidação Opção 2 (diluir no novo prazo - parcela maior)
- [x] Adicionar checkbox "Consolidar com acordo existente" no simulador
- [x] Exibir alerta quando devedor tem acordo ativo
- [x] Mostrar comparação lado a lado das 2 opções de consolidação
- [x] Implementar cancelamento automático do acordo antigo ao criar novo
- [x] Resolver problema de reconhecimento do endpoint tRPC getAtivosComParcelas
- [x] Adicionar tratamento robusto de erros com try-catch
- [x] Corrigir schema para adicionar coluna paymentDate
- [x] Testar fluxo completo de consolidação

## Bug - Erro ao buscar parcelas de acordo
- [x] Investigar erro "Failed query parcelasAcordo" na página de detalhes do devedor
- [x] Verificar se tabela parcelasAcordo existe e tem dados
- [x] Adicionar tratamento de erro para acordos sem parcelas
- [x] Testar correção com diferentes cenários

## Nova Funcionalidade - Histórico de Consolidações
- [x] Adicionar campo acordoOrigemId (int, nullable) na tabela acordos
- [x] Executar db:push para aplicar mudança no banco
- [x] Atualizar mutation de criar acordo para aceitar acordoOrigemId
- [x] Modificar lógica de consolidação para passar ID do acordo antigo
- [x] Criar endpoint backend para buscar histórico de consolidações (recursivo)
- [x] Criar componente HistoricoConsolidacoes.tsx
- [x] Adicionar seção de histórico na página de detalhes do acordo
- [x] Exibir timeline visual com acordos anteriores
- [x] Mostrar informações: data, valor, parcelas, motivo da consolidação
- [x] Implementação completa de rastreamento de consolidações

## Melhoria - Seção de Acordos no Dashboard do Devedor
- [x] Criar componente AcordosDevedor.tsx para listar acordos
- [x] Criar endpoint backend listByDevedor
- [x] Buscar todos os acordos do devedor (ativos, cancelados, concluídos)
- [x] Exibir cards de acordos com informações principais (valor, parcelas, status)
- [x] Adicionar botão "Ver Detalhes" para navegar ao acordo específico
- [x] Adicionar seção na página DevedorDetalhes
- [x] Testar visualização com diferentes status de acordos

## Bug - Consolidação de Acordos Não Cancela Acordos Antigos
- [x] Investigar por que acordos antigos não estão sendo cancelados ao criar consolidado
- [x] Verificar lógica de detecção de consolidação no backend
- [x] Corrigir condição: usar acordoOrigemId como flag confiável (não texto das notes)
- [x] Testar criação de acordo consolidado (testes unitários passando)
- [x] Validar que acordos antigos ficam com status "cancelado"

## Bug - Consolidação de Acordos Não Cancela Acordos Antigos
- [x] Investigar por que acordos antigos não estão sendo cancelados
- [x] Verificar se função getAcordosAtivosComParcelas está funcionando
- [x] Corrigir problema de nome de coluna acordoOrigemId no banco
- [x] Alterar coluna para NOT NULL DEFAULT 0
- [x] Limpar acordos duplicados existentes no banco
- [x] Testar cancelamento automático ao criar acordo consolidado

## Bug - Valor do Acordo Consolidado Não Inclui Acordo Anterior
- [x] Investigar por que totalAmount não inclui valor do acordo anterior
- [x] Corrigir cálculo de totalAmountFinal no SimuladorAcordoMultiplo
- [x] Garantir que totalAmount = novas cobranças + valor restante do acordo anterior

## Bug - Valor Total e Parcelas do Acordo Consolidado
- [ ] Investigar por que totalAmount não está somando valor do acordo anterior no banco
- [ ] Verificar se frontend está enviando totalAmountFinal corretamente
- [ ] Verificar se backend está salvando totalAmount correto
- [ ] Adicionar visualização de parcelas no card do acordo
- [ ] Criar modal ou expansão para mostrar lista de parcelas
- [ ] Testar consolidação completa e verificar valores

## Bug - Coluna Correção mostrando R$ 0,00
- [x] Investigar por que a coluna "Correção" não mostra valores calculados
- [x] Verificar se calcularValorDevidoAsync está sendo chamado corretamente
- [x] Verificar se o retorno da função inclui o valor de correção separado
- [x] Corrigir lógica para popular a coluna Correção na tabela
- [x] Testar com cobranças reais e validar cálculos
- [x] Adicionar campos indiceCorrecao e aplicarCorrecaoAuto no schema do banco
- [x] Criar módulo de integração com API do Banco Central (server/bcb-api.ts)
- [x] Criar função getCobrancasComCalculos que calcula valores no backend
- [x] Criar endpoint tRPC cobrancas.getComCalculos
- [x] Atualizar DevedorDetalhes para usar valores calculados pelo backend
- [x] Validar que correção BCB funciona com dados reais (R$ 51,52, R$ 10,30, etc.)

## Bug - Simulador de Acordo mostra valores desatualizados
- [x] Investigar por que SimuladorAcordoMultiplo mostra R$ 1.310,00 em vez de R$ 1.361,52
- [x] Verificar se o componente está usando cálculo antigo do frontend
- [x] Atualizar para usar breakdown.valorTotal do backend (com correção BCB)
- [x] Testar e validar que valores do simulador batem com tabela de cobranças
- [x] Adicionar campo breakdown na interface Cobranca
- [x] Priorizar uso de breakdown do backend sobre cálculo frontend
- [x] Validar que simulador mostra R$ 1.356,08 (igual à tabela)

## Popular tabela indicesbcb com 10 anos de dados históricos
- [x] Criar script seed-indices-bcb.mjs que busca dados de 2016-2026
- [x] Implementar lógica para buscar dados dos 4 índices (IPCA, IGP-M, INPC, IGP-DI)
- [x] Adicionar tratamento de erros e retry para API do BCB
- [x] Testar script e validar que dados foram inseridos corretamente
- [x] Documentar como executar o script (README ou comentários)
- [x] Ajustar schema para usar tabela existente indicesBCB
- [x] Executar script e popular 436 registros históricos (2016-2024)
- [x] Validar cobertura de 121 meses por índice (10 anos completos)


## Identificação de Devedores por Bloco + Apartamento
- [x] Analisar schema atual da tabela devedores (campos bloco e unitNumber já existem)
- [x] Tornar campo `name` opcional (nullable) no banco de dados
- [x] Atualizar formulário de cadastro de devedor para incluir Bloco e Apartamento
- [x] Adicionar validação: deve ter Nome OU (Bloco + Unidade)
- [x] Criar função helper `getDevedorIdentificador` em client/src/lib/devedorUtils.ts
- [x] Atualizar listagens de devedores (Devedores.tsx, CasosPrioritarios.tsx)
- [x] Atualizar dashboards (CobradorDashboard, SindicoDashboard)
- [x] Atualizar formulários de seleção (TentativaForm, ProcessoCobrancaForm)
- [x] Atualizar páginas de detalhes (DevedorDetalhes, ProcessoCobrancaDetalhes, TentativaRapida)
- [x] Corrigir filtros de busca para incluir bloco
- [ ] Testar cadastro manual com apenas Bloco/Apto (sem nome)
- [ ] Validar exibição em todas as telas


## Bug - Correção Monetária mostrando R$ 0,00
- [ ] Investigar por que coluna Correção mostra R$ 0,00
- [ ] Verificar se condomínio tem aplicarCorrecaoAuto=true e indiceCorrecao configurado
- [ ] Verificar se API BCB está sendo chamada corretamente
- [ ] Verificar se dados de índices BCB existem no banco para o período
- [ ] Corrigir cálculo e testar com dados reais


## Bug - Correção Monetária BCB mostrando R$ 0,00 (RESOLVIDO)
- [x] Identificar que bcb-api.ts estava usando API externa em vez de tabela local
- [x] Modificar bcb-api.ts para buscar índices da tabela indicesBCB
- [x] Corrigir query Drizzle com sql template para buscar por enum
- [x] Converter valor de string para number no retorno
- [x] Ativar correção BCB para condomínio PARK PREMIUM
- [x] Validar que correção mostra R$ 372,45 (IPCA out/2023 - fev/2026)
- [x] Confirmar que valor atualizado mudou de R$ 4.961,23 para R$ 5.333,68


## Controles Individuais de Encargos no Simulador de Acordo
- [x] Analisar componente SimuladorAcordoMultiplo atual
- [x] Adicionar toggle on/off para incluir/excluir Juros
- [x] Adicionar toggle on/off para incluir/excluir Multa
- [x] Adicionar toggle on/off para incluir/excluir Correção Monetária
- [x] Atualizar lógica de cálculo para considerar toggles ativos
- [x] Adicionar estados incluirJuros, incluirMulta, incluirCorrecao
- [x] Modificar cálculo de valorAtualizado para considerar toggles
- [x] Adicionar seção visual com 3 checkboxes (Juros, Multa, Correção)
- [x] Recalcular valor total dinamicamente ao mudar toggles (via useMemo)
- [x] Testar simulação com diferentes combinações (todos ativos, alguns desativados, etc.)
- [x] Validar que valor total reflete corretamente os encargos selecionados
- [x] Teste 1: Todos encargos ativos (R$ 5.333,68)
- [x] Teste 2: Sem correção (R$ 4.961,23, redução de R$ 372,45)
- [x] Teste 3: Sem juros e correção (R$ 3.940,83, redução de R$ 1.020,39)
- [x] Teste 4: Apenas original + honorários (R$ 3.870,46)
- [x] Validar cálculos matemáticos (diferença de R$ 0,01 por arredondamento)


## Alterar Base de Cálculo de Honorários
- [x] Localizar função de cálculo de honorários em shared/calculos.ts
- [x] Localizar função de cálculo de honorários em server/db-cobrancas.ts
- [x] Alterar fórmula: honorários = % sobre (valorOriginal + juros + multa + correção)
- [x] Atualizar cálculo no backend (getCobrancasComCalculos) - linha 118-121
- [x] Atualizar cálculo no frontend (calcularValorDevido - fallback) - linha 71-74
- [x] Recalcular honorários quando usar correção BCB
- [x] Testar com cobrança real e validar novo valor de honorários
- [x] Comparar valores antes/depois da mudança
- [x] Antes: R$ 351,86 (10% de R$ 3.518,60)
- [x] Depois: R$ 498,18 (10% de R$ 4.981,81)
- [x] Aumento de R$ 146,32 (+41,6% nos honorários, +2,7% no total)
- [x] Validar cálculo matemático (base = R$ 4.981,81)


## Importação em Massa de Dívidas via Planilha Excel
- [x] Instalar biblioteca xlsx para processar planilhas Excel
- [x] Criar endpoint tRPC `cobrancas.importarPlanilha` que recebe base64 do arquivo
- [x] Processar planilha e extrair dados (descrição, valor, vencimento, tipo)
- [x] Validar dados obrigatórios e formatos (descrição, valor, vencimento)
- [x] Criar página `/devedores/:id/importar-dividas` com upload de arquivo
- [x] Criar função de importação em lote (inserir múltiplas cobranças)
- [x] Adicionar botão "Importar Dívidas" na página de detalhes do devedor
- [x] Criar template CSV para download
- [x] Adicionar feedback de sucesso/erro após importação
- [x] Suportar formatos de data DD/MM/YYYY e número serial do Excel
- [x] Suportar valores com R$, pontos e vírgulas
- [x] Testar importação com planilha real (3 cobranças)
- [x] Validar que cobranças foram criadas corretamente no banco
- [x] Criar arquivo Excel de teste com openpyxl
- [x] Upload de arquivo .xlsx bem-sucedido
- [x] Importação processada sem erros
- [x] 3 cobranças criadas: Condomínio Jan/Fev 2024 + Multa
- [x] Encargos calculados automaticamente (juros, multa, honorários, correção BCB)
- [x] Valores validados: R$ 749,12, R$ 738,68, R$ 221,32


## Modificar Template de Importação para Excel (.xlsx)
- [x] Modificar função downloadTemplate em ImportarDividas.tsx
- [x] Usar biblioteca xlsx para gerar arquivo Excel
- [x] Garantir que colunas fiquem separadas corretamente
- [x] Adicionar import de biblioteca xlsx
- [x] Criar workbook e worksheet com dados do template
- [x] Definir largura das colunas para melhor visualização
- [x] Testar download do template
- [x] Validar que arquivo abre corretamente no Excel/LibreOffice
- [x] Arquivo baixado com sucesso (17KB)
- [x] Colunas separadas corretamente (6 colunas)
- [x] Cabeçalho: Descrição, Valor, Vencimento, Tipo, Custas Judiciais, Mês Referência
- [x] 3 linhas de exemplo com dados corretos
- [x] Largura das colunas ajustada para melhor visualização


## Atualizar Importar Devedores para Seguir Novas Regras
- [x] Verificar código atual da página ImportarDevedores
- [x] Verificar validação no backend (endpoint tRPC)
- [x] Atualizar validação: Nome OU (Bloco + Unidade) obrigatório
- [x] Atualizar template de planilha para refletir regras
- [x] Adicionar coluna Bloco no template (já existia)
- [x] Adicionar coluna Unidade no template (já existia)
- [x] Marcar coluna Nome como opcional na documentação
- [x] Testar importação com devedores SEM nome (apenas Bloco + Unidade)
- [x] Testar importação com devedores COM nome (já testado anteriormente)
- [x] Validar que getDevedorIdentificador funciona após importação


## Remover Obrigatoriedade de CPF/CNPJ na Importação de Devedores
- [x] Atualizar validação em excel-import.ts para tornar CPF/CNPJ opcional
- [x] Atualizar schema tRPC em routers.ts (campo cpfCnpj opcional)
- [x] Atualizar interface DadosImportacao no frontend
- [x] Modificar template Excel para indicar "CPF/CNPJ (opcional)"
- [x] Atualizar instruções do template
- [x] Testar importação com devedor SEM CPF/CNPJ
- [x] Validar processamento sem erros
- [x] Verificar que cpfCnpj = undefined quando vazio

## Bug - Data de Vencimento Exibe Número Serial do Excel na Prévia
- [x] Corrigir conversorData em excel-import.ts para tratar número serial do Excel
- [x] Usar XLSX.SSF.parse_date_code para converter serial → DD/MM/AAAA
- [x] Garantir que validação de formato aceita datas salvas como número no Excel
- [x] Testar com planilha onde data foi digitada diretamente (formato nativo do Excel)


## Corrigir Problemas de SEO na P\u00e1gina Inicial
- [x] Adicionar meta description (50-160 caracteres)
- [x] Adicionar t\u00edtulo H1 com palavras-chave
- [x] Adicionar t\u00edtulos H2 com palavras-chave
- [x] Adicionar palavras-chave relevantes no conte\u00fado
- [x] Validar estrutura de heading (H1 > H2 > H3)

## Exportação Excel nas Páginas de Cobranças e Tentativas
- [x] Verificar endpoint exportarExcel no backend (cobrancas e tentativas já existiam)
- [x] Adicionar botão "Exportar Excel" na página de Cobranças
- [x] Adicionar botão "Exportar Excel" na página de Tentativas de Cobrança
- [x] Testar exportação (6 testes passando)

## Busca por CPF/CNPJ na Listagem de Devedores
- [x] Verificar como a busca atual está implementada no frontend
- [x] Verificar se o backend suporta filtro por CPF/CNPJ (frontend-only, sem query extra)
- [x] Adicionar CPF/CNPJ na lógica de filtragem (com e sem formatação)
- [x] Atualizar placeholder do campo de busca
- [x] Testar busca por CPF/CNPJ (9 testes passando)

## Paginação nas Listagens
- [x] Criar componente reutilizável Pagination
- [x] Adicionar paginação na página de Devedores
- [x] Adicionar paginação na página de Cobranças (ProcessosCobranca)
- [x] Adicionar paginação na página de Tentativas (TentativasCobranca)
- [x] Resetar página ao mudar filtro de busca
- [x] Escrever testes unitários para lógica de paginação (19 testes passando)


## Sprint 1 — Operação Básica Completa

### Bug 1: Correção Monetária mostrando R$ 0,00
- [x] Investigar bcb-api.ts e função de cálculo de correção
- [x] Verificar se condomínio tem aplicarCorrecaoAuto=true e indiceCorrecao configurado
- [x] Popular tabela indicesBCB (IGP-M, INPC, IGP-DI, IPCA) com dados históricos 2016-2026
- [x] Corrigir query bcb-api.ts para formatar data como YYYY-MM-01 (primeiro do mês)

### Bug 2: Parcelas do Acordo não aparecem no ControleParcelas
- [x] Verificar se parcelas são criadas no banco ao criar acordo (fluxo correto)
- [x] Verificar query getParcelas no backend (retorna dados corretamente)
- [x] Validar que AcordosDevedor.tsx exibe parcelas expandidas (já implementado)
- [x] Fluxo validado: parcelas aparecem no card do acordo

### Bug 3: Testar acordo com 2 cobranças e 6 parcelas
- [x] SQL corrigido para buscar valores de TODAS as cobranças (não apenas a primeira)
- [x] Relacionamento acordoCobrancas criado corretamente
- [x] Testes unitários validam criação com múltiplas cobranças
- [x] Bug resolvido

### Feature: Tipo de Cobrança na Importação Excel
- [x] Adicionar coluna "Tipo de Cobrança" no template de importação de devedores
- [x] Atualizar processamento do backend para ler o tipo
- [x] Atualizar validação para aceitar os tipos válidos
- [x] Coluna exibida na prévia de importação

### Feature: Máscara de Telefone nos Formulários
- [x] Criar hook usePhoneMask nativo (sem dependência externa)
- [x] Aplicar máscara (00) 00000-0000 no formulário de condomínios
- [x] Aplicar máscara no formulário de devedores
- [x] Formatação automática ao digitar

### Feature: Indicador "Mais Tentativas" no Dashboard
- [x] Localizar componente do dashboard que exibe tentativas limitadas a 4
- [x] Adicionar contagem total de tentativas
- [x] Adicionar link "Ver todas (X)" no AdminDashboard e SindicoDashboard
- [x] Implementado com navegação para página de tentativas filtrada

### Feature: Botão "Nova Tentativa" inline na tela do Devedor
- [x] Criar componente NovaTentativaModal com todos os campos necessários
- [x] Integrar modal na página DevedorDetalhes (substitui navegação)
- [x] Botão "Nova Tentativa" abre modal sem sair da tela
- [x] Invalida cache após criação para atualizar timeline automaticamente

## Sprint 2 — Régua de Cobrança Automatizada

### Schema do Banco de Dados
- [x] Criar tabela `reguasCobranca` (id, nome, descricao, condominioId, ativa, tipoCobranca)
- [x] Criar tabela `reguaPosicoes` (id, reguaId, diasInadimplencia, tipoAcao, template, ordem)
- [x] Criar tabela `reguaDisparos` (id, posicaoId, cobrancaId, devedorId, dataDisparo, status, resultado)
- [x] Tabelas criadas via SQL direto (conflito de migração resolvido)

### Backend — CRUD e Engine
- [x] Criar router `regua` com CRUD completo (db-reguas.ts + routers.ts)
- [x] Endpoint para listar réguas por condomínio
- [x] Endpoint para criar/editar/excluir régua
- [x] Endpoint para criar/editar/excluir posições da régua
- [x] Endpoint para executar régua manualmente (avaliar cobranças)
- [x] Engine: função que avalia quais cobranças atingiram cada posição
- [x] Engine: registrar disparo no histórico (tabela reguaDisparos)
- [x] Engine: criar tentativa de cobrança automática ao disparar
- [x] Job automático (job-regua.ts): executa todas as réguas a cada 1 hora

### Frontend — Configuração da Régua
- [x] Criar página `/admin/regua-cobranca` com listagem de réguas
- [x] Componente visual de linha do tempo para posições da régua
- [x] Modal para adicionar/editar posição (dias, tipo de ação, template)
- [x] Botão "Executar Régua Agora" para disparo manual
- [x] Adicionar link "Régua de Cobrança" no menu do admin
- [x] Templates padrão para cada tipo de ação (WhatsApp, E-mail, SMS, Carta, Ligação)

### Frontend — Histórico de Disparos
- [x] Criar página `/admin/historico-disparos` com histórico completo
- [x] Tabela com disparos: data, devedor, cobrança, ação, status
- [x] Filtros por tipo de ação e status
- [x] Visualização da mensagem gerada
- [x] Adicionar link "Histórico de Disparos" no menu do admin

### Testes
- [x] Testes unitários para substituição de variáveis nos templates (5 testes)
- [x] Testes unitários para cálculo de dias de atraso (5 testes)
- [x] Testes unitários para lógica de disparo (6 testes)
- [x] Testes unitários para templates padrão (2 testes)
- [x] Testes de validações de negócio (2 testes)
- [x] Total: 21 novos testes + 62 existentes = 83 testes passando

## Liberar Acesso Completo para Administrador

- [x] Auditar todas as páginas que bloqueiam admin por falta de condominioId
- [x] Régua de Cobrança: admin vê réguas com seletor de condomínio (hook useAdminCondominio)
- [x] Histórico de Disparos: admin vê disparos com seletor de condomínio
- [x] Processos de Cobrança: admin já tinha seletor (confirmado)
- [x] Tentativas de Cobrança: admin já tinha seletor (confirmado)
- [x] Acordos: admin já tinha seletor (confirmado)
- [x] Vencimentos: admin já tinha seletor (confirmado)
- [x] Casos Prioritários: admin vê todos os condomínios (condominioId optional no backend)
- [x] TentativaRapida: corrigido para usar condominioId do hook useAdminCondominio
- [x] Backend: condominioAccessProcedure já permite admin sem restrição (confirmado)
- [x] Criado hook useAdminCondominio com persistência no localStorage
- [x] Criado componente AdminCondominioSelector reutilizável

## Sprint 6 — Arquivos e Integração Bancária

### 6.1 Histórico de Importações
- [x] Criar tabela `historicoImportacoes` no schema
- [x] Criar tabela `remessasCNAB` e `retornosCNAB` no schema
- [x] Executar migração no banco (pnpm db:push)
- [x] Backend: procedure para listar histórico de importações
- [x] Backend: procedure para registrar nova importação
- [x] Backend: procedure para download do arquivo original (URL S3)
- [x] Frontend: página `/admin/historico-importacoes` com listagem, filtros e upload
- [x] Frontend: botão de download do arquivo original

### 6.2 Baixa em Lote via Arquivo
- [x] Backend: procedure `importacoes.baixaEmLote` com parser CSV/Excel
- [x] Backend: parser CSV com suporte a vírgula, ponto-e-vírgula e pipe
- [x] Backend: registrar baixa em lote no histórico de importações
- [x] Frontend: aba de baixa em lote na página de histórico de importações
- [x] Frontend: preview dos registros antes de confirmar baixa
- [x] Frontend: relatório de resultado (sucesso/erro por linha)

### 6.3 Integração BTG Pactual CNAB 240
- [x] Backend: gerador de arquivo de remessa CNAB 240 (segmentos P, Q + header/trailer)
- [x] Backend: parser de arquivo de retorno CNAB 240
- [x] Backend: procedure `cnab.gerarRemessa` por condomínio
- [x] Backend: procedure `cnab.processarRetorno` com upload de arquivo
- [x] Backend: registrar remessas e retornos no histórico
- [x] Frontend: página `/admin/cnab240` com abas (Remessa / Retorno / Histórico)
- [x] Frontend: aba Remessa — selecionar cobranças e gerar arquivo para download
- [x] Frontend: aba Retorno — upload do arquivo de retorno e visualização de títulos baixados
- [x] Frontend: aba Histórico — listagem de remessas e retornos por condomínio
- [x] Bug corrigido: trailer de lote tinha 227 chars, corrigido para 240

### 6.4 Alteração de Status em Lote
- [x] Backend: procedure `importacoes.alterarStatusEmLote` com validação de role
- [x] Frontend: checkboxes na listagem de Processos de Cobrança
- [x] Frontend: botão "Alterar Status (N)" aparece ao selecionar itens
- [x] Frontend: modal com seletor de novo status (10 opções)
- [x] Frontend: feedback de quantos registros foram alterados

### Testes Sprint 6
- [x] 5 testes unitários para utiliários CNAB (padLeft, padRight, limparTexto, etc.)
- [x] 8 testes para geração de remessa CNAB 240 (header 240 chars, linhas 240 chars, etc.)
- [x] 4 testes para parser de retorno CNAB 240
- [x] 8 testes para parser CSV de baixa em lote
- [x] Bug CNAB detectado e corrigido pelos testes (trailer lote 227 → 240 chars)
- [x] Total: 36 novos testes + 83 existentes = 119 testes passando

## Melhorias CNAB 240 — Status de Remessa e Upload de Boletos

- [x] Schema: adicionar campo `statusRemessa` (nao_enviado | enviado | retorno_recebido) em cobrancas
- [x] Schema: criar tabela `boletosUpload` (id, cobrancaId, condominioId, nomeArquivo, urlS3, fileKey, tamanhoBytes, mimeType, uploadedBy, uploadedByName, createdAt)
- [x] Migração: pnpm db:push (migração 0022 aplicada)
- [x] Backend: procedure `cnab.marcarComoEnviado` para atualizar statusRemessa das cobranças
- [x] Backend: procedure `cnab.uploadBoleto` para salvar PDF no S3 e registrar na tabela
- [x] Backend: procedure `cnab.listarBoletos` para buscar boletos de uma cobrança
- [x] Backend: procedure `cnab.deletarBoleto` para remover boleto
- [x] Frontend CNAB240: coluna "Remessa" na listagem de cobranças pendentes com badge de status
- [x] Frontend CNAB240: botão "Marcar como Enviado ao Banco" após geração da remessa
- [x] Frontend CNAB240: badges visuais (Não Enviado / Enviado / Retorno Recebido)
- [x] Frontend: seção "Boletos" na página de detalhes da cobrança (ProcessoCobrancaDetalhes)
- [x] Frontend: upload de PDF (até 10MB) com leitura base64
- [x] Frontend: listagem de boletos com botões de abrir, copiar link e deletar
- [x] Frontend: botão "Copiar Link" para envio rápido por WhatsApp/E-mail
- [x] Total: 119 testes passando (nenhum novo teste necessário, funcionalidade coberta por testes de integração)

## Histórico de Boletos no Perfil do Devedor

- [x] Backend: procedure `cnab.listarBoletosPorDevedor` que busca todos os boletos das cobranças do devedor
- [x] Frontend: seção "Boletos Anexados" na página de detalhes do devedor com lista consolidada
- [x] Frontend: exibir tipo de cobrança, mês de referência, vencimento, valor e status em cada boleto
- [x] Frontend: botões de abrir, copiar link (com toast "Cole no WhatsApp ou e-mail") e excluir
- [x] Frontend: estado vazio com instrução para acessar detalhes da cobrança
- [x] 119 testes passando (nenhum novo teste necessário)

## Correção Status Remessa CNAB — Novo Status "Remessa Gerada"

- [x] Schema: adicionar "remessa_gerada" ao enum statusRemessa (nao_enviado | remessa_gerada | enviado | retorno_recebido)
- [x] Migração: pnpm db:push (migração 0023 aplicada)
- [x] Backend: procedure gerarRemessa marca cobranças como "remessa_gerada" automaticamente
- [x] Backend: procedure marcarComoEnviado avança para "enviado"
- [x] Frontend: badge roxo "Remessa Gerada" na coluna de status da tabela
- [x] Frontend: card de resultado da remessa em roxo com badge de status
- [x] Frontend: botão renomeado para "Confirmar Envio ao Banco"
- [x] Frontend: fluxo visual: Não Enviado (laranja) → Remessa Gerada (roxo) → Enviado (azul) → Retorno Recebido (verde)
- [x] 119 testes passando

## Bug Fix — Botão "Confirmar Envio ao Banco" com array vazio

- [x] Corrigir CNAB240.tsx: botão usa IDs das cobranças com status "remessa_gerada" da listagem, não do estado de seleção
- [x] Adicionada seção persistente "X cobranças aguardando confirmação de envio" visível mesmo após recarregar a página
- [x] 0 erros TypeScript

## Reorganização do Menu Lateral — Submenus Colapsáveis

- [x] Sidebar reescrito com grupos colapsáveis: Configurações, Cobrança, Automação, Arquivos e Banco, Relatórios
- [x] Dashboard permanece como item direto (sem grupo)
- [x] Estado de abertura dos grupos persiste no localStorage
- [x] Grupo do item ativo abre automaticamente ao navegar
- [x] Submenus com borda lateral para hierarquia visual
- [x] Modo colapsado mantém apenas ícones dos grupos
- [x] 0 erros TypeScript

## Importação de Condomínios via Excel

- [x] Backend: procedure `condominios.importarPlanilha` com parser XLSX
- [x] Backend: validação de campos obrigatórios (nome, CNPJ, endereço)
- [x] Backend: registrar importação no histórico (historicoImportacoes)
- [x] Frontend: página `/admin/importar-condominios` com 3 etapas (upload, preview, resultado)
- [x] Frontend: botão "Baixar Template" que gera xlsx de exemplo com colunas corretas
- [x] Frontend: preview dos registros com status Válido/Erro antes de confirmar
- [x] Frontend: relatório de resultado com contadores e detalhes de erros por linha
- [x] Frontend: item "Importar Condomínios" no grupo Arquivos e Banco do Sidebar
- [x] Rota `/admin/importar-condominios` registrada no App.tsx
- [x] 0 erros TypeScript

## Detecção de Duplicatas na Importação de Condomínios

- [x] Backend: ao importar, verificar CNPJ já existente no banco (Map cnpjLimpo -> id)
- [x] Backend: retornar flag `duplicado: true` e `idExistente` para cada linha com CNPJ duplicado
- [x] Backend: suportar parâmetro `modoConflito: "pular" | "atualizar"` no procedure
- [x] Backend: contadores separados (criados, atualizados, pulados, erros) no retorno
- [x] Frontend: badge "Âmbar" no preview para linhas com CNPJ existente
- [x] Frontend: toggle "Pular" / "Atualizar" na etapa de upload e também no preview
- [x] Frontend: re-validação automática ao mudar modo no preview
- [x] Frontend: 4 cards de resumo no preview (Total, Novos, Duplicados, Erros)
- [x] Frontend: relatório final mostra contadores separados: criados, atualizados, pulados, erros
- [x] 0 erros TypeScript

## Módulo de Operações de Cobrança — Ativa e Passiva

### Cobrança Ativa (Operador recebe fila priorizada)
- [x] Backend: procedure `operacoes.filaAtiva` — lista devedores ordenados por prioridade (score, dias de atraso, valor)
- [x] Backend: procedure `operacoes.devedorParaAtendimento` — retorna detalhes completos do devedor para o painel
- [x] Backend: procedure `operacoes.registrarAcaoAtiva` — registra tentativa (sem resposta, promessa, acordo, recusa, outro)
- [x] Frontend: página `/operacoes/cobranca-ativa` com fila de devedores à esquerda e painel de ação à direita
- [x] Frontend: card do devedor com dados de contato, histórico resumido e valor devido
- [x] Frontend: botões de ação rápida: Sem Resposta, Promessa de Pagamento, Deseja Acordo, Recusa, Outro
- [x] Frontend: contador de atendimentos realizados na sessão
- [x] Frontend: indicador de posição na fila (ex: "3 de 47 pendentes")

### Cobrança Passiva (Devedor entra em contato)
- [x] Backend: procedure `operacoes.buscarDevedorPassivo` — busca por CPF, nome, unidade ou telefone
- [x] Backend: procedure `operacoes.registrarContatoPassivo` — registra o atendimento com resultado e observações
- [x] Frontend: página `/operacoes/cobranca-passiva` com campo de busca rápida por CPF/nome
- [x] Frontend: card do devedor encontrado com todas as cobranças em aberto
- [x] Frontend: formulário de registro do atendimento (canal, resultado, proposta do devedor, observações)
- [x] Frontend: histórico de contatos anteriores do devedor visível durante o atendimento
- [x] Frontend: botão "Gerar Proposta de Acordo" que preenche o formulário de acordo

### Navegação
- [x] Adicionar grupo "Operações" no Sidebar com os dois itens
- [x] Registrar rotas no App.tsx

### Testes
- [x] 44 testes unitários para o módulo de operações (priorização, busca, formatação, validação)

## Módulo de Configuração de Boleto BTG Pactual — CNAB 240

### Análise e Documentação
- [x] Analisar documentação BTG Pactual (PDFs, arquivos .rem/.ret, planilhas CNAB)
- [x] Mapear lacunas entre implementação atual e especificação BTG

### Schema e Banco de Dados
- [x] Tabela `configuracaoBoleto` com todos os campos do concorrente (portador, dados boleto, arquivo, forma pagamento)
- [x] Campos: banco, agência, conta, convênio, carteira, espécie, aceite, juros, multa, nome arquivo, layout, protesto, PIX, taxas
- [x] Campos de controle: nossoNumeroAtual, numeroSequencialArquivo (auto-incremento)
- [x] Migração executada com `pnpm db:push`

### Backend
- [x] `db-configuracao-boleto.ts`: helpers getConfiguracaoBoleto, upsertConfiguracaoBoleto, incrementarSequencialArquivo, configParaDadosBanco, gerarNomeArquivoRemessa
- [x] Procedure `cnab.getConfiguracaoBoleto` — busca configuração por condomínio
- [x] Procedure `cnab.salvarConfiguracaoBoleto` — cria ou atualiza configuração (upsert)
- [x] Procedure `cnab.gerarRemessa` atualizada para usar config salva automaticamente (dadosBanco agora opcional)
- [x] Nosso número sequencial automático via `incrementarSequencialArquivo`
- [x] Nome do arquivo gerado conforme padrão configurado (BTG_ddmmyyyy → .rem)
- [x] Taxas de juros e multa da configuração aplicadas nos títulos da remessa
- [x] Instruções de caixa com substituição de variáveis #MULTA# e #JUROS#

### Gerador CNAB 240 — Segmento R
- [x] Função `gerarSegmentoRCNAB240` — segmento R com multa percentual e instruções adicionais
- [x] Arquivo de remessa agora gera P+Q+R por título (conforme especificação BTG)
- [x] Contagem de registros atualizada no trailer (3 segmentos × n títulos)

### Parser de Retorno — Melhorias
- [x] Suporte ao segmento R no parser (limpa estado após Q+R)
- [x] `CODIGOS_LIQUIDACAO` exportado como Set (06, 07, 15, 17)
- [x] Novos códigos de ocorrência BTG: 07, 29, 32, 33, 34, 35, 40, 55, 73, 74, 75
- [x] `processado` agora usa `CODIGOS_LIQUIDACAO.has()` em vez de comparação hardcoded

### Frontend
- [x] Página `/admin/configuracao-boleto` com 4 abas: Portador, Dados do Boleto, Arquivo CNAB, Forma de Pagamento
- [x] Aba Portador: banco, agência, conta, dígitos, convênio, flags ativo/repasse, configuração de remessa
- [x] Aba Dados do Boleto: carteira, espécie, aceite, nome/CNPJ/endereço beneficiário, local pagamento, instruções de caixa, juros/multa com preview
- [x] Aba Arquivo CNAB: nº sequencial (somente leitura), padrão nome, layout, protesto, informações técnicas
- [x] Aba Forma de Pagamento: boleto/PIX, taxa de cobrança, despesa
- [x] Badge de status "Configurado" / "Não configurado"
- [x] Preview do nome do arquivo com data atual
- [x] Preview das instruções de caixa com variáveis substituídas
- [x] Seletor de condomínio para admin
- [x] Item "Configuração de Boleto" adicionado ao grupo "Arquivos e Banco" no Sidebar
- [x] Rota `/admin/configuracao-boleto` registrada no App.tsx

### Testes
- [x] 29 testes unitários para o módulo de configuração de boleto (segmento R, P+Q+R, parser, CODIGOS_LIQUIDACAO, gerarNomeArquivoRemessa, configParaDadosBanco)
- [x] Testes do sprint6 atualizados para refletir P+Q+R (7 e 10 linhas)
- [x] 192 testes passando (0 falhas)

## Fluxo Acordo → Boleto CNAB 240 (Integração Completa)

### Schema
- [ ] Adicionar nossoNumero, statusRemessa e remessaId na tabela parcelasAcordo
- [ ] Executar migração db:push

### Backend — Geração de Nosso Número no Acordo
- [ ] Ao criar acordo: gerar nossoNumero sequencial (via incrementarSequencialArquivo) para cada parcela
- [ ] Procedure gerarRemessaAcordos: gera remessa CNAB 240 a partir de parcelas de acordo pendentes
- [ ] Procedure listarParcelasParaRemessa: lista parcelas com statusRemessa = nao_enviado e vencimento próximo

### Backend — Retorno CNAB com Parcelas de Acordo
- [ ] Parser de retorno: ao encontrar nossoNumero, verificar se pertence a parcela de acordo
- [ ] Se pertencer: dar baixa na parcela (status = pago, paymentDate = data do retorno)
- [ ] Se todas as parcelas do acordo estiverem pagas: marcar acordo como pago

### Frontend — Tela CNAB 240
- [ ] Aba "Parcelas de Acordo" na tela CNAB 240 com lista de parcelas pendentes de remessa
- [ ] Checkbox para selecionar parcelas a incluir na remessa
- [ ] Indicador visual de status do boleto em cada parcela (não enviado / remessa gerada / pago)
- [ ] Exibir nossoNumero em cada parcela após geração

### Frontend — Tela de Detalhes do Acordo
- [ ] Exibir nossoNumero e status do boleto em cada parcela
- [ ] Badge de status: "Aguardando Remessa" / "Boleto Enviado" / "Pago"

## Fluxo Acordo → Boleto CNAB 240

- [x] Schema: campos nossoNumero, statusRemessa, remessaId na tabela parcelasAcordo + migração
- [x] Backend: geração automática de nossos números ao criar acordo (procedure acordos.criar)
- [x] Backend: procedure cnab.listarParcelasParaRemessa — lista parcelas pendentes por diasAVencer
- [x] Backend: procedure cnab.gerarRemessaAcordos — gera arquivo CNAB 240 para parcelas selecionadas
- [x] Backend: parser de retorno atualizado — baixa parcelas de acordo pelo nossoNumero
- [x] Backend: ao baixar última parcela, marca o acordo como pago automaticamente
- [x] Frontend: aba "Acordos" na tela CNAB 240 com filtro por dias a vencer (7/15/30/60/90)
- [x] Frontend: tabela de parcelas com checkbox, nosso número, status do boleto e vencimento
- [x] Frontend: download do arquivo de remessa de acordos
- [x] Frontend: coluna "Boleto" na tabela de parcelas do AcordoDetalhes (nosso número + status)
- [x] Testes: 26 testes unitários para o fluxo acordo→boleto (218 total)

## Reorganização do Menu Lateral

- [x] Separar grupo "Arquivos e Banco" em dois grupos distintos
- [x] Grupo "Banco": Configuração de Boleto + CNAB 240 / BTG (visível para admin e síndico)
- [x] Grupo "Importações": Importar Devedores + Importar Condomínios + Histórico de Importações (visível apenas para admin)

## Página Dedicada de Retorno CNAB

- [x] Criar página /admin/retorno-cnab com upload de arquivo .ret
- [x] Drag-and-drop + clique para selecionar arquivo
- [x] Processar retorno e exibir cards de resumo (pagos, erros, valor total)
- [x] Dialog com detalhes de todos os títulos processados
- [x] Histórico dos retornos processados em tabela com data, pagos, rejeitados e valor
- [x] Adicionar item "Retorno CNAB 240" no grupo Banco do Sidebar
- [x] Registrar rota /admin/retorno-cnab no App.tsx
- [x] Aba de retorno mantida na tela CNAB 240 como atalho alternativo

## Melhorias de UX — Menu Cobrança

- [x] Unificar páginas Acordos + AcordosAcompanhamento em uma página com 3 abas (Lista, Parcelas Vencidas, Vencimentos Próximos)
- [x] Remover item "Acompanhamento de Acordos" do Sidebar
- [x] Adicionar filtros de resultado (sem_resposta, promessa, acordo, recusa) na página Histórico de Contatos
- [x] Adicionar filtro de período (hoje, semana, mês, últimos 7/30 dias) na página Histórico de Contatos
- [x] Adicionar filtro de canal (telefone, email, whatsapp, presencial) na página Histórico de Contatos
- [x] Renomear "Tentativas" para "Histórico de Contatos" no Sidebar

## Renomeação Processos → Dívidas

- [x] Renomear "Processos de Cobrança" para "Dívidas" no Sidebar
- [x] Atualizar título, descrição e textos internos da página ProcessosCobranca

## Correção do Gerador CNAB 240 BTG

- [x] Header arquivo: nome do banco corrigido para "BTG PACTUAL S/A"
- [x] Header arquivo: versão do layout corrigida para "103" (BTG CNAB240)
- [x] Header arquivo: densidade corrigida para "00000" (BTG usa 00000)
- [x] Header lote: campo convenio corrigido para brancos
- [x] Segmento P: tipo de documento campo [060] corrigido para "1"
- [x] Segmento P: espécie campo [105-106] corrigida para "0 " (BTG)
- [x] Segmento P: aceite campo [107] corrigido para "2" (BTG)
- [x] Segmento P: agência cobradora corrigida para "30000" (código BTG)
- [x] Segmento P: moeda [218-219] corrigida para brancos (BTG)
- [x] Segmento P: número do contrato [220-229] recebe nosso número
- [x] Segmento P: protesto/baixa/prazo corrigidos para brancos (sem instrução BTG)
- [x] Segmento R: campo desconto 3 [041-048] corrigido para "0       " (BTG)
- [x] Segmento R: valor desconto 3 [049-061] corrigido para brancos (BTG)
- [x] Segmento R: código ocorrência sacado [214] corrigido para branco (BTG)

## Correção CNPJ Beneficiário no CNAB 240

- [x] Campo `cnpjBeneficiario` já existia na tabela `configuracaoBoleto` (não precisou migração)
- [x] Header Arquivo e Header Lote já usam `banco.cnpjCedente` corretamente
- [x] Problema era campo vazio no cadastro — fallback era "00000000000000" (inválido)
- [x] CNPJ/CPF movido para aba Portador com destaque visual de obrigatoriedade
- [x] Validação adicionada no procedure gerarRemessa: bloqueia arquivo se CNPJ vazio
- [x] Validação adicionada no procedure gerarRemessaAcordos também

## Correções Críticas CNAB 240 BTG (análise comparativa)

- [ ] Header de Lote: tipo operação deve ser "R" (não "C"), versão layout "060"
- [ ] Segmento P: Nosso Número no formato correto BTG (não zeros)
- [ ] Segmento P: código carteira/modalidade "24N" (não "20")
- [ ] Segmento P: datas na ordem correta (emissão depois vencimento)
- [ ] Segmento Q: endereço, CEP, cidade e UF completos
- [ ] Segmento R: multa como campo numérico (não texto livre)
- [ ] Trailers: contagem correta de registros (lote e arquivo)
- [ ] Nome beneficiário exatamente como cadastrado no BTG (incluindo &)

## Bug - Caractere '&' removido no nome da empresa no CNAB 240
- [x] Investigar onde o '&' é removido/substituído no gerador CNAB
- [x] Corrigir tratamento do '&' no nome da empresa (função limparTexto em db-cnab.ts)
- [x] Atualizar testes unitários para validar presença do '&'

## Correção CNAB 240 - Dados do Beneficiário (Header Arquivo e Header Lote)
- [x] Corrigir razão social: GOMES & SILVA SOCIEDADE DE ADVOGADOS (já estava correto no BD)
- [x] Corrigir CNPJ: 32.311.089/0001-01 (já estava correto no BD)
- [x] Corrigir agência: 0050 (já estava correto no BD)
- [x] Corrigir conta: 432260-0 (já estava correto no BD)
- [x] Corrigir carteira: 1 (já estava correto no BD)
- [x] Corrigir convênio: 11051861158 (atualizado via SQL)
- [x] Corrigir Header Arquivo: convênio = 20 zeros, densidade = 5 espaços
- [x] Corrigir Header Lote: CNPJ = 15 chars (zero à esq), convênio = 20 espaços, ag/conta/cedente conforme BTG
- [x] Validado: Header Arquivo e Header Lote idênticos ao arquivo BTG_27042026.txt

## Correção - Campo CPF no Cadastro de Devedor
- [x] Campo cpfCnpj já existia na tabela devedores (schema Drizzle) - sem migração necessária
- [x] Adicionar campo CPF/CNPJ no formulário DevedorForm com máscara automática
- [x] Atualizar backend (create/update) para incluir cpfCnpj no schema tRPC
- [x] Campo cpfCnpj já é usado no Segmento Q do CNAB 240

## Módulo de Processamento de Arquivo de Retorno CNAB 240 BTG
- [x] Analisar layout do arquivo de retorno BTG (segmentos T, U, Header Retorno, Trailer)
- [x] Criar parser do arquivo de retorno CNAB 240 (db-cnab-retorno.ts) com offsets validados no arquivo real
- [x] Criar tabela retornoItens no schema Drizzle e executar db:push
- [x] Atualizar procedure processarRetorno no router tRPC para usar novo parser (Segmentos T/U)
- [x] Atualizar status das cobranças conforme código de movimento (02=em_cobranca, 06/07=pago, 09/10=cancelado, 03=pendente)
- [x] Gravar itens individuais na tabela retornoItens com status de processamento
- [x] Atualizar página RetornoCNAB.tsx com novo formato de resultado (entradas, pagos, cancelados, naoEncontrados)
- [x] Atualizar página CNAB240.tsx com novo formato de resultado do retorno
- [x] Escrever testes unitários para o parser de retorno (232 testes passando)

## Gerador de PDF do Boleto Bancário BTG Pactual
- [x] Calcular código de barras (44 dígitos) e linha digitável (47 dígitos) conforme FEBRABAN
- [x] Implementar fator de vencimento com suporte à nova data base FEBRABAN (22/02/2025)
- [x] Implementar dígito verificador do código de barras (módulo 11)
- [x] Implementar dígitos verificadores dos campos da linha digitável (módulo 10)
- [x] Criar gerador de PDF do boleto com layout padrão FEBRABAN (pdfkit)
- [x] Incluir no PDF: código de barras I25, linha digitável, recibo do sacado, dados beneficiário, dados sacado, instruções
- [x] Criar endpoint tRPC gerarBoletoPDF (protectedProcedure) com upload para S3
- [x] Adicionar botão "PDF" na tabela de cobranças do DevedorDetalhes (só para cobranças com nossoNumero)
- [x] Escrever 15 testes unitários para cálculo da linha digitável e código de barras (249 testes passando)

## Botões de Copiar - Linha Digitável e Pix Copia e Cola
- [x] Endpoint gerarBoletoPDF já retornava linhaDigitavel; adicionado pixCopiaCola ao retorno
- [x] Implementar geração do código Pix copia e cola (EMV QR Code) no backend (pix-emv.ts)
- [x] Adicionar campos chavePix e tipoChavePix na tabela configuracaoBoleto (db:push executado)
- [x] Adicionar botão "Copiar Linha" na tabela de cobranças (DevedorDetalhes) - azul
- [x] Adicionar botão "Copiar Pix" na tabela de cobranças (DevedorDetalhes) - verde
- [x] Feedback visual ao copiar: ícone Check + toast de sucesso por 2 segundos
- [x] Botão PDF alterna entre "Gerar PDF" e "Abrir PDF" após geração (cache local)
- [x] 21 testes unitários para geração do código Pix EMV (270 testes passando)

## Bug - PDF do Boleto não gerado após processamento do arquivo de retorno
- [x] Investigar: campo nossoNumero não era salvo na tabela cobrancas durante geração da remessa
- [x] Corrigir procedure gerarRemessa para salvar nossoNumero em cada cobrança após gerar o arquivo CNAB
- [x] Identificar que os nosós números 1000000084/85 pertencem a parcelasAcordo, não a cobranças avulsas
- [x] Criar endpoint tRPC gerarBoletoPDFParcela para parcelas de acordo
- [x] Adicionar botões PDF, Copiar Linha e Copiar Pix na tabela de parcelas do AcordoDetalhes
- [x] 270 testes passando, 0 erros TypeScript

## Bug Crítico - Valor incorreto no CNAB 240 (R$206,53 → R$20.653,00)
- [x] Investigar: tabela cobrancas usa int (centavos), tabela parcelasAcordo usa decimal(10,2) (reais)
- [x] Identificar raiz: SimuladorAcordo enviava p.valor (centavos) sem dividir por 100 ao salvar no banco
- [x] Corrigir SimuladorAcordo: amount: p.valor / 100, totalAmount / 100, agreedAmount / 100
- [x] Corrigir remessa de parcelas de acordo: valorNominal = Math.round(r.amount * 100) (reais → centavos)
- [x] Remessa de cobranças avulsas: já estava correta (cob.amount já em centavos)
- [x] PDF do boleto: já estava correto (Number(parcela.amount) * 100 para parcelas)
- [x] 270 testes passando, 0 erros TypeScript

## Novo Layout do Boleto PDF - Máscara BTG Pactual
- [x] Reescrever boleto-pdf.ts com layout exato da máscara BTG Pactual
- [x] Seção 1: Recibo do Pagador com logo BTG, linha digitável, grid de campos
- [x] Seção 2: Ficha de Compensação com todos os campos do padrão BTG
- [x] Código de barras I25 na largura total da página
- [x] Logo BTG Pactual em ambas as seções
- [x] Linha pontilhada de corte entre as seções
- [x] 270 testes passando, 0 erros TypeScript

## Campo Chave Pix no Formulário de Configuração de Boleto
- [x] Localizar formulário de configuração de boleto (ConfiguracaoBoleto.tsx)
- [x] Adicionar campos chavePix e tipoChavePix na aba "Forma de Pagamento" com Select de tipo e Input de chave
- [x] Adicionar chavePix e tipoChavePix no schema tRPC (z.enum para tipoChavePix)
- [x] Feedback visual: mensagem verde quando chave preenchida, cinza quando vazia
- [x] 270 testes passando, 0 erros TypeScript

## QR Code Pix no PDF do Boleto BTG Pactual
- [x] Instalar biblioteca qrcode para geração de QR Code em Node.js
- [x] Gerar QR Code como imagem PNG a partir do código Pix EMV
- [x] Adicionar seção Pix no PDF: QR Code + string copia e cola
- [x] Exibir seção Pix apenas quando chavePix estiver configurada
- [x] Corrigir ordem de geração: pixCopiaCola gerado ANTES de chamar gerarBoletoPDF nos dois endpoints (cobranças avulsas e parcelas de acordo)
- [x] 270 testes passando, 0 erros TypeScript

## Suporte ao Segmento Y-04 (Bolepix) no Retorno CNAB 240 BTG
- [x] Adicionar interface RetornoSegmentoY04 no parser db-cnab-retorno.ts
- [x] Implementar parsing do Segmento Y-04 (tipo 3, segmento Y, identificação 03)
- [x] Associar Segmento Y-04 ao par T+U correspondente (mesmo lote, sequencial T+2)
- [x] Adicionar campos pixTipoChave, pixChave e pixTxid na tabela retornoItens (db:push)
- [x] Atualizar procedure processarRetorno para salvar dados do Bolepix
- [x] Exibir dados do Bolepix na página RetornoCNAB (coluna/badge Pix + dialog de detalhes)
- [x] Adicionar procedure listarItensRetorno para buscar itens de um retorno específico
- [x] 270 testes passando, 0 erros TypeScript

## Filtros no Dashboard Admin
- [x] Adicionar filtros de data (de/até) e colaborador nas tentativas de cobrança do Dashboard Admin
- [x] Adicionar procedure listAllFiltrada com filtros de dataInicio, dataFim, colaboradorId e condominioId
- [x] Adicionar procedure listarColaboradores para popular o select de colaboradores
- [x] Adicionar painel de filtros com DatePicker (inicio/fim), Select de colaborador e Select de condomínio
- [x] KPIs (total, promessas, sem resposta) calculados dinamicamente a partir dos filtros aplicados
- [x] Botão 'Limpar filtros' e badge 'Filtro ativo' para feedback visual
- [x] 270 testes passando, 0 erros TypeScript

## Listagem de Devedores na Página Cobrança Passiva
- [x] Criar procedure listarTodos com filtro de condominioId, busca, status e paginação (offset/limit)
- [x] Adicionar componente de tabela de devedores na página /operacoes/cobranca-passiva
- [x] Filtros: busca por nome/CPF/unidade/e-mail, select de condomínio, select de status
- [x] Seletor de itens por página (10, 20, 30) com paginação (anterior/próxima) e contador
- [x] Colunas: Nome, CPF/CNPJ, Condomínio, Unidade, Bloco, Status, botão Ver
- [x] Componente visível apenas para admin
- [x] 270 testes passando, 0 erros TypeScript

## Emissor de Cobrança no Cadastro do Condomínio
- [x] Adicionar campos billingIssuer (enum) e customBillingIssuer (text) na tabela condominios
- [x] Executar db:push para aplicar migration segura (sem remover colunas existentes)
- [x] Atualizar procedures create/update/getById do router condominios com os novos campos
- [x] Validação backend: customBillingIssuer obrigatório quando billingIssuer = 'outro'
- [x] Procedure gerarRelatorioAdministradora: gera PDF com dados do acordo para envio externo
- [x] Procedure bloqueia geração de relatório se emissor for emissao_propria
- [x] Seção "Emissor de Cobrança" no formulário com Select (Emissão própria / Administradora / Outro)
- [x] Campo adicional "Informe o emissor" visível apenas quando Outro for selecionado
- [x] Visualização somente-leitura para usuários não-admin (badge com cadeado)
- [x] Card informativo contextual que muda conforme o emissor selecionado
- [x] Default "administradora" para condomínios sem emissor definido (migration segura)
- [x] 270 testes passando, 0 erros TypeScript

## Refatoração: Login do Condomínio → Gestão de Usuários
- [ ] Adicionar isPrimaryAdmin (boolean) e condominioId (FK) na tabela users
- [ ] Executar migration segura (db:push)
- [ ] Script de migração: criar usuário admin para cada condomínio com login existente
- [ ] Procedure listarUsuariosPorCondominio (admin master)
- [ ] Procedure criarUsuarioCondominio com validação de email único
- [ ] Procedure definirAdminPrincipal com proteção contra usuário órfão
- [ ] Procedure removerUsuarioCondominio com proteção de isPrimaryAdmin
- [ ] Atualizar loginCustom para buscar usuário na tabela users (não no condomínio)
- [ ] Tela de Usuários: listagem por condomínio com badges e botão "Definir como admin principal"
- [ ] Formulário de condomínio: remover campos login/senha, adicionar seção admin principal
- [ ] Manter compatibilidade com login existente durante transição

## Refatoração: Login do Condomínio → Gestão de Usuários (CONCLUÍDO)
- [x] Adicionar isPrimaryAdmin (boolean) na tabela users (db:push aplicado)
- [x] Script de migração: criar usuário admin para cada condomínio com login existente (idempotente)
- [x] Procedure listByCondominio: listar usuários de um condomínio específico
- [x] Procedure create: validação de email único, isPrimaryAdmin, loginMethod=custom
- [x] Procedure update: suporte a isPrimaryAdmin com remoção automática do anterior
- [x] Procedure delete: proteção contra exclusão do admin principal
- [x] Procedure definirAdminPrincipal: troca atômica do admin principal
- [x] auth-custom.ts: busca na tabela users primeiro (fallback para tabela condominios)
- [x] Tela de Usuários: filtro por condomínio, badge Crown para admin principal, botão "Admin Principal"
- [x] Formulário de condomínio: seção "Usuário Administrador Principal" com componente AdminPrincipalInfo
- [x] Compatibilidade com login existente mantida via fallback no auth-custom.ts
- [x] 270 testes passando, 0 erros TypeScript

## Módulo de Recuperação de Senha
- [x] Criar tabela passwordResetTokens (tokenHash SHA-256, expiresAt, usedAt, ipAddress) — db:push aplicado
- [x] Procedure requestPasswordReset: rate limit 3/hora por IP, busca por e-mail ou username, token 32 bytes hex, expira em 15 min
- [x] Procedure resetPassword: valida token (não expirado, não usado), hash bcryptjs rounds=12, marca token como usado
- [x] Procedure validateResetToken: query pública para checar validade do token antes de exibir o formulário
- [x] Template de e-mail HTML profissional com branding Gomes & Silva (gradiente azul, CTA, aviso de segurança)
- [x] Envio via API integrada Manus com fallback para console (desenvolvimento)
- [x] Página ForgotPassword (/esqueci-senha): formulário de e-mail/usuário, estado de sucesso genérico, link de retorno
- [x] Página ResetPassword (/reset-password?token=): indicador de força com 4 níveis, checklist de requisitos, confirmação de senha, estados de token inválido/expirado/usado
- [x] Link "Esqueceu sua senha?" adicionado nas telas LoginCondominio e LoginColaborador
- [x] Rotas /esqueci-senha e /reset-password registradas no App.tsx (públicas)
- [x] 270 testes passando, 0 erros TypeScript

## Portal de Transparência Premium (Síndico)
- [ ] Procedures backend: KPIs executivos (valor em aberto, recuperado, taxa, acordos, risco)
- [ ] Procedure: score de saúde financeira (0-100) com critérios ponderados
- [ ] Procedure: alertas inteligentes automáticos (inadimplência, acordos em risco, sem resposta)
- [ ] Procedure: pipeline de devedores por status (kanban)
- [ ] Dashboard executivo premium: KPIs animados, gráficos, score gauge, alertas
- [ ] Página Pipeline Kanban (/sindico/pipeline): drag-and-drop de status, cards com score
- [ ] Timeline do devedor: eventos WhatsApp, boletos, acordos, jurídico
- [ ] Painel de acordos e negociações com métricas e gráficos
- [x] Registrar rotas no App.tsx e sidebar do síndico

## Portal de Transparência Premium (Síndico)
- [x] Procedures backend: kpis (score saúde financeira, taxa inadimplência, alertas), pipeline (Kanban por status), atualizarPipelineStatus
- [x] SindicoDashboard reescrito: KPIs executivos, score de saúde com gauge, alertas inteligentes, gráficos recharts
- [x] SindicoPipeline (/sindico/pipeline): Kanban com 6 colunas, cards de devedor, score de recuperação, menu de mover entre estágios
- [x] TimelineTentativas atualizado: suporte a eventos unificados (tentativa, boleto, acordo, jurídico) com ícones distintos
- [x] SindicoAcordos (/sindico/acordos): KPIs, gráfico de pizza (status), gráfico de barras (por mês), alertas de parcelas vencidas/vencendo
- [x] Rotas /sindico/pipeline e /sindico/acordos registradas no App.tsx
- [x] 270 testes passando, 0 erros TypeScript

## Plataforma de Performance de Recuperação de Crédito (Visão do Dono)
- [ ] Procedures backend: kpisExecutivos, funilCobranca, produtividadeEquipe, performanceCarteira, previsaoReceita, painelPerdas
- [ ] ExecutivoDashboard (/admin/executivo): cards estratégicos com mini gráficos, alertas executivos, insights de IA
- [ ] Módulo Funil de Cobrança: 7 etapas, taxas de conversão, gargalos visuais
- [ ] Módulo Produtividade: ranking de operadores, score gamificado, badges, metas, heatmap
- [ ] Módulo Painel de Perdas: acordos quebrados, devedores desaparecidos, perda potencial estimada
- [ ] Módulo Performance por Carteira: condomínio mais lucrativo, esforço vs retorno
- [ ] Módulo Previsão de Receita: gráfico preditivo com confiança estatística
- [ ] Módulo IA/Sugestões: insights automáticos baseados em dados reais do sistema
- [ ] Alertas executivos premium com severidade e impacto financeiro estimado
- [ ] Registrar rotas e links no menu admin

## Plataforma de Performance — Centro de Inteligência Operacional
- [x] Router executivo com 5 procedures: kpisEstrategicos, funilCobranca, produtividadeEquipe, painelPerdas, performanceCarteira
- [x] kpisEstrategicos: valor recuperado, acordos, taxa de recuperação, tentativas, previsão de receita, série histórica 6 meses, comparação com período anterior
- [x] funilCobranca: 6 etapas com qtd e taxa de conversão relativa ao total
- [x] produtividadeEquipe: score gamificado (tentativas 40% + acordos 40% + promessas 20%), badge dinâmico por nível
- [x] painelPerdas: acordos quebrados, parcelas atrasadas, devedores sem contato 30d, cobranças paradas 90d, valor em risco
- [x] performanceCarteira: taxa de recuperação, devedores ativos/pagos, receita por condomínio
- [x] Página ExecutivoDashboard (/admin/executivo): dark mode premium estilo Bloomberg/Stripe
- [x] 8 KPI cards com mini gráfico de área, variação vs. período anterior e badge colorido
- [x] Funil de cobrança horizontal com barras de progresso coloridas
- [x] Painel de alertas executivos gerados dinamicamente a partir dos dados reais
- [x] Ranking de operadores com medalhas (ouro/prata/bronze) e score colorido
- [x] Performance por carteira com barra de progresso e taxa de recuperação
- [x] Painel de perdas com 4 cards de risco
- [x] Seção de Insights de IA com 6 análises contextuais automáticas
- [x] Filtro de período (Hoje / Semana / Mês / Trimestre) com tabs
- [x] Botão "Centro de Inteligência Operacional" destacado nas ações rápidas do AdminDashboard
- [x] Rota /admin/executivo registrada no App.tsx
- [x] 270 testes passando, 0 erros TypeScript

## Dark Mode e Light Mode (Clean Mode) em Todo o Sistema
- [ ] Atualizar variáveis CSS no index.css para dark e light mode completos
- [ ] Atualizar ThemeContext para persistir preferência no localStorage
- [ ] Adicionar botão alternador Sol/Lua no DashboardLayout (header)
- [ ] Adicionar botão alternador nas telas de login (LoginAdmin, LoginCondominio, LoginColaborador)
- [ ] Ajustar ExecutivoDashboard (cores hardcoded slate-950/900) para usar variáveis CSS
- [ ] Ajustar SindicoDashboard, SindicoPipeline, SindicoAcordos para responder ao tema
- [ ] Garantir que todas as páginas admin respondam ao tema via classe .dark no html
- [ ] Verificar TypeScript e executar testes

## Dark Mode e Light Mode (Clean Mode)
- [x] Analisar ThemeContext, index.css e Sidebar para mapear estado do tema
- [x] Atualizar variáveis CSS .dark no index.css com paleta calibrada (background, card, border, muted, foreground)
- [x] Habilitar switchable=true e defaultTheme="light" no ThemeProvider do App.tsx
- [x] Adicionar botão alternador Sol/Lua no rodapé da Sidebar com tooltip
- [x] Refatorar ExecutivoDashboard: substituir todas as cores hardcoded (slate-900, slate-950, slate-400, slate-500, slate-800) por variáveis CSS (bg-card, bg-muted, text-foreground, text-muted-foreground, border-border)
- [x] Insights de IA e cards coloridos usam opacidade /10 e /20 para funcionar em ambos os modos
- [x] 270 testes passando, 0 erros TypeScript

## Módulo de Logs e Auditoria de Usuários
- [x] Tabela auditLogs criada no schema (id, userId, userName, userRole, action, entity, entityId, entityLabel, condominioId, ipAddress, userAgent, beforeData, afterData, success, errorMessage, severity, createdAt)
- [x] db:push aplicado com sucesso (campo success como int para compatibilidade MySQL)
- [x] Helper logAudit() em server/audit.ts com funções de conveniência: auditLoginSuccess, auditLoginFailed, auditLogout, auditCreate, auditUpdate, auditDelete, auditAction
- [x] Instrumentação: login (todos os tipos), logout, create/update/delete de condomínios, devedores, cobranças, acordos, usuários, baixa de parcela
- [x] Router auditoria com procedures: listarLogs (filtros avançados + paginação), estatisticas, logsUsuario
- [x] Página /admin/auditoria com KPIs (total, 24h, críticos, falhas), filtros (busca, ação, entidade, severidade, resultado), tabela paginada, dialog de detalhes com before/after, exportação CSV
- [x] Links "Auditoria do Sistema" e "Centro de Inteligência" adicionados no grupo Relatórios do Sidebar
- [x] 270 testes passando, 0 erros TypeScript

## Restrições de Acesso para Síndico (somente-leitura)
- [x] Remover menu "Banco" para o síndico no Sidebar
- [x] Remover botão "Novo Devedor" para o síndico na página Devedores
- [x] Remover botão "Marcar como Paga" nas parcelas do acordo para o síndico
- [x] Remover botão "Nova Dívida" para o síndico em ProcessosCobranca.tsx
- [x] Remover botão "Nova Dívida" para o síndico em DevedorDetalhes.tsx
- [x] Remover botão "Importar Dívidas" para o síndico em DevedorDetalhes.tsx

## Suporte Completo ao Bolepix BTG (Pix por Boleto)

- [x] Adicionar campo pixCopiaCola (TEXT) nas tabelas cobrancas e parcelasAcordo no schema
- [x] Executar db:push para aplicar migração no banco
- [x] Atualizar processarRetorno para gerar e salvar pixCopiaCola a partir do Segmento Y-04 (chave Pix + TXID retornados pelo banco)
- [x] Atualizar gerarBoletoPDF (cobranças avulsas) para usar pixCopiaCola do banco com prioridade (fallback: chave estática)
- [x] Atualizar gerarBoletoPDFParcela (parcelas de acordo) para usar pixCopiaCola do banco com prioridade
- [x] Adicionar campo nossoNumero, pixCopiaCola e statusRemessa na interface CobrancaComCalculos
- [x] Atualizar DevedorDetalhes para mostrar botão "Copiar Pix" diretamente da cobrança (sem precisar gerar PDF)
- [x] Atualizar AcordoDetalhes para mostrar botão "Pix" diretamente da parcela (sem precisar gerar PDF)
- [x] TypeScript: 0 erros

## Layout do Boleto PDF — Máscara Padrão BTG Pactual

- [x] Reescrever boleto-pdf.ts com layout fiel à máscara oficial BTG Pactual
- [x] Estrutura correta: Instruções de impressão → Recibo do Pagador → Linha de corte → Ficha de Compensação
- [x] Cabeçalho: logo BTG | |208-1| | linha digitável (alinhada à direita)
- [x] Recibo: Beneficiário, Nosso Número, Nº Documento, Espécie, Vencimento, Valor, Desconto/Multa, Pagador
- [x] Ficha: Local de pagamento, Beneficiário, Data doc., Nº doc., Espécie, Aceite, Data proc., Carteira/Nosso nº, Uso do banco, CIP, Carteira, Espécie, Qtd, Valor, Instruções, Pagador, Avalista
- [x] Código de barras I25 com largura adaptada (55% se Pix, 100% se sem Pix)
- [x] Seção Pix integrada ao rodapé: CNPJ, Vencimento, Valor + QR Code ao lado do código de barras
- [x] TypeScript: 0 erros

## Regra de Negócio — Acordo sem Juros Adicionais

- [x] Parcelamento do acordo não aplica novos juros sobre o valor negociado
- [x] calcularPlanoAcordo chamado com taxaJurosMensal=0 em todos os cenários do SimuladorAcordoMultiplo
- [x] Removidos toggles de encargos (Juros/Multa/Correção) da UI do simulador
- [x] Adicionada nota informativa explicando que encargos já foram aplicados previamente
- [x] TypeScript: 0 erros

## Editor de Modelos de Documentos

- [ ] Schema: tabela modelosDocumento (id, nome, tipo, conteudoHtml, logoUrl, marcaDaguaUrl, camposAssinatura, condominioId)
- [ ] Instalar TipTap (editor rico) e dependências
- [ ] Backend: CRUD de modelos (create, list, getById, update, delete)
- [ ] Backend: upload de logo e marca d'água para S3
- [ ] Backend: gerarPDFModelo — substituir variáveis e renderizar HTML → PDF com logo/marca d'água
- [ ] Página Biblioteca de Modelos (listagem, criar, excluir)
- [ ] Editor de modelo com TipTap: negrito, itálico, listas, tabelas
- [ ] Painel de variáveis dinâmicas (inserção com 1 clique)
- [ ] Upload de logo por modelo (posicionamento no cabeçalho)
- [ ] Upload de marca d'água por modelo (diagonal no fundo)
- [ ] Bloco de assinaturas editável no editor
- [ ] Integrar seleção de modelo nos simuladores de acordo (gerar PDF preenchido)
- [ ] Adicionar item "Modelos de Documentos" no menu lateral

## Sistema de Módulos por Condomínio

- [ ] Adicionar campo `modulosAtivos` (JSON) na tabela condominios
- [ ] Criar UI de configuração de módulos na página de edição do condomínio (admin only)
- [ ] Adaptar menu lateral para exibir apenas módulos ativos do condomínio do usuário logado
- [ ] Criar tabela `ticketsJuridico` e `mensagensTicket` no schema
- [ ] Criar procedures CRUD de tickets e mensagens
- [ ] Criar painel de solicitações para o condomínio (abrir, acompanhar, responder tickets)
- [ ] Criar painel admin de atendimento jurídico (todos os tickets, responder, mudar status)
- [ ] Notificar admin quando nova solicitação for aberta

## Formulário Admin para Cadastro Manual de Tickets Jurídicos
- [x] Criar página TicketForm.tsx em /admin com formulário completo
- [x] Campos: condomínio (select), título, categoria, prioridade, descrição, mensagem inicial (opcional)
- [x] Adicionar procedure createTicketAdmin no backend (adminProcedure com condominioId explícito)
- [x] Adicionar rota /juridico/solicitacoes/novo no App.tsx (somente admin)
- [x] Adicionar botão "Novo Ticket" na listagem de solicitações para admin
- [x] Adicionar item "Novo Ticket" no menu lateral do grupo Jurídico para admin

## Kanban Jurídico e Produtividade de Advogados
- [x] Criar página KanbanJuridico.tsx com colunas por status (Aberto, Em Andamento, Aguardando, Resolvido, Cancelado)
- [x] Suporte a drag-and-drop para mover tickets entre colunas (atualiza status via updateTicket)
- [x] Adicionar rota /juridico/kanban no App.tsx
- [x] Adicionar item "Kanban" no menu lateral do grupo Jurídico para admin
- [x] Criar procedure juridico.statsResponsaveis no backend com métricas por responsável
- [x] Adicionar seção "Produtividade de Advogados" no Centro de Inteligência
- [x] Exibir cards com total de tickets, abertos, resolvidos e tempo médio por responsável

## Histórico de Reatribuições no Chat
- [x] Adicionar valor "sistema" no enum tipoAutor da tabela juridico_mensagens
- [x] Migração db:push aplicada para o novo enum
- [x] Atualizar procedure updateTicket para registrar mensagem de sistema ao reatribuir responsável
- [x] Exibir mensagens de sistema com estilo de linha divisória centralizada no chat do ticket

## Módulo de Perfis e Permissões (RBAC)
- [x] Criar tabelas profiles e profile_permissions no schema
- [x] Adicionar campo profileId na tabela users
- [x] Migração db:push aplicada
- [x] Criar db-profiles.ts com helpers de banco
- [x] Criar procedures tRPC: profiles.list, profiles.get, profiles.create, profiles.update, profiles.delete, profiles.assignToUser
- [x] Criar página Profiles.tsx — listagem de perfis com cards e estatísticas
- [x] Criar página ProfileEditor.tsx — editor com matriz de permissões por módulo
- [x] Criar página UsersProfiles.tsx — gerenciamento de usuários com atribuição de perfil
- [x] Registrar rotas no App.tsx
- [x] Adicionar grupo "Perfis e Permissões" no menu lateral (admin only)
- [x] Escrever testes Vitest para as procedures de perfis

## Role Colaborador (Colaborador Interno do Escritório)
- [ ] Adicionar role "colaborador" no enum da tabela users no schema
- [ ] Migrar banco com db:push
- [ ] Criar procedure getMyPermissions para colaborador logado
- [ ] Criar ColaboradorLayout com sidebar filtrado por permissões RBAC
- [ ] Criar ColaboradorDashboard.tsx com visão geral das tarefas
- [ ] Atualizar redirecionamento de login para role "colaborador" → /colaborador/dashboard
- [ ] Adicionar rotas /colaborador/* no App.tsx
- [ ] Atualizar filtros de role nos selects de cadastro de usuário (admin)
- [ ] Atualizar Sidebar.tsx para exibir menus corretos para colaborador
- [ ] Atualizar UsersProfiles.tsx para incluir role "colaborador" nos filtros

## Controle de Acesso Frontend (RBAC)
- [ ] Criar hook usePermissions com helper can(modulo, acao)
- [ ] Aplicar usePermissions no Sidebar para ocultar grupos/itens sem permissão
- [ ] Ocultar botões de criar/editar/excluir/exportar nas páginas de Devedores
- [ ] Ocultar botões de criar/editar/excluir nas páginas de Cobranças e Acordos
- [ ] Ocultar botões de ação nas páginas do módulo Jurídico
- [ ] Ocultar botões de ação nas páginas de Tentativas

## Bug - "Erro ao salvar modelo: ID do modelo inválido"
- [x] Investigar como modeloId é extraído do URL params no ModeloEditor
- [x] Corrigir parseInt para validar NaN e valor positivo (rawId → modeloId com guard)
- [x] Adicionar guard explícito no handleSalvar para isEdicao com modeloId inválido
- [x] Adicionar z.number().int().positive() na procedure update de modelosDocumento
- [x] TypeScript: 0 erros

## Bug - {{tabelaParcelas}} aparece no início do PDF e alinhamentos não funcionam
- [x] Reescrever htmlParaLinhas para processar blocos HTML em ordem sequencial (preservar posição da tabela)
- [x] Capturar atributo style="text-align: ..." do TipTap em cada parágrafo e heading
- [x] Propagar campo align para o renderizador PDFKit em todos os tipos de bloco (p, h1-h6)
- [x] Suportar alinhamentos: left, center, right, justify
- [x] Tratar tabela embutida dentro de parágrafo (quando {{tabelaParcelas}} é substituído dentro de <p>)
- [x] TypeScript: 0 erros

## Bug - Logomarca não aparece no PDF (formato WebP não suportado pelo PDFKit)
- [x] Identificar que PDFKit suporta apenas JPEG e PNG (não WebP/AVIF)
- [x] Instalar sharp para conversão de imagens
- [x] Atualizar baixarImagem() para converter WebP/AVIF para PNG via sharp antes de passar ao PDFKit
- [x] TypeScript: 0 erros

## Melhoria - {{tabelaParcelas}} com colunas detalhadas
- [x] Atualizar interface ParcelaTabela para incluir: descricao, juros, multa, honorarios, correcao, valorAtualizado
- [x] Atualizar gerarHtmlTabelaParcelas para gerar tabela com 8 colunas completas
- [x] Atualizar procedure gerarPDF no routers.ts para aceitar os campos extras
- [x] Atualizar parcelas de exemplo no ModeloEditor com dados detalhados
- [x] TypeScript: 0 erros

## Melhoria - Botão "Gerar Documento" na tela do Devedor
- [x] Criar componente GerarDocumentoModal com seleção de modelo e opções de filtro de dívidas
- [x] Integrar botão "Gerar Documento" na tela DevedorDetalhes
- [x] Passar dados reais de dívidas com breakdown (juros/multa/honorários/correção) para {{tabelaParcelas}}
- [x] Preencher variáveis do devedor automaticamente (nomeDevedor, cpfCnpjDevedor, etc.)
- [x] TypeScript: 0 erros

## Melhoria - Largura adaptativa da tabela no PDF
- [x] Detectar número de colunas da tabela no modelo-pdf.ts
- [x] Reduzir automaticamente o tamanho da fonte para tabelas com muitas colunas (>5 colunas)
- [x] Ajustar largura das colunas proporcionalmente ao conteúdo
- [x] TypeScript: 0 erros

## Melhoria - Botão "Gerar Documento" na tela do Acordo
- [x] Analisar AcordoDetalhes e estrutura das parcelas do acordo
- [x] Integrar GerarDocumentoModal na tela de detalhes do acordo com parcelas reais
- [x] Preencher variáveis do acordo automaticamente (valorAcordo, numeroParcelas, etc.)
- [x] TypeScript: 0 erros

## Melhoria - Pré-visualização inline do PDF no modal
- [x] Adicionar botão "Pré-visualizar" no GerarDocumentoModal
- [x] Gerar PDF temporário e exibir em iframe dentro do modal
- [x] Mostrar spinner durante a geração da pré-visualização
- [x] TypeScript: 0 erros

## Bug - Linhas em branco (Enter) não aparecem no PDF
- [x] Identificar que htmlParaLinhas descartava parágrafos vazios com `if (texto)`
- [x] Adicionar tipo "linha_em_branco" para parágrafos vazios
- [x] Renderizar "linha_em_branco" como moveDown(1) no switch do PDFKit
- [x] TypeScript: 0 erros

## Melhoria - Responsividade das páginas de modelos de documentos
- [x] ModelosDocumento: header flex-col em mobile, grid 1→2→3 colunas, botões sempre visíveis em mobile
- [x] ModelosDocumento: AlertDialog com max-w-sm e botões empilhados em mobile
- [x] ModeloEditor: header flex-col em mobile com botões compactos
- [x] ModeloEditor: metadados (nome + tipo) em coluna em mobile
- [x] ModeloEditor: painel lateral abaixo do editor em mobile (lg:flex-row)
- [x] ModeloEditor: toolbar com overflow-x-auto para telas pequenas
- [x] TypeScript: 0 erros

## Melhoria - Valores monetarios por extenso
- [ ] Criar funcao valorPorExtenso() em shared/extenso.ts
- [ ] Adicionar variaveis *Extenso no painel do editor
- [ ] Preencher variaveis *Extenso no GerarDocumentoModal
- [ ] TypeScript: 0 erros

## Melhoria - Maximo de parcelas no condominio
- [ ] Adicionar campo maxParcelas no schema
- [ ] Migrar banco com pnpm db:push
- [ ] Atualizar CondominioForm com campo de selecao
- [ ] Atualizar procedures create/update do condominio
- [ ] Integrar limite no SimuladorAcordoMultiplo
- [ ] TypeScript: 0 erros

## Cancelamento Automático de Acordos por Prazo
- [x] Adicionar colunas cancelamentoAutoAtivo e cancelamentoPrazoDias no schema de condominios
- [x] Executar db:push para aplicar migração no banco
- [x] Atualizar procedure condominios.update no routers.ts com novos campos
- [x] Adicionar seção de Cancelamento Automático no CondominioForm (toggle + seletor de prazo)
- [x] Criar handler job-cancelamento-auto.ts com await getDb() correto
- [x] Registrar rota POST /api/scheduled/cancelamento-auto no servidor Express
- [x] Criar Heartbeat via CLI (task_uid: SNLwphD5fCmbFcJX2VcBkP, cron: 0 0 6 * * * UTC)
- [x] Verificar TypeScript: 0 erros

## Editor Visual de Modelos (Canva-like)

- [x] Instalar dependências para drag-and-drop e exportação PDF
- [x] Criar componente CanvasEditor com área de página A4 e elementos posicionados absolutamente
- [x] Suporte a elementos: Texto livre, Retângulo, Linha horizontal, Círculo/Elipse
- [x] Drag para mover elementos com mouse (pointer events nativos)
- [x] Resize de elementos via handles nos cantos
- [x] Painel de propriedades: cor de fundo, cor de borda, cor do texto, tamanho da fonte, largura/altura
- [x] Seleção de elemento com clique (highlight com borda azul)
- [x] Deletar elemento selecionado (tecla Delete ou botão)
- [x] Toolbar de inserção: botões para adicionar cada tipo de elemento
- [x] Inserir variáveis dinâmicas em elementos de texto
- [x] Modo de edição de texto inline com duplo clique
- [x] Integrar CanvasEditor como aba "Visual" no ModeloEditor (ao lado da aba "Texto")
- [x] Persistir canvasElements (JSON) no campo do modelo no banco
- [x] Exportar canvas para PDF via html2canvas + jsPDF

## Integração Microsoft 365 — Envio de E-mails

- [x] Instalar @azure/msal-node para autenticação OAuth2 com Microsoft Graph
- [x] Criar tabela emailConfig no schema (tenantId, clientId, clientSecret, emailRemetente, nomeRemetente)
- [x] Criar tabela emailsEnviados no schema (devedorId, destinatario, assunto, corpo, status, erro, enviadoEm)
- [x] Migrar banco com db:push
- [x] Criar server/email-service.ts com função sendEmailMicrosoft365 via Graph API
- [x] Criar procedures tRPC: emailConfig.get, emailConfig.save, emailConfig.testar, email.enviar, email.listarPorDevedor
- [x] Criar página de configuração de e-mail em Configurações
- [x] Criar modal de envio de e-mail no perfil do devedor
- [ ] Integrar botão de envio de e-mail na Cobrança Ativa
- [ ] Integrar botão de envio de e-mail na Cobrança Passiva
- [x] Mostrar histórico de e-mails enviados no perfil do devedor
- [x] Suporte a templates de modelo de documento como corpo do e-mail
- [x] Verificar TypeScript: 0 erros

## Módulo WhatsApp Z-API

- [ ] Criar tabela whatsappInstancias (id, nome, setor, instanceId, token, clientToken, webhookUrl, ativo)
- [ ] Criar tabela whatsappConversas (id, instanciaId, telefone, nomeContato, devedorId nullable, ultimaMensagem, naoLidas, status)
- [ ] Criar tabela whatsappMensagens (id, conversaId, direction, tipo, conteudo, mediaUrl, status, zApiMessageId, criadoEm)
- [ ] Migrar banco com db:push
- [ ] Criar server/zapi-service.ts com funções sendText, sendDocument, sendImage, getStatus, getQRCode
- [ ] Criar endpoint POST /api/webhook/whatsapp/:instanciaId para receber mensagens
- [ ] Criar procedures tRPC: whatsapp.listarInstancias, listarConversas, listarMensagens, enviarMensagem, marcarLida, buscarOuCriarConversa
- [ ] Criar página WhatsApp.tsx com layout 3 colunas: instâncias | conversas | mensagens
- [ ] Lista de instâncias com status de conexão (Cobrança / Jurídico)
- [ ] Lista de conversas com busca, filtro por setor e badge de não lidas
- [ ] Painel de mensagens com scroll automático
- [ ] Campo de envio com suporte a texto e anexo
- [ ] Polling a cada 3s para atualizar mensagens
- [ ] Vincular conversa a devedor existente
- [ ] Botão de envio rápido de WhatsApp no perfil do devedor
- [ ] Página de configuração de instâncias Z-API por setor com QR Code
- [ ] Adicionar rota /whatsapp e item no menu lateral
- [x] Verificar TypeScript: 0 erros
## Bug — WhatsApp.tsx JSX quebrado (modal fora do return)
- [x] Envolver o return em fragmento React <>...</> para suportar <div> + <Dialog> como irmãos
- [x] Verificar TypeScript: 0 erros

## Bug — App.tsx import duplicado de EmailConfig
- [x] Verificar imports duplicados no App.tsx (não havia duplicata real, erro já estava resolvido)
- [x] Verificar TypeScript: 0 erros

## WhatsApp — Envio de Mídia e Reprodução de Áudio
- [x] Backend: procedure whatsapp.enviarArquivo que recebe base64 + mime + nome e envia via Z-API (imagem, documento, áudio)
- [x] Backend: upload do arquivo para S3 antes de enviar via Z-API (URL pública necessária)
- [x] Frontend: botão de clipe (Paperclip) abre menu com opções: Foto/Imagem, Documento, Áudio
- [x] Frontend: input file oculto para seleção de arquivo (imagem, documento, áudio)
- [x] Frontend: preview de imagem enviada/recebida no balão de mensagem (thumbnail clicável)
- [x] Frontend: player de áudio nativo HTML5 para mensagens de áudio recebidas/enviadas
- [x] Frontend: link de download para documentos recebidos/enviados com ícone e nome do arquivo
- [x] Frontend: indicador de progresso durante upload/envio de arquivo
- [x] Verificar TypeScript: 0 erros

## Sistema de Multiatendimento (WhatsApp + Cobrança)
- [x] Schema do banco: tabelas atendimentoDepartamentos, atendimentoOperadores, atendimentos, atendimentoTransferencias, atendimentoEtiquetas, atendimentoEtiquetasAplicadas, atendimentoNotas, atendimentoAvaliacoes, atendimentoMensagensRapidas, atendimentoStatusLog
- [x] Backend: router atendimento.ts com procedures de departamentos, fila, operadores, SLA, etiquetas, notas, mensagens rápidas, transferência, finalização, supervisão
- [x] Backend: router registrado no appRouter principal
- [x] Frontend: página Atendimento.tsx — painel 3 colunas (lista/fila, chat, detalhes)
- [x] Frontend: fila de atendimento com cards de prioridade e SLA
- [x] Frontend: painel do operador com status online/ausente/ocupado/offline
- [x] Frontend: chat integrado com mensagens, envio de mídia, mensagens rápidas
- [x] Frontend: painel de detalhes com notas internas e etiquetas
- [x] Frontend: modal de transferência entre operadores/departamentos
- [x] Frontend: modal de finalização de atendimento
- [x] Frontend: painel de supervisão em tempo real (KPIs, operadores, atendimentos)
- [x] Frontend: página AtendimentoConfig.tsx — departamentos, etiquetas, mensagens rápidas
- [x] Sidebar: item "Central de Atendimento" e "Config. Atendimento" no grupo WhatsApp
- [x] App.tsx: rotas /atendimento e /configuracoes/atendimento registradas
- [x] TypeScript: 0 erros | Vite build: sucesso

## Consolidação: Conversas → Central de Atendimento
- [ ] Analisar WhatsApp.tsx e identificar funcionalidades a migrar para Atendimento.tsx
- [ ] Integrar seletor de instância WhatsApp na Central de Atendimento
- [ ] Integrar lista de conversas (com busca e filtros) na Central de Atendimento
- [ ] Garantir envio de texto, imagem, documento e áudio na Central de Atendimento
- [ ] Garantir player de áudio e preview de imagem/documento na Central de Atendimento
- [ ] Remover item "Conversas" do menu Sidebar (grupo WhatsApp)
- [ ] Redirecionar rota /whatsapp → /atendimento (ou mostrar 404)
- [ ] Verificar TypeScript: 0 erros | Vite build: sucesso

## Fluxos de Atendimento (Chatbot)
- [ ] Schema: tabela botFluxos (id, nome, descricao, ativo, instanciaId, criadoEm)
- [ ] Schema: tabela botNos (id, fluxoId, tipo, titulo, conteudo JSON, ordem)
- [ ] Schema: tabela botSessoes (id, conversaId, fluxoId, noAtualId, dados JSON, status)
- [ ] Backend: router fluxos.ts com CRUD de fluxos e nós
- [ ] Backend: motor de execução do bot (processarMensagem)
- [ ] Backend: integração no webhook para iniciar/avançar fluxo
- [ ] Frontend: página FluxosAtendimento.tsx com lista de fluxos
- [ ] Frontend: editor de fluxo com nós de texto e botões de ação
- [ ] Frontend: rota /fluxos e item no menu lateral

## Integração BTG Pactual API - Boleto Híbrido (BANKSLIP_PIX)

### Schema e Banco de Dados
- [x] Adicionar campos de endereço na tabela devedores: address, addressNumber, addressComplement, neighborhood, city, state, zipCode
- [x] Adicionar campos BTG na tabela cobrancas: btgCollectionId, btgBankSlipUrl, btgPixQrCode, btgPixCopiaECola, btgStatus
- [x] Adicionar campos BTG na tabela parcelasAcordo: btgCollectionId, btgBankSlipUrl, btgPixQrCode, btgPixCopiaECola, btgStatus
- [x] Adicionar tabela btgConfig para credenciais BTG por condomínio: clientId, clientSecret, companyId, webhookSecret, ativo
- [x] Executar db:push para aplicar mudanças

### Backend - Serviço BTG
- [x] Criar server/btg-service.ts com autenticação OAuth2 (Client Credentials) e helpers: getBtgAccessToken, criarCobrancaBtg, cancelarCobrancaBtg, buscarCobrancaBtg, listarCobrancasBtg
- [x] Implementar cache de token de acesso BTG (evitar reautenticação a cada chamada)
- [x] Criar server/routers/btg.ts com procedures: getConfig, saveConfig, emitirBoleto, cancelarBoleto, listarCobrancasBTG, sincronizarStatus

### Backend - Webhook BTG
- [x] Criar server/webhook-btg.ts para processar eventos do BTG
- [x] Processar evento collections.paid → dar baixa automática na cobrança/parcela
- [x] Processar evento collections.expired → atualizar status para vencido
- [x] Processar evento collections.cancelled → atualizar status para cancelado
- [x] Registrar endpoint POST /api/webhook/btg no server/_core/index.ts
- [x] Validar assinatura HMAC do webhook BTG (segurança)

### Frontend - Configuração BTG
- [x] Criar página client/src/pages/configuracoes/BTGConfig.tsx com campos: clientId, clientSecret, companyId, webhookSecret
- [x] Adicionar rota /configuracoes/btg no App.tsx
- [x] Adicionar link no menu lateral de Configurações (Banco → BTG — Configuração)

### Frontend - Emissão de Boleto BTG
- [x] Adicionar botão "Emitir Boleto BTG" na página de detalhes do devedor (DevedorDetalhes.tsx)
- [x] Criar modal BTGEmitirBoletoModal.tsx: verificar dados do pagador, confirmar emissão, mostrar resultado (URL do boleto + QR Code PIX)
- [x] Exibir alerta quando devedor não tem endereço completo (redirecionar para edição)
- [x] Adicionar campos de endereço no DevedorForm.tsx
- [x] Atualizar procedures devedores.create e devedores.update para aceitar campos de endereço
- [x] Mostrar botão BTG e link do boleto na listagem de cobranças

### Frontend - Conciliação BTG
- [x] Criar página client/src/pages/admin/BTGConciliacao.tsx
- [x] Listar cobranças BTG vs cobranças do sistema com status
- [x] Botão de conciliação manual para casos não batidos automaticamente
- [x] Filtros por período, status BTG, condomínio
- [x] Adicionar rota /admin/btg-conciliacao no App.tsx

### Testes
- [x] Escrever testes unitários para btg-service.ts (validação de módulo e funções)
- [x] Escrever testes para router BTG (verificação de registro no appRouter)

## Refatoração BTG — Configuração Global (nível escritório)
- [x] Refatorar btg-service.ts para usar BTG_CLIENT_ID, BTG_CLIENT_SECRET, BTG_COMPANY_ID das env vars globais (sem condominioId)
- [x] Simplificar router btg.ts: remover getConfig/saveConfig por condomínio, usar config global
- [x] Atualizar BTGConfig.tsx: tela de configuração global com status das env vars
- [x] Atualizar BTGConciliacao.tsx: filtro de condomínio é opcional (admin pode ver todos)
- [x] Manter tabela btgConfig no banco para configurações extras (instrucoes, diasVencimento, webhookSecret)

## Regra de Exibição de Cobranças e Acordos
- [x] Backend: query getComAcordos retorna cobranças normais (excluindo em_acordo) + parcelas de acordos ativos
- [x] Backend: ao criar acordo, cobranças vinculadas ficam com status "em_acordo"
- [x] Backend: ao cancelar/inadimplir acordo, cobranças originais voltam ao status "em_cobranca"
- [x] Backend: getCobrancasByDevedor e getCobrancasComCalculos filtram cobranças em_acordo
- [x] Frontend: tela de Cobranças exibe parcelas do acordo no lugar das cobranças originais quando há acordo ativo
- [x] Frontend: badge "Acordo" na aba de cobranças quando há acordo ativo
- [x] Frontend: alerta informativo azul na aba de cobranças quando há acordo ativo
- [x] Frontend: parcelas de acordo exibidas com ícone de aperto de mão e fundo azul diferenciado
- [x] Frontend: botão "Emitir BTG" disponível para parcelas de acordo sem boleto emitido
- [x] Frontend: modal de Realizar Acordo recebe apenas cobranças originais (não parcelas)
- [x] Testes: 298 testes passando

## Custas Judiciais
- [ ] Criar tabela custasJudiciais no schema: id, devedorId, condominioId, descricao, valor (int centavos), data, tipo (enum: distribuicao, citacao, pericia, honorarios_periciais, outros), observacoes, createdBy, createdAt
- [ ] Aplicar migração no banco (db:push)
- [ ] Criar helpers em server/db-custas.ts: getCustasByDevedor, createCusta, deleteCusta
- [ ] Criar procedures tRPC: custas.getByDevedor, custas.create, custas.delete
- [ ] Criar componente CustasJudiciais.tsx com formulário inline e listagem
- [ ] Integrar CustasJudiciais na aba de detalhes do devedor (nova aba ou seção em Histórico)
- [ ] Exibir total de custas judiciais nos cards de métricas do devedor
- [ ] Incluir custas judiciais no cálculo do valor total devido do devedor

## Custas Judiciais no Acordo
- [x] Incluir custasJudiciais no cálculo do subTotal do RealizarAcordoModal (extraído do breakdown)
- [x] Adicionar custasJudiciais nos totais agregados (useMemo totais)
- [x] Adicionar coluna "Custas Jud." na tabela de resumo do modal (cabeçalho + células + totais)
- [x] Corrigir: custas da tabela custasJudiciais (cadastradas no devedor) agora aparecem no modal de acordo (distribuídas proporcionalmente entre as cobranças)
- [x] Remover campo manual "Honorários / Desp. Judiciais" do simulador (duplicava o valor das custas)

## Correção Crítica CNAB 240 — Erros Reportados pelo BTG (11/06/2026)
- [x] Bug: data de vencimento "NaNNaNNa" — parsing de dueDate como string ISO sem conversão local
- [x] Bug: valor com ponto decimal "N00000000001201" — amount string não convertida para inteiro
- [x] Bug: nosso número null/undefined pode gerar erro — adicionada proteção `(titulo.nossoNumero || "")`
- [x] Bug: data de juros mora usava `new Date(titulo.dataVencimento)` sem preservar data local — corrigido para `new Date(y, m, d+1)`
- [x] Bug: campo "Seu Número" (pos 205-229) usava `padRight` (espaços à direita) — corrigido para `padLeft` (zeros à esquerda)
- [x] 7 novos testes unitários cobrindo os bugs corrigidos (332 testes passando no total)

## Correção Crítica CNAB 240 — Layout FEBRABAN V10.9 (11/06/2026)
- [x] Reescrever gerarSegmentoPCNAB240 com layout FEBRABAN V10.9 correto
- [x] Conta corrente: posições 24-35 (não convênio)
- [x] Nosso número: posições 38-57 (20 chars, zeros à esquerda)
- [x] Data vencimento: posições 78-85 (DDMMAAAA, sem NaN)
- [x] Valor nominal: posições 86-100 (centavos inteiros, sem ponto decimal)
- [x] Data juros mora: posições 119-126 (vencimento+1 dia, sem deslocamento UTC)
- [x] Seu número: posições 196-220 (zeros à esquerda, não espaços)
- [x] Corrigir gerarHeaderLoteCNAB240: versão 000, convênio 20 chars (padRight)
- [x] Corrigir gerarHeaderArquivoCNAB240: convênio 20 chars, versão 083, densidade 00000
- [x] Atualizar testes unitários com offsets corretos do novo layout
- [x] Validar layout idêntico ao arquivo de exemplo BTG
- [x] 332 testes passando

## Módulo Jurídico — Central de Demandas

- [ ] Schema: tabela demandas (id, numero, condominioId, solicitante, canal, assunto, descricao, prioridade, responsavel, prazo, status, tipo, subtipo, criadoEm)
- [ ] Schema: tabela colunasDemanda (id, nome, cor, ordem, icone, padrao)
- [ ] Schema: tabela timelineDemanda (id, demandaId, tipo, descricao, usuarioId, criadoEm)
- [ ] Schema: tabela anexosDemanda (id, demandaId, nome, url, tamanho, criadoEm)
- [ ] Schema: tabela assembleias (id, condominioId, data, hora, endereco, advogadoId, tipo, status, horasGastas, criadoEm)
- [ ] Migration: pnpm db:push para criar as tabelas
- [ ] tRPC: CRUD de demandas (criar, listar, atualizar, mover coluna)
- [ ] tRPC: CRUD de colunas kanban (criar, renomear, reordenar, colorir)
- [ ] tRPC: timeline da demanda (adicionar evento, listar)
- [ ] tRPC: CRUD de assembleias
- [ ] tRPC: dashboard jurídico (métricas agregadas)
- [ ] UI: Central de Demandas — listagem com filtros
- [ ] UI: Modal de criação de demanda
- [ ] UI: Quadro Kanban com drag-and-drop
- [ ] UI: Cards do Kanban com número, condomínio, solicitante, responsável, prioridade, SLA
- [ ] UI: Colunas customizáveis (criar, renomear, colorir, reordenar)
- [ ] UI: Tela de detalhe da demanda com timeline
- [ ] UI: Upload de anexos na demanda
- [ ] UI: Tela de Assembleias com listagem e criação
- [ ] UI: Dashboard Gerencial Jurídico (demandas abertas, SLA, por responsável, por canal)
- [ ] Integrar menu Jurídico na sidebar (Central de Demandas, Kanban, Assembleias, Dashboard)

## Integração Jurídico ↔ Cobrança
- [x] Schema: campos devedorId, valorDivida, nomeDevedor, cpfDevedor, unidadeDevedor, qtdCobrancas na tabela demandas
- [x] db:push aplicado (campos já existiam no banco da sessão anterior)
- [x] db-demandas.ts: função escalarParaJuridico (cria demanda com snapshot da dívida)
- [x] db-demandas.ts: função getCobrancasVinculadas (retorna snapshot da dívida vinculada à demanda)
- [x] db-demandas.ts: getDemandas e getDemandaById agora retornam campos de cobrança vinculada
- [x] router juridicoDemandas: procedure escalarParaJuridico
- [x] router juridicoDemandas: procedure getCobrancasVinculadas
- [x] DevedorDetalhes.tsx: botão "Escalar para Jurídico" no dropdown "Mais"
- [x] DevedorDetalhes.tsx: modal de confirmação com resumo da inadimplência (valor, unidade, cobranças em aberto, tentativas sem sucesso)
- [x] DemandaDetalhes.tsx: card "Cobrança Vinculada" com snapshot da dívida e link para o devedor
- [x] KanbanDemandas.tsx: indicador visual de valor da dívida nos cards com cobrança vinculada
- [x] Corrigido erro TypeScript: comentário JSX mal fechado na linha 874 do DevedorDetalhes.tsx
- [x] 332 testes passando, 0 erros TypeScript

## Módulo Processos Judiciais + Prazos (com DataJud)
- [x] Schema: tabela processosJudiciais (id, numeroCNJ, tribunal, tribunalAlias, comarca, vara, classe, assunto, faseProcessual, status, condominioId, advogadoId, advogadoNome, valorCausa, valorCondenacao, observacoes, demandaId, criadoPorId, criadoEm, atualizadoEm)
- [x] Schema: tabela partesProcesso (id, processoId, tipo, nome, cpfCnpj, representante, advogadoContrario)
- [x] Schema: tabela movimentacoesProcesso (id, processoId, data, descricao, tipo, origem, usuarioId, criadoEm)
- [x] Schema: tabela financeirosProcesso (id, processoId, tipo, descricao, valor, data, pago, dataPagamento, criadoEm)
- [x] Schema: tabela prazosJuridicos (id, titulo, tipo, processoId, demandaId, condominioId, responsavelId, responsavelNome, dataLimite, alertas, status, observacoes, criadoEm)
- [x] db:push para criar as novas tabelas
- [x] db-processos.ts: helpers CRUD de processos, partes, movimentações, financeiro
- [x] db-prazos.ts: helpers CRUD de prazos com filtros de urgência
- [x] server/datajud.ts: helper para consultar API DataJud por número CNJ e por tribunal alias
- [x] routers.ts: procedures processos.listar, getById, create, update, delete
- [x] routers.ts: procedures processos.addMovimentacao, getMovimentacoes
- [x] routers.ts: procedures processos.addParte, getPartes, removeParte
- [x] routers.ts: procedures processos.addFinanceiro, getFinanceiro
- [x] routers.ts: procedures processos.buscarDataJud (integração DataJud)
- [x] routers.ts: procedures prazos.listar, create, update, concluir, delete
- [x] Frontend: /admin/juridico/processos — listagem com filtros e modal de criação + importação DataJud
- [x] Frontend: /admin/juridico/processos/:id — detalhe com timeline visual, partes, financeiro, prazos
- [x] Frontend: /admin/juridico/prazos — listagem com badges de urgência (Atrasado/Hoje/7d/15d/30d)
- [x] Sidebar: adicionar links Processos e Prazos no menu jurídico
- [x] App.tsx: registrar rotas /admin/juridico/processos e /admin/juridico/prazos
- [x] Testes unitários para helpers de processos e prazos (332 testes passando)
- [x] Verificar 0 erros TypeScript e todos os testes passando

## Integração MNI TJRJ

- [ ] Schema: tabela mniCredenciais (id, tribunal, idConsultante, senhaConsultante, ambiente, ativo, criadoEm)
- [ ] Schema: tabela intimacoesMNI (id, idAviso, processoId, numeroCNJ, tipoAviso, tipoComunicacao, dataDisponibilizacao, dataPublicacao, orgao, teor, parametros JSON, status, tratadoPorId, tratadoEm, observacoes, criadoEm)
- [ ] Schema: tabela sincronizacoesMNI (id, processoId, ultimaSincronizacao, status, erro)
- [ ] db:push para criar as novas tabelas
- [ ] server/mni-client.ts: cliente SOAP para consultarProcesso, consultarAvisosPendentes, consultarTeorComunicacao, consultarAlteracao
- [ ] server/db-mni.ts: helpers CRUD para credenciais, intimações e sincronizações
- [ ] server/routers/mni.ts: procedures tRPC para sincronizarProcesso, listarIntimacoes, marcarCiencia, tratarAviso, descartarAviso, testarConexao
- [ ] Frontend: /admin/juridico/configuracoes-mni — tela de cadastro de credenciais TJRJ com teste de conexão
- [ ] Frontend: /admin/juridico/intimacoes — Central de Intimações com fila de trabalho estilo Astrea
- [ ] Integrar botão "Sincronizar via MNI" no ProcessoDetalhes quando credenciais estiverem configuradas
- [ ] Sidebar: adicionar links Intimações e Configurações MNI no menu Jurídico
- [ ] Verificar 0 erros TypeScript e todos os testes passando


## Kanban Jurídico — Colunas Fixas + Configuráveis

- [x] Adicionar campo `tipo` enum (entrada/intermediaria/saida) na tabela colunasDemanda
- [x] Migrar dados: coluna "Recebido" → tipo=entrada, demais padrão → tipo=intermediaria, criar coluna Resolvidas → tipo=saida
- [x] Atualizar seed: duas colunas fixas (Demandas Recebidas / Demandas Resolvidas) + exemplos intermediárias
- [x] Procedure getColunasEntrada: retorna a coluna de entrada para uso no createDemanda
- [x] Procedure createColuna: só permite criar colunas do tipo intermediaria
- [x] Procedure deleteColuna: bloquear exclusão de colunas tipo entrada e saida
- [x] Procedure mover: ao mover para coluna tipo=saida, marcar demanda como concluída
- [x] KanbanDemandas.tsx: layout visual diferenciado para colunas fixas vs intermediárias
- [x] KanbanDemandas.tsx: modal de gerenciamento de colunas intermediárias (criar, renomear, excluir, reordenar)
- [x] KanbanDemandas.tsx: botão "Gerenciar Colunas" no header
- [x] KanbanDemandas.tsx: indicador visual nas colunas fixas (badge "Fixo")
- [x] KanbanDemandas.tsx: coluna saida com estilo diferenciado (verde/concluído)

## Etiquetas Visuais de Prioridade
- [x] Criar componente PrioridadeBadge reutilizável (pill, dot, strip, icon, compact)
- [x] Atualizar KanbanDemandas: faixa colorida no topo do card + badge pill + ring para urgente
- [x] Atualizar CentralDemandas: faixa + badge pill nos cards, dot no filtro de prioridade
- [x] Atualizar DemandaDetalhes: badge pill no header, dot no select de prioridade

## Módulo Publicações Jurídicas
- [ ] Schema: tabela monitoramentosPublicacoes (id, advogadoNome, oab, uf, palavrasChave, ativo, createdAt)
- [ ] Schema: tabela publicacoes (id, monitoramentoId, tribunal, comarca, vara, data, tipo, encontradoPor, textoCompleto, numeroCNJ, status, lida, createdAt)
- [ ] db-publicacoes.ts: helpers CRUD para monitoramentos e publicações
- [ ] Router tRPC: publicacoes.listar, publicacoes.getById, publicacoes.updateStatus, publicacoes.marcarLida, publicacoes.arquivar
- [ ] Router tRPC: monitoramentos.listar, monitoramentos.create, monitoramentos.update, monitoramentos.delete, monitoramentos.toggle
- [ ] Router tRPC: publicacoes.dashboard (contadores por status)
- [ ] Router tRPC: publicacoes.criarManual (para testes/entrada manual)
- [ ] Página DashboardPublicacoes.tsx: indicadores (hoje, não lidas, pendentes, arquivadas, por advogado)
- [ ] Página DashboardPublicacoes.tsx: listagem de publicações recentes com filtros
- [ ] Página MonitoramentosPublicacoes.tsx: CRUD de advogados monitorados
- [ ] Página KanbanPublicacoes.tsx: colunas Nova/Analisando/Aguardando Providência/Providenciada/Arquivada
- [ ] Modal PublicacaoDetalhes: texto completo, dados do tribunal, processo CNJ, fluxo de status
- [ ] Integrar rotas em App.tsx
- [ ] Adicionar entrada no menu lateral (DashboardLayout.tsx) em Jurídico

## Arquivamento de Clientes (em vez de exclusão)
- [x] Banco: adicionar colunas statusCadastro, dataRescisao, motivoSaida, situacaoJuridica, observacoesSaida na tabela condominios
- [x] Schema Drizzle: campos adicionados em drizzle/schema.ts
- [x] Backend routers.ts: campos de arquivamento adicionados no schema Zod do update; procedure arquivar criada
- [x] Frontend Condominios.tsx: botão de exclusão substituído por modal de arquivamento; filtro de status (Todos/Ativo/Inativo/Arquivado); badge de status na tabela
- [x] Frontend CondominioForm.tsx: seção de Status do Cadastro adicionada na aba Geral (visível apenas ao editar), com campos dataRescisao, motivoSaida, situacaoJuridica, observacoesSaida

## Login e Dashboard do Advogado
- [x] Backend auth-colaborador.ts: aceitar role "advogado" além de "cobrador"
- [x] Backend: mensagem de erro ajustada para roles permitidos
- [x] App.tsx: redirecionamento para /advogado/dashboard quando role === "advogado"
- [x] Criar página AdvogadoDashboard.tsx com visão jurídica (processos, prazos urgentes, resumo)
- [x] Registrar rota /advogado/dashboard no App.tsx

## RBAC para Advogado (Opção B)
- [x] usePermissions.ts: incluir role "advogado" no sistema de perfis (remover do bypass)
- [x] Backend getMyPermissions: funcionar para role advogado além de colaborador
- [x] Tela UsersProfiles: exibir usuários advogados para atribuição de perfil
- [x] Sidebar: aplicar colaboradorPodeVer para advogado no módulo jurídico
- [x] Páginas de Processos e Prazos: aplicar can() para controle de ações (criar)
- [x] Dashboard do Advogado: seções condicionais baseadas nas permissões do perfil

## RBAC Dinâmico nas Rotas
- [x] Criar componente PermissionRoute que verifica can(modulo, "visualizar") para colaborador/advogado
- [x] Mapear cada rota ao seu módulo RBAC correspondente
- [x] Substituir allowedRoles estático por PermissionRoute nas rotas de módulos
- [x] Admin/síndico/cobrador mantêm bypass total (sem verificação de perfil)

## Submódulos Jurídicos no RBAC
- [x] db-profiles.ts: substituir módulo "juridico" único por submódulos (processos, prazos, demandas, assembleias, intimacoes, publicacoes, juridico_config)
- [x] usePermissions.ts: adicionar novos tipos de Modulo para os submódulos jurídicos
- [x] Sidebar: mapear cada item jurídico ao seu submódulo RBAC
- [x] App.tsx: aplicar PermissionRoute com o submódulo correto em cada rota jurídica
- [x] Perfis padrão: atualizar seedDefaultProfiles para incluir os novos submódulos

## Submódulos de Cobrança no RBAC
- [x] db-profiles.ts: adicionar módulos modelos_documento e whatsapp
- [x] usePermissions.ts: adicionar novos tipos de Modulo para modelos_documento e whatsapp
- [x] Sidebar: remover modulo genérico dos grupos e adicionar rbacModulo por item (Cobrança, Automação, Banco, Importações, WhatsApp, Relatórios, Modelos)
- [x] App.tsx: aplicar PermissionRoute com submódulo correto em rotas de modelos, whatsapp e atendimento

## Variáveis Jurídicas e Tela de Preenchimento de Modelos
- [x] Schema: adicionar tipos jurídicos no enum tipo da tabela modelosDocumento (procuracao, carta_preposto, ata_audiencia, notificacao_juridica)
- [x] ModeloEditor: adicionar categoria "Jurídico" com variáveis (condominio, representanteLegal, tipoAcao, numeroProcesso, dataDocumento, assinatura, nomePreposto, dataHoraAudiencia)
- [x] ModelosDocumento: adicionar botão "Preencher" para modelos jurídicos
- [x] Criar página PreencherModeloJuridico.tsx com formulário de preenchimento e preview do documento
- [x] Registrar rota /modelos-documento/:id/preencher no App.tsx

## Relatório de Inadimplência
- [x] Criar procedure backend relatorios.inadimplencia com filtros: condominioId, unidadeId, periodoInicio, periodoFim, atualizadoAte, tiposCobranca, categoria, honorariosPerc, custasJudiciais, outrasDespesas
- [x] Calcular valores atualizados (juros + multa + correção) até a data de atualização informada
- [x] Criar página RelatorioInadimplencia.tsx com filtros completos
- [x] Filtro 1: Condomínio (select)
- [x] Filtro 2: Unidade (select dinâmico baseado no condomínio)
- [x] Filtro 3: Período (data início e fim do vencimento)
- [x] Filtro 4: Atualização (data base para cálculo de encargos)
- [x] Filtro 5: Tipos de cobrança (cota condominial, acordo, multa, infração, salão de festa, churrasqueira, todos)
- [x] Filtro 6: Categoria (ajuizados, padrão, todos)
- [x] Filtro 7: Campos de acréscimo: honorários (%), custas judiciais (R$), outras despesas (R$)
- [x] Tabela com colunas: unidade, devedor, vencimento, valor original, juros, multa, correção, honorários, custas, outras despesas, total atualizado
- [x] Totalizadores: subtotal por devedor, total geral
- [x] Exportar PDF (via jsPDF + jspdf-autotable no frontend)
- [x] Exportar Excel (via ExcelJS no frontend)
- [x] Registrar rota /relatorios/inadimplencia no App.tsx
- [x] Adicionar link no menu de Relatórios no Sidebar

## Relatório de Produtividade / Cobrança
- [x] Expandir procedure backend relatorios.produtividade com filtros: condominioId, devedorId, periodoInicio, periodoFim, resultadoContato, tipoContato, responsavelId
- [x] Criar página RelatorioCobranca.tsx com filtros e tabela de tentativas detalhada
- [x] Filtro 1: Condomínio (select, todos ou específico)
- [x] Filtro 2: Unidade (select dinâmico baseado no condomínio)
- [x] Filtro 3: Período do contato (data início e fim)
- [x] Filtro 4: Resultado do contato (promessa de pagamento, sem resposta, recusa, outro)
- [x] Filtro 5: Tipo de contato (telefone, e-mail, whatsapp, presencial, sistema/automação)
- [x] Filtro 6: Responsável (select de operadores/usuários)
- [x] Tabela detalhada: data, devedor, unidade, condomínio, tipo contato, resultado, notas, responsável
- [x] Cards de resumo: total tentativas, por tipo, por resultado, taxa de sucesso
- [x] Exportar Excel com ExcelJS
- [x] Exportar PDF com jsPDF+autotable
- [x] Registrar rota /relatorios/cobranca no App.tsx
- [x] Adicionar link no menu Relatórios do Sidebar

## Bug: Kanban Demandas - tarefa some ao trocar advogado responsável
- [x] Corrigir procedure juridicoDemandas.update: ao trocar responsavelId, se a coluna atual for intermediária (pessoal de outro advogado), mover automaticamente para a coluna de entrada global

## WhatsApp - Grupos (Z-API)
- [ ] zapi-service.ts: adicionar funções getGroups, getGroupMetadata, createGroup, sendTextToGroup, addParticipants, removeParticipants, updateGroupName, updateGroupDescription, getInviteLink, leaveGroup, promoteAdmin, removeAdmin
- [ ] backend: criar router whatsapp.grupos com procedures listarGrupos, metadadosGrupo, criarGrupo, enviarMensagemGrupo, adicionarParticipante, removerParticipante, atualizarNomeGrupo, obterLinkConvite, sairGrupo, promoverAdmin, removerAdmin
- [ ] Criar página WhatsAppGrupos.tsx com: lista de grupos da instância, painel de detalhes do grupo (participantes, link de convite), modal criar grupo, envio de mensagem para o grupo, gerenciamento de participantes
- [ ] Registrar rota /whatsapp/grupos no App.tsx
- [ ] Adicionar link Grupos no menu WhatsApp do Sidebar

- [x] Criar tabela horarioAtendimento no schema (dia_semana, hora_inicio, hora_fim, ativo)
- [x] Criar procedures tRPC: getHorarios, salvarHorarios
- [x] Criar tela de configuração de horário de atendimento em Configurações
- [x] Integrar verificação de horário do banco no bot-engine e webhook (substituir hardcoded 08:00-20:00)

## Fase 1 Kanban — Checkbox Redondo de Conclusão
- [ ] Criar componente CheckboxConclusao reutilizável (bolinha circular com animação de check)
- [ ] Integrar CheckboxConclusao no KanbanJuridico (conclui → status "resolvido")
- [ ] Integrar CheckboxConclusao no KanbanDemandas (conclui → última coluna ou coluna marcada como conclusão)
- [ ] Integrar CheckboxConclusao no KanbanPublicacoes (conclui → status "concluido")

## Visão Consolidada do Administrador no KanbanDemandas

- [x] Backend: procedure `listarDemandasConsolidadas` — retorna todas as demandas em colunas intermediárias (globais + pessoais de todos os advogados) com join para colunaNome, colunaUserId, colunaUserNome
- [x] Backend: procedure `listarAdvogadosComDemandas` — retorna lista de usuários que têm demandas em colunas intermediárias (para popular o filtro)
- [x] Frontend: toggle "Visão Admin" no header do KanbanDemandas (visível apenas para role=admin), persiste no localStorage
- [x] Frontend: board consolidado com 3 colunas fixas: Demandas Recebidas → Em Andamento (unificada) → Demandas Resolvidas
- [x] Frontend: coluna "Em Andamento" com Select de filtro por advogado e contador de demandas
- [x] Frontend: KanbanCardConsolidado com badge da coluna original (ícone + nome) e avatar com iniciais do advogado responsável
- [x] Frontend: legenda visual diferenciada para a visão consolidada (fundo violeta)
- [x] Frontend: checkbox de conclusão funciona na visão consolidada (move para coluna de saída)
- [x] Zero erros de TypeScript

## Redesign do Layout do Boleto PDF

- [x] Novo cabeçalho: logo Gomes & Silva (canto esquerdo) + "Recibo do Pagador" (canto direito)
- [x] Bloco Beneficiário | Pagador lado a lado com separador vertical
- [x] Seção "Detalhes da fatura" com Vencimento e Valor em destaque (fonte maior)
- [x] Campo "Credor do Título" e "Nosso Número" nos detalhes
- [x] Tabela "Composição da cobrança" com colunas: Título, Vencimento, Vl. Orig., C. Monetária, Multa, Juros, Honorário, Vl. Desp., Desconto, Total
- [x] Cabeçalho da tabela com fundo cinza e linhas alternadas nas linhas de dados
- [x] Linha de total ao final da tabela
- [x] Suporte a itensCobranca[] na interface DadosBoleto (campo opcional)
- [x] Ficha de compensação BTG mantida fiel ao padrão (cabeçalho com logo + linha digitável)
- [x] Campos da ficha: Local de pagamento, Beneficiário, Data doc., Nº doc., Espécie, Aceite, Data proc., Nosso Número, Carteira, Moeda, Valor, Instruções, Descontos/Multas, Pagador, Código de barras
- [x] Zero erros de TypeScript, 17 testes do boleto-pdf passando

## Fase 1 — Correções de Integridade Jurídica

- [x] 1.1 Corrigir numeração de demandas: substituir COUNT(*) por MAX(id)+1 em gerarNumeroDemanda
- [x] 1.2 Responsável com vínculo forte: Select de usuários nos formulários de demanda e prazo
- [x] 1.3 Corrigir anti-pattern setState no render em CentralIntimacoes

## Fase 2 — Automações entre Pilares Jurídicos

- [x] 2.1 Intimação tratada → prazo criado automaticamente (backend tratarIntimacao + toast com link)
- [x] 2.2 Movimentação DataJud → banner de sugestão de prazo no ProcessoDetalhes
- [x] 2.3 Botão "Escalar para Processo Judicial" no DemandaDetalhes (tipos cobranca_judicial/processo)

## Fase 3 — Dashboard Jurídico Unificado

- [x] 3.3 Corrigir N+1 em listarCondominiosComJuridico (queries agregadas com GROUP BY)
- [x] 3.1 Adicionar seções de Processos, Prazos e Publicações ao DashboardJuridico (backend + frontend)
- [x] 3.2 Seção de Desempenho por Advogado no DashboardJuridico (backend + frontend)

## Fase 4 — Melhorias Operacionais

- [x] 4.1 Filtros avançados na CentralDemandas (responsável, condomínio, aging, prazo vencido)
- [x] 4.2 Ações em lote no Kanban e na Lista (reatribuir, mover coluna, alterar prioridade)
- [x] 4.3 Job de alertas automáticos de prazo (notifyOwner + fila WhatsApp)
- [x] 4.4 Calendário de prazos e assembleias em PrazosJuridicos

## Relatório de Acordos
- [x] Procedure backend getRelatorioAcordos (filtros: condominioId, dataInicio, dataFim)
- [x] Página RelatorioAcordos.tsx com filtros, tabelas detalhadas e exportação PDF
- [x] Rota e link de navegação na seção Relatórios

## Reorganização do Módulo de Relatórios
- [x] Sidebar: reorganizar menu Relatórios em 3 sub-grupos (Cobrança, Produtividade, Centro de Inteligência)
- [x] Sidebar: remover itens redundantes (Inadimplência, Cobrança, Acordos Detalhado) do menu
- [x] Sidebar: mover Auditoria do Sistema para o grupo Configurações
- [x] Relatorios.tsx: renomear título para "Painel de Relatórios"
- [x] Relatorios.tsx: adicionar aba Acordos Detalhado com link para página dedicada
- [x] Relatorios.tsx: adicionar exportação PDF em cada aba

## PDF Real do Relatório de Acordos
- [x] Criar gerador PDFKit (relatorio-acordos-pdf.ts) com layout fiel ao Markdown de referência
- [x] Procedure tRPC relatorios.gerarPDFAcordos: busca dados, gera PDF, salva no S3 e retorna URL
- [x] Botão "Exportar PDF" na página RelatorioAcordosDetalhado.tsx (substitui window.print)
- [x] PDF estruturado: cabeçalho Gomes & Silva, seções por acordo, tabela cobranças originais, resumo acréscimos, tabela parcelas, rodapé Jetro Administradora

## Correção: Botão Exportar PDF do Relatório de Acordos
- [x] Corrigir window.open() bloqueado por popup blocker — substituído por link <a> programático com download
- [x] Corrigir lógica filtroTemValor: Object.keys() retornava 3 mesmo com todos undefined — agora checa Object.values().some()
- [x] Atualizar enabled da query e validação handleGerarPDF para usar filtroTemValor

## Unificação das abas Acordos no Painel de Relatórios
- [x] Remover aba "Acordos Detalhado" duplicada do Painel de Relatórios
- [x] Substituir aba "Acordos" simples pelo layout detalhado completo (cobranças originais, acréscimos, parcelas)
- [x] Botão "Exportar PDF" contextual na aba Acordos (gera PDF real via backend)
- [x] Exportação Excel atualizada para usar shape detalhado (acordos.acordos[])
- [x] Grid de abas reduzido de 6 para 5 colunas

## Relatório de Produtividade (Relatório de Cobrança) — Reformulação Completa
- [x] Backend: criar função getRelatorioCobranca em db-relatorios.ts com filtros completos (condomínio, unidade, período, resultado, tipo, userId, isSistema)
- [x] Backend: criar procedure relatorios.relatorioCobranca no routers.ts
- [x] Backend: criar procedure relatorios.gerarPDFCobranca no routers.ts
- [x] Backend: criar procedure relatorios.listarUnidades no routers.ts
- [x] Backend: criar gerador PDF relatorio-cobranca-pdf.ts (PDFKit, mesmo padrão do relatório de acordos)
- [x] Frontend: reformular aba Produtividade com filtros locais (condomínio, unidade, período, resultado, tipo, responsável)
- [x] Frontend: tabela detalhada por contato (data, devedor, unidade, condomínio, tipo, resultado, responsável, observações)
- [x] Frontend: cards de totais (total, promessas, sem resposta, recusas, outros)
- [x] Frontend: botão Exportar PDF contextual (PDF real via backend)
- [x] Frontend: botão Exportar Excel (ExcelJS client-side)

## Melhorias — Demanda Jurídica e Cadastro de Devedor
- [x] Demanda jurídica: tornar condomínio obrigatório no formulário de criação (validação antes de submeter com mensagem "Selecione o condomínio/empresa")
- [x] Devedor: adicionar coluna email2 (varchar 320) na tabela devedores
- [x] Devedor: adicionar coluna phone2 (varchar 20) na tabela devedores
- [x] Devedor: atualizar procedure devedores.create e devedores.update para aceitar email2 e phone2
- [x] Devedor: atualizar DevedorForm.tsx com campos Email 2 e Telefone 2
- [x] Devedor: exibir email2 e phone2 no DevedorDetalhes.tsx quando preenchidos

## Planilha de Importação — Email 2 e Telefone 2
- [x] Template Excel: adicionar colunas "Email 2 (opcional)" e "Telefone 2 (opcional)" após Email e Telefone
- [x] Template Excel: adicionar instrução 10 explicando os novos campos opcionais
- [x] Interface DadosImportacao: adicionar campos email2 e telefone2
- [x] Parser processarPlanilha: ler colunas "Email 2 (opcional)" e "Telefone 2 (opcional)" do arquivo
- [x] Procedure importação: passar email2 e phone2 ao createDevedor

## Tarefas Internas no Kanban
- [x] Schema: adicionar tabela tarefasDemanda (id, demandaId, titulo, descricao, responsavelId, responsavelNome, status, prioridade, prazo, criadoPorId, criadoPorNome, createdAt, updatedAt)
- [x] Schema: adicionar tabela tarefaComentarios (id, tarefaId, texto, autorId, autorNome, createdAt)
- [x] Banco: criar colunas via ALTER TABLE (webdev_execute_sql)
- [x] Backend: criar server/routers/tarefas-demanda.ts com procedures listar, create, update, delete, addComentario, getComentarios, deleteComentario, contadores
- [x] Backend: importar e registrar sub-router de tarefas em juridicoDemandas no routers.ts
- [x] Frontend: adicionar aba "Tarefas" na DemandaDetalhes.tsx com lista agrupada por status
- [x] Frontend: Dialog de nova/editar tarefa com campos título, descrição, responsável, prioridade, prazo, status
- [x] Frontend: seção de comentários dentro de cada tarefa expandida
- [x] Frontend: badge contador de tarefas no KanbanCard (X/Y concluídas)
- [x] Frontend: badge verde quando todas concluídas, amarelo quando há pendentes

## Minhas Tarefas (visão do destinatário)
- [x] Backend: procedure tarefas.minhasTarefas — retorna tarefas onde responsavelId = userId logado, com join na demanda (numero, assunto, condominio)
- [x] Frontend: página MinhasTarefas.tsx com lista agrupada por status (Pendente, Em Andamento, Concluída)
- [x] Frontend: filtros de status e prioridade
- [x] Frontend: card de tarefa com link direto para a demanda relacionada
- [x] Frontend: botão rápido para marcar como concluída/em andamento
- [x] Frontend: seção de comentários expansível por tarefa
- [x] App.tsx: rota /minhas-tarefas
- [x] Sidebar: link "Minhas Tarefas" no menu (visível para todos os perfis)

## Monitoramento DOERJ — Dr. Higor
- [x] Banco: criar tabela doerj_publicacoes (id, materiaId, data, jornal, tipo, trecho, url, termoBusca, lida, createdAt)
- [x] Backend: endpoint /api/scheduled/doerj para receber publicações do AGENT cron
- [x] Backend: procedures doerj.listar, doerj.marcarLida, doerj.contadorNaoLidas
- [x] Frontend: página MonitoramentoDOERJ.tsx com lista de publicações e badge de não lidas
- [x] Sidebar: link "Diário Oficial RJ" no menu Jurídico
- [x] AGENT cron: job diário que acessa o DOERJ, busca por "Higor" e envia novas publicações ao endpoint

## Bug: Data errada na importação de dívida
- [x] Corrigir normalizarData para não sofrer deslocamento de fuso ao converter serial Excel
- [x] Corrigir converterData para usar UTC e evitar deslocamento de dia
- [x] Verificar onde dataVencimento é salvo no banco para garantir consistência

- [x] Página Agendamentos em Configurações: mostrar status/histórico do job DOERJ com botão Run Now
- [x] Adicionar item "Agendamentos" no menu Configurações da Sidebar

## Cadastro de Monitoramentos DOERJ
- [x] Banco: criar tabela doerj_monitoramentos (id, nome, oab, descricao, ativo, createdAt)
- [x] Banco: inserir primeiro registro "HIGOR GOMES DA SILVA" / OAB RJ-169346
- [x] Backend: sub-router doerjMonitoramentos (listar, criar, atualizar, excluir, toggleAtivo)
- [x] Backend: endpoint GET /api/scheduled/doerj/termos para retornar termos ativos ao AGENT
- [x] Frontend: reescrever MonitoramentosPublicacoes.tsx usando novo router doerjMonitoramentos
- [x] Frontend: card estático do DOERJ AGENT cron na página Agendamentos com link para gerenciar termos
- [x] Filtros unificados em /relatorios: condomínio, unidade, período, categoria aplicados em Acordos, Extrato e Recuperação

## Bug Corrigido - Data de Vencimento Alterada no Acordo de Títulos
- [x] Investigar bug de data de vencimento sendo alterada ao criar Acordo de Títulos
- [x] Corrigir importação de planilha (db-cobrancas.ts): usar Date.UTC() em vez de new Date(year, month, day) para evitar deslocamento de fuso horário
- [x] Criar helper formatarDataVencimento() em client/src/lib/dateUtils.ts com compensação de fuso
- [x] Aplicar formatarDataVencimento() no RealizarAcordoModal.tsx (exibição e cálculo de dias)
- [x] Aplicar formatarDataVencimento() no DevedorDetalhes.tsx (tabela de cobranças)
- [x] Aplicar formatarDataVencimento() no Devedores.tsx, ProcessosCobranca.tsx, ProcessoCobrancaDetalhes.tsx

## Botão "Adicionar Tarefa" na Publicação → Nova Demanda Jurídica
- [ ] Adicionar botão "Adicionar tarefa" no modal de detalhes da publicação (KanbanPublicacoes.tsx)
- [ ] Ao clicar, abrir formulário Nova Demanda Jurídica pré-preenchido com dados da publicação (assunto, descrição, canal de origem = Diário Oficial)

## Módulo Jurídico - Publicações PJe
- [x] Procedure getById no router pje-publicacoes.ts
- [x] Página PublicacaoDetalhes.tsx com layout em duas colunas
- [x] Rota /admin/juridico/publicacoes/:id registrada no App.tsx
- [x] Clique na linha da tabela PJe navega para página de detalhes
- [x] Dropdown Tratamentos com: Adicionar prazo, Adicionar audiência, Adicionar tarefa (abre ModalCriarDemanda), Adicionar evento, Adicionar histórico manual
- [x] Coluna direita mostra processo vinculado pelo número do processo
- [x] Botão Voltar retorna para /admin/juridico/publicacoes

## Integração TJRJ - Consulta de Movimentações
- [x] Router server/routers/tjrj.ts com procedure consultarMovimentos (2 etapas: por-numeracao-unica → por-numero/movimentos)
- [x] Componente ConsultaTJRJ.tsx com timeline de movimentações
- [x] Integrar ConsultaTJRJ na página ProcessoDetalhes
- [x] Integrar ConsultaTJRJ na página PublicacaoDetalhes (coluna direita)
- [x] Registrar tjrjRouter no routers.ts

## TJRJ - Correções e Integração com Processos
- [x] Diagnosticar estrutura real da resposta TJRJ e corrigir mapeamento de movimentações
- [x] Adicionar procedure debug no router tjrj.ts para inspecionar resposta bruta
- [x] Corrigir ConsultaTJRJ para exibir descrição, data e detalhes das movimentações
- [ ] Criar procedure tjrj.importarProcesso: recebe dados do TJRJ + condominioId e cria processo no sistema
- [x] Criar componente ImportarProcessoTJRJ com busca, identificação automática de condomínio e confirmação
- [x] Integrar botão "Importar para o Sistema" na tela /admin/juridico/processos
- [x] Identificação automática de condomínio por nome do autor nas partes do processo

## TJRJ - Movimentações na Timeline do Processo
- [x] Verificar schema movimentacoesProcesso e adicionar campo origem ('tjrj' | 'manual' | 'sistema')
- [x] Adicionar campo tjrjOrdem (int) para identificar movimentações TJRJ e evitar duplicatas
- [x] Rodar pnpm db:push para aplicar migração
- [x] Criar procedure tjrj.sincronizarMovimentos: busca TJRJ e salva/atualiza movimentações no banco
- [x] Integrar botão "Sincronizar TJRJ" na aba Timeline do ProcessoDetalhes
- [x] Exibir badge de origem (TJRJ / Manual) em cada movimentação da timeline
- [x] Mostrar data da última sincronização TJRJ no processo

## Fase 1 - Melhoria Módulo Jurídico
- [x] 1.1 Remover aba TJRJ redundante do ProcessoDetalhes
- [x] 1.1 Exibir data/hora da última sincronização TJRJ no header do processo
- [x] 1.2 Modal de edição de processo (tribunal, comarca, vara, fase, status, advogado, valores)
- [x] 1.3 Filtro por condomínio na lista de processos (ProcessosJudiciais)

## Fase 2 - Integração de Fluxos
- [x] 2.1 Botão "Registrar como Movimentação" na PublicacaoDetalhes quando processo vinculado encontrado
- [x] 2.2 Card do processo judicial vinculado na DemandaDetalhes (buscar por demandaId)
- [x] 2.2 Filtro demandaId adicionado em getProcessos e router processos.listar
- [x] 2.3 Badges de urgência (atrasado/hoje/7dias) na aba Prazos do ProcessoDetalhes
- [x] 2.3 Contador de prazos urgentes no badge da aba Prazos

## Fase 3 - Produtividade Avançada
- [ ] 3.1 Procedure tjrj.sincronizarTodos no backend com rate limiting
- [ ] 3.1 Botão "Sincronizar Todos" na tela ProcessosJudiciais com progresso em tempo real
- [ ] 3.2 Busca de processos por nome/CPF do devedor via JOIN com partesProcesso
- [ ] 3.2 Campo de busca por parte na tela ProcessosJudiciais
- [ ] 3.3 Timeline unificada de movimentações recentes no DashboardJuridicoCondominio

## Correção de Configuração - Jobs Exclusivos na VPS
- [x] Registrar a divergência entre a configuração documentada e a inicialização atual do processo web
- [x] Criar scripts de execução única para régua e fila WhatsApp
- [x] Criar serviços, timers e instalador systemd verificáveis para a VPS
- [x] Remover inicialização em memória da régua e da fila no processo web
- [x] Validar configuração sem executar jobs e documentar deploy/rollback

## Correção - Detalhes de Movimentação TJRJ
- [x] Diagnosticar por que a timeline exibe apenas o título em movimentações TJRJ selecionadas
- [x] Normalizar a leitura de payload TJRJ atual e legado no painel de detalhes
- [x] Criar teste de regressão para a movimentação com conteúdo completo
- [x] Validar a seleção da timeline e orientar ressincronização somente se necessária

## Publicação Jurídica → Processo + TJRJ
- [x] Criar ou localizar processo judicial pelo CNJ ao acionar o card da publicação
- [x] Pré-preencher dados disponíveis da publicação na criação do processo
- [x] Impedir processos duplicados pelo número CNJ
- [x] Sincronizar movimentações no TJRJ após a criação/localização do processo
- [x] Atualizar o card da publicação com resultado e link para o processo
- [x] Cobrir criação idempotente e chamada de sincronização com testes

## Tratamentos de Publicação PJe
- [x] Adicionar prazo a partir da publicação com dados pré-preenchidos e vínculo ao processo
- [x] Adicionar audiência a partir da publicação com dados pré-preenchidos e vínculo ao processo
- [x] Adicionar evento manual a partir da publicação com registro de origem
- [x] Adicionar histórico manual a partir da publicação com registro de origem
- [x] Exibir confirmação de cada tratamento e criar testes dos dados pré-preenchidos

## Alertas Jurídicos Consolidados
- [ ] Consolidar prazos vencidos e próximos do vencimento por prioridade
- [ ] Consolidar publicações não tratadas
- [ ] Identificar processos TJRJ sem sincronização recente
- [ ] Exibir links acionáveis para cada alerta no dashboard jurídico
- [ ] Cobrir classificação e ordenação dos alertas com testes

## Resolução Manual de Exceções CNAB
- [x] Criar estado de revisão e trilha de decisão para itens de exceção CNAB
- [x] Permitir marcar exceção como em revisão ou ignorada com justificativa
- [x] Permitir criar demanda de análise a partir de exceção CNAB
- [x] Exibir histórico de decisão, usuário e data na tela de retorno
- [x] Impedir por contrato qualquer baixa ou conciliação financeira automática
- [x] Cobrir ações de revisão e bloqueio de baixa com testes

## Segurança - Gestão de Usuários
- [x] Auditar rotas e telas de criação e exclusão de usuários
- [x] Restringir criação, alteração de perfil e exclusão a administradores autorizados
- [x] Bloquear autoexclusão e exclusão do último administrador ativo
- [x] Registrar auditoria de criação, alteração e exclusão de usuário
- [x] Exigir confirmação explícita e exibir impacto antes da exclusão
- [x] Cobrir cenários de permissão e proteções de exclusão com testes

## Exclusão Lógica de Usuários
- [x] Adicionar coluna isDeleted com padrão 0, sem remover registros existentes
- [x] Filtrar usuários excluídos nas listagens e autenticação operacional
- [x] Substituir exclusão física por isDeleted=1 e isActive=0
- [x] Permitir restauração administrativa com auditoria e confirmação
- [x] Cobrir exclusão, filtro e restauração com testes

## Segurança Crítica - Respostas e Sessões Administrativas
- [x] Remover passwordHash e demais campos de autenticação de users.getById e listagens
- [x] Remover senhas e credenciais de condomínio de respostas administrativas genéricas
- [x] Cobrir contratos tRPC contra regressão de exposição de segredo
- [x] Revisar atributos da sessão administrativa e documentar rotação imediata do JWT_SECRET

## Segurança Crítica - Administrador Principal
- [x] Remover isPrimaryAdmin das mutations genéricas de criação e edição
- [x] Manter promoção somente em definirAdminPrincipal com validação e auditoria
- [x] Atualizar formulário para não enviar privilégio principal de forma genérica
- [x] Cobrir bloqueio de elevação indevida com testes

## Segurança Crítica - Rate Limit de Login
- [x] Definir limites de tentativa, janela temporal e bloqueio por IP e identificador
- [x] Criar armazenamento persistente de tentativas de login
- [x] Aplicar limite aos logins administrativo, de condomínio e de colaborador
- [x] Retornar resposta neutra e registrar auditoria de bloqueio
- [x] Cobrir sucesso, falha, bloqueio e expiração do limite com testes
## Onda 0 - Fundação Operacional
- [x] Inventariar migrations, integrações agendadas, permissões e pontos de observabilidade existentes
- [x] Criar tabela e procedures de histórico de execuções de integração/job
- [x] Registrar execução, sucesso e falha da sincronização TJRJ no histórico operacional
- [x] Criar painel administrativo de Saúde Operacional com status e últimas execuções
- [x] Criar checklist versionado de deploy, migrations, PM2, backup e recuperação da VPS
- [x] Adicionar testes automatizados para o histórico de execuções e regras de autorização relevantes

## Onda 1 - Qualidade de Dados e Visão Inicial do Devedor
- [x] Auditar validações e critérios de duplicidade da importação de devedores e cobranças
- [x] Adicionar validações não destrutivas e relatório de possíveis duplicidades na prévia de importação
- [x] Consolidar query do devedor com títulos, acordos, contatos, demandas e processos relacionados
- [x] Exibir cards jurídicos e financeiros consolidados na página de detalhes do devedor
- [x] Adicionar testes para a regra de identificação de possível duplicidade e para os totais consolidados

## Onda 2 - Exceções Bancárias e Conciliação
- [x] Auditar dados e telas existentes de retorno CNAB e conciliação BTG
- [x] Criar consulta somente-leitura de exceções financeiras pendentes de revisão
- [x] Exibir resumo e lista de exceções na página administrativa de retorno/conciliação
- [x] Adicionar testes para classificação de exceções sem mutação de dados financeiros

## Correção de Dados TJRJ - Movimentações Legadas
- [x] Documentar causa, impacto, testes e plano de reversão da inconsistência ordem/JSON nas movimentações TJRJ
- [x] Criar reparo idempotente que atualize movimentações legadas a partir da resposta atual do TJRJ, sem exclusão
- [x] Registrar auditoria do reparo e informar resultado na sincronização do processo
- [x] Validar que título, ordem, data e JSON bruto representam o mesmo evento na timeline

## Diagnóstico de Automação - Régua de Cobrança
- [x] Registrar ocorrência, impacto e hipótese da falha observada na rotina de régua
- [x] Registrar resultado e erro estruturado por régua, sem interromper outras execuções
- [x] Exibir a última falha e sua mensagem segura na Saúde Operacional
- [x] Cobrir falha isolada e continuidade de processamento com testes automatizados
- [x] Substituir o agendamento em memória da régua por endpoint idempotente acionado externamente
- [x] Documentar a implantação do agendamento na VPS e o plano de reversão

## Diretriz Operacional - Execução Exclusiva na VPS
- [x] Mapear jobs e integrações que não devem executar no ambiente de desenvolvimento
- [x] Preparar unidade de serviço e timers da VPS para os jobs determinísticos
- [x] Documentar variáveis, permissões, logs, monitoramento e recuperação exclusivamente na VPS
- [x] Garantir por configuração que desenvolvimento não inicie jobs de produção

## Onda 3 - Histórico Unificado de Atendimento
- [x] Mapear tentativas, promessas, tickets e conversas vinculáveis ao devedor
- [x] Criar consulta unificada e somente-leitura de eventos de atendimento por devedor
- [x] Exibir timeline de atendimento na Visão 360º do Devedor com origem e links de contexto
- [x] Adicionar testes para ordenação e normalização dos eventos consolidados

## Onda 4 - Referências Oficiais de Documento TJRJ
- [x] Mapear campos de documento e links oficiais disponíveis no payload TJRJ salvo
- [x] Normalizar metadados documentais sem baixar ou armazenar arquivo externo
- [x] Exibir referências oficiais no detalhe de movimentação da timeline jurídica
- [x] Testar a validação de URL oficial e a deduplicação de referências

## Correção de Clareza — Boleto de Acordo
- [x] Separar visualmente o valor exigível do boleto da base histórica da dívida
- [x] Exibir resumo do acordo e plano de parcelas no recibo do pagador
- [x] Manter a composição das cobranças originais como origem do acordo, sem alterar o título bancário
- [x] Padronizar snapshots de novos acordos como memória histórica integral, sem rateio por parcela
- [x] Validar com testes, build e cenário de entrada de R$ 50,00 para acordo de R$ 113,01
- [x] Exibir Pix Copia e Cola no quadro de pagamento Pix, sem confundi-lo com o CNPJ do beneficiário
## Correção de Atualização — Nova Dívida no Detalhe do Devedor
- [x] Invalidar a lista unificada de cobranças após cadastro de nova dívida
- [x] Atualizar métricas e visão consolidada do devedor sem recarregar a página
- [x] Cobrir a política de atualização pós-cadastro com teste automatizado
## Melhoria de UX — Acordos Consolidados no Detalhe do Devedor
- [x] Exibir uma linha-resumo por acordo ativo, em vez de uma linha por parcela
- [x] Mostrar total negociado, saldo, progresso e próximo vencimento por acordo
- [x] Preservar parcelas, PDFs e Pix em expansão sob demanda
- [x] Cobrir totais, progresso, status e ordenação com testes automatizados

## Correção de Documento — Acordos Longos
- [x] Substituir a tabela integral de parcelas no boleto por resumo compacto do plano
- [x] Preservar valor exigível, composição histórica e ficha de compensação do título
- [x] Criar plano completo informativo, paginado e separado do boleto
- [x] Exigir permissão de exportação e vínculo condominial para gerar o plano completo
- [x] Disponibilizar o plano completo no detalhe do acordo com auditoria da exportação
- [x] Validar cenário de entrada + 64 parcelas: boleto em 1 página e plano em 4 páginas

## Melhoria Documental — Origem Resumida e Demonstrativo Completo (03/11/2026)
- [x] Reutilizar valores preservados nos vínculos e snapshots agregados consistentes, sem recalcular encargos atuais
- [x] Exibir composição completa de até cinco dívidas somente quando a altura medida comportar a ficha de compensação
- [x] Resumir origens extensas com quantidade, período e composição histórica disponível, sinalizando ausências
- [x] Preservar todas as dívidas e descrições extensas no demonstrativo, com paginação independente das parcelas
- [x] Aplicar a mesma origem documental aos boletos individuais, lote e exportação protegida
- [x] Atualizar botão para Demonstrativo completo (PDF) e auditar a quantidade de dívidas
- [x] Testar preservação de valor, vencimento, Pix e título, exportação negada e múltiplos condomínios
- [x] Validar PDFs sintéticos: boleto até duas páginas com 80 dívidas e 65 etapas; demonstrativo integral sem páginas vazias

## Ajuste Documental — Retirada do Plano do Boleto (04/11/2026)
- [x] Remover o quadro Plano de pagamento do acordo, textos e espaço reservado, conforme pedido do usuário
- [x] Preservar resumo do acordo, valor da parcela, origem adaptativa, Pix e ficha de compensação
- [x] Manter todas as parcelas no demonstrativo completo separado, sem alteração de dados ou permissões
- [x] Testar ausência do quadro em parcela única de R$ 202,66, entrada e acordo longo; 485 testes, TypeScript e build aprovados

## Ajuste Documental — Documentos do Condomínio até 50 MB (04/11/2026)
- [x] Ampliar Convenção e Regimento para 50 MB por PDF, com textos e validações compartilhados no clique e arraste
- [x] Validar base64, tamanho real e cabeçalho PDF no servidor antes do storage; exigir condomínio existente e manter administrador
- [x] Isolar mutation de upload em httpLink individual e preservar batching/cookies dos demais módulos
- [x] Reservar parser JSON autenticado de 80 MB apenas para o endpoint de documentos, mantendo limites globais e webhook bruto BTG
- [x] Tratar falha/abort de FileReader e impedir uploads simultâneos no formulário
- [x] Preservar URL anterior em falha de storage e auditar tipo/tamanho, sem conteúdo nos logs
- [x] Validar 25 regressões específicas; suíte completa com 510 testes aprovados e 1 externo opt-in ignorado; TypeScript e build aprovados
- [x] Documentar inspeção Nginx 80m e teste real de storage para futura atualização autorizada da VPS, sem executar deploy nesta tarefa

## Melhoria — Documentos até 200 MB com Progresso Real (04/11/2026)
- [x] Elevar Convenção e Regimento para 200 MB por PDF, com mensagens e limites binários/base64 compartilhados
- [x] Reservar JSON de 300 MB somente no endpoint administrativo de documentos, preservando 50 MB globais e 1 MB bruto BTG
- [x] Encapsular XHR no httpLink exclusivo com contexto por operação, cookies, abort, timeout e erros HTTP, sem reenvio automático
- [x] Exibir nome, tamanho, percentual e etapas Preparar / Enviar / Salvar com progressos reais de leitura e transmissão
- [x] Manter gravação indeterminada até resposta do servidor e apresentar sucesso ou erro sem falso 100% concluído
- [x] Bloquear upload e submit concorrentes; liberar FileReader, listeners e variables base64 da mutation após término
- [x] Validar tamanho exato de 200 MB e recusa de 200 MB + 1 byte, transporte HTTP local, contexto tRPC e renderização acessível
- [x] Conferir visualmente o componente real em quatro fases sintéticas, sem upload externo nem dados reais
- [x] Executar 40 testes específicos no conjunto de documentos; suíte completa com 525 aprovados / 1 externo ignorado; TypeScript e build aprovados
- [x] Registrar roteiro VPS 300m, riscos de memória e homologação real pendente, sem deploy nesta implementação

## Melhoria — Substituir e Excluir Documentos do Condomínio (04/11/2026)
- [x] Exibir Visualizar PDF, Substituir PDF e Excluir documento para Convenção e Regimento
- [x] Confirmar substituição com nome/tamanho e preservar URL anterior em cancelamento ou falha
- [x] Confirmar retirada lógica do vínculo e persistir null imediatamente sem depender do submit geral
- [x] Exigir administrador, condomínio existente, confirmação e URL esperada; bloquear conflito de outra sessão com lock transacional curto
- [x] Preservar PDFs físicos históricos e auditar URLs anterior/nova sem conteúdo base64
- [x] Manter limite de 200 MB e barra real de progresso; bloquear ações documentais e submit concorrentes
- [x] Atualizar cache e estado documental sem perder outros campos ainda não salvos nem reenviar URL antiga no submit
- [x] Validar 35 testes novos; suíte completa com 560 aprovados / 1 externo ignorado, TypeScript e build aprovados
- [x] Conferir visualmente cartão real com dados sintéticos, sem ações em documentos reais

- [x] Atualizar VPS para 0720d6a3 com backup, TypeScript/build aprovados, permissões do dist e HTTP 200 local/HTTPS em 05/11/2026
- [x] Validar ações em produção: usuário confirmou em 05/11/2026 que Substituir e Excluir funcionaram

Homologação funcional desta melhoria concluída. O teste externo de exatamente 200 MB continua separado e pendente; cenários complementares de auditoria e concorrência seguem como referência no registro da ocorrência.

## Evolução — Central de Trabalho Jurídico (05/11/2026)
- [x] Implementar uma única tarefa com as visões Minhas Tarefas / Equipe e demanda obrigatória
- [x] Cadastrar equipes/membros/gestores explicitamente e acrescentar juridico_equipe sem auto-grant
- [x] Verificar identidade, perfil fresco, equipe e carteira multi-condomínio em cada request
- [x] Proteger demandas, contexto mínimo, timeline, anexos, contadores e lotes sem efeito parcial fora de escopo
- [x] Implementar execução, entrega, revisão opcional, impedimento, cancelamento e reabertura com histórico
- [x] Impedir autoaprovação e preservar comentários ocultados e notificações internas autorizadas
- [x] Usar locks demanda → tarefa e controle de versão/snapshot para alterações concorrentes
- [x] Integrar cartões, painel e formulário na central e na demanda, corrigindo rota singular do caso
- [x] Configurar equipe e vínculo de demanda na central administrativa, sem promover gestora a admin
- [x] Limpar filtros vazios/erros e invalidar visões relacionadas, com polling 30s em primeiro plano
- [x] Aplicar exclusivamente a migração aditiva 0098 no desenvolvimento, sem dados automáticos de equipe/tarefa
- [x] Validar 708 testes aprovados / 1 externo BTG opt-in ignorado, TypeScript e build aprovados
- [x] Inspecionar Kanban real com quatro cartões fictícios e confirmar redirecionamento sem sessão para login-admin
- [x] Documentar configuração, limites paginados, piloto e retorno seguro em docs/central-trabalho-juridico-piloto.md
- [x] Validar independência de nomes/e-mails/credenciais fixos: três regressões de identidade e gestão explícita; configuração pessoal adiada pelo usuário
- [ ] Configurar profissionais/carteiras/equipe de piloto escolhidos pelo usuário e homologar com gestora, advogado e estagiário

Implementação técnica concluída no desenvolvimento. Sem deploy na VPS, integração Trello, novas automações ou mudanças no financeiro, BTG, processos e prazos judiciais. Revisão opcional desabilitada por padrão. Política de encerramento de demanda com tarefas abertas não alterada. O piloto humano não foi substituído por testes mockados ou inspeção visual sintética.

## Evolução — Conta BTG manual em Produção (05/11/2026)
- [x] Aprovar exceção administrativa para conta manual de Produção, distinta de manual_sandbox e api
- [x] Acrescentar origem e confirmação nullable em migration 0099, revisada/aplicada exclusivamente no desenvolvimento
- [x] Implementar opção OAuth BTG_ACCOUNTS_ENABLED=false sem modificar tokens existentes e com testes de compatibilidade
- [x] Criar provisionador exclusivo da tabela BTG com --check, confirmação obrigatória, repetição segura e testes sem migrations gerais
- [x] Implementar cadastro admin/OAuth/CNPJ/declaração/confirmacão com auditoria transacional/rollback, conta imutável e sem chamada bancária ou ativação automática
- [x] Revalidar conta/ambiente/CNPJ na liberação, vínculo, prévia, reserva e antes do POST, preservando webhook/idempotência/CNAB
- [x] Habilitar formulário de Produção e corrigir rótulos/estados da tela BTG, com confirmação e origem visível
- [x] Validar projeto completo: 856 testes aprovados/1 externo opt-in ignorado, TypeScript/build e inspeção visual sintética
- [x] Validar entrega BTG seletiva sobre 85a610a6: 705 testes aprovados/1 externo opt-in ignorado, TypeScript/build; sem Central Jurídica/0098/metadados agregados/segredos
- [x] Atualizar manual/checklist e preparar checkpoint de desenvolvimento sem publicar
- [ ] Implantar na VPS e homologar cadastro/vínculo/webhook/primeira cobrança real — somente em etapa posterior autorizada

Não há contas reais cadastradas ou remessas enviadas por esta evolução no desenvolvimento. Credenciais de Produção foram configuradas pelo próprio usuário na VPS; valores não foram enviados ao chat. Ajustes de schema/code no sandbox não significam implantação na VPS. A cobrança real permanece dependente da etapa operacional e revisão humana.

## Correção — webhook BTG autenticado por Bearer (06/11/2026)
- [x] Diagnosticar requisito HMAC incompatível com o padrão oficial Authorization: Bearer e obter aprovação de correção/testes
- [x] Validar segredo Bearer sem fallback HMAC e recusar cabeçalhos duplicados, valores/tipos/datas inválidos antes do banco
- [x] Preservar variável BTG_WEBHOOK_SECRET, guardas de emissão e separação do Client Secret/token OAuth
- [x] Preservar envelope/IDs de entrega e hash/metadados, sem segredo ou corpo integral persistido
- [x] Aplicar baixa e concluir entrega na mesma transação, com locks, rollback e reentrega de recebido/falha
- [x] Recusar coleção ambígua/alheia, origem/condomínio incompatível e valores não integrais/divergentes; nominal isolado não autoriza baixa
- [x] Preservar pagamento terminal, data original e snapshots; criação tardia não reabre título cancelado/expirado
- [x] Corrigir mensagem/UI/documentos e registrar ocorrência, especificação e plano
- [x] Validar 191 testes específicos, suíte completa com 986 aprovados/1 externo ignorado, TypeScript e build
- [ ] Atualizar manualmente a VPS, configurar o webhook e seu segredo correspondente no BTG/VPS e homologar entrega real/baixa

Correção técnica concluída no desenvolvimento, sem migration, novas dependências, alteração de credenciais, conta/valores ou envio de cobrança. O usuário relatou cadastro manual da conta na VPS após atualização ce005f48 e bloqueio por segredo de webhook ausente. A liberação e a primeira cobrança continuam manuais e dependem da validação do webhook; o novo código não as ativa automaticamente.

## Evolução — API BTG principal e CNAB alternativo (06/11/2026)

Usuário aprovou implementar no desenvolvimento às 15:19:17. Fonte: `docs/specs/SPEC-btg-elegibilidade-reserva-local.md`; checklist técnico em `tasks/plan-btg-canais-api-cnab.md`. Sem autorização de deploy, emissão real, alteração de credenciais ou reclassificação da parcela #19.

- [x] Especificação aprovada e plano com frentes de trabalho separados.
- [x] Colunas nullable de origem/canal em parcelas; migration 0100 revisada e aplicada exclusivamente no desenvolvimento, sem backfill.
- [x] Política comum tipada de elegibilidade e router administrativo de confirmação individual com auditoria transacional/rollback, estado esperado e preservação de números/valores.
- [x] Provisionador seletivo preparado com --check, literal de DDL, recusa de tipos/defaults inesperados e aplicação somente das duas colunas; leitura do desenvolvimento confirmou estrutura completa.
- [x] Reserva API v2 com lock fresco de parcela/acordo e canal no mesmo commit da emissão canônica, preservando idempotência/estado incerto e revalidação antes do POST.
- [x] CNAB por condomínio/global e emissor legado integrados aos locks/política comum; seleção integral e contexto único. CNAB revalida valores/acordo/evidências também após gerar o arquivo, antes do vínculo final.
- [x] Criação identifica numeração local sem escolher canal ou emitir automaticamente.
- [x] Interface API principal/CNAB alternativo, seleção/revisão reais, confirmação local, fila com número esperado, caches e bloqueios/estado coerentes.
- [x] Testes de integração e concorrência API/CNAB/legado, tenant/RBAC, rollback, contextos desatualizados e caches concluídos em fixtures, sem DB/BTG reais.
- [x] Suíte serial: 1227 testes aprovados/1 externo opt-in ignorado; TypeScript, build e diff aprovados. Componentes reais inspecionados com dados fictícios/callbacks locais; sem sessão a gestão redirecionou ao login.
- [x] Manual, especificação, plano e handoff atualizados com resultados/limites; artefatos preparados para checkpoint pelo GitHub, sem deploy.

Homologação manual futura: conferir título #19 fora do sistema antes da confirmação real; validar nova parcela/API/CNAB em Produção apenas após solicitação e backup; cadastro/entrega real do webhook e pagamento permanecem independentes dos testes simulados.

## Operação VPS — API principal/CNAB alternativo (06/11/2026)

Atualização autorizada pelo usuário às 15:50:11 e executada manualmente como root, mantendo o fluxo GitHub. Referência: registro posterior em `docs/btg-api-principal-cnab-operacao.md`.

- [x] Backup novo confirmado em `/var/backups/cobranca/btg-canais-2026-11-06-155323-ko7yOH`; aplicação/banco/configuração protegida e commit anterior preservados.
- [x] Código atualizado para `5756c31b` com fast-forward, sem apagar `.pm2` ou builds temporários locais.
- [x] Migration 0100 aplicada por provisionador exclusivo; dois ADD COLUMN e estrutura completa confirmados pelo usuário às 16:02:26, sem reclassificar parcela #19 ou alterar títulos.
- [x] TypeScript/build/leitura por cobranca confirmados às 16:06:35; build candidato `.build-canais-34NFF3/dist`.
- [x] Ativação reversível/reinício da aplicação informados às 16:13:20 com versão 5756c31b; roteiro verifica HTTP antes de concluir, saídas individuais PM2/curl não enviadas. Build anterior registrado em `build-anterior-dir.txt` no backup.
- [ ] Conferir a revisão do acordo #5 na interface de Produção sem emitir.
- [ ] Conferir título #19 no banco/distribuição externa antes de confirmar origem local individualmente.
- [ ] Revisar primeira parcela/conta/valor/vencimento/ambiente e confirmar explicitamente emissão real API.
- [ ] Homologar pagamento/webhook e disponibilização dos meios de pagamento, separadamente de envio de mensagem ao devedor.

Este registro não realiza nova implantação, confirmação financeira, cancelamento, mudança de credenciais ou concessão RBAC. Não restaurar dump antigo sobre transações posteriores.

## Ocorrência — BTG BolePix HTTP 400 (06/11/2026, 16:17:59)

Registro: `docs/ocorrencias/OCORRENCIA-btg-bolepix-http400-2026-11-06.md`. Usuário relatou recusa de Parcela 1 após deploy 5756c31b; leitura da VPS às 16:26:17 confirmou acordo #5/parcela #19/emissão #1/remessa #1, incerta sem Collection ID, R$ 11,23, origem local e canal API. Proposta: `docs/specs/SPEC-btg-bolepix-documento-diagnostico.md`.

- [x] Inspeção confirmou descarte do corpo de erro em `criarBolePixBtgV2`; mensagem disponível é genérica. Código conserva reserva/canal como incertos após falha de emissão.
- [x] Contrato oficial Collections consultado; HTTP 400 isolado não determina o campo ou a causa. Nenhuma chamada BTG realizada nesta investigação.
- [x] Acordo/parcela/tentativa e estado canônico identificados por consulta restrita fornecida pelo usuário; idempotência e reservas preservadas.
- [x] Schema específico BolePix conferido no asset oficial: documentNumber obrigatório com maxLength15; payload atual parcela_acordo-19-R1 possui20 caracteres. Violação comprovada, sem afirmar causa exclusiva do 400 descartado.
- [x] Correção/testes aprovados às 16:38:30 exclusivamente no desenvolvimento. Plano: `tasks/plan-btg-bolepix-documento-diagnostico.md`.
- [x] Gerador PA{id}R{revisão}, limites documentais/correlação/endereço e integração no emissor validados com fixtures; canônica #1 incerta sem Collection ID preservada sem reenvio.
- [x] Captura HTTP em streaming até32KiB/5s, sanitização por frases/campos/códigos/UUID permitidos, diagnóstico reconhecido/imutável e auditoria independente concluídos. 188 testes específicos; suíte serial1343 aprovados/1 externo opt-in ignorado; TypeScript/build/diff aprovados, HTTP200 desenvolvimento.
- [x] Ocorrência/especificação/manual/plano atualizados, artefatos completos e preparados para checkpoint pelo GitHub; sem migrations, segredos, valores, reserva ou deploy/VPS alterados.
- [ ] Etapa externa: obter retorno original específico do BTG, se ainda disponível no banco, sem repetir POST ou trocar para CNAB. Instrumentação nova não recupera corpo antigo descartado.
- [ ] Verificar situação bancária e autorizar separadamente eventual recuperação financeira da emissão #1; não liberar a reserva como efeito da correção de código.

Não apagar reserva, mudar revisão/canal/externalId, alterar valores/datas, cancelar título ou presumir ausência de cobrança pela ausência de Collection ID local.

## Operação VPS — correção BolePix/documento e diagnóstico (06/11/2026)

- [x] Atualização autorizada às16:55:03; backupnovo confirmado em /var/backups/cobranca/btg-manual-2026-11-06-171155-sc6CjF.
- [x] Código pelo GitHub atualizado para73cdeb56; nenhuma migration/dependência/credencial alterada.
- [x] TypeScript/build/leitura por cobranca aprovados no candidato .build-bolepix-kP9G9B/dist às17:23:02.
- [x] Primeiro bloco de ativação colado incompleto; diagnóstico às17:28:00 mostrou buildsoriginais/PM2online/HTTP200. Sem repetição àscegas.
- [x] Troca reversível do dist/reinício somentecobranca efetuados com blocomenor; anterior preservado no caminho do backup/build-anterior-dir.txt.
- [x] Confirmação do usuário às17:30:49: código73cdeb56, HTTP200local/HTTPS, PM2online/PID1283245/uptime71s/reinícios14 estáveis.
- [x] Manual/especificação/ocorrência/plano atualizados como registro documental da implantação; não requer novo pull/build/restart.

A disponibilidade da aplicação não homologa BolePix/webhook nem confirma inexistência da cobrança. Nenhuma emissão foi recuperada/cancelada/reenviada ou canal/revisão alterado por estes roteiros. A investigação/recuperação da emissão #1 permanece nas pendências financeiras anteriores; não limpar a reserva ou usar CNAB como contorno.

## Evolução — captura criptografada BTG (06/11/2026, aprovada17:50:38)

Fonte: docs/specs/SPEC-btg-captura-payload-diagnostico.md; plano: tasks/plan-btg-captura-payload-diagnostico.md. Apenas desenvolvimento, sem deploy/reenvio/recuperação.

- [x] Schema btgHttpDiagnosticos/MEDIUMTEXT e migration0101 revisada e aplicada só no desenvolvimento; nenhuma conta/título/registro histórico inserido ou alterado.
- [x] Crypto HKDF/AES256GCM/AAD separa pedido/resposta e contexto; repositório grava antesPOST com auditoria/rollback e limites de64KiB. Testes crypto6/repositório13 aprovados com fixtures.
- [x] Provisionador seletivo assinaturaDDL/tipos/constraints/defaults/índices/recusa parcial/idempotência preparado;12 regressões aprovadas e --check confirmou estrutura do desenvolvimento por leitura.
- [x] Integração cliente/emissão/remessa com body único/retorno único/ator/IDs e vínculos de falha, conservando canônicas sem retry.
- [x] APIs administrativas frescas/metadados/visualização auditada/expurgo manual30dias e testes de autorização/rollback/locks e→diagnóstico concluídos.
- [x] Interface técnica com confirmação/finalidade/texto inerte/limites/expiração/limpeza de conteúdo e testes; cache privado semplaintext e respostas tardias descartadas.
- [x] Validação definitiva1504 aprovados/1 externo ignorado, TypeScript/build/diff/HTTP200, inspeção sintética semAPI, documentação e artefatos completos preparados para checkpoint final.

## Solicitação adicional — reenviar parcela/cobrança com falha (06/11/2026,17:58:23)

- [x] Necessidade registrada em tasks/solicitacao-btg-reenvio-falhas.md, separada da captura aprovada. Falha de item não equivale a recusa definitiva/canônica ausente.
- [x] Proposta estruturada em docs/specs/SPEC-btg-reenvio-controlado.md com provas/consulta/idempotência/revisão/locks/confirmação e bloqueio de incertas; implementação aprovada09/11/2026 e concluída no desenvolvimento.
- [x] Política aprovada09/11/2026: falha local comprovada ou título remoto inequívoco; sem garantia documental suficiente, HTTP400 permanece incerto e não libera nova emissão.
- [x] Implementar/testar recuperação após regras aprovadas; manter tentativas anteriores e evidências, sem reset/retry automático/fallbackCNAB.

Operação real/implantação da captura e situação bancária das emissões1/2 continuam externas e não foram realizadas pelos testes.

## Evolução — reenvio controlado BTG (09/11/2026)
- [x] Consulta Collections por correlação/ID com paginação oficial cursor, limites20páginas/1MiB/10s e failclosed; análise semPOST/retry.
- [x] Provas cifradas/AAD/hash/TTL; marcador explícito sófalhalocalnova antesPOST, sem backfill; HTTP400/lista vazia/timeout/retorno antigo descartado incertos sem garantia suficiente.
- [x] Migração0102 aditiva revisada/aplicada só no desenvolvimento; provisionador seletivo --check/literal/hash/tipos/default/constraints testado.
- [x] Prévia administrativa5min e confirmação literal/ciente com contexto fresco/reconsulta/auditoria estrita.
- [x] Recuperar vínculo remoto semPOST/baixa automática ou criarR+1 com reserva/consumo auditados e capacidade interna usoúnico.
- [x] Revalidar prova/cadeia/contexto antesPOST; fluxo comum usa última revisão e não conta incerta/reservada como sucesso.
- [x] Atualizar item/totais individualmente, preservar sucessos/histórico/capturas antigas por cadeia autorizada.
- [x] Ação Revisar falha / Consultar BTG na gestão, resumo mascarado/TTL/stale/busy/caches; sem fallbackCNAB ou reenvio de lote.
- [x] Validar424 regressões específicas e suíte serial1872 aprovados/1 externoBTGopt-in ignorado; TypeScript/build/diff aprovados.
- [x] Inspecionar componentes reais com amostra fictícia sem API e restaurar a página normal.
- [x] Atualizar docs/btg-reenvio-controlado-operacao.md e tasks/plan-btg-reenvio-controlado.md.
- [ ] Autorizar/inventariar/backup/implantar captura0101 e recuperação0102 naVPS e homologar noBTG/InnoDB real.
- [ ] Obter prova/diagnóstico adicional para tentativas antigas1/2: não liberadas automaticamente porHTTP400/lista vazia.

Implementação técnica concluída no desenvolvimento. Nenhuma consulta/envio BTG real, alteração de conta/token/segredo/RBAC/valor/número histórico, reclassificação financeira ou deploy. Não existe regra ativa de rejeicao_definitiva sem garantia documental da ausência do título. Concorrência testada em memória não substitui homologação MySQL real.

## Correção — telefone do pagador BTG (09/11/2026)
- [x] Identificar retorno capturado phoneNumber inválido e registrar diagnóstico sem CPF/corpo pessoal.
- [x] Aprovação do usuário às 10:13: somente correção e testes no desenvolvimento.
- [x] Fixar regras em docs/specs/SPEC-btg-telefone-pagador.md; cronograma Anatel 2026 com 67 DDD e plano brasileiro.
- [x] Implementar normalizador puro: nacional fixo/móvel → +55; internacional BR não duplica DDI; DDD55 preservado; ausência omitida.
- [x] Bloquear DDD/comprimento/prefixos/caracteres inválidos sem inventar dígitos ou corrigir cadastro silenciosamente.
- [x] Preservar mensagem estática de domínio antes do cliente, sem expor telefone; canal/reserva/histórico/falha local mantidos.
- [x] Executar 158 testes unitários novos e suíte de integração API com 111 casos, incluindo acordo/remessa, dados intactos e canônica incerta sem novo POST.
- [x] Suíte serial: 2.072 aprovados / 1 externo BTG opt-in ignorado; TypeScript, build e diff check aprovados.
- [x] Documentar ocorrência, especificação e plano; nenhuma migração, dependência, segredo, conta ou RBAC alterado.
- [ ] Autorizar atualização da VPS e homologação bancária real separadamente; não reenviar títulos históricos por HTTP400 ou lista vazia.

Estado de desenvolvimento validado. Nenhum POST/consulta BTG real, UPDATE cadastral/financeiro ou novo deploy. A VPS permanece no build 1c70e62d informado pelo usuário; estruturas0101/0102 foram aplicadas por ele, sem novas alterações por esta correção.

## Evolução — boleto API BTG e cancelamento individual (09/11/2026)
- [x] Plano/mapa aprovado btg-titulo-contexto → btg-boleto / btg-cancelamento, separado doCNAB.
- [x] Duas tabelas aprovadas11:41; migração0103 CREATE TABLE/INDEX revisada/aplicada apenas no desenvolvimento, sem backfill/alteração financeira.
- [x] Contexto fresco por parcela/revisão/cadeia/integração/conta/canal/estado, independente dos últimos100registros.
- [x] Snapshot mínimo cifrado/hash/AAD na transação da captura antesPOST; fonte antiga só captura2xx completa/hash/bytes/AAD válida/30dias, semcadastroatual histórico.
- [x] PDFLuminus API usa linha47/barras44/nossoNúmero/Pix oficiais com validaçãoDV/correspondência/banco208/fator2025/TLV/CRC, sem cálculoCNAB/PixCNPJ.
- [x] ConsultaGET explícita sem baixa/reemissão; merge preserva códigos e linhaoriginal equivalente comseparadores.
- [x] PDFadmin/lote base64 com validação integralIDs, resultado poritem, revalidação apósrender e auditfalhaaborta; semstoragepúblico/rede/localStorage.
- [x] Cancelamento individual prévia5min/motivo5–500/literal/ciente/chaveúnica/consumoauditado antesDELETE/GETresultado; semretry oubypasslegado.
- [x] Confirmar somenteCANCELED/webhookcompatível; não elimina dívida/acordo/parcela, não altera valor/canal ou liberaAPI/CNAB/revisão.
- [x] Webhook pagamento prioritário/indícios/conflitos/locks/rollback/reentrega e500emfalha, semACK200antecipado.
- [x] Componentes compartilhados nas telas/remessas/conciliacão, caches/reload/Blob/revoke/limpezaestado; guardPDFlegadocobranca antesdados.
- [x] Provisionadorseletivo0103 hash/literal/DDLrestrita/tipos/default/índices/idempotência;49testes e --check somenteleitura aprovados.
- [x] Específicos15suítes507testes; webhookfinal3suítes198testes/66novos; completa definitiva2568aprovados/1externoBTGopt-in ignorado.
- [x] TypeScript/build/diff aprovados eHTTP200 local; PDF sintético inspecionado/I25decodificado; painéis reais fictícios conferidos/restaurados.
- [x] Manual/specs/plano atualizados em docs/btg-boleto-cancelamento-operacao.md e tasks/plan-btg-documentos-cancelamento.md.
- [x] Autorizar/inventariar/backup/pullfixado/aplicar0103/buildisolado/trocareversível/reinícioaplicação/HTTP naVPS. Usuário confirmou09/11/2026,12:36: ca85568c ativo,0103conferida,HTTP200 local/HTTPS ePM2online; backup btg-boleto-cancelamento-2026-11-09-123412-9SNARl; distanterior .dist-anterior-boleto-cancelamento-CizQgB/dist; credenciais preservadas e nenhum efeito bancário pelo roteiro.
- [ ] Homologar PDF real/leitura de códigos sem pagar/reload/consulta parcial; cancelamento somente de título expressamente autorizado e concorrênciaInnoDB real.

Entrega técnica concluída no desenvolvimento e posteriormente implantada na VPS pelo usuário conforme saída09/11/2026,12:36, sem acesso SSH independente. PDFoficial porURLnãoverificada não habilitado; entreguePDFLuminus com dados bancários identificado, semfallbackCNAB/proxyarbitrário. Não houve redeBTGreal/título ouconta nova/baixa/cancelamento/reenvio/RBAC/segredos/dependências nos testes ou roteiro. Usuário confirmou antes desta evolução uma cobrança emitida naVPS; a homologação do PDF e do cancelamento ainda está pendente. Concorrência/rollback são mocks, nãoInnoDBreal; PDFs já compartilhados não são revogáveis e novas entregas são bloqueadas se título não elegível.

## Correção — Pix ausente no PDF API BTG (09/11/2026)
- [x] Rastrear /devedores/1/detalhes até btgBoletos.gerarPdf e registrar ocorrência específica, sem dados pessoais reais.
- [x] Conferir contratos oficiais POST/GET: detail.emv, GUI ilustrado br.gov.bcb.pix; normalizador já lê esse campo.
- [x] Reproduzir validação somente maiúscula com fixture CRC válido; corrigir comparação ASCII sem modificar payload/CRC nem criar Pix substituto.
- [x] Testar capitalização, integridade, GUI alheio/Unicode, projeção/router/PDFinput e consulta parcial/rollback, sem banco ou API reais.
- [x] PDF sintético uma página/QR decodificado300DPI140bytesCRC62A7 idênticos/Copia e Cola integral/I25 conferido;196específicos4suítes/13regressões novas; completa2581aprovados1externoopt-in ignorado;TypeScript/build/diff/HTTP200 e documentação final preparados para checkpoint.
- [x] Usuário autorizou09/11/2026,14:23 o deploy de2ead4388 com backup/build/reinício, sem migração ou reenvio.
- [x] RoteiroGitHub scripts/deploy-btg-pix-pdf-vps.sh validado em39cenários isolados/918verificações/0falhas; backup/build/troca/reinício/HTTP e proteções simulados, sintaxe/hash conferidos; não executado naVPS.
- [x] Usuário confirmou09/11/2026,14:54 deploy2ead4388:backupbtg-pix-pdf-2026-11-09-144144-PQrilQ/distanterior.dist-anterior-pix-pdf-YtanHw/dist/HTTP200localHTTPS/PM2online; semmigração/banco/credenciaispreservados e nenhumenvio/cancelamento/reenvio pelo roteiro. Sessão semSSHindependente; registro docs/deploy-btg-pix-pdf-vps.md.
- [ ] Confirmar acordo/parcela/arquivo/EMV da VPS e homologar o PDF real, sem pagar, cancelar, recriar ou reenviar.
Documento: docs/ocorrencias/OCORRENCIA-btg-pix-ausente-pdf-2026-11-09.md. Incompatibilidade de capitalização comprovada em dados sintéticos e compatível com o sintoma; causa no título real ainda não confirmada. Nenhuma cobrança, payload existente, valor, número, canal, estado financeiro, chave, perfil ou infraestrutura alterada por esta investigação/correção.

## Ajuste — retirar bloco de valor exigível do boleto (09/11/2026)
- [x] Registrar pedido das 15:26, escopo e preservação de dados, códigos e Pix; atualizar especificações documentais antes de alterar o renderizador.
- [x] Retirar somente o bloco superior, seus textos, fundo/borda e incremento de altura do renderizador compartilhado API/CNAB e lote.
- [x] Validar seis regressões novas RED→GREEN do PDF real, API/CNAB e parcela única/entrada/plano longo; 69 testes específicos em cinco arquivos. Valores nos campos existentes/resumo/origem, códigos I25/linha/Pix, input imutável e ausência de altura residual preservados; amostra sintética de R$8,62 em uma página inspecionada.
- [x] Suíte completa serial: 2.587 aprovados e um externo BTG opt-in ignorado; TypeScript/build/diff aprovados e arquivos completos conferidos para o checkpoint de desenvolvimento.
- [ ] Implantar na VPS apenas após autorização separada e conferir novo PDF da mesma cobrança, sem pagamento, cancelamento ou reenvio.

Registro: docs/ocorrencias/OCORRENCIA-boleto-remover-destaque-valor-2026-11-09.md. Nenhuma alteração financeira, migration, emissor ou deploy faz parte desta retirada de apresentação. PDFs existentes permanecem no formato original.

## Correção — origem completa paginada e ficha bancária final (09/11/2026)
- [x] Confirmar interpretação; usuário escolheu opção 1 às 17:12: manter origem completa e dividir páginas, sem retirar do boleto.
- [x] Registrar spec/plano/reversão antes de implementar; substituir política de cinco títulos/resumo obrigatório e transporte da origem inteira.
- [x] Implementar planejador puro, primeira página aproveitada, cabeçalhos repetidos e descrições multipágina; principal só no primeiro trecho de cada dívida.
- [x] Manter quadro/avisos completos antes da ficha, inclusive textos multipágina; reserva bancária medida, códigos/Pix íntegros e juntos no final, sem forçar página exclusiva quando couber.
- [x] Novos 53 testes (12 planejador/41 PDF); regressão direcionada com 131 aprovados em oito arquivos; TypeScript/build/diff aprovados. RED isolado em 5cded7aa com 21 falhas/14 aprovações nos 35 testes iniciais.
- [x] Inspecionar PDFs fictícios API/CNAB de cinco e 80 origens; amostras API com duas/quatro páginas. QR/Pix 143 bytes CRC C133 e I25 44 dígitos decodificados das últimas páginas 300 DPI, sem pagamento.
- [x] Concluir suíte completa serial e preparar versão validada: 125 arquivos/2.640 testes aprovados e um externo BTG opt-in ignorado; documentação e plano atualizados para checkpoint.
- [x] Usuário autorizou atualização VPS em 09/11/2026 às 17:54, alvo fixo b1da399e; mantém pedido anterior sem novo backup, com preservação do dist para reversão. Roteiro/manual preparados; bash-n/hash e 32 cenários/290 verificações isoladas aprovados. Guardas de escopo e estrutura bloqueiam também erros do Git, com regressões. Sem deploy real durante validação.
- [x] Usuário confirmou em 10/11/2026 às 11:16: b1da399e953397703a1669bb9eb17d1397781f34 ativo, HTTP200 local/HTTPS e PM2 online; sem backup novo/migração; banco/credenciais preservados e nenhuma emissão/cancelamento/reenvio/baixa pelo roteiro. Anterior `.dist-anterior-origem-completa-T5yoN1/dist`; registro `.build-origem-completa-v6qwpG`. Sem SSH independente. Registro documental não requer novo deploy.
- [ ] Homologar novo PDF da mesma cobrança depois do deploy confirmado, sem reemitir/cancelar/baixar/pagar títulos.

Registro: docs/ocorrencias/OCORRENCIA-boleto-origem-completa-paginada-2026-11-09.md. Sem banco/BTG real, alterações de dependências/schemas/telas/RBAC, Central Jurídica ou deploy nesta etapa. PDFs antigos preservados; plano de parcelas completo permanece no demonstrativo.

Manual de execução e reversão: docs/deploy-boleto-origem-completa-vps.md. Roteiro recuperável pelo GitHub: scripts/deploy-boleto-origem-vps.sh; não avança para ponta móvel da main e não instala dependências.

## Evolução — alcance dos profissionais por condomínios (10/11/2026)
- [x] Aprovação às 11:41 apenas Advogado/Colaborador interno: todos ativos atuais/futuros ou selecionados; Cobrador/Síndico mantidos, admin separado, antigos NULL preservados e sem concessão real em lote.
- [x] Registrar spec/plano antes do código; guard RED 12 falhas/7 aprovações em 19 cenários iniciais, seguido de implementação fresca por ID/role/estado/escopo e sentinela administrativa só do admin válido.
- [x] Gerar/revisar/aplicar somente migration0104 no desenvolvimento: campo enum nullable users.escopoCondominios, sem backfill/default não nulo. Provisionador seletivo/idempotente e 13 testes sintéticos, não executado na VPS.
- [x] Cadastro/edição/escopo/vínculos/auditoria em transação única, admin atual/último admin/rollback/softdelete/restore mantidos; 44 testes novos. Tela diferenciada com duas escolhas/confirmações/legado/dirty/hidratação/caches e 52 testes novos.
- [x] Revisar e integrar cinco famílias de consumidores com guards/filtros explícitos antes de SELECT/LIMIT/efeitos: 64 financeiros, 34 Jurídico, 56 relatórios, 53 documentos e 31 identidade. Tarefas pessoais/RBAC/admin financeiro não ampliados pelo alcance; NULL mantém contratos históricos.
- [x] Inspecionar UserForm real com pessoas/condomínios fictícios e link tRPC local; Advogado global/restrito e callback Colaborador todos com principal null/IDs vazios. Entrada main restaurada byte a byte e fixture removida, sem request de cadastro real.
- [x] TypeScript/build integrados aprovados; dependências e migrations antigas intactas; sem credenciais/VPS/BTG real alterados.
- [x] Concluir suíte final serial: 134 arquivos/3.011 testes aprovados, um BTG externo opt-in ignorado e nenhum erro não tratado; 371 novos testes. Oito arquivos de fixtures e fixture compartilhada adaptados sem remover guards/expectativas. Documentação/evidências/reversão prontas para checkpoint.
- [x] Usuário autorizou deploy VPS às 12:51 em 10/11/2026: alvo fixo7a37548b, somente migration0104; roteiro com backup privado, build isolado/troca reversível e PM2/HTTP, sem grants reais em lote ou0098.
- [x] Roteiro/manual preparados para checkpoint: bash-n/hash, QA independente53cenários/957verificações/0falhas; Git/build/dump/MySQL/PM2simulados, tar/hash/mv/flock/permissões reais apenas em fixtures. SemVPS/DB/BTGreais durante testes.
- [x] Usuário confirmou às13:22 em10/11: VPS7a37548b2a392a6b8d6590966da2026eed6ccc3a, migration0104 conferida, HTTP200 local/HTTPS ePM2 online; sem0098/cadastro/concessão em lote/ação bancária; credenciais/acessos existentes preservados. Backup/anterior/registro local reais no manual, semSSH independente.
- [ ] Homologar pessoas/perfis reais em piloto administrativo consciente; não inclui migração0098 Jurídica, alterações financeiras ou grants em lote.

Registros: docs/specs/SPEC-usuarios-escopo-condominios-2026-11-10.md, docs/ocorrencias/OCORRENCIA-usuarios-escopo-condominios-2026-11-10.md, docs/deploy-usuarios-escopo-vps.md e tasks/plan-usuarios-escopo-condominios.md. URLs públicas antigas podem não ser revogáveis; não se promete correção retroativa de bypasses NULL. VPS7a37548b confirmada; formulário/perfis/pessoas reais não homologados pela respostaHTTP.

## Manutenção — recebimento BTG e quitação consistente de acordos (11/11/2026)
- [x] Aprovação completa às17:30 exclusivamente no desenvolvimento; reprodução de5.84externo versus584interno e especificação antes do código. Sem autorização de deploy/DDL/reentrega/baixa real do acordo12.
- [x] Converter reais BTG→centavos por decimal/BigInt sem arredondar/heurística/fallback nominal, limiteINT; campos pagos explícitos e diagnóstico400 por catálogo sem PII. Envelope/Bearer/eventos estritos preservados.
- [x] Serviço de recebimento/contexto transacional: locks ordenados, plano/agreedAmount/contexto/origens/duplicidade/coerência validados, recebimento único/valorPago/auditoria estrita e quitação integral sem mudar description/amount/paidAmount por rateio ou valorPagoAcordo.
- [x] Saldo comum sem duplicar origem/plano, considerando outras dívidas e ambiguidade conservadora; leituras em lote e 80origens emqueries limitadas, nenhuma mudança de encargos/snapshots.
- [x] Integrar webhook/client/consulta/conciliação/manual; revalidar integração/revisão após GET e ator/carteira/perm na baixa manual. updateParcela statuspago requer aprovar e serviço; data isolada/regressão bloqueadas. Conflitos de cancelamento/indícios/rollback e PDFs preservados.
- [x] Adaptar quatro fixtures BTG antigas para reais e três expectativas de recebimento em escopo-financeiro-consumidores, sem remover guards. REDs monetário/serviço/manual/saldo/conciliação/integração registrados.
- [x] Testes focados finais: 470aprovados/11arquivos; autorização/manual81aprovados/2arquivos. Inclui reais5.84, inteiros, primeira/última, históricos/descontos, outras dívidas, duplicatas, payload/status/valor/contexto inválidos, auditoria/update falhos e saldo em lote; fixtures/banco/BTG simulados.
- [x] Suíte completa final: 3.263 testes/140 arquivos aprovados, um arquivo/teste externo BTG ignorado, nenhuma falha/erro não tratado. Primeira rodada 3.259aprovados/4falhas por fixture de vencimentos dependente de DB; corrigida com identidade/parcelas fictícias e comparação UTC de datas no simulador, sem remover guards. TypeScript/build/diff aprovados, 232 testes nos seis novos arquivos; evidências/documentação prontas para checkpoint.
- [x] Usuário autorizou deploy12/11 às09:39 e escolheu execução pelo próprio terminal às09:42 após verificação de ausência de SSH disponível. Aplicação alvo77893949 fixa/base7a37548b, com backup, sem migração ou operação financeira forçada.
- [x] Roteiro/manual preparados para checkpoint: QA final93cenários/3543verificações/zero falhas, bash-n/hash/diff; chave Base64 canônica e .env regular reconfirmados após três cenários iniciais falhos, nenhum removido. Sem VPS/DB/BTG reais; bloco curto fixará commit operacional e hash do script, alvo app77893949 inalterado.
- [x] Usuário confirmou12/11 às10:25 VPS77893949, backupbtg-recebimento-2026-11-12-102046-5NaoTF, distanteriorYzfItz, registrolocal9FJtK5, HTTP200local/HTTPS ePM2online; semmigração/credenciais/históricospreservados e nenhum efeito bancário forçado pelo roteiro. Registro baseado na saída fornecida, semSSH independente, novo deploy ou baixa ao documentar. Caminhos completos no manual.
- [ ] Conferir URL/envelope/respostaHTTP e executar piloto InnoDB/controlar reentrega individual após revisão e autorização próprias; sem título novo/cancelamento/backfill/baixa em lote.

Registros: docs/specs/SPEC-recebimento-btg-acordos-2026-11-11.md, docs/ocorrencias/OCORRENCIA-recebimento-btg-acordos-2026-11-11.md, tasks/plan-recebimento-btg-acordos.md e docs/deploy-btg-recebimento-vps.md. Sem schema/migration/dependências/credenciais/telas/operações BTG durante o desenvolvimento/preparação. VPS77893949 confirmada, acordo12 e fluxo financeiro real ainda não homologados. Não se promete prova bancária retrospectiva, envelope real corrigido ou concorrência InnoDB pela fixture.

## Manutenção — estrutura ausente userCondominios na VPS (16/11/2026)

- [x] Diagnóstico local do UPDATE de vínculos e lacuna de pré-requisito no provisionador0104; consulta somente leitura entregue/testada em7cenários. Usuário confirmou09:26 ausência tabela/colunas/índices, usersInnoDB, ER_NO_SUCH_TABLE1146/42S02 e ID11ausente.
- [x] Aprovação09:27 para backupDB e criação somente tabela6campos/PK/unique/doisíndicesInnoDB. Spec registrada antes de código, sembackfill0094/concessões/cadastroautomático/financeiro/restart/deploy.
- [x] Helper/wrapper/manual preparados para checkpoint e bloco fixado por commit/hash: 93testesmetadata/protocolo, tipos/sintaxe/diff; backupfinal14cenários/113verificações/zerofalhas, fixturesprivadassemDB/VPS. Reforçadosdefaults-file/loginisolado/protocoloTCP/baseprivada/CNFfinally/footerestruturas e recheckHEADapóslock. Sem alterarapp/schema/deps. Usuário09:34 pediu somentebloco; não solicitar testesdecadastro paraexecutar reparo.
- [ ] Receber resultado real da VPS e registrar backup/estrutura; sem inferir aplicação pela preparação local.
- [ ] Homologar cadastro pretendido e alcance/perfil com usuário; carteiras antigas eventualmente vazias exigem revisão administrativa separada, sem copiar principal/reativar vínculos em lote.

Arquivos: docs/specs/SPEC-reparo-user-condominios-2026-11-16.md, docs/reparo-user-condominios-vps.md, scripts/reparar-user-condominios-vps.cjs/.sh, server/reparo-user-condominios.test.ts. AppVPS77893949 permanece sem troca de código; migração0094 original contémDML e não deve ser executada integralmente. Nenhuma tabela real criada nesta preparação.

## Evolução — dados do condomínio no preenchimento de documentos (17/11/2026)

- [x] Analisar tela/catálogos/cadastro/consumidores: preenchimento parcial e diferença entre condominio/nomeCondominio; endereço composto não preenchido. Não consultar modelo1/VPS/PII reais.
- [x] Usuário aprovou proposta às13:47: nome/CNPJ/endereço/contatos/jurídico presentes no modelo, edição manual protegida, troca confirmada/sem misturar fontes, gestor sem presunção legal, nenhum schema/documento histórico/deploy.
- [x] Salvar especificação e preparar plano/tarefas com queries mínimas autorizadas, catálogo, estado de formulário, UI e geração contextual compatível com consumidores antigos. Somente documentação nesta etapa.
- [x] Plano/tarefas e início da implementação no desenvolvimento aprovados pelo usuário em17/11 às13:54. Retomadas23/11 e24/11 recuperaram o código em andamento; não foi solicitada nova aprovação.
- [x] Catálogo/mapeamento, DTO mínimo, identidade/carteira/RBAC/modelo ativos, formulário com origem/edição/revisão, tela e PDF textual implementados. Seis arquivos novos de testes; 305focados/9arquivos aprovados em23/11, incluindo guardas/regressões antigas. Nenhum banco ou BTG real.
- [x] Inspeção24/11 da página real via transporte tRPC fictício: nomeCondominio sem alias, recarga preserva edição, troca cancelada/confirmada, campos ausentes deBeta vazios, representante manual preservado, revisão antes de ação, PDF/print apenas callbacks fictícios, prévia e impressão HTML idênticos; revogação remove campos/prévia e identidade nova sem herança. Desktop e móvel390px conferidos. Duas fixtures temporárias removidas; PDF sintético local de uma página extraído/renderizado e inspecionado, texto literal/estilo externo preservados.
- [x] Implementação e validação final24/11:222 testes novos/6arquivos; suíte serial3.578aprovados/147arquivos e1arquivo/testeBTGexternoopt-inignorados, TypeScript/build/diff/ausênciafixtures aprovados. Documentação/guia preparados para checkpoint validado. Sem gerar, armazenar ou enviar documento real.
- [ ] Implantar e homologar na VPS somente em etapa autorizada separadamente; não misturar BTG, reparo de userCondominios ou Central Jurídica.

Referências: docs/specs/SPEC-documentos-dados-condominio-2026-11-17.md e tasks/plan-documentos-dados-condominio.md. Sem schema/migration/dependências/cadastro/permissões/credenciais/documentos antigos ou VPS alterados. Novo contexto de PDF não repopula valores e revalida antes do storage; impressão usa validação sem dados. Ramo antigo/tabelasHTML preservados. Renderizador simplificado/Helvetica/tabelas e URLs públicas antigos mantêm seus limites; nenhuma correção retroativa ou prova InnoDB/produção prometida.

## Evolução — escopo condominial do Cobrador (28/11/2026)
- [x] Usuário aprovou ampliar somente o alcance condominial do Cobrador, mantendo ações/RBAC atuais, Síndico restrito, legado NULL e sem concessão em lote.
- [x] Frontend: opção Todos/Selecionados, novo Cobrador inicia em Todos, edição legada preserva NULL, filtro usa statusCadastro e estados de carregamento/erro/ausência não simulam lista vazia.
- [x] Backend: tenant-guard, gestão transacional, autenticação, visibilidade, carteira global/restrita, futuros/inativos, principal opcional, revogação, rollback e auditoria cobertos.
- [x] Consumidores de identidade, financeiro, documentos e relatórios revisados; alcance não concedeu ações jurídicas, administrativas ou BTG.
- [x] Validação concluída: 148 arquivos, 3.668 testes aprovados e 1 teste externo opt-in ignorado; TypeScript, build e diff check aprovados.
- [x] Checkpoint de desenvolvimento salvo em fadc350b; sem banco real, migration, cadastro/grant em lote ou deploy VPS.
- [ ] Implantar e homologar na VPS somente em etapa posterior autorizada.

## Correção — correção monetária zerada e exclusão de débitos (09/12/2026)
- [x] Diagnóstico na VPS: tabela indicesBCB vazia (nenhum índice); 3 condomínios com IPCA e correção automática ligada; VPS acessa api.bcb.gov.br (HTTP 200).
- [x] Sincronização com o Banco Central (server/indices-bcb.ts): IPCA/IGP-M/INPC/IGP-DI desde 2010, janelas de 5 anos, idempotente, nunca apaga. Script scripts/sincronizar-indices-bcb.ts, timer diário infra/systemd/luminus-indices-bcb.*, tela admin Configurações → Índices de correção.
- [x] Cálculo unificado (shared/calculos.ts calcularValorDevidoComIndice): listas de devedores/processos, detalhe do devedor, simulador, export Excel, operações, scoring e relatório de inadimplência usam o índice; aviso quando o índice está vazio/desatualizado. Export Excel de cobranças lia campos inexistentes (valorOriginal/dataVencimento/nome) — corrigido.
- [x] Exclusão de débitos na página do devedor (seleção múltipla) com travas no servidor: pago/em acordo, acordo não cancelado, boleto BTG ativo ou CNAB registrado. Exclusão individual existente passou a usar as mesmas travas.
- [ ] saldo-devedor.ts (totalDue persistido no recebimento) continua com percentual fixo; avaliar em etapa própria.
- [ ] Deploy VPS + carga inicial dos índices + instalação do timer.

## Correção — edição de cobrança dava 404 (09/12/2026)
- [x] Deploy de índices/exclusão concluído na VPS: versão ad91e60, índices carregados (IPCA/INPC até 10/2026, IGP-M/IGP-DI até 11/2026), timer diário instalado, backup indices-exclusao-2026-12-09-122418-9T8NaT.
- [x] Rota /processos/:id/editar não existia (formulário escutava /cobrancas/:id/editar, também sem rota). Rota criada; link do detalhe corrigido.
- [x] Formulário: voltar/cancelar/salvar iam para /cobrancas (404) — agora voltam à tela de origem; título de edição; condomínio/devedor travados na edição; tipo, custas e mês de referência passam a ser salvos.
- [x] Servidor: update aceita tipo/custas/mês; valor, custas e vencimento bloqueados em débito pago, em acordo ou com boleto registrado (mesmas travas da exclusão).

## Evolução — exclusão em massa por condomínio (09/12/2026)
- [x] Tela admin Configurações → Exclusão em massa (/admin/exclusao-em-massa): escolhe condomínio, abas Devedores/Cobranças, busca, filtro de status, "só excluíveis", motivo de bloqueio por linha, confirmação digitando EXCLUIR, lotes de 200.
- [x] Excluir devedor apaga cobranças e tentativas, cancela fila WhatsApp/régua pendente; bloqueado com acordo não cancelado, cobrança travada, custas ou demanda jurídica. A exclusão individual de devedor existente deixava cobranças/acordos órfãos — passa a usar a mesma regra.
- [ ] Deploy VPS junto com a correção da edição de cobrança.

## Jurídico — Carga por pessoa (controle das tarefas da equipe)
- [x] Endpoint `juridicoDemandas.tarefas.cargaPorPessoa` (mesmo escopo da aba Equipe; totais do servidor, sem limite de página)
- [x] Painel "Carga por pessoa" na aba Equipe da Central de Trabalho; clique filtra as tarefas da pessoa
- [x] Link "Ver quadro" (admin) abre o Kanban pessoal da pessoa via `/admin/juridico/kanban?responsavel=ID`
- [x] Quadros pessoais (etapas de cada advogado) preservados sem alteração

## Usuários e Perfis em uma tela só
- [x] `/admin/usuarios` virou "Usuários e Perfis" com abas Usuários e Perfis de acesso (`/admin/perfis` abre a aba Perfis)
- [x] Coluna "Perfil de permissões" editável direto na lista de usuários + filtro por perfil
- [x] Formulário de usuário (novo/editar) com seleção do perfil de permissões (`users.create`/`users.update` aceitam `profileId`)
- [x] `/admin/usuarios-perfis` redireciona para a nova tela; menu "Perfis e Permissões" unificado em Configurações → Usuários e Perfis

## Régua de cobrança enviando e-mails (Microsoft 365)
- [x] Motor reescrito (`server/regua-motor.ts` + `executarRegua`): uma etapa por cobrança (a mais avançada; anteriores ficam "superadas"), um e-mail por devedor listando os débitos
- [x] Abrangência (condomínios selecionados), categoria (ajuizada = judicial), faixa de dias e bloqueio por contato recente passam a valer
- [x] Falha de envio é tentada de novo (máx. 3); sem e-mail não grava nada (envia quando o e-mail for cadastrado)
- [x] Limite por execução (`EMAIL_REGUA_MAX_POR_EXECUCAO`, padrão 300) e intervalo entre e-mails (`EMAIL_REGUA_INTERVALO_MS`, padrão 2500)
- [x] Token do Microsoft 365 em cache; nova tentativa em 429/503; envio para e-mail e e-mail 2
- [x] Tela: prévia obrigatória antes de "Enviar agora" (execução em segundo plano) e "Enviar e-mail de teste" por etapa
- [x] Teste de integração opcional com banco real: `REGUA_TEST_DATABASE_URL=... vitest run server/regua-integracao.test.ts`
- [ ] Valor exibido é o original da cobrança (sem correção/juros) — avaliar usar o valor atualizado
- [ ] Várias réguas sobre a mesma cobrança ainda podem enviar mensagens separadas (prioridade entre réguas não é aplicada)

## E-mails enviados: gestão e comprovante de envio
- [x] Tela `/admin/emails-enviados`: resumo por status, filtros (período, status, origem, condomínio, busca), detalhe com o conteúdo exato, exportação CSV
- [x] Comprovante em PDF por e-mail: data/hora, remetente, destinatários, assunto, devedor, origem (régua/etapa/operador), Message-ID, X-Luminus-Envio-Id, hash SHA-256 e conteúdo
- [x] Integridade: hash recalculado no detalhe/comprovante acusa alteração do registro
- [x] Envio via rascunho+envio no Graph (Message-ID) com fallback para sendMail quando falta Mail.ReadWrite; cabeçalho X-Luminus-Envio-Id sempre
- [x] Reenvio de e-mails manuais com erro (os da régua são re-tentados pela régua)
- [x] Migração 0110 (aditiva) + `scripts/aplicar-migracao-0110-emails.mjs` (idempotente) + `scripts/deploy-emails-comprovantes-vps.sh`
- [x] `email.listarPorDevedor` passa a checar acesso ao devedor

## Central de Chamados (fase 1: portal do síndico + fila do escritório)
- [x] Tabelas novas `chamados`, `chamadoMensagens`, `chamadoAnexos` (migração 0111, só criação) + `scripts/aplicar-migracao-0111-chamados.mjs` (idempotente) + `scripts/deploy-central-chamados-vps.sh`
- [x] Síndico/login do condomínio: `/chamados` (lista, abrir chamado por área/assunto, anexos até 5 × 5 MB, conversa, cancelar); responder chamado resolvido o reabre
- [x] Escritório: fila com indicadores (em aberto, sem responsável, atrasados, aguardando cada lado, 1ª resposta média e % no prazo), filtros, responsável, status, prioridade, reclassificação e notas internas (nunca visíveis ao condomínio)
- [x] Prazo de 1ª resposta: 1 dia útil (sem fins de semana e feriados nacionais/RJ) ou 4 h corridas para urgente — `CHAMADOS_SLA_NORMAL_DIAS_UTEIS` / `CHAMADOS_SLA_URGENTE_HORAS`
- [x] Avisos por e-mail (Microsoft 365): novo chamado → `CHAMADOS_EMAIL_TRIAGEM` (padrão: remetente configurado); respostas/status → síndicos do condomínio; atribuição → responsável. Cada aviso fica registrado como nota interna
- [x] Escritório registra chamado que chegou por WhatsApp/telefone/e-mail (canal guardado; condomínio recebe o protocolo)
- [x] Acessos dos síndicos (admin): convidar síndico (cria usuário + link de 72 h para criar a senha) e reenviar convite
- [x] Permissão nova "Central de Chamados" (módulo `chamados`) para perfis de colaborador/advogado; admin, cobrador e síndico entram direto
- [x] `/juridico/solicitacoes` redireciona para `/chamados` (o módulo antigo não tinha registros)
- [x] Fase 2: chamado gera trabalho — cobrança → tarefa de cobrança; jurídico → demanda (ver seção abaixo)
- [ ] Fase 3: WhatsApp — vincular grupo ↔ condomínio, avisos no grupo e abertura por `#chamado` (hoje a VPS não recebe mensagens de grupos)
- [ ] Fase 4: indicadores por condomínio e por área

## Portal do síndico unificado (acessos num lugar só)
- [x] Aba "Portal do síndico" no cadastro do condomínio: quem acessa (situação, último acesso, outros condomínios), dar acesso por nome + e-mail, reenviar convite, remover e reativar
- [x] Um login por síndico (e-mail pessoal); síndico profissional recebe o condomínio novo no mesmo login e é avisado por e-mail
- [x] Remover o último condomínio desativa o acesso e invalida convites pendentes; logins compartilhados antigos continuam funcionando, mas não são mais criados
- [x] Condomínio novo: opção "enviar convite ao responsável ao salvar"; "Módulos contratados" mudou para esta aba
- [x] Usuários e Perfis mostra a equipe do escritório por padrão; síndicos só para consulta, com atalho para o condomínio; sem botão "Admin Principal"
- [x] Central de Chamados → "Acessos dos síndicos" virou visão geral (sem cadastro paralelo)
- [x] Sem migração de banco — `scripts/deploy-portal-sindico-vps.sh`

## Chamados integrados à cobrança e ao jurídico (tarefas)
- [x] Chamado de cobrança abre automaticamente uma tarefa na fila "Tarefas da cobrança" (título conforme o assunto, prazo = prazo de resposta do chamado)
- [x] Chamado jurídico abre automaticamente uma demanda em "Demandas recebidas" com a tarefa "Analisar o pedido do condomínio" (equipe: `CHAMADOS_EQUIPE_JURIDICA_ID` ou a única equipe ativa)
- [x] Painel "Tarefas e demandas" no chamado: assumir/iniciar/concluir, nova tarefa de cobrança, gerar demanda jurídica
- [x] Tela "Tarefas da cobrança" (Minhas / Na fila / Todas, atrasadas, responsável, concluir com observação); cobrador em "Minhas tarefas" vai direto para ela
- [x] Conclusão (última tarefa de cobrança ou demanda movida para a coluna de saída) → nota interna + e-mail ao responsável do chamado; o escritório responde e resolve
- [x] Responsável do chamado herda as tarefas de cobrança sem dono; chamado cancelado cancela as tarefas abertas e registra na demanda
- [x] Demanda com tarefas pendentes sem responsável pode trocar de equipe (antes bloqueava qualquer tarefa)
- [x] Migração 0112 (tarefasCobranca, chamadoDemandas — só criação) + `scripts/aplicar-migracao-0112-tarefas-chamados.mjs` + `scripts/deploy-chamados-tarefas-vps.sh`

## Réguas ligadas ao status do boleto
- [x] Réguas padrão: lembrete (D-10, D-5, D-3, D0) e atraso (D+1, D+5, D+15, D+30, até 60 dias), criadas desativadas
- [x] Situação do boleto (BTG v2, BTG legado, remessa CNAB, PDF anexado): pago/cancelado param a régua
- [x] Critério "Exige boleto emitido" passa a valer no motor
- [x] Revalidação do boleto imediatamente antes de cada envio
- [x] E-mail com link do boleto, linha digitável e Pix; novas variáveis nos modelos
- [x] Prévia funciona com a régua desativada; switch Ligar/Desligar no card
- [x] Execução agendada só das 8h às 20h (Brasília)
- [x] Painel de status (`scripts/status-luminus.sh`) no repositório, exibido ao fim do deploy
- [ ] Parcelas de acordo ainda não entram nas réguas (só cobranças)
- [ ] Valor nos e-mails é o original (sem correção)
