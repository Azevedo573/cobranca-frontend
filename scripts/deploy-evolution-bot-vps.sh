#!/usr/bin/env bash
# Deploy: WhatsApp pela Evolution API (no lugar da Z-API) + bot de atendimento novo.
# Uso (root, na VPS):  nohup bash deploy-evolution-bot-vps.sh <commit-alvo-no-main> > /root/deploy-evolution-bot.log 2>&1 &
# PRÉ-REQUISITO: instalar-evolution-vps.sh já rodou (Evolution no ar e chave no .env).
# Mesmo padrão dos roteiros anteriores: backup (aplicação + banco), build isolado,
# troca reversível do dist, restart PM2, verificação HTTP.
# SEM migração: nenhuma tabela muda. Ao final mostra o painel de status.
set +x
set -euo pipefail
umask 077

root=/var/www/cobranca
base=556e326b56140de2551eebc2334f0d3a3a79fcc1
versao="${1:-}"
backup=''
stage=''
anterior=''
trocado=0

finalizar() {
  rc=$?
  trap - EXIT
  [ -z "$backup" ] || rm -f "$backup/mysql-client.cnf"
  [ -z "$stage" ] || rm -f "$stage/.env"
  if [ "$rc" -ne 0 ]; then
    printf '\nFALHA: pare e envie a mensagem. Não repita o roteiro inteiro.\n'
    [ -z "$backup" ] || printf 'Backup preservado: %s\n' "$backup"
    [ -z "$anterior" ] || printf 'Build anterior: %s/dist\n' "$anterior"
    if [ "$trocado" = 1 ]; then
      echo 'O dist foi trocado. Revise a ativação/serviço antes de continuar.'
    else
      echo 'O dist ativo não foi substituído. O código Git pode ter sido atualizado.'
    fi
    echo 'Este roteiro não altera tabelas. Não restaure o banco automaticamente.'
  fi
  exit "$rc"
}
trap finalizar EXIT

[[ "$versao" =~ ^[0-9a-f]{40}$ ]] || { echo 'Informe o commit-alvo completo (40 caracteres) como argumento.'; exit 1; }
[ "$(id -u)" = 0 ] || { echo 'Execute como root na VPS.'; exit 1; }
for cmd in git node pnpm mysqldump sudo curl sha256sum tar flock mktemp env systemctl; do
  command -v "$cmd" >/dev/null || { echo "Comando ausente: $cmd"; exit 1; }
done
cd "$root"
[ "$(pwd -P)" = "$root" ] || { echo 'Diretório diferente do aprovado.'; exit 1; }
test "$(git branch --show-current)" = main
git diff --quiet
git diff --cached --quiet
exec 9>/var/lock/cobranca-deploy.lock
flock -n 9 || { echo 'Outro deploy está em execução. Pare aqui.'; exit 1; }
test -f .env && test -s .env && test ! -L .env
test -d node_modules
test ! -L dist
test -s dist/index.js
test -s dist/public/index.html
grupo="$(id -gn cobranca)"
origem="$(git rev-parse HEAD)"
case "$(git remote get-url origin)" in
  https://github.com/Azevedo573/cobranca-frontend|https://github.com/Azevedo573/cobranca-frontend.git|git@github.com:Azevedo573/cobranca-frontend.git) ;;
  *) echo 'Remoto diferente do repositório aprovado. Pare aqui.'; exit 1;;
esac

conferir_env() {
  test -f .env && test ! -L .env || {
    echo '.env deixou de ser arquivo regular sem symlink. Pare para revisão.'; return 1;
  }
  cmp -s .env "$backup/env.original" || {
    echo '.env mudou durante o deploy. Pare para revisão; nenhum segredo exibido.'; return 1;
  }
}
conferir_pm2() {
  sudo -u cobranca pm2 jlist 9>&- | node -e '
let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>{
  try {
    const p=JSON.parse(s).filter(x=>x.name==="cobranca");
    if(p.length!==1||p[0].pm2_env.status!=="online"||p[0].pm2_env.pm_exec_path!=="/var/www/cobranca/dist/index.js")throw Error();
    console.log("PM2: cobranca online, usando /var/www/cobranca/dist/index.js");
  } catch {console.error("PM2 diferente do esperado. Nenhum ambiente/segredo exibido.");process.exit(1);}
});'
}

printf '\n=== VERIFICAÇÃO INICIAL ===\n'
printf 'Código atual: %s\nAlvo: %s\n' "$origem" "$versao"
conferir_pm2
test "$(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/login-admin)" = 200
git fetch origin main
git cat-file -e "$versao^{commit}"
git merge-base --is-ancestor "$versao" origin/main || { echo 'Alvo não está no main do GitHub. Pare aqui.'; exit 1; }
git merge-base --is-ancestor "$base" HEAD || { echo 'A VPS ainda não tem o PR #18 (agendador da régua). Rode antes o deploy do PR #18. Pare aqui.'; exit 1; }
git merge-base --is-ancestor HEAD "$versao" || { echo 'Código da VPS posterior/divergente do alvo. Pare para revisão.'; exit 1; }
dependencias="$(git diff --name-only HEAD "$versao" -- package.json pnpm-lock.yaml)"
[ -z "$dependencias" ] || { printf 'Dependências mudaram; este roteiro não instala pacotes:\n%s\n' "$dependencias"; exit 1; }
# Nenhuma mudança de banco é permitida neste roteiro.
estrutura="$(git diff --name-only HEAD "$versao" -- drizzle)"
[ -z "$estrutura" ] || { printf 'Mudança de banco não prevista neste roteiro:\n%s\n' "$estrutura"; exit 1; }
printf 'Commits que entram:\n'; git log --oneline "HEAD..$versao" | cut -c1-120

