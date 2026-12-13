#!/usr/bin/env bash
# Instala a Evolution API (WhatsApp) na VPS, em Docker, ao lado do Luminus.
# Uso (root, na VPS), ANTES do deploy desta versão:
#   nohup bash /root/instalar-evolution-vps.sh > /root/instalar-evolution.log 2>&1 &
# O docker-compose é lido do main do GitHub (origin/main), então funciona mesmo
# com o código antigo ainda ativo na VPS.
#
# O que faz:
#  1. Instala o Docker se ainda não houver (Ubuntu/Debian: pacotes do sistema;
#     AlmaLinux/Rocky/RHEL: Docker CE do repositório oficial da Docker).
#  2. Cria /opt/evolution com o docker-compose do repositório e um .env com
#     chave da API e senha do Postgres geradas aqui (nunca exibidas).
#  3. Sobe Evolution + Postgres + Redis. A API só escuta em 127.0.0.1:8080.
#  4. Grava EVOLUTION_API_URL, EVOLUTION_API_KEY e EVOLUTION_WEBHOOK_BASE_URL no
#     .env do sistema (só acrescenta o que falta; backup antes).
#  5. Cria a pasta das mídias do WhatsApp (/var/lib/luminus/whatsapp-midia).
#
# Não reinicia o sistema e não mexe no banco do Luminus. Pode ser repetido:
# reaproveita as senhas já geradas e não duplica nada.
set +x
set -euo pipefail
umask 077

app=/var/www/cobranca
evo=/opt/evolution
midia=/var/lib/luminus/whatsapp-midia
dominio=luminus.gomesesilvaadv.com.br
cabecalho=''

finalizar() {
  rc=$?
  trap - EXIT
  [ -z "$cabecalho" ] || rm -f "$cabecalho"
  if [ "$rc" -ne 0 ]; then
    printf '\nFALHA: pare e envie a mensagem (sem senhas). Não repita o roteiro inteiro.\n'
    echo 'O sistema (PM2) não foi reiniciado e o banco do Luminus não foi alterado.'
  fi
  exit "$rc"
}
trap finalizar EXIT

# Esconde qualquer senha que apareça em log (URLs de banco e chaves).
mascarar() { sed -E 's#(postgres(ql)?://[^:/@]+:)[^@]+@#\1***@#g; s#(apikey|AUTHENTICATION_API_KEY|POSTGRES_PASSWORD)([=: "]+)[^ ",]+#\1\2***#gI'; }

printf '\n=== VERIFICAÇÃO INICIAL ===\n'
[ "$(id -u)" = 0 ] || { echo 'Execute como root na VPS.'; exit 1; }
cd "$app"
[ "$(pwd -P)" = "$app" ] || { echo 'Diretório diferente do aprovado.'; exit 1; }
test -f .env && test -s .env && test ! -L .env
id cobranca >/dev/null
for cmd in git openssl curl node grep sed ss; do command -v "$cmd" >/dev/null || { echo "Comando ausente: $cmd"; exit 1; }; done
. /etc/os-release
familia=''
case " ${ID:-} ${ID_LIKE:-} " in
  *" ubuntu "*|*" debian "*) familia=debian ;;
  *" rhel "*|*" fedora "*|*" centos "*|*" almalinux "*|*" rocky "*) familia=rhel ;;
  *) echo "Sistema ${ID:-?} não previsto neste roteiro. Pare aqui."; exit 1;;
esac
printf 'Sistema: %s %s (%s)\n' "${NAME:-?}" "${VERSION_ID:-?}" "$familia"
mem="$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)"
disco="$(df -Pm / | awk 'NR==2{print $4}')"
printf 'Memória disponível: %s MB · disco livre: %s MB\n' "$mem" "$disco"
[ "$disco" -ge 3000 ] || { echo 'Menos de 3 GB livres no disco. Libere espaço antes.'; exit 1; }
[ "$mem" -ge 600 ] || { echo 'Menos de 600 MB de memória livre. Pare para revisão.'; exit 1; }
if ss -ltnH 'sport = :8080' | grep -q . && ! docker ps --format '{{.Names}}' 2>/dev/null | grep -q '^luminus-evolution-'; then
  echo 'A porta 8080 já está em uso por outro programa. Pare para revisão.'; exit 1
