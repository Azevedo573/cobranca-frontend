// Aplica a migração 0110 (comprovante de e-mails) de forma idempotente: só colunas/índices que faltam.
// Somente acréscimos em emailsEnviados; nada é apagado ou alterado. Lê DATABASE_URL do .env sem exibi-lo.
// Uso: node scripts/aplicar-migracao-0110-emails.mjs   (no diretório da aplicação)
import fs from "node:fs";
import crypto from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const ARQUIVO = "drizzle/0110_flowery_morph.sql";
const COLUNAS = [
  ["remetente", "varchar(255)"], ["destinatariosExtras", "text"], ["origem", "varchar(20)"], ["reguaId", "int"], ["posicaoId", "int"],
  ["envioId", "varchar(64)"], ["graphMessageId", "varchar(255)"], ["internetMessageId", "varchar(512)"], ["conteudoHash", "varchar(64)"],
];
const INDICES = [["emailsEnviados_createdAt_idx", "createdAt"], ["emailsEnviados_devedor_idx", "devedorId"]];

const env = fs.existsSync(".env") ? dotenv.parse(fs.readFileSync(".env", "utf8")) : {};
const url = process.env.DATABASE_URL || env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL ausente."); process.exit(1); }
const c = await mysql.createConnection(url);
try {
  const [[{ banco }]] = await c.query("SELECT DATABASE() AS banco");
  const [tab] = await c.query("SELECT 1 FROM information_schema.tables WHERE table_schema=? AND table_name='emailsEnviados'", [banco]);
  if (!tab.length) throw new Error("Tabela emailsEnviados não encontrada.");
  const [cols] = await c.query("SELECT column_name AS c FROM information_schema.columns WHERE table_schema=? AND table_name='emailsEnviados'", [banco]);
  const existentes = new Set(cols.map(r => String(r.c ?? r.COLUMN_NAME).toLowerCase()));
  for (const [nome, tipo] of COLUNAS) {
    if (existentes.has(nome.toLowerCase())) { console.log(`coluna ${nome}: já existe`); continue; }
    await c.query(`ALTER TABLE \`emailsEnviados\` ADD \`${nome}\` ${tipo}`);
    console.log(`coluna ${nome}: criada`);
  }
  const [idx] = await c.query("SELECT DISTINCT index_name AS i FROM information_schema.statistics WHERE table_schema=? AND table_name='emailsEnviados'", [banco]);
  const indices = new Set(idx.map(r => String(r.i ?? r.INDEX_NAME)));
  for (const [nome, coluna] of INDICES) {
    if (indices.has(nome)) { console.log(`índice ${nome}: já existe`); continue; }
    await c.query(`CREATE INDEX \`${nome}\` ON \`emailsEnviados\` (\`${coluna}\`)`);
    console.log(`índice ${nome}: criado`);
  }
  // Mantém o controle do drizzle coerente, se a tabela de controle existir e estiver em dia.
  const [ctrl] = await c.query("SELECT 1 FROM information_schema.tables WHERE table_schema=? AND table_name='__drizzle_migrations'", [banco]);
  if (ctrl.length) {
    const journal = JSON.parse(fs.readFileSync("drizzle/meta/_journal.json", "utf8"));
    const entrada = journal.entries.find(e => e.tag === "0110_flowery_morph");
    const hash = crypto.createHash("sha256").update(fs.readFileSync(ARQUIVO, "utf8")).digest("hex");
    const [ja] = await c.query("SELECT 1 FROM `__drizzle_migrations` WHERE hash=? OR created_at=?", [hash, entrada.when]);
    if (ja.length) console.log("controle drizzle: 0110 já registrada");
    else {
      await c.query("INSERT INTO `__drizzle_migrations` (hash, created_at) VALUES (?, ?)", [hash, entrada.when]);
      console.log("controle drizzle: 0110 registrada");
    }
  } else {
    console.log("controle drizzle: tabela __drizzle_migrations ausente (nada registrado)");
  }
  console.log("MIGRACAO_0110_OK");
} finally {
  await c.end();
}
