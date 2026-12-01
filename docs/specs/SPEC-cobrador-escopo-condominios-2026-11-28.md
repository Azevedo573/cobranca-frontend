# Resumo da Demanda

Permitir ao perfil Cobrador escolher acesso a todos os condomínios ativos ou somente aos selecionados, como já ocorre para Advogado e Colaborador interno. Corrigir a mensagem indevida de ausência de condomínios na tela `/admin/usuarios/novo` e na edição equivalente. Solicitação e perfil Cobrador confirmados pelo usuário em28/11/2026; proposta/plano ainda aguardam aprovação. Sem código ou acessos reais alterados.

# Classificação

Melhoria de regra de alcance condominial e correção de formulário. Prioridade alta por impedir cadastro operacional. Complexidade média: o alcance precisa ser reconhecido de forma consistente por formulário, gestão transacional, carteira e consumidores, sem ampliar ações do perfil.

# Problema Atual

1. O formulário inicia com perfil Cobrador e `escopoCondominios=null`. `isScopeEligible` em `client/src/lib/user-form-escopo.ts:51` permite escopo explícito somente para Advogado/Colaborador. A tela, o serviço de cadastro e a carteira central seguem essa regra, por isso Cobrador não vê nem pode gravar Todos.
2. `client/src/pages/admin/UserForm.tsx:41` filtra `condominio.isActive === 1`. O schema e a consulta real usam `statusCadastro`, não possuem isActive para condomínios. `server/db-condominios.ts:11–16` retorna o registro sem credenciais; `server/routers.ts:374–384` aplica carteira/status aos não administradores. Assim, o filtro da tela elimina inclusive condomínios ativos existentes. Reprodução com DTO fictício: filtro atual retorna0; filtro statusCadastro=ativo retorna1 e exclui inativos/arquivados.

# Solução Proposta

Incluir Cobrador entre os perfis que podem usar escopo explícito Todos/Selecionados. Corrigir a seleção do formulário para `statusCadastro === 'ativo'`, sem fallback de isActive que contrarie o cadastro. A opção global deverá ser visível e depender do salvamento por administrador ativo, não de preenchimento do principal ou lista vazia.

# Escopo

Cadastro e edição de Cobrador; filtro e preferência de condomínio ativo no formulário de todos os perfis; persistência/validação de escopo; carteira fresca, listagem de usuários e consumidores necessários para operar no condomínio escolhido. Manter os contratos de Advogado/Colaborador já aprovados.

Duas frentes vinculadas ao cadastro correto: (A) seletor de ativos, correção local reproduzível; (B) alcance global de Cobrador, alteração coordenada entre frontend/backend/carteira. Podem ter testes independentes; integração final valida as duas na mesma tela.

# Fora do Escopo

Síndico continua restrito à carteira atribuída. Administrador mantém alcance próprio. Não transformar Cobrador em Advogado, Colaborador ou Administrador; não conceder perfil jurídico/equipe/tarefas alheias nem ações bancárias administrativas. Não atualizar usuários existentes em lote, liberar todos automaticamente, mudar senhas/perfis, editar condomínios, acordos, parcelas, dívidas ou histórico. O incidente de saldo negativo foi informado como resolvido pelo usuário e não será reaberto nesta melhoria. VPS/deploy são etapa separada.

# Módulos Impactados

Gestão de usuários, formulário cadastro/edição, autorização condominial/carteira, seletores e consultas consumidoras do Cobrador. Não mudar fórmulas, status financeiros, emissão/baixa, snapshots ou regra de equipe jurídica.

# Regras de Negócio

- Elegíveis para Todos/Selecionados: Cobrador, Advogado, Colaborador interno.
- Todos significa condomínios ativos atuais e futuros, sem criar vínculo artificial por condomínio. Inativos/arquivados não entram na carteira operacional.
- Condomínio principal é preferência opcional no modo Todos; não limita ou concede alcance.
- Selecionados exige ao menos um vínculo ativo válido; ID não autorizado nunca pode ser usado em rota direta.
- NULL e escopo omitido de usuários antigos preservam a carteira legada. Editar nome/senha/status não promove a global.
- Apenas administrador ativo pode salvar alcance; mudança e auditoria transacionais. Global não muda as ações já permitidas ao papel Cobrador.
- Revogação, inativação, exclusão e troca de papel são verificadas na próxima requisição, sem depender de estado antigo do navegador.
- Não interpretar ausência de condomínio na tela, preferência vazia ou lista vazia como autorização global.

