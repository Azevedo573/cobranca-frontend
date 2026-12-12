# Réguas de cobrança ligadas ao boleto

## Réguas padrão
Criadas pelo botão **Criar réguas padrão** (tela Régua de Cobrança) ou pelo deploy
(`pnpm exec tsx scripts/criar-reguas-padrao.mjs`, idempotente). Nascem **desativadas**.

| Régua | Etapas (e-mail) | Faixa de dias |
|---|---|---|
| Lembrete de vencimento do boleto | 10, 5 e 3 dias antes; no dia do vencimento | até o dia 0 |
| Boleto em atraso | 1, 5, 15 e 30 dias depois do vencimento | de 1 a 60 dias |

Como a faixa da régua de atraso vai só até 60 dias, débitos antigos não recebem e-mail ao ativar a régua.
Uma cobrança que já passou de várias etapas recebe só a mais avançada; as anteriores ficam como superadas.

## Ligação com o status do boleto (`server/regua-boletos.ts`)
A situação do boleto vem de: emissão BTG v2 (`btgCobrancasEmitidas`), campos BTG legados
(`cobrancas.btg*`), remessa CNAB (`statusRemessa` enviado/retorno + nosso número) e PDF anexado (`boletosUpload`).

- **pago** (cobrança paga, emissão paga ou BTG legado PAID) → a régua nunca envia.
- **cancelado** (cobrança cancelada ou boleto baixado sem outro válido) → a régua nunca envia.
- **emitido** → envia; o e-mail leva link do boleto, linha digitável e Pix quando existem.
- **expirado** → a régua de atraso continua cobrando, sem link (orienta pedir a 2ª via).
- **sem boleto** → com o critério "Exige boleto emitido" (ligado nas réguas padrão), não envia e não grava nada:
  quando o boleto for emitido, a etapa ainda sai.

O boleto é conferido de novo **imediatamente antes de cada envio**: um pagamento confirmado pelo banco
durante a execução tira a cobrança do envio.

## Execução automática
O timer `luminus-regua.timer` roda de hora em hora, mas só envia das **8h às 20h (Brasília)**
(`REGUA_HORA_INICIO` / `REGUA_HORA_FIM` no `.env`). A prévia (▶) funciona também com a régua desativada.
Variáveis novas nos modelos: `{{dias_para_vencer}}`, `{{link_boleto}}`, `{{linha_digitavel}}`, `{{pix_copia_cola}}`.
