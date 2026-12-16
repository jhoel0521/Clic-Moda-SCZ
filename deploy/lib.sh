#!/usr/bin/env bash
# shellcheck disable=SC2317  # las funciones las llaman los scripts que cargan este archivo
# Encabezado común de los scripts de deploy/: se carga con `. "$(dirname "$0")/lib.sh"`.
# Deja el directorio en la raíz del repo, lee deploy/.env y define compose, tools, step y fail.
# `-E` hace que la trampa ERR también valga dentro de las funciones.
set -Eeuo pipefail
# En Git Bash evita que las rutas de los contenedores se conviertan en rutas de Windows.
export MSYS_NO_PATHCONV=1

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

STEP="iniciar"
step() {
  STEP="$1"
  echo "==> $1"
}

# Detiene el script diciendo en qué paso. Un script puede definir `on_failure` para deshacer lo hecho.
# OJO: `set -e` no actúa dentro de una función llamada en un `if` o con `||`: allí hay que usar `|| fail`.
# Escribe en la salida de error sin que un fallo de escritura (una terminal que ya no existe) corte el camino de falla.
say() { echo "$@" >&2 || true; }

fail() {
  set +e
  trap - ERR INT TERM HUP
  say "ERROR en el paso «$STEP»: $*"
  if declare -F on_failure > /dev/null; then on_failure || true; fi
  exit 1
}
# shellcheck disable=SC2154  # rc se asigna dentro de la propia trampa
trap 'rc=$?; fail "un comando terminó con error (código $rc, línea ${BASH_LINENO[0]} de ${BASH_SOURCE[1]##*/})"' ERR
# Ctrl-C o una sesión SSH cortada pasan por el mismo camino que un error (y por on_failure, una sola vez).
trap 'fail "interrumpido por una señal"' INT TERM HUP

compose() { docker compose -f docker-compose.prod.yml --env-file deploy/.env "$@"; }
tools() { compose run --rm -T herramientas "$@"; }

load_env() {
  [ -f deploy/.env ] || fail "no existe deploy/.env (copia deploy/.env.example y complétalo)"
  if grep -q $'\r' deploy/.env; then fail "deploy/.env tiene saltos de línea de Windows (CRLF)"; fi
  set -a
  # shellcheck disable=SC1091
  . deploy/.env
  set +a
}

