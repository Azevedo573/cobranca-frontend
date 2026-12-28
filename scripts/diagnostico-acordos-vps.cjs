// Uso (na VPS): cd /var/www/cobranca && node scripts/diagnostico-acordos-vps.cjs
// Somente leitura: nenhum INSERT/UPDATE/DELETE. Não exibe nomes, CPF, endereços ou segredos.
const fs=require("fs");const e=require("dotenv").parse(fs.readFileSync(".env","utf8"));
const r=v=>v==null?"-":"R$ "+(Number(v)/100).toFixed(2).replace(".",",");
(async()=>{
  const c=await require("mysql2/promise").createConnection(e.DATABASE_URL);
  const q=async(s,p=[])=>(await c.query(s,p))[0];
  console.log("== 1. Acordos ativos/inadimplentes cuja soma das parcelas difere do total acordado (baixa é recusada) ==");
  const m=await q(`SELECT a.id,a.status,a.agreedAmount ag,COALESCE(SUM(p.amount),0) soma,COUNT(p.id) n,SUM(p.installmentNumber=0) entradas,
    SUM(p.snapshotValorAtualizado IS NOT NULL) comSnap FROM acordos a LEFT JOIN parcelasAcordo p ON p.acordoId=a.id
    WHERE a.status IN ('ativo','inadimplente') GROUP BY a.id HAVING soma<>ag ORDER BY a.id`);
  console.log(m.length?m.map(x=>`  #${x.id} ${x.status}: acordado ${r(x.ag)} · parcelas ${r(x.soma)} (${x.n}, entrada: ${Number(x.entradas)?"sim":"não"}, origem: ${Number(x.comSnap)?"tela de acordo":"simulador"}) · diferença ${r(x.ag-x.soma)}`).join("\n"):"  nenhum");
  console.log("\n== 2. Parcelas com vencimento que não cai no mesmo dia do mês da 1ª parcela (efeito do dia 29–31) ==");
  const d=await q(`SELECT p.acordoId,GROUP_CONCAT(DATE_FORMAT(p.dueDate,'%d/%m/%Y') ORDER BY p.installmentNumber SEPARATOR ' ') datas
    FROM parcelasAcordo p JOIN acordos a ON a.id=p.acordoId WHERE a.status IN ('ativo','inadimplente') AND p.installmentNumber>0
    GROUP BY p.acordoId HAVING COUNT(DISTINCT DAY(p.dueDate))>1 ORDER BY p.acordoId`);
  console.log(d.length?d.map(x=>`  #${x.acordoId}: ${x.datas}`).join("\n"):"  nenhum");
  console.log("\n== 3. Pagamentos BTG recebidos e IGNORADOS pelo sistema (não deram baixa) ==");
  const w=await q(`SELECT erroCodigo,COUNT(*) n,DATE_FORMAT(MAX(recebidoEm),'%d/%m/%Y %H:%i') ultimo FROM btgWebhookEntregas
    WHERE statusProcessamento='ignorado' GROUP BY erroCodigo ORDER BY n DESC`).catch(()=>null);
  console.log(w==null?"  tabela não encontrada":w.length?w.map(x=>`  ${x.erroCodigo||"(sem código)"}: ${x.n} · último ${x.ultimo}`).join("\n"):"  nenhum");
  console.log("\n== 4. Parcelas canceladas (acordo quebrado) com boleto BTG ainda registrado no banco ==");
  const b=await q(`SELECT COUNT(*) n FROM parcelasAcordo p JOIN btgCobrancasEmitidas e ON e.origemTipo='parcela_acordo' AND e.origemId=p.id
    WHERE p.status='cancelado' AND e.status IN ('emitida','incerta','enviando')`).catch(x=>[{n:"consulta falhou: "+x.code}]);
  console.log("  "+b[0].n);
  console.log("\n== 5. Usuários externos (síndico) ativos com vínculo ==");
  const s=await q(`SELECT COUNT(DISTINCT u.id) n FROM users u JOIN userCondominios uc ON uc.userId=u.id AND uc.isActive=1
    WHERE u.role='sindico' AND u.isActive=1 AND u.isDeleted=0`).catch(x=>[{n:"consulta falhou: "+x.code}]);
  console.log("  "+s[0].n);
  await c.end();
})().catch(err=>{console.log("Erro:",err.message);process.exit(1)});
