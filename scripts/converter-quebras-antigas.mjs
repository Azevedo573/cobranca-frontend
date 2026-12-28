// Converte quebras de acordo feitas pela regra antiga para a regra atual.
//
// Regra antiga: ao quebrar acordo com pagamento parcial, o valor pago era abatido do
// principal das dívidas e a descrição recebia "[Acordo #N quebrado — abatimento R$ X]".
// Regra atual: a dívida volta com o valor original e o valor pago vira crédito no
// próximo acordo (calculado a partir do acordo quebrado). Sem converter, essas
// dívidas teriam o desconto duas vezes (abatimento + crédito).
//
// Uso (no diretório da aplicação):
//   node scripts/converter-quebras-antigas.mjs                  só lista (não altera nada)
//   node scripts/converter-quebras-antigas.mjs --aplicar        backup + conversão
//   node scripts/converter-quebras-antigas.mjs --restaurar ARQ  desfaz a partir do backup
// Opcional: --backup-dir DIR (padrão /var/backups/cobranca). Lê DATABASE_URL do .env sem exibi-lo.
// Mostra só números de acordo/dívida e valores; nenhum nome.
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const args = process.argv.slice(2);
const aplicar = args.includes("--aplicar");
const iRest = args.indexOf("--restaurar");
const restaurar = iRest >= 0 ? args[iRest + 1] : null;
const iDir = args.indexOf("--backup-dir");
const backupDir = iDir >= 0 ? args[iDir + 1] : "/var/backups/cobranca";

const env = fs.existsSync(".env") ? dotenv.parse(fs.readFileSync(".env", "utf8")) : {};
const url = process.env.DATABASE_URL || env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL ausente."); process.exit(1); }

