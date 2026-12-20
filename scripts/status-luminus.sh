#!/usr/bin/env bash
# Painel de status do Luminus. SOMENTE LEITURA: não altera nada e não mostra senhas nem o .env.
# Uso (root, na VPS):  bash /var/www/cobranca/scripts/status-luminus.sh
cd /var/www/cobranca || exit 1
L(){ printf '  %-32s %s\n' "$1" "$2"; }
echo
echo "================ LUMINUS — STATUS ($(date '+%d/%m/%Y %H:%M')) ================"
echo " SISTEMA"
v="$(git rev-parse --short=7 HEAD 2>/dev/null)"
assunto="$(git log -1 --format=%s 2>/dev/null)"
pr="$(printf '%s' "$assunto" | grep -o 'request #[0-9]*' | grep -o '[0-9]*' | head -1)"
L "Versão:" "$v${pr:+ (PR #$pr)}"
L "Build ativo desde:" "$(date -r dist/index.js '+%d/%m/%Y %H:%M' 2>/dev/null || echo '?')"
if pgrep -f 'scripts/deploy-.*-vps.sh|deploy-.*-vps.sh' >/dev/null; then d="EM ANDAMENTO"; else d="nenhum rodando"; fi
ultimo="$(ls -t /root/deploy-*.log 2>/dev/null | head -1)"
if [ -n "$ultimo" ]; then
  if grep -q 'ATUALIZAÇÃO CONCLUÍDA' "$ultimo"; then d="$d (último: concluído — $(basename "$ultimo"))"
  elif grep -q 'FALHA' "$ultimo"; then d="$d (último: FALHOU — envie $(basename "$ultimo"))"
  else d="$d (último: $(basename "$ultimo"))"; fi
