#!/usr/bin/env bash
# Arranque del stack QA de IOTER (M02-R02):
#   1. Instancia PostgreSQL 16 nativa independiente (puerto/directorio propios).
#   2. Backend QA sobre esa instancia con identidad runtime dedicada.
#
# La verificación de aislamiento (mcp/qa/isolation-check.mjs) es OBLIGATORIA
# antes de habilitar escritura MCP (ver README de mcp/).
#
# Credenciales: se leen de variables de entorno; nunca se versionan.
#   IOTER_QA_INSTANCE_SUPER  (superusuario de la instancia QA, solo primera vez)
#   IOTER_QA_DB_MIG_PASSWORD (identidad de migraciones)
#   IOTER_QA_DB_RUN_PASSWORD (identidad runtime del backend)
#
# Uso: ./scripts/qa-stack.sh start|stop|status
set -euo pipefail

PG_BIN=/usr/lib/postgresql/16/bin
QA_PGDATA="${IOTER_QA_PGDATA:-$HOME/qa-pg-data}"
QA_PORT="${IOTER_QA_PGPORT:-5434}"
QA_DB="ioter_taller_qa"
QA_MIG_USER="ioter_qa_app"
QA_RUN_USER="ioter_qa_runtime"
QA_SUPER_USER="ioter_qa_admin"
BACKEND_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND_LOG="/tmp/ioter-qa-backend.log"

die() { echo "ERROR: $*" >&2; exit 1; }

require_env() { [ -n "${!1:-}" ] || die "variable de entorno requerida ausente: $1"; }

qa_psql() { # superusuario de la instancia
  [ -n "${IOTER_QA_INSTANCE_SUPER:-}" ] || die "IOTER_QA_INSTANCE_SUPER requerido"
  PGPASSWORD="$IOTER_QA_INSTANCE_SUPER" "$PG_BIN/psql" -h 127.0.0.1 -p "$QA_PORT" -U "$QA_SUPER_USER" -d postgres "$@"
}

start_instance() {
  if ss -ltn | grep -q ":$QA_PORT "; then
    echo "Instancia QA ya activa en puerto $QA_PORT"
    return
  fi
  [ -d "$QA_PGDATA" ] || die "No existe $QA_PGDATA; ejecute initdb manualmente (ver README)"
  "$PG_BIN/pg_ctl" -D "$QA_PGDATA" -l "$QA_PGDATA/qa-instance.log" start >/dev/null
  for _ in $(seq 1 20); do
    ss -ltn | grep -q ":$QA_PORT " && break
    sleep 0.5
  done
  ss -ltn | grep -q ":$QA_PORT " || die "Instancia QA no escuchó en $QA_PORT"
  echo "Instancia PostgreSQL QA activa en puerto $QA_PORT (datos: $QA_PGDATA)"
}

start_backend() {
  require_env IOTER_QA_DB_RUN_PASSWORD
  if curl -sf -m 3 http://127.0.0.1:3311/api/v1/health/ready >/dev/null 2>&1; then
    echo "Backend QA ya activo en 3311"
    return
  fi
  RUN_ENC=$(node -e "console.log(encodeURIComponent(process.argv[1]))" "$IOTER_QA_DB_RUN_PASSWORD")
  (cd "$BACKEND_DIR" && \
    DATABASE_URL="postgresql://$QA_RUN_USER:$RUN_ENC@127.0.0.1:$QA_PORT/$QA_DB?schema=public" \
    PORT=3311 QA_ENV=ioter_taller_qa NODE_ENV=development \
    MINIO_ENDPOINT=127.0.0.1 MINIO_PORT=9010 MINIO_USE_SSL=false \
    MINIO_ACCESS_KEY="${IOTER_QA_MINIO_ACCESS_KEY:?}" \
    MINIO_SECRET_KEY="${IOTER_QA_MINIO_SECRET_KEY:?}" \
    MINIO_BUCKET="${IOTER_QA_MINIO_BUCKET:-ioter-taller-qa}" \
    setsid nohup node dist/main.js > "$BACKEND_LOG" 2>&1 < /dev/null &)
  for _ in $(seq 1 30); do
    curl -sf -m 3 http://127.0.0.1:3311/api/v1/health/ready >/dev/null 2>&1 && break
    sleep 1
  done
  curl -sf -m 3 http://127.0.0.1:3311/api/v1/health/ready >/dev/null || die "Backend QA no levantó; revisar $BACKEND_LOG"
  echo "Backend QA activo en 3311 sobre la instancia QA independiente"
}

stop_all() {
  "$PG_BIN/pg_ctl" -D "$QA_PGDATA" stop >/dev/null 2>&1 || true
  pkill -f "node dist/main.js" 2>/dev/null || true
  echo "Stack QA detenido"
}

status_all() {
  ss -ltn | grep -q ":$QA_PORT " && echo "PostgreSQL QA: UP ($QA_PORT)" || echo "PostgreSQL QA: DOWN"
  curl -sf -m 3 http://127.0.0.1:3311/api/v1/health/ready && echo || echo "Backend QA: DOWN"
}

case "${1:-}" in
  start) start_instance; start_backend ;;
  stop) stop_all ;;
  status) status_all ;;
  *) die "uso: qa-stack.sh start|stop|status" ;;
esac