fi

printf '\n=== DOCKER ===\n'
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  if [ "$familia" = debian ]; then
    echo 'Instalando Docker pelos pacotes do sistema (docker.io + compose)...'
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -q
    apt-get install -y -q docker.io
    apt-get install -y -q docker-compose-v2 || apt-get install -y -q docker-compose-plugin
  else
    # AlmaLinux/Rocky/RHEL: Docker CE pelo repositório oficial da Docker.
    echo 'Instalando Docker CE pelo repositório oficial (download.docker.com)...'
    curl -fsSL --max-time 30 https://download.docker.com/linux/rhel/docker-ce.repo -o /etc/yum.repos.d/docker-ce.repo
    grep -q '^baseurl=https://download.docker.com/' /etc/yum.repos.d/docker-ce.repo || { echo 'Repositório da Docker inesperado. Pare para revisão.'; exit 1; }
    # "podman-docker" é só um atalho do comando docker para o Podman e conflita com o Docker.
    if rpm -q podman-docker >/dev/null 2>&1; then dnf -y remove podman-docker; fi
    dnf -y install docker-ce docker-ce-cli containerd.io docker-compose-plugin
  fi
fi
# O Docker precisa do comando iptables para a rede dos contêineres; o AlmaLinux 10 não o traz.
if [ "$familia" = rhel ] && ! command -v iptables >/dev/null; then
  echo 'Instalando iptables-nft (exigido pelo Docker)...'
  dnf -y install iptables-nft
  systemctl reset-failed docker 2>/dev/null || true
fi
systemctl enable --now docker
docker --version
docker compose version

printf '\n=== /opt/evolution ===\n'
install -d -m 700 -o root -g root "$evo"
git fetch -q origin main
compose="$(git show origin/main:scripts/evolution/docker-compose.yml 2>/dev/null)" || { echo 'docker-compose da Evolution ainda não está no main do GitHub (o PR foi aprovado?). Pare aqui.'; exit 1; }
printf '%s\n' "$compose" > "$evo/docker-compose.yml"
chmod 600 "$evo/docker-compose.yml"
if [ ! -s "$evo/.env" ]; then
  chave="$(openssl rand -hex 32)"
  senha="$(openssl rand -hex 24)"
  {
    printf '# Gerado por instalar-evolution-vps.sh em %s. Não compartilhe este arquivo.\n' "$(date '+%F %T')"
    printf 'AUTHENTICATION_API_KEY=%s\n' "$chave"
    printf 'POSTGRES_PASSWORD=%s\n' "$senha"
    printf 'DATABASE_CONNECTION_URI=postgresql://evolution:%s@postgres:5432/evolution?schema=evolution_api\n' "$senha"
  } > "$evo/.env"
  unset chave senha
  chmod 600 "$evo/.env"
  echo 'Senhas geradas e guardadas em /opt/evolution/.env (não exibidas).'
else
  echo 'Reaproveitando as senhas já existentes em /opt/evolution/.env.'
fi
grep -q '^AUTHENTICATION_API_KEY=[0-9a-f]\{64\}$' "$evo/.env" || { echo '/opt/evolution/.env sem chave válida. Pare para revisão.'; exit 1; }

printf '\n=== SUBINDO A EVOLUTION ===\n'
cd "$evo"
docker compose pull -q
docker compose up -d
ok=0
for t in $(seq 1 60); do
  if [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:8080/ || true)" = 200 ]; then ok=1; break; fi
  sleep 3