printf '\n=== EVOLUTION API (pré-requisito) ===\n'
# Lê a chave pelo dotenv e testa a Evolution local; nada é exibido.
node <<'NODE'
const fs=require('node:fs');
const e=require('dotenv').parse(fs.readFileSync('.env','utf8'));
const url=(e.EVOLUTION_API_URL||'http://127.0.0.1:8080').replace(/\/+$/,'');
if(!e.EVOLUTION_API_KEY){console.error('EVOLUTION_API_KEY ausente no .env. Rode antes instalar-evolution-vps.sh. Pare aqui.');process.exit(1);}
if(!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)){console.error('EVOLUTION_API_URL fora do previsto (esperado 127.0.0.1). Pare para revisão.');process.exit(1);}
fetch(url+'/instance/fetchInstances',{headers:{apikey:e.EVOLUTION_API_KEY},signal:AbortSignal.timeout(10000)})
  .then(r=>{if(r.status!==200)throw Error('HTTP '+r.status);console.log('Evolution respondendo e aceitando a chave.');})
  .catch(x=>{console.error('Evolution não respondeu com a chave do .env ('+x.message+'). Rode/revise instalar-evolution-vps.sh. Pare aqui.');process.exit(1);});
NODE
test -d /var/lib/luminus/whatsapp-midia || { echo 'Pasta das mídias ausente. Rode antes instalar-evolution-vps.sh. Pare aqui.'; exit 1; }
sudo -u cobranca test -w /var/lib/luminus/whatsapp-midia || { echo 'Usuário cobranca sem escrita na pasta das mídias. Pare para revisão.'; exit 1; }
echo 'Pasta das mídias pronta.'

printf '\n=== BACKUP DA APLICAÇÃO ===\n'
mkdir -p /var/backups/cobranca
backup="$(mktemp -d /var/backups/cobranca/evolution-bot-$(date +%F-%H%M%S)-XXXXXX)"
chmod 700 "$backup"
export BACKUP_EMAILS_DIR="$backup"
printf '%s\n' "$origem" > "$backup/commit-anterior.txt"
git status --short > "$backup/git-status-anterior.txt"
cp .env "$backup/env.original"
tar --exclude='./node_modules' --exclude='./.git' --exclude='./.pm2' --exclude='./.build-*' --exclude='./.dist-anterior-*' -czf "$backup/aplicacao.tar.gz" .
tar -tzf "$backup/aplicacao.tar.gz" >/dev/null

printf '\n=== BACKUP DO BANCO ===\n'
banco="$(node <<'NODE'
const fs=require('node:fs'),path=require('node:path');
try {
  const e=require('dotenv').parse(fs.readFileSync('.env','utf8'));
  const u=new URL(e.DATABASE_URL||'');
  const nome=decodeURIComponent(u.pathname.slice(1));
  if(u.protocol!=='mysql:'||!/^[A-Za-z0-9_]+$/.test(nome))throw Error();
  const d={host:u.hostname.replace(/^\[|\]$/g,''),port:u.port||'3306',user:decodeURIComponent(u.username),password:decodeURIComponent(u.password)};
  if(!d.host||!d.user||Object.values(d).some(v=>/[\x00\r\n]/.test(v)))throw Error();
  const cnf='[client]\n'+Object.entries(d).map(([k,v])=>`${k}=${JSON.stringify(v)}`).join('\n')+'\n';
  fs.writeFileSync(path.join(process.env.BACKUP_EMAILS_DIR,'mysql-client.cnf'),cnf,{mode:0o600,flag:'wx'});
  process.stdout.write(nome);
} catch {console.error('Falha de configuração do backup. Nenhum segredo exibido. Pare aqui.');process.exit(1);}
NODE
)"
if ! mysqldump --defaults-extra-file="$backup/mysql-client.cnf" --single-transaction --quick --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF --routines --events --triggers --databases "$banco" > "$backup/banco.sql" 2> "$backup/mysqldump-erro.log"; then
  echo "Falha no backup. Detalhes locais: $backup/mysqldump-erro.log"; exit 1
