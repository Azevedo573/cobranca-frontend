// Cria as réguas padrão ligadas ao boleto (lembrete de vencimento e boleto em atraso), se ainda não existirem.
// Idempotente. As réguas nascem DESATIVADAS: nada é enviado até alguém ativar na tela Régua de Cobrança.
// Uso (na pasta da aplicação): pnpm exec tsx scripts/criar-reguas-padrao.mjs
import "dotenv/config";
import { criarReguasPadrao } from "../server/db-reguas.ts";

try {
  const r = await criarReguasPadrao();
  for (const x of r.criadas) console.log(`Criada (desativada): #${x.id} ${x.nome}`);
  for (const x of r.existentes) console.log(`Já existia: #${x.id} ${x.nome}`);
  console.log(`REGUAS_PADRAO_OK criadas=${r.criadas.length} existentes=${r.existentes.length}`);
  process.exit(0);
} catch (e) {
  console.error(`Falha ao criar as réguas padrão: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
