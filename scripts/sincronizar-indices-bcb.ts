/**
 * Sincroniza a tabela indicesBCB (IPCA, IGP-M, INPC, IGP-DI) com o Banco Central.
 * Idempotente: só insere meses ausentes e atualiza revisões; nunca apaga.
 *
 * Uso na VPS (a partir de /var/www/cobranca):
 *   sudo -u cobranca pnpm exec tsx scripts/sincronizar-indices-bcb.ts
 *   sudo -u cobranca pnpm exec tsx scripts/sincronizar-indices-bcb.ts --desde 2005   # recarrega histórico
 */
import "dotenv/config";
import { sincronizarIndicesBCB, statusIndices } from "../server/indices-bcb";

async function main() {
  const i = process.argv.indexOf("--desde");
  const anoInicial = i > 0 ? Number(process.argv[i + 1]) : undefined;
  if (anoInicial !== undefined && !(anoInicial >= 1995 && anoInicial <= new Date().getFullYear())) {
    throw new Error("Ano inválido em --desde");
  }
  const resultados = await sincronizarIndicesBCB({ anoInicial });
  console.table(resultados);
  console.table(await statusIndices());
  process.exitCode = resultados.some((r) => r.erro) ? 1 : 0;
}

main()
  .catch((erro) => {
    console.error("[IndicesBCB] Falha:", erro);
    process.exitCode = 1;
  })
  .finally(() => setTimeout(() => process.exit(), 100));
