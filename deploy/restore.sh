#!/usr/bin/env bash
# Restaura la copia de una fecha sin tocar la base viva hasta que la copia cargó completa.
# Uso: deploy/restore.sh <AAAA-MM-DD> [--si]
#   Sin --si: dice qué reemplaza y no cambia nada.
#   Con --si: guarda el estado actual, carga la copia en una base aparte, y solo entonces cambia de base.
# shellcheck source=deploy/lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

DATE=""
SRC=""
PENDING_ERASURES=0 # el registro de la copia aún no se unió al del servidor
APPS_STOPPED=0   # la tienda, el panel y la API están detenidos
TOUCHED=0        # ya se empezó a cambiar algo (antes no hay nada que deshacer)
SAVED=""         # carpeta con el estado anterior
SAVED_OK=0       # esa carpeta quedó completa (base e imágenes)
COMMITTED=0      # las migraciones sobre la copia terminaron: ya no se vuelve atrás

# Consulta SQL como administrador, sobre la base `postgres` (no sobre la que se renombra).
psql_admin() {
  compose exec -T postgres psql -U "$DB_USER" -d postgres -v ON_ERROR_STOP=1 -q "$@"
}

# yes, no o unknown: si existe una base, mirando pg_database (el estado real, no una variable).
db_state() {
  local out
  out="$(psql_admin -Atc "SELECT count(*) FROM pg_database WHERE datname = '$1'" 2> /dev/null)" || { echo unknown; return 0; }
  if [ "$out" = "1" ]; then echo yes; elif [ "$out" = "0" ]; then echo no; else echo unknown; fi
}

# Corta las conexiones a las bases y cambia los nombres, todo en una transacción.
rename_databases() {
  local from="$1" to="$2"
  psql_admin --single-transaction > /dev/null <<SQL
SELECT pg_terminate_backend(pid, 5000) FROM pg_stat_activity
  WHERE datname IN ('$DB_NAME', 'clic_moda_restaurando', 'clic_moda_anterior') AND pid <> pg_backend_pid();
ALTER DATABASE "$DB_NAME" RENAME TO $from;
ALTER DATABASE $to RENAME TO "$DB_NAME";
SQL
}

SQL_RUN="docker compose -f docker-compose.prod.yml --env-file deploy/.env exec -T postgres psql -U $DB_USER -d postgres -c"

# Comandos para terminar a mano cuando no se pudo deshacer el cambio de nombres.
manual_help() {
  say "Para volver a la base de antes, a mano:"
  say "  $SQL_RUN 'ALTER DATABASE \"$DB_NAME\" RENAME TO clic_moda_restaurando'"
  say "  $SQL_RUN 'ALTER DATABASE clic_moda_anterior RENAME TO \"$DB_NAME\"'"
  say "  docker compose -f docker-compose.prod.yml --env-file deploy/.env up -d"
}

# Después de las migraciones la copia ya está restaurada: solo se informa.
report_committed() {
  say "La copia del $DATE ya quedó restaurada."
  if [ "$APPS_STOPPED" -eq 1 ]; then
    say "Los servicios no levantaron. Levántalos con: docker compose -f docker-compose.prod.yml --env-file deploy/.env up -d --wait"
  fi
  if [ "$PENDING_ERASURES" -eq 1 ]; then
    say "No se unió el registro de cuentas borradas. Únelo con: docker compose -f docker-compose.prod.yml --env-file deploy/.env run --rm -T api sh -c '$MERGE_SCRIPT' < \"$SRC/cuentas-borradas.log\""
    say "y después, con la tienda levantada: docker compose -f docker-compose.prod.yml --env-file deploy/.env exec -T api node dist/accounts/infrastructure/cli/reapply-erasures.js --desde $DATE"
  fi
  if [ "$(db_state clic_moda_anterior)" != "no" ]; then
    say "La base anterior sigue en clic_moda_anterior (su estado también está en $BACKUP_DIR/$SAVED)."
  fi
}

# Antes del cambio: borra la base a medio cargar y levanta las apps.
back_to_before() {
  psql_admin -c 'DROP DATABASE IF EXISTS clic_moda_restaurando' || true
  if [ "$APPS_STOPPED" -eq 1 ]; then compose up -d || true; fi
  if [ "$SAVED_OK" -eq 1 ]; then
    say "La tienda quedó con los datos de antes. El estado anterior está en $BACKUP_DIR/$SAVED."
  else
    say "La tienda quedó con los datos de antes: no se cambió nada."
  fi
}

# Si algo falla o llega una señal, decide por el estado real de las bases y dice lo que quedó.
# Si no se pudo deshacer el cambio de nombres, no borra ninguna base e imprime los comandos a mano.
on_failure() {
  [ "$TOUCHED" -eq 1 ] || return 0
  if [ "$COMMITTED" -eq 1 ]; then report_committed; return 0; fi
  case "$(db_state clic_moda_anterior)" in
    no) back_to_before ;;
    yes)
      rename_databases clic_moda_restaurando clic_moda_anterior || true
      if [ "$(db_state clic_moda_anterior)" = "no" ]; then
        back_to_before
      else
        say "No se pudo deshacer el cambio de bases: no se borró ninguna y las apps siguen detenidas."
        manual_help
      fi ;;
    *) say "No se pudo consultar la base: revisa a mano con \`$SQL_RUN '\\l'\`."; manual_help ;;
  esac
}