fi
L "Deploy:" "$d"
L "Aplicação (PM2):" "$(sudo -u cobranca pm2 jlist 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const p=JSON.parse(s).find(x=>x.name==="cobranca");const m=Math.round((Date.now()-p.pm2_env.pm_uptime)/60000);const t=m>=1440?Math.floor(m/1440)+" dia(s)":m>=60?Math.floor(m/60)+" h":m+" min";console.log(`${p.pm2_env.status} há ${t} · ${Math.round(p.monit.memory/1048576)} MB`)}catch{console.log("não encontrado")}})')"
L "Site (HTTPS):" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 https://luminus.gomesesilvaadv.com.br/login-admin | sed 's/^200$/200 (no ar)/')"
L "Disco / memória:" "$(df -h / | awk 'NR==2{print $5" do disco"}') · $(free -m | awk '/Mem:/{printf "%.1f de %.1f GB", $3/1024, $2/1024}')"
timer="$(systemctl is-active luminus-regua.timer 2>/dev/null | head -1)"
case "$timer" in active) timer="ligada (a cada hora)";; inactive) timer="desligada";; *) timer="não instalada";; esac
L "Execução automática da régua:" "$timer"
node -e '
const fs=require("fs");const e=require("dotenv").parse(fs.readFileSync(".env","utf8"));
(async()=>{
  const c=await require("mysql2/promise").createConnection(e.DATABASE_URL);
  const q=async(sql,p=[])=>{try{const [r]=await c.query(sql,p);return r}catch{return null}};
  const n=async(sql,p=[])=>{const r=await q(sql,p);return r===null?null:Number(Object.values(r[0])[0]??0)};
  const L=(k,v)=>console.log("  "+k.padEnd(32)+" "+(v===null?"— (ainda não existe)":v));
  const brl=v=>v===null?null:(v/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  // O app grava ultimaExecucao com new Date() (texto em UTC); exibe no horário de Brasília.
  const dt=s=>s?new Date(String(s).replace(" ","T")+"Z").toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}):"nunca";
  const abertos=["aberto","em_andamento","aguardando_condominio"];
  console.log(" CADASTROS");
  L("Condomínios ativos:",await n("SELECT COUNT(*) FROM condominios WHERE statusCadastro=?",["ativo"]));
  L("Equipe do escritório:",await n("SELECT COUNT(*) FROM users WHERE role<>? AND isActive=1 AND isDeleted=0",["sindico"]));
  L("Síndicos com acesso:",await n("SELECT COUNT(*) FROM users WHERE role=? AND isActive=1 AND isDeleted=0",["sindico"]));
  console.log(" COBRANÇA");
  L("Devedores ativos:",await n("SELECT COUNT(*) FROM devedores WHERE status=?",["ativo"]));
  const emAberto=["pago","cancelado"];
  L("Cobranças em aberto:",await n("SELECT COUNT(*) FROM cobrancas WHERE status NOT IN (?,?)",emAberto));
  L("Valor em aberto:",brl(await n("SELECT COALESCE(SUM(amount),0) FROM cobrancas WHERE status NOT IN (?,?)",emAberto)));
  L("Acordos ativos:",await n("SELECT COUNT(*) FROM acordos WHERE status=?",["ativo"]));
  L("E-mails enviados (7 dias):",await n("SELECT COUNT(*) FROM emailsEnviados WHERE status=? AND enviadoEm>=NOW()-INTERVAL 7 DAY",["enviado"]));
  console.log(" RÉGUAS E BOLETOS");
  const reguas=await q("SELECT nome,ativa,DATE_FORMAT(ultimaExecucao,\"%Y-%m-%d %H:%i:%s\") AS ultimaExecucao FROM reguasCobranca ORDER BY ativa DESC,prioridade DESC,id LIMIT 8");
  if(reguas===null) L("Réguas:",null);
  else if(!reguas.length) L("Réguas:","nenhuma criada");
  else for(const r of reguas) L((r.nome.length>30?r.nome.slice(0,29)+"…":r.nome)+":",(r.ativa?"ATIVA":"desativada")+" · última execução "+dt(r.ultimaExecucao));
  const aberta=["pendente","em_cobranca"];
  L("Vencendo nos próximos 10 dias:",await n("SELECT COUNT(*) FROM cobrancas WHERE status IN (?,?) AND dueDate>=CURDATE() AND dueDate<CURDATE()+INTERVAL 11 DAY",aberta));
  L("Vencidas há 1 a 60 dias:",await n("SELECT COUNT(*) FROM cobrancas WHERE status IN (?,?) AND dueDate<CURDATE() AND dueDate>=CURDATE()-INTERVAL 60 DAY",aberta));
  L("Boletos BTG pagos (7 dias):",await n("SELECT COUNT(*) FROM btgCobrancasEmitidas WHERE status=? AND updatedAt>=NOW()-INTERVAL 7 DAY",["paga"]));
  L("Disparos da régua (7 dias):",await n("SELECT COUNT(*) FROM reguaDisparos WHERE status=? AND dataDisparo>=NOW()-INTERVAL 7 DAY",["enviado"]));
  L("  com erro (7 dias):",await n("SELECT COUNT(*) FROM reguaDisparos WHERE status=? AND dataDisparo>=NOW()-INTERVAL 7 DAY",["erro"]));
  console.log(" CHAMADOS E TAREFAS");
  L("Chamados em aberto:",await n("SELECT COUNT(*) FROM chamados WHERE status IN (?,?,?)",abertos));
  L("  sem responsável:",await n("SELECT COUNT(*) FROM chamados WHERE status IN (?,?,?) AND responsavelId IS NULL",abertos));
  L("  resposta atrasada:",await n("SELECT COUNT(*) FROM chamados WHERE status IN (?,?,?) AND primeiraRespostaEm IS NULL AND prazoResposta<NOW()",abertos));
  L("Tarefas de cobrança abertas:",await n("SELECT COUNT(*) FROM tarefasCobranca WHERE status IN (?,?)",["pendente","em_andamento"]));
  L("  na fila (sem dono):",await n("SELECT COUNT(*) FROM tarefasCobranca WHERE status IN (?,?) AND responsavelId IS NULL",["pendente","em_andamento"]));
  L("  atrasadas:",await n("SELECT COUNT(*) FROM tarefasCobranca WHERE status IN (?,?) AND prazo<NOW()",["pendente","em_andamento"]));
  L("Demandas geradas p/ chamados:",await n("SELECT COUNT(*) FROM chamadoDemandas"));
  console.log(" WHATSAPP");
  if(!e.EVOLUTION_API_KEY) L("Evolution API:","não configurada (Z-API antiga)");
  else {
    const url=(e.EVOLUTION_API_URL||"http://127.0.0.1:8080").replace(/\/+$/,"");
    try{
      const r=await fetch(url+"/instance/fetchInstances",{headers:{apikey:e.EVOLUTION_API_KEY},signal:AbortSignal.timeout(8000)});
      if(r.status!==200) throw Error("HTTP "+r.status);
      const lista=await r.json();
      const nossas=(await q("SELECT nome,instanceId FROM whatsappInstancias WHERE ativo=1"))||[];
      const estado=new Map(lista.map(i=>[i.name,i.connectionStatus]));
      L("Evolution API:","no ar");
      if(!nossas.length) L("Números:","nenhum cadastrado");
      for(const i of nossas){const st=estado.get(i.instanceId);L(("  "+i.nome).slice(0,31)+":",st==="open"?"conectado":st?"DESCONECTADO (ler QR Code)":"não conectado ainda");}
    }catch{L("Evolution API:","FORA DO AR (cd /opt/evolution && docker compose ps)");}
  }
  L("Mensagens recebidas (24 h):",await n("SELECT COUNT(*) FROM whatsappMensagens WHERE direction=? AND createdAt>=NOW()-INTERVAL 1 DAY",["in"]));
  L("Envios com erro (24 h):",await n("SELECT COUNT(*) FROM whatsappMensagens WHERE direction=? AND status=? AND createdAt>=NOW()-INTERVAL 1 DAY",["out","erro"]));
  L("Atendimentos na fila:",await n("SELECT COUNT(*) FROM atendimentos WHERE status=?",["aguardando"]));
  L("  em atendimento:",await n("SELECT COUNT(*) FROM atendimentos WHERE status=?",["em_atendimento"]));
  L("Bot (fluxos ligados):",await n("SELECT COUNT(*) FROM botFluxos WHERE ativo=1"));
  await c.end();
})().catch(()=>console.log("  Falha ao ler o banco (nenhum segredo exibido)"));
'
echo "=========================================================================="
