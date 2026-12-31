// Aplica a migração 0115 (regras do acordo) de forma idempotente. Só ADICIONA colunas:
// - acordos.descontoAssembleiaData (timestamp, NULL) e acordos.descontoAssembleiaAtaUrl (text, NULL):
//   desconto sobre o valor original aprovado em assembleia;
// - cobrancas.ajuizada (boolean, padrão 0): etiqueta "Judicial" que acompanha a dívida no acordo.
// Nenhuma linha existente muda de valor, nenhuma coluna existente muda e nada é apagado.
// Lê DATABASE_URL do .env sem exibi-lo.
// Uso: node scripts/aplicar-migracao-0115-regras-acordo.mjs   (no diretório da aplicação)
import fs from "node:fs";
import crypto from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const TAG = "0115_workable_slayback";
const ARQUIVO = `drizzle/${TAG}.sql`;
// tabela.coluna → tipo esperado (information_schema.COLUMN_TYPE), anulável, padrão.
const COLUNAS = {
  "acordos.descontoAssembleiaData": { tipos: ["timestamp"], nula: true },
  "acordos.descontoAssembleiaAtaUrl": { tipos: ["text"], nula: true },
  "cobrancas.ajuizada": { tipos: ["tinyint(1)", "tinyint"], nula: false, padrao: "0" },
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
      "SELECT table_name AS tb, column_name AS c, column_type AS t, is_nullable AS n, column_default AS d FROM information_schema.columns WHERE table_schema=? AND table_name IN ('acordos','cobrancas')",
      [banco]
    );
    return new Map(rows.map((r) => [`${r.tb ?? r.TABLE_NAME}.${r.c ?? r.COLUMN_NAME}`,
      { tipo: String(r.t ?? r.COLUMN_TYPE).toLowerCase(), nula: String(r.n ?? r.IS_NULLABLE) === "YES", padrao: r.d ?? r.COLUMN_DEFAULT }]));
  };
  const conferir = (atual, nome) => {
    const col = atual.get(nome);
    const esp = COLUNAS[nome];
    const padraoOk = esp.padrao === undefined || String(col?.padrao).replace(/'/g, "") === esp.padrao;
    if (!col || !esp.tipos.includes(col.tipo) || col.nula !== esp.nula || !padraoOk)
      throw new Error(`Coluna ${nome} já existe com estrutura diferente (${col?.tipo ?? "?"}). Nada foi alterado.`);
  };

  let atual = await colunasAtuais();
  if (![...atual.keys()].some((k) => k.startsWith("acordos.")) || ![...atual.keys()].some((k) => k.startsWith("cobrancas.")))
    throw new Error("Tabelas acordos/cobrancas não encontradas. Nada foi alterado.");
  for (const nome of Object.keys(COLUNAS)) if (atual.has(nome)) conferir(atual, nome);

  for (const cmd of comandos) {
    const m = cmd.match(/^ALTER TABLE `([^`]+)` ADD `([^`]+)` [a-z0-9() ]+;?$/i);
    const nome = m ? `${m[1]}.${m[2]}` : "";
    if (!m || !(nome in COLUNAS)) throw new Error(`Comando inesperado no arquivo de migração: ${cmd.slice(0, 80)}`);
    if (atual.has(nome)) { console.log(`coluna ${nome}: já existe`); continue; }
    await c.query(cmd.replace(/;\s*$/, ""));
    console.log(`coluna ${nome}: criada`);
  }

  atual = await colunasAtuais();
  for (const nome of Object.keys(COLUNAS)) {
    if (!atual.has(nome)) throw new Error(`Coluna ${nome} não foi criada.`);
    conferir(atual, nome);
  }

  const [ctrl] = await c.query("SELECT 1 FROM information_schema.tables WHERE table_schema=? AND table_name='__drizzle_migrations'", [banco]);
  if (ctrl.length) {
    const journal = JSON.parse(fs.readFileSync("drizzle/meta/_journal.json", "utf8"));
    const entrada = journal.entries.find((e) => e.tag === TAG);
    const hash = crypto.createHash("sha256").update(sql).digest("hex");
    const [ja] = await c.query("SELECT 1 FROM `__drizzle_migrations` WHERE hash=? OR created_at=?", [hash, entrada.when]);
    if (ja.length) console.log("controle drizzle: 0115 já registrada");
    else {
      await c.query("INSERT INTO `__drizzle_migrations` (hash, created_at) VALUES (?, ?)", [hash, entrada.when]);
      console.log("controle drizzle: 0115 registrada");
    }
  } else {
    console.log("controle drizzle: tabela __drizzle_migrations ausente (nada registrado)");
  }
  console.log("MIGRACAO_0115_OK");
} finally {
  await c.end();
}