done
if [ "$ok" != 1 ]; then
  echo 'A Evolution não respondeu em 3 minutos. Últimas linhas do log (senhas escondidas):'
  docker compose logs --tail 40 evolution-api 2>&1 | mascarar
  exit 1
fi
cabecalho="$(mktemp)"
printf 'apikey: %s\n' "$(sed -n 's/^AUTHENTICATION_API_KEY=//p' .env)" > "$cabecalho"
codigo="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -H @"$cabecalho" http://127.0.0.1:8080/instance/fetchInstances)"
[ "$codigo" = 200 ] || { echo "A Evolution respondeu $codigo com a chave gerada. Pare para revisão."; exit 1; }
echo 'Evolution respondendo em 127.0.0.1:8080 e aceitando a chave.'
if curl -s -o /dev/null --max-time 5 "http://$(hostname -I | awk '{print $1}'):8080/" 2>/dev/null; then
  echo 'ATENÇÃO: a porta 8080 respondeu pelo IP da VPS. Pare para revisão.'; exit 1
fi
echo 'Porta 8080 não está exposta pelo IP público.'

printf '\n=== EVOLUTION ALCANÇA O SISTEMA (webhook) ===\n'
saida="$(docker compose exec -T evolution-api node -e "fetch('https://$dominio/login-admin').then(r=>console.log('HTTP',r.status)).catch(e=>console.log('ERRO',e.cause?.code||e.message))" 2>&1 || true)"
echo "$saida" | mascarar
echo "$saida" | grep -q 'HTTP 200' || { echo "A Evolution não conseguiu abrir https://$dominio. O webhook não chegaria. Pare para revisão."; exit 1; }

printf '\n=== .env DO SISTEMA ===\n'
cd "$app"
mkdir -p /var/backups/cobranca
copia="/var/backups/cobranca/env-antes-evolution-$(date +%F-%H%M%S)"
cp -p .env "$copia"; chmod 600 "$copia"
chave_evo="$(sed -n 's/^AUTHENTICATION_API_KEY=//p' "$evo/.env")"
atual="$(node -e 'const e=require("dotenv").parse(require("fs").readFileSync(".env","utf8"));process.stdout.write(e.EVOLUTION_API_KEY||"")')"
if [ -n "$atual" ] && [ "$atual" != "$chave_evo" ]; then
  unset chave_evo atual
  echo 'O .env do sistema já tem outra EVOLUTION_API_KEY. Pare para revisão (nada alterado).'; exit 1
fi
acrescentar() { # nome valor — só se ainda não existir
  if ! grep -q "^$1=" .env; then
    [ -z "$(tail -c1 .env)" ] || printf '\n' >> .env
    printf '%s=%s\n' "$1" "$2" >> .env
    echo "Acrescentado: $1"
  else
    echo "Já existia: $1 (mantido)"
  fi
}
acrescentar EVOLUTION_API_URL http://127.0.0.1:8080
acrescentar EVOLUTION_API_KEY "$chave_evo"
acrescentar EVOLUTION_WEBHOOK_BASE_URL "https://$dominio"
unset chave_evo atual
echo "Backup do .env anterior: $copia"

printf '\n=== PASTA DAS MÍDIAS ===\n'
install -d -m 755 -o root -g root /var/lib/luminus
install -d -m 750 -o cobranca -g "$(id -gn cobranca)" "$midia"
sudo -u cobranca test -w "$midia"
echo "Mídias do WhatsApp em $midia"

printf '\n=== EVOLUTION INSTALADA ===\n'
docker compose -f "$evo/docker-compose.yml" ps --format 'table {{.Service}}\t{{.Status}}'
echo 'O sistema ainda usa o código antigo até o deploy desta versão.'
echo 'Próximo passo: rodar o deploy (deploy-evolution-bot-vps.sh) e depois, na tela'
echo 'Configurar Instâncias, clicar em Conectar em cada número e ler o QR Code.'