# Una base anterior olvidada de otra restauración: se explica y no se toca nada.
check_leftover() {
  step "Revisar que no haya una base anterior olvidada"
  case "$(db_state clic_moda_anterior)" in
    no) return 0 ;;
    yes) say "Existe clic_moda_anterior, la base viva de una restauración que no terminó de limpiarse."
      say "Conservarla con otro nombre: $SQL_RUN 'ALTER DATABASE clic_moda_anterior RENAME TO clic_moda_anterior_$(date +%Y%m%d)'"
      say "Borrarla (si ya no hace falta): $SQL_RUN 'DROP DATABASE clic_moda_anterior'"
      fail "hay una clic_moda_anterior de antes: resuélvela y vuelve a correr" ;;
    *) fail "no se pudo consultar la base de datos (¿está levantada?)" ;;
  esac
}

# La copia pedida existe y está completa. Va antes de mirar --si.
check_copy() {
  step "Revisar la copia del $DATE"
  if [ ! -s "$SRC/base.dump" ] || [ ! -s "$SRC/imagenes.tar.gz" ]; then
    fail "no hay una copia completa del $DATE en $BACKUP_DIR (faltan base.dump o imagenes.tar.gz)"
  fi
}

explain() {
  echo "Restaurar la copia del $DATE reemplazaría:"
  echo "  - la base de datos entera por la de la copia (pedidos, cuentas y catálogo posteriores se pierden);"
  echo "  - las imágenes: se agregan las que falten; las que la copia no nombra siguen guardadas pero no se ven."
  echo "Antes se guarda el estado actual en $BACKUP_DIR/antes-de-restaurar-<fecha y hora>."
  echo "No se cambió nada. Para seguir: deploy/restore.sh $DATE --si"
}

save_current() {
  step "Guardar el estado actual"
  TOUCHED=1
  SAVED="antes-de-restaurar-$(date +%Y-%m-%dT%H%M)"
  mkdir -p "$BACKUP_DIR/$SAVED"
  dump_database "$SAVED"
  dump_erasures "$SAVED"
  dump_images "$SAVED"
  SAVED_OK=1
}

load_copy() {
  step "Cargar la copia en una base aparte"
  psql_admin -c 'DROP DATABASE IF EXISTS clic_moda_restaurando'
  psql_admin -c "CREATE DATABASE clic_moda_restaurando OWNER \"$DB_USER\""
  compose exec -T postgres pg_restore -U "$DB_USER" --no-owner --exit-on-error \
    -d clic_moda_restaurando < "$SRC/base.dump"
}

stop_apps() {
  step "Detener la tienda, el panel y la API"
  APPS_STOPPED=1
  compose stop shop admin api
}

restore_images() {
  step "Restaurar las imágenes"
  tools tar -xzp -C /datos/imagenes -f "/copias/$DATE/imagenes.tar.gz"
}

swap_databases() {
  step "Cambiar de base"
  rename_databases clic_moda_anterior clic_moda_restaurando
}

# Une el registro de cuentas borradas de la copia con el que ya tiene el volumen (un servidor nuevo pudo
# anotar borrados propios), sin repetir líneas, y lo escribe desde el contenedor de la API para que siga
# siendo del usuario node. Corre con la API detenida, en un archivo aparte que reemplaza al original con mv:
# si se interrumpe, el registro de antes queda intacto. Una copia sin el archivo (hecha antes de que existiera
# este registro) no es un error.
# shellcheck disable=SC2016  # lo interpreta el sh del contenedor, no este
MERGE_SCRIPT='set -e; f="$ERASURE_LOG_PATH"; rm -f "$f.nuevo" "$f.mezcla"; { cat "$f" 2>/dev/null || true; cat; } > "$f.mezcla"; sort -u "$f.mezcla" > "$f.nuevo"; rm -f "$f.mezcla"; mv "$f.nuevo" "$f"'

merge_erasures() {
  step "Unir el registro de cuentas borradas"
  if [ ! -f "$SRC/cuentas-borradas.log" ]; then
    echo "La copia no trae registro de cuentas borradas (es anterior a que existiera): solo queda el del servidor."
    return 0
  fi
  PENDING_ERASURES=1
  compose run --rm -T api sh -c "$MERGE_SCRIPT" < "$SRC/cuentas-borradas.log"
  PENDING_ERASURES=0
}

# La restauración ya está hecha: si esto falla, se dice así y con el comando para repetirlo.
reapply_erasures() {
  step "Volver a aplicar los borrados de cuentas"
  local cmd="docker compose -f docker-compose.prod.yml --env-file deploy/.env exec -T api node dist/accounts/infrastructure/cli/reapply-erasures.js --desde $DATE"
  if ! compose exec -T api node dist/accounts/infrastructure/cli/reapply-erasures.js --desde "$DATE"; then
    say "La copia del $DATE ya quedó restaurada y los servicios están levantados, pero no se pudieron volver a aplicar los borrados de cuentas."
    say "Repítelo con: $cmd"
    exit 1
  fi
}

migrate() {
  step "Migraciones sobre la base restaurada"
  run_migrations
  COMMITTED=1
}

start() {
  step "Levantar los servicios"
  compose up -d --wait
  APPS_STOPPED=0
  psql_admin -c 'DROP DATABASE IF EXISTS clic_moda_anterior'
}

main() {
  DATE="${1:-}"
  case "$DATE" in
    [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]) ;;
    *) fail "uso: deploy/restore.sh <AAAA-MM-DD> [--si] (fecha recibida: «$DATE»)" ;;
  esac
  case "${2:-}" in '' | --si) ;; *) fail "opción desconocida: $2 (solo --si)" ;; esac
  validate_backup_settings
  SRC="$BACKUP_DIR/$DATE"
  check_copy
  if [ "${2:-}" != "--si" ]; then explain; exit 0; fi
  umask 077
  check_leftover
  save_current
  load_copy
  stop_apps
  restore_images
  swap_databases
  migrate
  merge_erasures
  start
  reapply_erasures
  echo "Restaurada la copia del $DATE en $((SECONDS / 60)) min $((SECONDS % 60)) s"
}

main "$@"
