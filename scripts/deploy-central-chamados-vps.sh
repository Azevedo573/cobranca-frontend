#!/usr/bin/env bash
# Deploy: Central de Chamados (migração 0111: só tabelas novas) + e-mails enviados/comprovante (0110, se ainda não aplicada).
# Uso (root, na VPS):  bash deploy-central-chamados-vps.sh <commit-alvo-no-main>
# Mesmo padrão dos roteiros anteriores: backup (aplicação + banco), build isolado,
# troca reversível do dist, restart PM2, verificação HTTP.
# Migrações idempotentes: 0110 acrescenta colunas/índices em emailsEnviados; 0111 cria chamados,
# chamadoMensagens e chamadoAnexos. Nada existente é apagado ou alterado.
set +x
set -euo pipefail
umask 077

root=/var/www/cobranca
base=903193c5de56e701d3231950727f185b2d68a51e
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
    echo 'As migrações 0110/0111 só acrescentam colunas e tabelas novas. Não restaure o banco automaticamente.'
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
git merge-base --is-ancestor "$base" HEAD || { echo 'Código da VPS anterior/divergente do esperado. Pare para revisão.'; exit 1; }
git merge-base --is-ancestor HEAD "$versao" || { echo 'Código da VPS posterior/divergente do alvo. Pare para revisão.'; exit 1; }
dependencias="$(git diff --name-only HEAD "$versao" -- package.json pnpm-lock.yaml)"
[ -z "$dependencias" ] || { printf 'Dependências mudaram; este roteiro não instala pacotes:\n%s\n' "$dependencias"; exit 1; }
# Só as migrações 0110 e 0111 são permitidas; qualquer outra mudança estrutural pede outro roteiro.
estrutura="$(git diff --name-only HEAD "$versao" -- drizzle | grep -v -x -e drizzle/0110_flowery_morph.sql -e drizzle/meta/0110_snapshot.json -e drizzle/0111_silent_pandemic.sql -e drizzle/meta/0111_snapshot.json -e drizzle/meta/_journal.json -e drizzle/schema.ts || true)"
[ -z "$estrutura" ] || { printf 'Mudança de banco não prevista neste roteiro:\n%s\n' "$estrutura"; exit 1; }
printf 'Commits que entram:\n'; git log --oneline "HEAD..$versao" | cut -c1-120

printf '\n=== BACKUP DA APLICAÇÃO ===\n'
mkdir -p /var/backups/cobranca
backup="$(mktemp -d /var/backups/cobranca/central-chamados-$(date +%F-%H%M%S)-XXXXXX)"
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

printf '\n=== MIGRAÇÃO 0110 (emailsEnviados, só acréscimos; nada a fazer se já aplicada) ===\n'
node scripts/aplicar-migracao-0110-emails.mjs 9>&- | tee "$backup/migracao-0110.log"
grep -q MIGRACAO_0110_OK "$backup/migracao-0110.log"
conferir_env

printf '\n=== MIGRAÇÃO 0111 (Central de Chamados: só tabelas novas) ===\n'
node scripts/aplicar-migracao-0111-chamados.mjs 9>&- | tee "$backup/migracao-0111.log"
grep -q MIGRACAO_0111_OK "$backup/migracao-0111.log"
conferir_env

printf '\n=== COMPILAÇÃO ISOLADA ===\n'
stage="$(mktemp -d "$root/.build-central-chamados-XXXXXX")"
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
anterior="$(mktemp -d "$root/.dist-anterior-central-chamados-XXXXXX")"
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

conferir_env
sudo -u cobranca pm2 status 9>&-
printf '\n=== ATUALIZAÇÃO CONCLUÍDA ===\n'
printf 'Versão ativa: %s\nBackup: %s\nBuild anterior: %s/dist\n' "$versao" "$backup" "$anterior"
echo 'Migrações 0110/0111 aplicadas (colunas em emailsEnviados e tabelas novas de chamados). Nenhuma cobrança, acordo ou boleto alterado pelo roteiro.'
echo 'Para voltar o build anterior (se necessário): mv dist dist.falho && mv <Build anterior> dist && sudo -u cobranca pm2 restart cobranca --update-env'
