#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${WIDE_REPO_URL:-https://github.com/vakaka1/wide.git}"
DEFAULT_INSTALL_DIR="/opt/wide"
if [ -d "$PWD/client" ] && [ -d "$PWD/server" ]; then
  DEFAULT_INSTALL_DIR="$PWD"
fi

INSTALL_DIR="${WIDE_INSTALL_DIR:-}"
ACCESS_MODE="${WIDE_ACCESS_MODE:-}"
DOMAIN="${WIDE_DOMAIN:-}"
APP_PORT="${WIDE_PORT:-${PORT:-3001}}"
JWT_SECRET="${JWT_SECRET:-}"
PM2_NAME="${WIDE_PM2_NAME:-wide}"
RUN_USER="${SUDO_USER:-$(id -un)}"
RUN_HOME="$(eval echo "~$RUN_USER")"
SERVER_HOST="0.0.0.0"
PUBLIC_URL=""
APT_UPDATED=0

log() {
  printf '\033[1;34m[WIDE]\033[0m %s\n' "$1"
}

warn() {
  printf '\033[1;33m[WIDE]\033[0m %s\n' "$1"
}

fail() {
  printf '\033[1;31m[WIDE]\033[0m %s\n' "$1" >&2
  exit 1
}

need_command() {
  command -v "$1" >/dev/null 2>&1 || return 1
}

as_root() {
  if [ "$(id -u)" -eq 0 ]; then
    "$@"
  else
    sudo "$@"
  fi
}

as_run_user() {
  if [ "$(id -un)" = "$RUN_USER" ]; then
    "$@"
  else
    sudo -H -u "$RUN_USER" "$@"
  fi
}

prompt() {
  local var_name="$1"
  local label="$2"
  local default_value="$3"
  local value

  if [ -n "${!var_name:-}" ]; then
    return
  fi

  if [ -t 0 ]; then
    read -r -p "$label [$default_value]: " value
    printf -v "$var_name" '%s' "${value:-$default_value}"
  else
    printf -v "$var_name" '%s' "$default_value"
  fi
}

apt_update_once() {
  if [ "$APT_UPDATED" -eq 0 ]; then
    log "Обновляю apt index"
    as_root apt-get update
    APT_UPDATED=1
  fi
}

apt_install() {
  apt_update_once
  as_root env DEBIAN_FRONTEND=noninteractive apt-get install -y "$@"
}

node_major() {
  node -p "Number(process.versions.node.split('.')[0])" 2>/dev/null || printf '0'
}

install_nodejs() {
  if need_command node && [ "$(node_major)" -ge 20 ] && need_command npm; then
    log "Node.js $(node -v) уже установлен"
    return
  fi

  log "Устанавливаю Node.js 20"
  apt_install ca-certificates curl gnupg
  as_root install -d -m 0755 /etc/apt/keyrings
  as_root rm -f /etc/apt/keyrings/nodesource.gpg
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | as_root gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_20.x nodistro main" | as_root tee /etc/apt/sources.list.d/nodesource.list >/dev/null
  APT_UPDATED=0
  apt_install nodejs
}

install_system_dependencies() {
  if ! need_command apt-get; then
    fail "Автоустановка системных пакетов поддерживает Debian/Ubuntu с apt-get"
  fi

  if [ "$(id -u)" -ne 0 ] && ! need_command sudo; then
    fail "Нужен root или установленный sudo"
  fi

  apt_install ca-certificates curl gnupg git nginx docker.io build-essential python3 make g++
  install_nodejs

  log "Устанавливаю pm2"
  as_root npm install -g pm2

  log "Включаю Docker"
  as_root systemctl enable --now docker
  if [ "$RUN_USER" != "root" ]; then
    as_root usermod -aG docker "$RUN_USER"
  fi
}

generate_secret() {
  if need_command openssl; then
    openssl rand -hex 32
  else
    node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  fi
}

detect_ip() {
  hostname -I 2>/dev/null | awk '{print $1}'
}

configure_access_mode() {
  prompt INSTALL_DIR "Папка проекта на сервере" "$DEFAULT_INSTALL_DIR"

  if [ -z "$ACCESS_MODE" ]; then
    if [ -t 0 ]; then
      printf '\nРежим доступа:\n'
      printf '  1) domain    - домен через nginx на 80 порту\n'
      printf '  2) public    - IP + PORT наружу без nginx proxy\n'
      printf '  3) localhost - только 127.0.0.1:%s\n' "$APP_PORT"
      read -r -p "Выберите режим [domain]: " mode_choice
      case "${mode_choice:-domain}" in
        1|domain) ACCESS_MODE="domain" ;;
        2|public) ACCESS_MODE="public" ;;
        3|localhost) ACCESS_MODE="localhost" ;;
        *) fail "Неизвестный режим доступа: $mode_choice" ;;
      esac
    else
      ACCESS_MODE="domain"
    fi
  fi

  case "$ACCESS_MODE" in
    domain)
      prompt DOMAIN "Домен" "wide.example.com"
      SERVER_HOST="127.0.0.1"
      PUBLIC_URL="http://$DOMAIN"
      ;;
    public)
      SERVER_HOST="0.0.0.0"
      PUBLIC_URL="http://$(detect_ip):$APP_PORT"
      ;;
    localhost)
      SERVER_HOST="127.0.0.1"
      PUBLIC_URL="http://127.0.0.1:$APP_PORT"
      ;;
    *)
      fail "WIDE_ACCESS_MODE должен быть domain, public или localhost"
      ;;
  esac
}

