#!/usr/bin/env bash
# Copia diaria de la base y las imágenes en $BACKUP_DIR/<AAAA-MM-DD>/, borra las copias viejas y,
# si hay destino (BACKUP_OFFSITE), envía la copia cifrada fuera del servidor. Lo corre el cron
# (deploy/cron/clic-moda); en el ensayo se corre a mano.
# shellcheck source=deploy/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

DAY_NAME=""
DAY_DIR=""

# Fija la carpeta del día (también cuando se carga este archivo con `source` y se llama una función a mano).
init_day() {
  validate_backup_settings
  DAY_NAME="${DAY_NAME:-$(date +%F)}"
  DAY_DIR="$BACKUP_DIR/$DAY_NAME"
}

# Las carpetas de copia (por fecha o antes-de-restaurar-*) con más de BACKUP_KEEP_DAYS días.
# Ninguna otra carpeta de BACKUP_DIR se toca; validate_backup_settings ya descartó rutas vacías o de sistema.
prune() {
  step "Borrar copias de más de $BACKUP_KEEP_DAYS días"
  [ -d "$BACKUP_DIR" ] || fail "BACKUP_DIR no existe: $BACKUP_DIR"
  find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d \
    \( -name '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' -o -name 'antes-de-restaurar-*' \) \
    -mmin +"$(keep_minutes)" -exec rm -rf {} +
}

# Destino con la forma usuario@equipo:/ruta; el equipo y la ruta van sin caracteres raros.
check_offsite() {
  case "$BACKUP_OFFSITE" in
    *[!A-Za-z0-9._@:/-]*) fail "BACKUP_OFFSITE tiene caracteres no permitidos: $BACKUP_OFFSITE" ;;
    ?*@?*:?*) ;;
    *) fail "BACKUP_OFFSITE debe ser usuario@equipo:/ruta: $BACKUP_OFFSITE" ;;
  esac
  local path="${BACKUP_OFFSITE#*:}"
  while [ "${#path}" -gt 1 ] && [ "${path%/}" != "$path" ]; do path="${path%/}"; done
  case "$path" in / | . | .. | */.. | ../* | */../*) fail "la ruta de BACKUP_OFFSITE no puede ser la raíz ni «..»: $path" ;; esac
  [ -n "$BACKUP_PASSPHRASE" ] || fail "BACKUP_PASSPHRASE está vacía: la copia externa va cifrada"
  [ -s deploy/offsite_key ] || fail "deploy/offsite_key está vacía: pon la llave SSH del destino"
}

# Cifra la carpeta del día, la sube con rsync y poda el destino por antigüedad (nunca en espejo).
# Todo corre dentro de `herramientas`; la llave se copia para darle permisos 600.
send_offsite() {
  init_day
  [ -n "$BACKUP_OFFSITE" ] || return 0
  step "Enviar la copia fuera del servidor"
  check_offsite
  if [ ! -s "$DAY_DIR/base.dump" ] || [ ! -s "$DAY_DIR/imagenes.tar.gz" ]; then
    fail "la copia de $DAY_NAME está vacía o incompleta: no se envía nada"
  fi
  # shellcheck disable=SC2016  # el guion va entre comillas simples a propósito: lo interpreta el contenedor
  tools sh -c '
    set -euo pipefail
    umask 077
    day="$1"
    file="/copias/clic-moda-$day.tar.enc"
    trap '\''rm -f "$file" /tmp/llave'\'' EXIT
    cp /llave /tmp/llave
    ssh_cmd="ssh -i /tmp/llave -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=/copias/.known_hosts"
    minutes="$2"
    host="${BACKUP_OFFSITE%%:*}"
    dir="${BACKUP_OFFSITE#*:}"
    tar -C /copias --exclude='*.parcial' -cf - "$day" |
      openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_PASSPHRASE -out "$file"
    rsync -a -e "$ssh_cmd" "$file" "$BACKUP_OFFSITE/"
    $ssh_cmd "$host" "find $dir -maxdepth 1 -name '\''clic-moda-*.tar.enc'\'' -mmin +$minutes -delete"
  ' sh "$DAY_NAME" "$(keep_minutes)" || fail "no se pudo enviar o podar la copia externa"
}

human_size() { du -h "$1" | cut -f1; }

report() {
  step "Resumen"
  echo "Copia del $DAY_NAME en $DAY_DIR"
  echo "  base.dump:        $(human_size "$DAY_DIR/base.dump")"
  echo "  imagenes.tar.gz:  $(human_size "$DAY_DIR/imagenes.tar.gz")"
  echo "  cuentas-borradas.log: $(human_size "$DAY_DIR/cuentas-borradas.log")"
  if [ -z "$BACKUP_OFFSITE" ]; then
    echo "AVISO: La copia no salió del servidor (BACKUP_OFFSITE está vacía)."
  else
    echo "  enviada a $BACKUP_OFFSITE"
  fi
}

main() {
  init_day
  step "Preparar la carpeta del día"
  umask 077
  mkdir -p "$DAY_DIR"
  step "Copiar la base"
  dump_database "$DAY_NAME"
  step "Copiar el registro de cuentas borradas"
  dump_erasures "$DAY_NAME"
  step "Copiar las imágenes"
  dump_images "$DAY_NAME"
  prune
  send_offsite
  report
}

# Con `source` (para llamar una función a mano, como en el ensayo) no se ejecuta main.
if [ "${BASH_SOURCE[0]}" = "$0" ]; then main "$@"; fi
