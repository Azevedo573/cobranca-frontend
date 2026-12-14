# WhatsApp pela Evolution API (no lugar da Z-API)

O WhatsApp do Luminus passa a usar a **Evolution API**, instalada na própria VPS
em Docker. A Z-API deixa de ser usada (e pode ser cancelada depois da migração).

## Como fica na VPS

| Peça | Onde | Observação |
|---|---|---|
| Evolution API v2.3.8 | Docker, `/opt/evolution` | só escuta em `127.0.0.1:8080` |
| Postgres e Redis da Evolution | Docker, rede interna | sem acesso de fora |
| Chave da API e senha do Postgres | `/opt/evolution/.env` (600, root) | geradas na instalação, nunca exibidas |
| Chave no sistema | `.env` do Luminus: `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_WEBHOOK_BASE_URL` | gravadas pelo instalador |
| Mídias recebidas | `/var/lib/luminus/whatsapp-midia` | só abrem com login no sistema |

Cada número cadastrado em **Configurar Instâncias** vira uma instância
`luminus-<id>` na Evolution. O sistema cria a instância e configura o webhook
sozinho quando alguém clica em **Conectar**.

O webhook usa um segredo próprio de cada instância (na URL e no cabeçalho
`x-luminus-webhook`). A rota antiga da Z-API (`/api/webhook/whatsapp/<id>`)
responde 410 e não grava nada.

As mídias não vêm dentro do webhook: o sistema baixa cada arquivo direto da
Evolution local. Arquivos acima de 40 MB ficam só com um aviso na conversa.

## Migração (uma vez)

Faça fora do horário de atendimento: entre o deploy e a leitura do QR Code,
mensagens recebidas não entram no sistema (continuam no celular).

1. **Instalar a Evolution** (o código antigo continua no ar):
   `instalar-evolution-vps.sh`. Ele instala o Docker se faltar (Ubuntu/Debian ou
   AlmaLinux/Rocky, pelo repositório oficial da Docker), sobe a Evolution,
   testa se ela alcança o site (para o webhook) e grava as chaves no `.env`.
   Pode ser repetido sem duplicar nada.
2. **Deploy desta versão**: `deploy-evolution-bot-vps.sh <commit>`. Ele confere se a
   Evolution está no ar antes de trocar o build.
3. **Conectar os números**: tela **Configurar Instâncias**, botão **Conectar** em
   cada número, ler o QR Code no celular (WhatsApp → Aparelhos conectados →
   Conectar aparelho). O histórico de conversas do sistema é mantido.
4. **No celular**: em Aparelhos conectados, remover o aparelho antigo da Z-API.
5. **Cancelar a Z-API** quando tudo estiver funcionando.

## Bot de atendimento

- Tela **Fluxos de Atendimento**: editor com caixas e setas e botão **Testar**
  (simulador de conversa, nada é enviado).
- Modelo pronto **Boleto com CPF** (recomendado), todo em botões: pede o CPF
  (não confia só no telefone) e já mostra todas as unidades do titular, menu "2ª via do boleto / Ver meus débitos /
  Mais opções", boleto com botões **Abrir boleto · Copiar código · Copiar Pix**,
  "Já paguei" (cliente manda o comprovante e vai para a equipe), negociação e
  atendente. Se não achar o cadastro: tentar de novo, atendente ou encerrar.
- **Botões**: menus com até 3 opções de até 20 letras vão como botões de toque;
  maiores vão numerados (o editor avisa). O cliente pode tocar ou digitar o
  número. Se o envio com botões falhar, a mesma mensagem vai em texto. No passo
  Início dá para trocar para "lista numerada" se algum aparelho não mostrar os
  botões — teste no seu celular antes de ligar o fluxo.
- Modelo pronto **Autoatendimento de cobrança**: identifica o devedor pelo
  telefone (ou pelo CPF), mostra os débitos, envia a 2ª via do boleto e
  registra pedido de acordo como tarefa de cobrança.
- No passo **Identificar devedor** dá para ligar "Pedir também a unidade":
  depois do CPF o bot pede apartamento/bloco para confirmar. Desligado (padrão),
  basta o CPF.
- Fluxo novo começa **desligado**: teste e ligue quando estiver bom.
- O bot responde 24 h. Quando a conversa vai para um atendente fora do horário
  da instância, o cliente recebe a mensagem de fora do horário (no máximo uma
  vez a cada 8 h).
- O bot não responde em grupos nem em conversas que já estão com atendente ou
  na fila. "atendente" a qualquer momento transfere; "menu" volta ao início.

## Painel do atendente

Na Central de Atendimento, a aba **Cobrança** mostra o devedor da conversa
(ou permite procurar e vincular), os débitos em aberto, e tem botões para
enviar a 2ª via, enviar a lista de débitos e criar tarefa de cobrança.
Digitar `/` no campo de mensagem mostra as mensagens rápidas.

## Acesso

As telas e rotas de WhatsApp e atendimento são do escritório: o perfil
síndico não acessa. Editar fluxos do bot e configurar instâncias é só para
administradores.

## Comandos úteis (root, na VPS)

```bash
cd /opt/evolution && docker compose ps
```

```bash
cd /opt/evolution && docker compose logs --tail 50 evolution-api
```

```bash
cd /opt/evolution && docker compose restart evolution-api
```

Não cole o conteúdo de `/opt/evolution/.env` nem do `.env` do sistema em
chats ou documentos.
