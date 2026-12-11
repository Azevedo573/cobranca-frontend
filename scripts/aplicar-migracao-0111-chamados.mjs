// Aplica a migração 0111 (Central de Chamados) de forma idempotente: só cria as tabelas e índices que faltam.
// Somente tabelas novas (chamados, chamadoMensagens, chamadoAnexos); nada existente é alterado ou apagado.
// Lê DATABASE_URL do .env sem exibi-lo.
// Uso: node scripts/aplicar-migracao-0111-chamados.mjs   (no diretório da aplicação)
import fs from "node:fs";
import crypto from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const TAG = "0111_silent_pandemic";
const ARQUIVO = `drizzle/${TAG}.sql`;
const TABELAS = ["chamados", "chamadoMensagens", "chamadoAnexos"];
// Colunas que o sistema usa; se uma tabela já existir sem elas, o roteiro para (não altera nada).
const COLUNAS_ESPERADAS = {
  chamados: ["id", "protocolo", "condominioId", "area", "assunto", "titulo", "descricao", "unidade", "prioridade", "status", "canal",
    "responsavelId", "abertoPorId", "prazoResposta", "primeiraRespostaEm", "ultimaInteracaoEm", "ultimaInteracaoLado", "resolvidoEm",
    "encerradoPorId", "createdAt", "updatedAt"],
  chamadoMensagens: ["id", "chamadoId", "autorId", "lado", "interna", "conteudo", "createdAt"],
  chamadoAnexos: ["id", "chamadoId", "mensagemId", "nome", "mimeType", "tamanho", "sha256", "conteudoBase64", "interno", "enviadoPorId", "createdAt"],
};

const env = fs.existsSync(".env") ? dotenv.parse(fs.readFileSync(".env", "utf8")) : {};
const url = process.env.DATABASE_URL || env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL ausente."); process.exit(1); }
const sql = fs.readFileSync(ARQUIVO, "utf8");
const comandos = sql.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);
const c = await mysql.createConnection(url);
try {
  const [[{ banco }]] = await c.query("SELECT DATABASE() AS banco");
  const tabelasExistentes = async () => {
    const [rows] = await c.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema=?", [banco]);
    return new Set(rows.map((r) => String(r.t ?? r.TABLE_NAME)));
  };
  const indicesDe = async (tabela) => {
    const [rows] = await c.query("SELECT DISTINCT index_name AS i FROM information_schema.statistics WHERE table_schema=? AND table_name=?", [banco, tabela]);
    return new Set(rows.map((r) => String(r.i ?? r.INDEX_NAME)));
  };

  const conferirColunas = async (tabela) => {
    const [cols] = await c.query("SELECT column_name AS c FROM information_schema.columns WHERE table_schema=? AND table_name=?", [banco, tabela]);
    const nomes = new Set(cols.map((r) => String(r.c ?? r.COLUMN_NAME)));
    const faltando = COLUNAS_ESPERADAS[tabela].filter((col) => !nomes.has(col));
    if (faltando.length) throw new Error(`Tabela ${tabela} já existe com estrutura diferente (faltam: ${faltando.join(", ")}). Nada foi alterado.`);
  };

  let existentes = await tabelasExistentes();
  // Antes de criar qualquer coisa: uma tabela já existente precisa ter a estrutura esperada.
  for (const tabela of TABELAS) if (existentes.has(tabela)) await conferirColunas(tabela);
  for (const cmd of comandos) {
    const tabela = cmd.match(/^CREATE TABLE `([^`]+)`/)?.[1];
    if (tabela) {
      if (!TABELAS.includes(tabela)) throw new Error(`Comando inesperado no arquivo de migração (tabela ${tabela}).`);
      if (existentes.has(tabela)) { console.log(`tabela ${tabela}: já existe`); continue; }
      await c.query(cmd);
      console.log(`tabela ${tabela}: criada`);
      continue;
    }
    const indice = cmd.match(/^CREATE INDEX `([^`]+)` ON `([^`]+)`/);
    if (indice) {
      const [, nome, alvo] = indice;
      if (!TABELAS.includes(alvo)) throw new Error(`Comando inesperado no arquivo de migração (índice em ${alvo}).`);
      if ((await indicesDe(alvo)).has(nome)) { console.log(`índice ${nome}: já existe`); continue; }
      await c.query(cmd.replace(/;\s*$/, ""));
      console.log(`índice ${nome}: criado`);
      continue;
    }
    throw new Error(`Comando não reconhecido no arquivo de migração: ${cmd.slice(0, 60)}…`);
  }

  // Conferência final das colunas
  existentes = await tabelasExistentes();
  for (const tabela of TABELAS) {
    if (!existentes.has(tabela)) throw new Error(`Tabela ${tabela} não foi criada.`);
    await conferirColunas(tabela);
  }

  // Mantém o controle do drizzle coerente, se a tabela de controle existir.
  const [ctrl] = await c.query("SELECT 1 FROM information_schema.tables WHERE table_schema=? AND table_name='__drizzle_migrations'", [banco]);
  if (ctrl.length) {
    const journal = JSON.parse(fs.readFileSync("drizzle/meta/_journal.json", "utf8"));
    const entrada = journal.entries.find((e) => e.tag === TAG);
    const hash = crypto.createHash("sha256").update(sql).digest("hex");
    const [ja] = await c.query("SELECT 1 FROM `__drizzle_migrations` WHERE hash=? OR created_at=?", [hash, entrada.when]);
    if (ja.length) console.log("controle drizzle: 0111 já registrada");
    else {
      await c.query("INSERT INTO `__drizzle_migrations` (hash, created_at) VALUES (?, ?)", [hash, entrada.when]);
      console.log("controle drizzle: 0111 registrada");
    }
  } else {
    console.log("controle drizzle: tabela __drizzle_migrations ausente (nada registrado)");
  }
  console.log("MIGRACAO_0111_OK");
} finally {
  await c.end();
}
