// Diagnóstico SOMENTE LEITURA da composição dos acordos de um devedor (base, total, custas, auditoria).
// Uso (na VPS): cd /var/www/cobranca && DEV=<id do devedor> node scripts/diagnostico-desconto-acordo.cjs
const fs=require("fs");const e=require("dotenv").parse(fs.readFileSync(".env","utf8"));
const r=v=>v==null?"-":"R$ "+(Number(v)/100).toFixed(2).replace(".",",");
(async()=>{
  const c=await require("mysql2/promise").createConnection(e.DATABASE_URL);
  const DEV=Number(process.env.DEV||38);
  const [acs]=await c.query("SELECT id,status,totalAmount,agreedAmount,installments,acordoOrigemId,notes,DATE_FORMAT(createdAt,'%d/%m/%Y %H:%i') criado FROM acordos WHERE devedorId=? ORDER BY id",[DEV]);
  if(!acs.length){console.log("Nenhum acordo para o devedor #"+DEV);process.exit(0)}
  for(const a of acs){
    const [ps]=await c.query("SELECT installmentNumber n,amount,status,snapshotPrincipal P,snapshotJuros J,snapshotMulta M,snapshotCorrecao C,snapshotHonorarios H,snapshotValorAtualizado VA FROM parcelasAcordo WHERE acordoId=? ORDER BY installmentNumber",[a.id]);
    const [[v]]=await c.query("SELECT COUNT(*) n,SUM(valorOriginal) soma FROM acordoCobrancas WHERE acordoId=?",[a.id]);
    const [[cu]]=await c.query("SELECT COUNT(*) n,COALESCE(SUM(valor),0) soma FROM custasJudiciais WHERE acordoId=?",[a.id]);
    const [au]=await c.query("SELECT userRole,DATE_FORMAT(createdAt,'%d/%m/%Y %H:%i') quando,afterData FROM auditLogs WHERE entity='acordo' AND entityId=? AND action='create' ORDER BY id LIMIT 1",[String(a.id)]);
    const somaParcelas=ps.reduce((s,p)=>s+Number(p.amount),0);
    const p0=ps.find(p=>p.VA!=null)||{};
    const partes=[p0.P,p0.J,p0.M,p0.C,p0.H].reduce((s,x)=>s+(Number(x)||0),0);
    console.log(`\nAcordo #${a.id} · ${a.status} · criado ${a.criado} · ${a.installments}x · consolidação: ${a.acordoOrigemId||"não"}`);
    console.log(`  Títulos no acordo: ${v.n} · principal somado: ${r(v.soma)}`);
    console.log(`  Base dos títulos (snapshot): ${r(p0.VA)} · partes P+J+M+C+H: ${r(partes)}`);
    if(p0.VA!=null) console.log(`    custas nos títulos (base − partes): ${r(Number(p0.VA)-partes)}`);
    console.log(`    principal ${r(p0.P)} · correção ${r(p0.C)} · multa ${r(p0.M)} · juros ${r(p0.J)} · honorários ${r(p0.H)}`);
    console.log(`  totalAmount (tela "Valor Original"): ${r(a.totalAmount)} · agreedAmount: ${r(a.agreedAmount)} · soma das parcelas: ${r(somaParcelas)}`);
    console.log(`  Custas judiciais vinculadas ao acordo: ${cu.n} · ${r(cu.soma)}`);
    if(p0.VA!=null) console.log(`  Diferença base − total negociado: ${r(Number(p0.VA)-Number(a.agreedAmount))}`);
    console.log(`  Observação menciona desconto: ${/desconto/i.test(a.notes||"")?"sim":"não"}`);
    console.log(`  Auditoria de criação: ${au.length?`${au[0].quando} · perfil ${au[0].userRole} · ${au[0].afterData}`:"não encontrada"}`);
    for(const p of ps) console.log(`  Parcela ${p.n}: ${r(p.amount)} · ${p.status}`);
  }
  await c.end();
})().catch(err=>{console.log("Erro:",err.message);process.exit(1)});