const MARCA = /\s*\[Acordo #(\d+) quebrado\s*\S{1,3}\s*abatimento R\$ (\d+(?:\.\d{1,2})?)\]/g;
const reais = (c) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;
const limparDescricao = (d) => {
  const limpa = (d ?? "").replace(MARCA, "").trim();
  return limpa === "" ? null : limpa;
};

const c = await mysql.createConnection(url);
try {
  if (restaurar) {
    const backup = JSON.parse(fs.readFileSync(restaurar, "utf8"));
    await c.beginTransaction();
    let n = 0;
    for (const b of backup.cobrancas) {
      const [[atual]] = await c.query("SELECT amount, description FROM cobrancas WHERE id=? FOR UPDATE", [b.id]);
      if (!atual || atual.amount !== b.convertido.amount || (atual.description ?? null) !== b.convertido.description) {
        throw new Error(`Dívida #${b.id} mudou depois da conversão; nada foi restaurado.`);
      }
      await c.query("UPDATE cobrancas SET amount=?, description=? WHERE id=?", [b.antes.amount, b.antes.description, b.id]);
      n++;
    }
    await c.commit();
    console.log(`Restauradas ${n} dívida(s) a partir de ${restaurar}.`);
    console.log("RESTAURACAO_OK");
    process.exit(0);
  }

  const [quebrados] = await c.query(
    "SELECT id, status, valorPagoAcordo FROM acordos WHERE dataQuebra IS NOT NULL ORDER BY id");
  const idsQuebrados = new Set(quebrados.map((a) => a.id));
  const [candidatas] = await c.query(
    "SELECT id, amount, status, description FROM cobrancas WHERE description LIKE '%quebrado%abatimento R$%' ORDER BY id");
  const [vinculos] = await c.query("SELECT acordoId, cobrancaId, valorOriginal FROM acordoCobrancas");
  const [vivos] = await c.query(
    "SELECT ac.cobrancaId, a.id FROM acordoCobrancas ac JOIN acordos a ON a.id = ac.acordoId WHERE a.status = 'ativo' OR (a.status = 'inadimplente' AND a.dataQuebra IS NULL)");

  const plano = [];
  const revisar = [];
  for (const cob of candidatas) {
    const marcas = [...(cob.description ?? "").matchAll(MARCA)].map((m) => ({ acordoId: Number(m[1]), abatimento: Math.round(Number(m[2]) * 100) }));
    if (!marcas.length) continue;
    const soma = marcas.reduce((s, m) => s + m.abatimento, 0);
    const restaurado = cob.amount + soma;
    const primeiro = Math.min(...marcas.map((m) => m.acordoId));
    const vinculoOriginal = vinculos.find((v) => v.acordoId === primeiro && v.cobrancaId === cob.id);
    const motivo =
      marcas.some((m) => !idsQuebrados.has(m.acordoId)) ? "acordo da marcação não está registrado como quebrado"
      : !vinculoOriginal ? "dívida não está vinculada ao acordo da marcação"
      : vinculoOriginal.valorOriginal !== restaurado ? `valor + abatimentos (${reais(restaurado)}) difere do original no acordo #${primeiro} (${reais(vinculoOriginal.valorOriginal)})`
      : cob.status === "pago" || cob.status === "cancelado" ? `dívida está ${cob.status}`
      : null;
    const emAcordo = vivos.filter((v) => v.cobrancaId === cob.id).map((v) => v.id);
    const item = { id: cob.id, status: cob.status, atual: cob.amount, restaurado, marcas, emAcordo, antes: { amount: cob.amount, description: cob.description ?? null } };
    (motivo ? revisar : plano).push(motivo ? { ...item, motivo } : item);
  }

  console.log(`Acordos quebrados: ${quebrados.length} (com pagamento: ${quebrados.filter((a) => (a.valorPagoAcordo ?? 0) > 0).length})`);
  console.log(`\n== Dívidas a converter (voltam ao valor original; o pago vira crédito no próximo acordo): ${plano.length} ==`);
  for (const p of plano) {
    console.log(`  dívida #${p.id} (${p.status}): ${reais(p.atual)} -> ${reais(p.restaurado)} · abatimentos ${p.marcas.map((m) => `#${m.acordoId} ${reais(m.abatimento)}`).join(", ")}` +
      (p.emAcordo.length ? ` · está no acordo ativo #${p.emAcordo.join(", #")} (criado com o valor abatido; só a base da dívida muda)` : ""));
  }
  console.log(`\n== Dívidas que NÃO serão alteradas (revisar manualmente): ${revisar.length} ==`);
  for (const r of revisar) console.log(`  dívida #${r.id}: ${r.motivo}`);

  if (!aplicar) {
    console.log("\nNada foi alterado. Para converter: node scripts/converter-quebras-antigas.mjs --aplicar");
    process.exit(0);
  }
  if (!plano.length) { console.log("\nNada a converter."); console.log("CONVERSAO_OK"); process.exit(0); }

  fs.mkdirSync(backupDir, { recursive: true });
  const arquivo = path.join(backupDir, `conversao-quebras-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  const backup = { geradoEm: new Date().toISOString(), cobrancas: plano.map((p) => ({ id: p.id, antes: p.antes, convertido: { amount: p.restaurado, description: limparDescricao(p.antes.description) } })) };
  fs.writeFileSync(arquivo, JSON.stringify(backup, null, 2), { mode: 0o600 });
  console.log(`\nBackup: ${arquivo}`);

  await c.beginTransaction();
  try {
    for (const b of backup.cobrancas) {
      const [[atual]] = await c.query("SELECT amount, description FROM cobrancas WHERE id=? FOR UPDATE", [b.id]);
      if (!atual || atual.amount !== b.antes.amount || (atual.description ?? null) !== b.antes.description) {
        throw new Error(`Dívida #${b.id} mudou durante a conversão; nada foi alterado.`);
      }
      await c.query("UPDATE cobrancas SET amount=?, description=? WHERE id=?", [b.convertido.amount, b.convertido.description, b.id]);
    }
    await c.commit();
  } catch (e) {
    await c.rollback();
    throw e;
  }
  console.log(`Convertidas ${backup.cobrancas.length} dívida(s). Para desfazer: node scripts/converter-quebras-antigas.mjs --restaurar ${arquivo}`);
  console.log("CONVERSAO_OK");
} finally {
  await c.end();
}
