// Aplica a migração 0113 (composição do acordo: desconto e acréscimos) de forma idempotente:
// só ADICIONA colunas novas e opcionais (NULL) na tabela acordos. Nenhuma linha é alterada,
// nenhuma coluna existente muda e nada é apagado. Acordos antigos ficam com NULL ("não registrado").
// Lê DATABASE_URL do .env sem exibi-lo.
// Uso: node scripts/aplicar-migracao-0113-composicao-acordo.mjs   (no diretório da aplicação)
import fs from "node:fs";
import crypto from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const TAG = "0113_abnormal_starjammers";
const ARQUIVO = `drizzle/${TAG}.sql`;
const TABELA = "acordos";
// Coluna → tipo esperado (information_schema.COLUMN_TYPE) e anulável.
const COLUNAS = {
  descontoValor: "int",
  descontoPercentual: "decimal(7,4)",
  custasAvulsasValor: "int",
  outrasDespesasValor: "int",
  taxaCobrancaValor: "int",
};

const env = fs.existsSync(".env") ? dotenv.parse(fs.readFileSync(".env", "utf8")) : {};
const url = process.env.DATABASE_URL || env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL ausente."); process.exit(1); }
const sql = fs.readFileSync(ARQUIVO, "utf8");
const comandos = sql.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);
const c = await mysql.createConnection(url);
try {
  const [[{ banco }]] = await c.query("SELECT DATABASE() AS banco");
  const colunasAtuais = async () => {
    const [rows] = await c.query(
      "SELECT column_name AS c, column_type AS t, is_nullable AS n FROM information_schema.columns WHERE table_schema=? AND table_name=?",
      [banco, TABELA]
    );
    return new Map(rows.map((r) => [String(r.c ?? r.COLUMN_NAME), { tipo: String(r.t ?? r.COLUMN_TYPE).toLowerCase(), nula: String(r.n ?? r.IS_NULLABLE) === "YES" }]));
  };
  const conferir = (atual, nome) => {
    const col = atual.get(nome);
    // MariaDB/MySQL antigos exibem int(11); ambos são aceitos.
    const tipoOk = col && (col.tipo === COLUNAS[nome] || (COLUNAS[nome] === "int" && /^int\(\d+\)$/.test(col.tipo)));
    if (!tipoOk || !col.nula) throw new Error(`Coluna ${TABELA}.${nome} já existe com estrutura diferente (${col?.tipo ?? "?"}). Nada foi alterado.`);
  };

  let atual = await colunasAtuais();
  if (!atual.size) throw new Error(`Tabela ${TABELA} não encontrada. Nada foi alterado.`);
  // Antes de alterar qualquer coisa: coluna já existente precisa ter a estrutura esperada.
  for (const nome of Object.keys(COLUNAS)) if (atual.has(nome)) conferir(atual, nome);

  for (const cmd of comandos) {
    const m = cmd.match(/^ALTER TABLE `([^`]+)` ADD `([^`]+)` ([a-z0-9(),]+);?$/i);
    if (!m || m[1] !== TABELA || !(m[2] in COLUNAS)) throw new Error(`Comando inesperado no arquivo de migração: ${cmd.slice(0, 80)}`);
    const nome = m[2];
    if (atual.has(nome)) { console.log(`coluna ${TABELA}.${nome}: já existe`); continue; }
    await c.query(cmd.replace(/;\s*$/, ""));
    console.log(`coluna ${TABELA}.${nome}: criada (NULL nos acordos existentes)`);
  }

  atual = await colunasAtuais();
  for (const nome of Object.keys(COLUNAS)) {
    if (!atual.has(nome)) throw new Error(`Coluna ${TABELA}.${nome} não foi criada.`);
    conferir(atual, nome);
  }

  // Mantém o controle do drizzle coerente, se a tabela de controle existir.
  const [ctrl] = await c.query("SELECT 1 FROM information_schema.tables WHERE table_schema=? AND table_name='__drizzle_migrations'", [banco]);
  if (ctrl.length) {
    const journal = JSON.parse(fs.readFileSync("drizzle/meta/_journal.json", "utf8"));
    const entrada = journal.entries.find((e) => e.tag === TAG);
    const hash = crypto.createHash("sha256").update(sql).digest("hex");
    const [ja] = await c.query("SELECT 1 FROM `__drizzle_migrations` WHERE hash=? OR created_at=?", [hash, entrada.when]);
    if (ja.length) console.log("controle drizzle: 0113 já registrada");
    else {
      await c.query("INSERT INTO `__drizzle_migrations` (hash, created_at) VALUES (?, ?)", [hash, entrada.when]);
      console.log("controle drizzle: 0113 registrada");
    }
  } else {
    console.log("controle drizzle: tabela __drizzle_migrations ausente (nada registrado)");
  }
  console.log("MIGRACAO_0113_OK");
} finally {
  await c.end();
}