# Fluxo da Funcionalidade

Administrador abre Novo Usuário ou Editar, seleciona Cobrador, escolhe Todos ou Selecionados e revisa a confirmação de alcance. Todos permite deixar principal vazio e não exige seleção individual. Selecionados exibe somente condomínios cujo statusCadastro é ativo e exige escolha válida. Salvar persiste usuário/escopo/vínculos/auditoria atomicamente. O usuário usa seus módulos e escolhe o condomínio dentro da carteira, sem novos privilégios administrativos.

# Telas e Experiência do Usuário

Preservar layout e componentes existentes. Campo Acesso aos condomínios visível para Cobrador, com mesmas opções dos profissionais atuais. Explicar acesso ativo atual/futuro e separação entre ações e alcance. Corrigir rótulos que hoje assumem apenas Advogado/Colaborador no modo Todos. Na edição de legado, preservar alcance até mudança explícita confirmada. Diferenciar carga, erro de consulta e ausência real de condomínios. Não mostrar Nenhum condomínio ativo disponível quando a API retornou registros ativos.

# Dados e Banco de Dados

Reutilizar `users.escopoCondominios ('selecionados','todos')`, `users.condominioId`, `userCondominios` e `condominios.statusCadastro`. Não é prevista migração, coluna nova, backfill ou DDL: muda a elegibilidade do papel e o filtro do formulário. Se a inspeção revelar dependência estrutural diferente, comunicar antes de modificar. Não gravar usuários ou concessões reais durante testes; usar mocks/fixtures.

# Permissões

Alcance condominial não substitui permissões de ações. Preservar controles atuais de Cobrador, RBAC de profissionais, administradores e equipe jurídica. Fonte de identidade/role/atividade/escopo/carteira no servidor, guardas por entidade e rejeição de payload incompatível de Síndico. Manter autorização fresca administrativa no cadastro e alterações de escopo. Nenhum grant automático a usuários existentes.

# Integrações e Automações

Nenhuma integração nova, temporizador ou chamada bancária. Testes com credenciais externas desativadas e DATABASE_URL vazio. Não executar produção financeira, emissão, cancelamento, reenvio, baixa ou correção do acordo14.

# Histórico e Auditoria

Manter auditoria transacional existente para criar/editar alcance, com antes/depois de papel, escopo, principal e vínculos, sem credenciais. Não apagar/recriar usuários para ajustar acesso. Não gerar concessão silenciosa a legados. Documentar a aprovação, resultado dos testes, checkpoint e produção separadamente.

# Critérios de Aceite

1. Dado administrador e condomínios ativos/inativos/arquivados retornados pela API, quando abrir cadastro, então a seleção apresenta somente ativos e não fica vazia por campo inexistente.
2. Dado perfil Cobrador, quando escolher Todos e confirmar, então cadastro aceita principal vazio e nenhuma seleção individual, preservando papel Cobrador.
3. Dado Cobrador global salvo, quando surgir novo condomínio ativo, então a carteira passa a incluí-lo; inativos não entram.
4. Dado Cobrador selecionado, quando solicitar condomínio fora da carteira por tela/URL/ID, então acesso negado; ações administrativas continuam negadas no global.
5. Dado Cobrador legado, quando editar apenas nome/senha/status, então escopo/vínculos anteriores permanecem.
6. Dada mudança global→selecionados ou revogação, quando chegar nova requisição, então o servidor aplica a carteira atual sem herdar acesso antigo.
7. Dado Síndico, quando enviar escopo global indevido, então o backend rejeita sem ampliar carteira.
8. Dada falha de cadastro/auditoria, então transação reverte usuário/escopo/vínculos; nenhuma concessão parcial.

# Tarefas Técnicas

Plano proposto, a revisar com esta especificação:

1. Registrar especificação aprovada no projeto e testes RED para filtro real de statusCadastro e elegibilidade de Cobrador.
2. Corrigir helper de formulário/tela/listagem: modos, rótulos, payload, edição legada, confirmação e estados. Não substituir o papel por Colaborador como workaround.
3. Ampliar elegibilidade central em serviço transacional de gestão e tenant-guard; reduzir duplicação com catálogo compartilhado se necessário; preservar admin/Síndico e revogação.
4. Conferir consumidores de Cobrador: seletores, devedores/cobranças/acordos/documentos/relatórios permitidos; ajustar apenas guardas de alcance afetadas, sem ampliar funções.
5. Integrar regressões de cadastro/edição/carteira/rotas, rodar tipos/build/suíte, conferir formulário real com transporte e callbacks fictícios sem mutations reais.
6. Atualizar documentação, salvar checkpoint validado de desenvolvimento. Preparar implantação VPS somente em etapa autorizada posterior.

Arquivos previstos: `client/src/lib/user-form-escopo.ts`, `client/src/pages/admin/UserForm.tsx`, listagem Users se necessário, `server/user-escopo-management.ts`, `server/tenant-guard.ts`, helpers/consumidores estritamente afetados e testes/spec/plano/todo. Sem server/_core ou schema estrutural; comentário de schema pode ser atualizado sem DDL.

Comandos de validação: `pnpm check`; `BTG_SANDBOX_CREDENTIAL_CHECK=false DATABASE_URL='' pnpm exec vitest run --no-file-parallelism`; `pnpm build`; `git diff --check`. Testes focados de user-form-escopo, gestão de usuários, tenant-guard/escopo, consumidores financeiros/documentais e rejeição de Síndico/ações administrativas. Não afrouxar expectativas antigas indiscriminadamente: atualizar somente a regra de Cobrador explicitamente aprovada.

# Riscos e Dependências

Alteração de alcance dá acesso a dados de mais condomínios aos usuários que forem explicitamente configurados. Requer consistência em formulário/servidor/carteira/consumidores; mudar apenas o dropdown não basta. Dados pessoais e financeiros devem manter guardas de ação/contexto e histórico. Reversão de código deve considerar usuários globais cadastrados após a atualização; não apagar a coluna ou converter esses usuários silenciosamente. Preferências e edição de legado exigem testes de transição. Concorrência em mocks não comprova InnoDB real.

# Pendências para Validação

Aprovação da proposta, plano e início no desenvolvimento. Definir alcance apenas para Cobrador adicional; Síndico não foi incluído. A disponibilidade real da API de condomínios na VPS não foi inspecionada em browser/SSH nesta sessão; a falha do filtro foi confirmada pelo código e DTO fictício. Verificar se há outros bloqueios além desse filtro durante a integração. Nenhuma alteração estrutural ou concessão real prevista.

# Próximos Passos

Com aprovação desta proposta/plano, implementar e validar no desenvolvimento. Depois entregar checkpoint e resultado; atualização da VPS permanece separada. Nesta etapa foram realizadas somente leitura e reprodução fictícia, sem modificação de código ou banco.

## Registro de aprovação e execução

Usuário aprovou em28/11/2026 às22:14 (America/Sao_Paulo): “Aprovar proposta e plano; implementar no desenvolvimento”. As expressões aguardando aprovação acima representam a proposta apresentada antes da resposta; a aprovação está concluída e não será pedida novamente. A implementação está autorizada somente no desenvolvimento; VPS, dados reais e concessões reais continuam separados.

Padrão de novos formulários Cobrador: Todos, com ciência obrigatória antes de salvar, como os perfis elegíveis existentes. Edição inicia pelo escopo real persistido; NULL continua legado e jamais vira Todos automaticamente.

Estilo técnico: seguir helpers tipados e guardas existentes, sem substituir todas as regras de Advogado/Colaborador. Exemplo do filtro correto: `const ativos = registros.filter(item => item.statusCadastro === "ativo");`. Sempre testar antes do checkpoint; perguntar antes de DDL/dependência/CI; nunca gravar segredos, remover testes falhos sem corrigir ou conceder acesso real nos testes.

Dependência confirmada durante integração: `server/_core/auth-helper.ts:61` reconhece apenas Advogado/Colaborador no login custom com escopo persistido explícito. É necessário ampliar somente essa condição para Cobrador; sem isso a preferência antiga/ausente do token bloqueia login apesar do novo escopo. Exceção pontual ao limite de arquivos core inicialmente previsto, dentro do objetivo aprovado de operar a carteira. JWT continua identificando o usuário; escopo/role são lidos do banco e autorização permanece nos guards. Não mudar segredos, emissão de tokens ou contratos NULL/Síndico/admin.
