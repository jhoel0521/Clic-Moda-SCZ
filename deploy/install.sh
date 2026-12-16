#!/usr/bin/env bash
# Instala o actualiza la tienda: construye, migra, levanta y crea el primer Gerente.
# Sirve para la primera vez y para cada actualización (git pull y de nuevo este script).
# Uso: deploy/install.sh [--sin-construir]
# shellcheck source=deploy/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

REQUIRED=(SHOP_DOMAIN ADMIN_DOMAIN ACME_EMAIL DB_USER DB_NAME DB_PASSWORD AUTH_JWT_KEY
  INITIAL_MANAGER_EMAIL INITIAL_MANAGER_PASSWORD BACKUP_DIR)

# Las variables se revisan antes de llamar a Docker.
check_env() {
  step "Revisar deploy/.env"
  local name missing=()
  for name in "${REQUIRED[@]}"; do
    [ -n "${!name:-}" ] || missing+=("$name")
  done
  if [ -n "${BACKUP_OFFSITE:-}" ] && [ -z "${BACKUP_PASSPHRASE:-}" ]; then
    missing+=("BACKUP_PASSPHRASE (obligatoria si BACKUP_OFFSITE no está vacía)")
  fi
  if [ "${#missing[@]}" -gt 0 ]; then
    fail "faltan en deploy/.env: ${missing[*]}"
  fi
  validate_backup_settings
}

# Docker y el complemento compose v2.30 o más.
check_tools() {
  step "Revisar Docker"
  command -v docker > /dev/null || fail "docker no está instalado"
  local version major minor
  version="$(docker compose version --short 2> /dev/null)" || fail "falta el complemento «docker compose»"
  version="${version#v}"
  major="${version%%.*}"
  minor="${version#*.}"
  minor="${minor%%.*}"
  if [ "$major" -lt 2 ] || { [ "$major" -eq 2 ] && [ "$minor" -lt 30 ]; }; then
    fail "docker compose $version es muy viejo: hace falta la v2.30 o más"
  fi
}

prepare_dirs() {
  step "Preparar carpetas"
  mkdir -p "$BACKUP_DIR" || fail "no se pudo crear $BACKUP_DIR (¿falta sudo?)"
  chmod 700 "$BACKUP_DIR" || echo "AVISO: no se pudo dejar $BACKUP_DIR con permisos 700."
  # Montar un archivo que no existe crearía una carpeta: la llave se crea vacía.
  [ ! -d deploy/offsite_key ] || fail "deploy/offsite_key es una carpeta: bórrala y vuelve a correr"
  if [ ! -e deploy/offsite_key ]; then
    : > deploy/offsite_key
    chmod 600 deploy/offsite_key
  fi
}

# El perfil `herramientas` se nombra a propósito: sin él, `compose build` omite esa imagen y quedaría
# sin construir hasta la primera copia de las 3:15 (y sin actualizarse nunca).
build() {
  step "Construir las imágenes"
  compose --profile herramientas build
}

# Con --sin-construir las cuatro imágenes propias deben existir ya (construidas aquí o cargadas con docker load).
check_images() {
  step "Revisar las imágenes ya construidas"
  local image
  for image in clic-moda-shop clic-moda-admin clic-moda-api clic-moda-herramientas; do
    docker image inspect "$image:prod" > /dev/null 2>&1 ||
      fail "falta la imagen $image:prod: constrúyela con deploy/install.sh o cárgala con docker load"
  done
}

migrate() {
  step "Migraciones de la base"
  compose up -d --wait postgres
  run_migrations
}

start() {
  step "Levantar los servicios"
  compose up -d --wait
}

seed_manager() {
  step "Primer Gerente"
  compose run --rm api node dist/identity/infrastructure/cli/seed-manager.js
}

warn_backups() {
  step "Avisos de copias"
  if [ "$(uname -s)" = "Linux" ] && [ ! -f /etc/cron.d/clic-moda ]; then
    echo "AVISO: falta /etc/cron.d/clic-moda: sin él no hay copia diaria (sudo cp deploy/cron/clic-moda /etc/cron.d/clic-moda)."
  fi
  if [ -z "${BACKUP_OFFSITE:-}" ]; then
    echo "AVISO: BACKUP_OFFSITE está vacía: la copia no sale del servidor."
  fi
}

main() {
  local skip_build=0
  case "${1:-}" in
    '') ;;
    --sin-construir) skip_build=1 ;;
    *) fail "opción desconocida: $1 (uso: deploy/install.sh [--sin-construir])" ;;
  esac
  check_env
  check_tools
  prepare_dirs
  if [ "$skip_build" -eq 0 ]; then build; else check_images; fi
  migrate
  start
  seed_manager
  warn_backups
  echo "Listo en $((SECONDS / 60)) min $((SECONDS % 60)) s"
}

main "$@"
