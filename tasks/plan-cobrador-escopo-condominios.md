# Plano — Cobrador com escopo condominial e seletor de ativos

Aprovado em28/11/2026 às22:14 pelo usuário para desenvolvimento. Fonte: docs/specs/SPEC-cobrador-escopo-condominios-2026-11-28.md. Base Git5c6aa8c4, código de aplicação02f25b11. Sem DDL, dados reais, grants automáticos ou deploy.

## Tarefas e checkpoints

- [x] Especificação, plano e início aprovados; registrar no repositório antes do código.
- [x] Frontend RED→GREEN: ampliada elegibilidade de Cobrador, corrigido filtro `statusCadastro`, default Todos somente no novo, edição `NULL` conservada, rótulos/estados/confirmação/payload/badges revisados. Testes de formulário e seletor executados sem requests reais.
- [x] Backend RED→GREEN: Cobrador global/restrito habilitado em serviço/carteira; futuros/inativos/revogação, principal opcional, mudança de papel, `NULL`, visibilidade, rollback/auditoria cobertos. Síndico continua incompatível e admin permanece separado.
- [x] Integração: consumidores financeiros, documentais, identidade e relatórios revisados; Cobrador ganhou somente alcance condominial explícito, sem ações jurídicas/administrativas/BTG adicionais.
- [x] Validação: suíte serial completa com `DATABASE_URL=''` e BTG opt-in desligado: 148 arquivos, 3.668 testes aprovados e 1 teste externo ignorado; `pnpm check`, `pnpm build` e `git diff --check` aprovados.
- [x] Documentação e checkpoint: plano atualizado com resultado, preservação de legado e reversão; checkpoint será salvo antes da entrega. Nenhum dado real, migração ou artefato de produção foi alterado.
- [ ] Implantação e homologação de produção, somente etapa futura autorizada.

Frontend e backend podem avançar em paralelo em arquivos distintos após o registro da especificação. Integração, revisão final, build e checkpoint ficam com o agente principal. Não executar suíte completa simultaneamente em dois processos.

## Reversão e operação

Antes de eventual atualização da VPS, preservar versão/build/backup e verificar estrutura existente; não aplicar migrations gerais. Se houver erro no alcance, impedir novas concessões e revisar com administrador. Reverter código para versão anterior pode impedir login/acesso de Cobradores já salvos como globais: não limpar o escopo nem conceder em lote; revisar individualmente, com auditoria e autorização. Não restaurar banco sobre recebimentos financeiros novos. Usuários antigos ficam com carteira legada até edição explícita confirmada.
