// Encerra emissões BTG "incerta" (sem número do BTG) de parcelas de acordos já quebrados.
// Uso, no diretório da aplicação:
//   node - < /root/encerrar-emissoes-incertas.cjs                          só lista
//   node - --aplicar 1,2,3 < /root/encerrar-emissoes-incertas.cjs          backup + encerra exatamente essas
//   node - --restaurar ARQUIVO < /root/encerrar-emissoes-incertas.cjs      desfaz
// Só altera btgCobrancasEmitidas.status (incerta -> cancelada) e erroCodigo. Não chama o BTG.
// Mostra só números e valores. Lê DATABASE_URL do .env sem exibi-lo.
const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");
const dotenv = require("dotenv");

const args = process.argv.slice(2);
const val = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const aplicar = val("--aplicar");
const restaurar = val("--restaurar");
const backupDir = val("--backup-dir") || "/var/backups/cobranca";
const MARCA = "ENCERRADA_SEM_REGISTRO_BTG";
const env = fs.existsSync(".env") ? dotenv.parse(fs.readFileSync(".env", "utf8")) : {};
const url = process.env.DATABASE_URL || env.DATABASE_URL;
const reais = (c) => "R$ " + (c / 100).toFixed(2).replace(".", ",");

const ELEGIVEIS = `SELECT e.id, e.status, e.erroCodigo, e.amount, DATE_FORMAT(e.dueDate,'%d/%m/%Y') venc, e.origemId parcelaId, p.acordoId, a.status acordoStatus, a.dataQuebra
  FROM btgCobrancasEmitidas e
  JOIN parcelasAcordo p ON p.id = e.origemId
  JOIN acordos a ON a.id = p.acordoId
  WHERE e.origemTipo = 'parcela_acordo' AND e.status = 'incerta' AND e.btgCollectionId IS NULL
    AND e.emitidaEm IS NULL AND e.bankSlipUrl IS NULL AND e.linhaDigitavel IS NULL AND e.pixCopiaECola IS NULL
    AND p.status = 'cancelado' AND a.dataQuebra IS NOT NULL AND a.status IN ('cancelado', 'inadimplente')
    AND NOT EXISTS (SELECT 1 FROM btgCobrancasEmitidas n WHERE n.origemTipo = e.origemTipo AND n.origemId = e.origemId AND n.revisao > e.revisao)`;

(async () => {
  if (!url) throw new Error("DATABASE_URL ausente");
  const c = await mysql.createConnection(url);
  try {
    if (restaurar) {
      const b = JSON.parse(fs.readFileSync(restaurar, "utf8"));
      await c.beginTransaction();
      for (const r of b.emissoes) {
        const [[atual]] = await c.query("SELECT status, erroCodigo FROM btgCobrancasEmitidas WHERE id=? FOR UPDATE", [r.id]);
        if (!atual || atual.status !== "cancelada" || atual.erroCodigo !== MARCA) throw new Error(`emissão #${r.id} mudou depois do encerramento; nada restaurado`);
        await c.query("UPDATE btgCobrancasEmitidas SET status=?, erroCodigo=? WHERE id=?", [r.status, r.erroCodigo, r.id]);
      }
      await c.query("INSERT INTO auditLogs (userId,userRole,action,entity,entityId,metadata,success,severity,ipAddress) VALUES (NULL,'system','config_change','configuracao','btg-emissoes-incertas',?,1,'warning','unknown')",
        [JSON.stringify({ evento: "restaurar_emissoes_incertas", emissoes: b.emissoes.map((r) => r.id) })]);
      await c.commit();
      console.log(`Restauradas ${b.emissoes.length} emissão(ões).`);
      console.log("RESTAURACAO_OK");
      return;
    }

    const [lista] = await c.query(ELEGIVEIS + " ORDER BY e.id");
    console.log(`== Emissões incertas, sem número do BTG, em parcelas de acordos quebrados: ${lista.length} ==`);
    for (const r of lista) console.log(`  emissão #${r.id} · acordo #${r.acordoId} (${r.acordoStatus}) · parcela #${r.parcelaId} · ${reais(r.amount)} · vence ${r.venc}`);
    if (!aplicar) {
      console.log("\nNada foi alterado. Só aplique depois de confirmar no portal do BTG que nenhum destes boletos existe em aberto ou pago.");
      return;
    }

    const ids = aplicar.split(",").map((s) => Number(s.trim())).filter(Number.isSafeInteger);
    const alvo = lista.filter((r) => ids.includes(r.id));
    const fora = ids.filter((id) => !lista.some((r) => r.id === id));
    if (!ids.length || fora.length) throw new Error(`emissão(ões) não elegível(is): ${fora.join(", ") || "nenhum número válido"}; nada alterado`);

    fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
    const arquivo = path.join(backupDir, `emissoes-incertas-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    fs.writeFileSync(arquivo, JSON.stringify({ geradoEm: new Date().toISOString(), emissoes: alvo.map((r) => ({ id: r.id, status: r.status, erroCodigo: r.erroCodigo })) }, null, 2), { mode: 0o600 });
    console.log(`\nBackup: ${arquivo}`);

    await c.beginTransaction();
    try {
      for (const r of alvo) {
        const [[ainda]] = await c.query(ELEGIVEIS + " AND e.id = ? FOR UPDATE", [r.id]);
        if (!ainda) throw new Error(`emissão #${r.id} mudou durante a execução; nada alterado`);
        const [res] = await c.query("UPDATE btgCobrancasEmitidas SET status='cancelada', erroCodigo=? WHERE id=? AND status='incerta' AND btgCollectionId IS NULL", [MARCA, r.id]);
        if (res.affectedRows !== 1) throw new Error(`emissão #${r.id} não atualizada; nada alterado`);
      }
      await c.query("INSERT INTO auditLogs (userId,userRole,action,entity,entityId,metadata,success,severity,ipAddress) VALUES (NULL,'system','config_change','configuracao','btg-emissoes-incertas',?,1,'warning','unknown')",
        [JSON.stringify({ evento: "encerrar_emissoes_incertas", motivo: "sem registro no BTG, conferido no portal", emissoes: alvo.map((r) => r.id), backup: path.basename(arquivo) })]);
      await c.commit();
    } catch (e) { await c.rollback(); throw e; }
    console.log(`Encerradas ${alvo.length} emissão(ões). Para desfazer: node - --restaurar ${arquivo} < /root/encerrar-emissoes-incertas.cjs`);
    console.log("ENCERRAMENTO_OK");
  } finally { await c.end(); }
})().catch((e) => { console.error("Falhou:", e.code || e.message); process.exit(1); });