fi
test -s "$backup/banco.sql"
grep -q 'Dump completed on' "$backup/banco.sql"
rm -f "$backup/mysql-client.cnf"
chmod 600 "$backup"/*
sha256sum "$backup/aplicacao.tar.gz" "$backup/banco.sql" "$backup/env.original" > "$backup/SHA256SUMS"
printf 'Backup concluído: %s\n' "$backup"

printf '\n=== ATUALIZANDO O CÓDIGO ===\n'
conferir_env
git diff --quiet
git diff --cached --quiet
test "$(git rev-parse HEAD)" = "$origem"
git merge --ff-only "$versao"
test "$(git rev-parse HEAD)" = "$versao"
conferir_env

printf '\n=== COMPILAÇÃO ISOLADA ===\n'
stage="$(mktemp -d "$root/.build-evolution-bot-XXXXXX")"
git archive "$versao" | tar -x -C "$stage"
cp .env "$stage/.env"
ln -s "$root/node_modules" "$stage/node_modules"
(cd "$stage" && pnpm check && pnpm build)
rm -f "$stage/.env"
conferir_env
test -s "$stage/dist/index.js"
test -s "$stage/dist/public/index.html"
chgrp "$grupo" "$stage"
chmod 750 "$stage"
chgrp -R "$grupo" "$stage/dist"
find "$stage/dist" -type d -exec chmod 750 {} +
find "$stage/dist" -type f -exec chmod 640 {} +
sudo -u cobranca head -c 1 "$stage/dist/index.js" >/dev/null
sudo -u cobranca head -c 1 "$stage/dist/public/index.html" >/dev/null

printf '\n=== TROCA REVERSÍVEL DO BUILD ===\n'
sha256sum --status -c "$backup/SHA256SUMS"
conferir_env
test ! -L dist
anterior="$(mktemp -d "$root/.dist-anterior-evolution-bot-XXXXXX")"
printf '%s/dist\n' "$anterior" > "$backup/build-anterior-dir.txt"
mv dist "$anterior/dist"
if ! mv "$stage/dist" dist; then
  mv "$anterior/dist" dist
  echo 'Troca falhou. Build anterior recolocado; PM2 não reiniciado.'
  exit 1
fi
trocado=1
sudo -u cobranca pm2 restart cobranca --update-env 9>&-

printf '\n=== VERIFICAÇÃO DO SERVIÇO ===\n'
local_ok=0
for tentativa in {1..30}; do
  codigo="$(curl -s --max-time 3 -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/login-admin || true)"
  if [ "$codigo" = 200 ]; then local_ok=1; break; fi
  sleep 2
done
[ "$local_ok" = 1 ] || { echo 'Aplicação não confirmou HTTP200 local. Pare e informe o erro.'; exit 1; }
sleep 5
conferir_pm2
codigo="$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' https://luminus.gomesesilvaadv.com.br/login-admin)"
[ "$codigo" = 200 ] || { echo "HTTPS retornou $codigo. Pare para revisão."; exit 1; }

printf '\n=== LEITURA DO CÓDIGO-FONTE PELO USUÁRIO cobranca ===\n'
# Os timers (régua, índices) rodam via tsx como cobranca e precisam ler o fonte,
# que o git atualiza como root com umask restrito. Só leitura para o grupo.
chgrp -R "$grupo" server shared drizzle scripts package.json tsconfig.json
chmod -R g+rX,g-w server shared drizzle scripts package.json tsconfig.json
sudo -u cobranca head -c 1 server/db-reguas.ts >/dev/null
sudo -u cobranca head -c 1 server/email-service.ts >/dev/null
sudo -u cobranca head -c 1 server/chamados.ts >/dev/null
sudo -u cobranca head -c 1 server/portal-sindico.ts >/dev/null
sudo -u cobranca head -c 1 server/chamados-tarefas.ts >/dev/null
sudo -u cobranca head -c 1 server/regua-boletos.ts >/dev/null
sudo -u cobranca head -c 1 shared/reguas-padrao.ts >/dev/null
sudo -u cobranca head -c 1 server/evolution-service.ts >/dev/null
sudo -u cobranca head -c 1 server/job-whatsapp-fila.ts >/dev/null

printf '\n=== WEBHOOK ANTIGO (Z-API) DESATIVADO ===\n'
codigo="$(curl -s --max-time 10 -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:3000/api/webhook/whatsapp/0 || true)"
[ "$codigo" = 410 ] && echo 'Rota antiga da Z-API responde 410 (desativada), como esperado.' || echo "Aviso: rota antiga respondeu $codigo (esperado 410)."

conferir_env
sudo -u cobranca pm2 status 9>&-
printf '\n=== ATUALIZAÇÃO CONCLUÍDA ===\n'
printf 'Versão ativa: %s\nBackup: %s\nBuild anterior: %s/dist\n' "$versao" "$backup" "$anterior"
echo 'Nenhuma tabela alterada.'
echo 'PRÓXIMO PASSO: tela Configurar Instâncias → Conectar em cada número → ler o QR Code no celular.'
echo 'Depois: no celular, Aparelhos conectados → remover o aparelho antigo da Z-API; e cancelar a Z-API.'
echo 'Bot: tela Fluxos de Atendimento → Novo fluxo (modelo de cobrança) → Testar → ligar quando estiver bom.'
echo 'Para voltar o build anterior (se necessário): mv dist dist.falho && mv <Build anterior> dist && sudo -u cobranca pm2 restart cobranca --update-env'

bash "$root/scripts/status-luminus.sh" 9>&- || true