prepare_project_directory() {
  if [ -d "$INSTALL_DIR/client" ] && [ -d "$INSTALL_DIR/server" ]; then
    log "Использую существующую папку проекта: $INSTALL_DIR"
    return
  fi

  if [ -e "$INSTALL_DIR" ] && [ -n "$(find "$INSTALL_DIR" -mindepth 1 -maxdepth 1 2>/dev/null | head -n 1)" ]; then
    fail "Папка $INSTALL_DIR существует и не похожа на WIDE. Укажите пустую папку через WIDE_INSTALL_DIR"
  fi

  log "Клонирую $REPO_URL в $INSTALL_DIR"
  as_root mkdir -p "$INSTALL_DIR"
  as_root chown "$RUN_USER":"$RUN_USER" "$INSTALL_DIR"
  as_run_user git clone "$REPO_URL" "$INSTALL_DIR"
}

install_app_dependencies() {
  log "Устанавливаю backend dependencies"
  cd "$INSTALL_DIR/server"
  as_run_user npm ci

  log "Устанавливаю frontend dependencies"
  cd "$INSTALL_DIR/client"
  as_run_user npm ci
}

write_env() {
  cd "$INSTALL_DIR/server"
  mkdir -p data projects user-data

  if [ -z "$JWT_SECRET" ]; then
    JWT_SECRET="$(generate_secret)"
  fi

  if [ -f .env ]; then
    cp .env ".env.backup.$(date +%Y%m%d%H%M%S)"
    warn "Существующий server/.env сохранен в backup и будет обновлен"
  fi

  cat > .env <<EOF
DATABASE_URL="file:../data/wide.db"
JWT_SECRET="$JWT_SECRET"
HOST=$SERVER_HOST
PORT=$APP_PORT
EOF
  as_root chown -R "$RUN_USER":"$RUN_USER" .env data projects user-data
}

setup_database_and_build() {
  cd "$INSTALL_DIR/server"
  log "Генерирую Prisma Client"
  as_run_user npx prisma generate

  log "Применяю Prisma schema к SQLite"
  as_run_user npx prisma db push

  cd "$INSTALL_DIR/client"
  log "Собираю frontend"
  as_run_user npm run build
}

configure_nginx() {
  if [ "$ACCESS_MODE" != "domain" ]; then
    log "nginx установлен, proxy-конфиг не нужен для режима $ACCESS_MODE"
    return
  fi

  log "Настраиваю nginx для $DOMAIN"
  as_root tee /etc/nginx/sites-available/wide.conf >/dev/null <<EOF
server {
    listen 80;
    server_name $DOMAIN;

    location / {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF

  as_root ln -sf /etc/nginx/sites-available/wide.conf /etc/nginx/sites-enabled/wide.conf
  if [ -L /etc/nginx/sites-enabled/default ]; then
    as_root rm -f /etc/nginx/sites-enabled/default
  fi
  as_root nginx -t
  as_root systemctl enable --now nginx
  as_root systemctl reload nginx
}

configure_firewall() {
  if ! need_command ufw; then
    return
  fi

  if ! as_root ufw status | grep -q "Status: active"; then
    return
  fi

  if [ "$ACCESS_MODE" = "domain" ]; then
    log "Открываю HTTP в ufw"
    as_root ufw allow 80/tcp
  elif [ "$ACCESS_MODE" = "public" ]; then
    log "Открываю порт $APP_PORT/tcp в ufw"
    as_root ufw allow "$APP_PORT/tcp"
  fi
}

start_pm2() {
  log "Запускаю WIDE через pm2"
  cd "$INSTALL_DIR/server"

  as_run_user pm2 delete "$PM2_NAME" >/dev/null 2>&1 || true

  if [ "$RUN_USER" != "root" ] && id -nG "$RUN_USER" | grep -qw docker; then
    sudo -H -u "$RUN_USER" sg docker -c "cd '$INSTALL_DIR/server' && pm2 start index.js --name '$PM2_NAME'"
  else
    as_run_user pm2 start index.js --name "$PM2_NAME"
  fi

  as_run_user pm2 save

  log "Настраиваю автозапуск pm2"
  if [ "$RUN_USER" = "root" ]; then
    as_root env PATH="$PATH" pm2 startup systemd -u root --hp /root >/dev/null || true
  else
    as_root env PATH="$PATH" pm2 startup systemd -u "$RUN_USER" --hp "$RUN_HOME" >/dev/null || true
  fi

  as_run_user pm2 save
}

main() {
  configure_access_mode
  install_system_dependencies
  prepare_project_directory
  install_app_dependencies
  write_env
  setup_database_and_build
  configure_nginx
  configure_firewall
  start_pm2

  cat <<EOF

WIDE установлен и запущен.

Адрес:
  $PUBLIC_URL

PM2:
  pm2 status
  pm2 logs $PM2_NAME

Папка проекта:
  $INSTALL_DIR

EOF
}

main "$@"