# Ninguna ruta vacía, relativa, con «..» o de sistema llega a un `rm -rf` o `find -delete`.
validate_backup_dir() {
  local dir="${BACKUP_DIR:-}"
  [ -n "$dir" ] || fail "BACKUP_DIR está vacía"
  case "$dir" in
    *..*) fail "BACKUP_DIR no puede contener «..»: $dir" ;;
    /* | [A-Za-z]:/* | [A-Za-z]:\\*) ;;
    *) fail "BACKUP_DIR debe ser una ruta absoluta: $dir" ;;
  esac
  while [ "${#dir}" -gt 1 ] && [ "${dir%/}" != "$dir" ]; do dir="${dir%/}"; done
  case "$dir" in
    / | [A-Za-z]: | [A-Za-z]:/ | /bin | /boot | /dev | /etc | /home | /lib | /lib64 | /opt | /proc | /root | /run | /sbin | /srv | /sys | /tmp | /usr | /var | /var/backups)
      fail "BACKUP_DIR apunta a una carpeta del sistema: $dir" ;;
  esac
  BACKUP_DIR="$dir"
}

validate_backup_settings() {
  validate_backup_dir
  BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
  case "$BACKUP_KEEP_DAYS" in
    '' | *[!0-9]* | 0) fail "BACKUP_KEEP_DAYS debe ser un número entero mayor que 0: $BACKUP_KEEP_DAYS" ;;
  esac
  case "${DB_USER:-}" in '' | *[!A-Za-z0-9_]* | [0-9]*) fail "DB_USER solo admite letras, números y _" ;; esac
  case "${DB_NAME:-}" in '' | *[!A-Za-z0-9_]* | [0-9]*) fail "DB_NAME solo admite letras, números y _" ;; esac
  BACKUP_OFFSITE="${BACKUP_OFFSITE:-}"
  BACKUP_PASSPHRASE="${BACKUP_PASSPHRASE:-}"
  export BACKUP_DIR BACKUP_KEEP_DAYS BACKUP_OFFSITE BACKUP_PASSPHRASE
}

# Nombre de una carpeta de copia bajo BACKUP_DIR: solo letras, números, punto, guion y guion bajo.
check_name() {
  case "$1" in '' | *[!A-Za-z0-9._-]* | . | ..) fail "nombre de carpeta no válido: $1" ;; esac
}

# Minutos desde los que una copia se borra: con una corrida diaria, al cumplir BACKUP_KEEP_DAYS días
# (la copia de hace 14 días tiene 20160 minutos; el umbral es de 19440, así que ya no está, y la de
# hace 13 días tiene 18720 y sigue). Con 1 día el umbral es de 720 y la recién hecha no se borra.
keep_minutes() { echo $((BACKUP_KEEP_DAYS * 1440 - 720)); }

# Volcado de la base en $BACKUP_DIR/<nombre>/base.dump. Se escribe en base.dump.parcial y solo se mueve
# al nombre final cuando se pudo leer: una corrida que falla no pisa la copia buena del mismo día.
dump_database() {
  local name="$1"
  check_name "$name"
  local dest="$BACKUP_DIR/$name/base.dump"
  local part="$dest.parcial"
  rm -f "$part"
  compose exec -T postgres pg_dump -U "$DB_USER" -Fc "$DB_NAME" > "$part" || { rm -f "$part"; fail "pg_dump no terminó bien"; }
  [ -s "$part" ] || { rm -f "$part"; fail "el volcado de la base quedó vacío"; }
  compose exec -T postgres pg_restore --list < "$part" > /dev/null || { rm -f "$part"; fail "pg_restore no puede leer el volcado"; }
  mv -f "$part" "$dest"
}

# Imágenes en $BACKUP_DIR/<nombre>/imagenes.tar.gz, también por un .parcial que se comprueba con gzip -t.
# tar sale con 1 si un archivo cambió mientras lo leía (una foto subida a esa hora): no es un error.
dump_images() {
  local name="$1"
  check_name "$name"
  # shellcheck disable=SC2016  # el guion va entre comillas simples a propósito: lo interpreta el contenedor
  tools sh -c '
    umask 077
    rm -f "$1.parcial"
    tar -cz -C /datos/imagenes . > "$1.parcial"
    rc=$?
    if [ "$rc" -gt 1 ] || ! gzip -t "$1.parcial"; then rm -f "$1.parcial"; exit 1; fi
    mv -f "$1.parcial" "$1"
  ' sh "/copias/$name/imagenes.tar.gz" || fail "no se pudo copiar y comprobar el archivo de imágenes"
}

# Registro de cuentas borradas (volumen `registro`) en $BACKUP_DIR/<nombre>/cuentas-borradas.log. Se lee desde
# `herramientas`, no desde la API: la copia no depende de que la API esté corriendo. Si el archivo todavía no
# existe, se guarda uno vacío y la copia sigue.
dump_erasures() {
  local name="$1"
  check_name "$name"
  # shellcheck disable=SC2016  # el guion va entre comillas simples a propósito: lo interpreta el contenedor
  tools sh -c '
    umask 077
    src=/datos/registro/cuentas-borradas.log
    rm -f "$1.parcial"
    if [ -f "$src" ]; then
      cat "$src" > "$1.parcial" || { rm -f "$1.parcial"; exit 1; }
    else
      : > "$1.parcial"
    fi
    mv -f "$1.parcial" "$1"
  ' sh "/copias/$name/cuentas-borradas.log" || fail "no se pudo copiar el registro de cuentas borradas"
}

run_migrations() {
  compose run --rm api node node_modules/typeorm/cli.js migration:run \
    -d dist/shared/infrastructure/database/data-source.js
}

load_env
