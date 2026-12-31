// Padroniza o "Valor original" (acordos.totalAmount) dos acordos já gravados:
// passa a ser o total atualizado dos títulos na formalização, SEM desconto — o mesmo
// valor guardado em parcelasAcordo.snapshotValorAtualizado. Antes, a tela de acordo
// gravava o total já com desconto.
//
// Uso (no diretório da aplicação):
//   node scripts/corrigir-valor-original-acordos.mjs                  só lista (não altera nada)
//   node scripts/corrigir-valor-original-acordos.mjs --aplicar        backup + correção
//   node scripts/corrigir-valor-original-acordos.mjs --restaurar ARQ  desfaz a partir do backup
// Opcional: --backup-dir DIR (padrão /var/backups/cobranca). Lê DATABASE_URL do .env sem exibi-lo.
// Só altera acordos.totalAmount. Mostra só números de acordo e valores; nenhum nome.
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const args = process.argv.slice(2);
const val = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const aplicar = args.includes("--aplicar");
const restaurar = val("--restaurar");
const backupDir = val("--backup-dir") || "/var/backups/cobranca";
const env = fs.existsSync(".env") ? dotenv.parse(fs.readFileSync(".env", "utf8")) : {};
const url = process.env.DATABASE_URL || env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL ausente."); process.exit(1); }
const reais = (c) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;

const c = await mysql.createConnection(url);
try {
  if (restaurar) {
    const b = JSON.parse(fs.readFileSync(restaurar, "utf8"));
    await c.beginTransaction();
    for (const r of b.acordos) {
      const [[atual]] = await c.query("SELECT totalAmount FROM acordos WHERE id=? FOR UPDATE", [r.id]);
      if (!atual || atual.totalAmount !== r.depois) throw new Error(`Acordo #${r.id} mudou depois da correção; nada foi restaurado.`);
      await c.query("UPDATE acordos SET totalAmount=? WHERE id=?", [r.antes, r.id]);
    }
    await c.commit();
    console.log(`Restaurados ${b.acordos.length} acordo(s).`);
    console.log("RESTAURACAO_OK");
    process.exit(0);
  }

  const [linhas] = await c.query(`SELECT a.id, a.status, a.totalAmount, a.agreedAmount, a.descontoValor,
      MIN(p.snapshotValorAtualizado) snapMin, MAX(p.snapshotValorAtualizado) snapMax, COUNT(p.id) parcelas
    FROM acordos a LEFT JOIN parcelasAcordo p ON p.acordoId = a.id
    GROUP BY a.id, a.status, a.totalAmount, a.agreedAmount, a.descontoValor ORDER BY a.id`);
  const corrigir = [];
  const semBase = [];
  const divergentes = [];
  for (const l of linhas) {
    if (l.snapMin == null) { semBase.push(l); continue; }
    if (l.snapMin !== l.snapMax) { divergentes.push(l); continue; }
    if (l.totalAmount !== l.snapMin) corrigir.push({ id: l.id, status: l.status, antes: l.totalAmount, depois: l.snapMin, acordado: l.agreedAmount });
  }

  console.log(`Acordos: ${linhas.length} · já corretos: ${linhas.length - corrigir.length - semBase.length - divergentes.length}`);
  console.log(`\n== Valor original a corrigir (passa a ser o total sem desconto): ${corrigir.length} ==`);
  for (const r of corrigir) console.log(`  acordo #${r.id} (${r.status}): ${reais(r.antes)} -> ${reais(r.depois)} · total acordado ${reais(r.acordado)} (não muda)`);
  console.log(`\n== Sem total registrado nas parcelas (não serão alterados): ${semBase.length} ==`);
  if (semBase.length) console.log(`  acordos #${semBase.map((l) => l.id).join(", #")}`);
  console.log(`\n== Parcelas com totais diferentes entre si (revisar manualmente): ${divergentes.length} ==`);
  for (const l of divergentes) console.log(`  acordo #${l.id}: ${reais(l.snapMin)} a ${reais(l.snapMax)}`);

  if (!aplicar) {
    console.log("\nNada foi alterado. Para corrigir: node scripts/corrigir-valor-original-acordos.mjs --aplicar");
    process.exit(0);
  }
  if (!corrigir.length) { console.log("\nNada a corrigir."); console.log("CORRECAO_OK"); process.exit(0); }

  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  const arquivo = path.join(backupDir, `valor-original-acordos-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(arquivo, JSON.stringify({ geradoEm: new Date().toISOString(), acordos: corrigir.map(({ id, antes, depois }) => ({ id, antes, depois })) }, null, 2), { mode: 0o600 });
  console.log(`\nBackup: ${arquivo}`);
  await c.beginTransaction();
  try {
    for (const r of corrigir) {
      const [res] = await c.query("UPDATE acordos SET totalAmount=? WHERE id=? AND totalAmount=?", [r.depois, r.id, r.antes]);
      if (res.affectedRows !== 1) throw new Error(`Acordo #${r.id} mudou durante a correção; nada foi alterado.`);
    }
    await c.commit();
  } catch (e) { await c.rollback(); throw e; }
  console.log(`Corrigidos ${corrigir.length} acordo(s). Para desfazer: node scripts/corrigir-valor-original-acordos.mjs --restaurar ${arquivo}`);
  console.log("CORRECAO_OK");
} finally {
  await c.end();
}
