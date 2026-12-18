#!/usr/bin/env bash
# Restauración real: PostgreSQL + objetos MinIO en destinos NUEVOS e independientes.
# Requiere: RESTORE_DB_URL (base NUEVA), RESTORE_BUCKET (bucket NUEVO), RESTORE_DIR, RESTORE_MC_ALIAS, RESTORE_PSQL_ADMIN_URL (superusuario para createdb).
set -euo pipefail
cd "$(dirname "$0")/.."
BACKUP_DIR="${RESTORE_DIR:?Defina RESTORE_DIR (directorio del respaldo)}"
MANIFEST=$(ls "$BACKUP_DIR"/manifest-*.json | tail -1)
TS=$(basename "$MANIFEST" | sed -E 's/manifest-(.*)\.json/\1/')
PG_FILE="$BACKUP_DIR/db-$TS.dump"
OBJ_DIR="$BACKUP_DIR/objects-$TS"
DB_URL="${RESTORE_DB_URL:?Defina RESTORE_DB_URL (base de restauración NUEVA)}"
BUCKET="${RESTORE_BUCKET:?Defina RESTORE_BUCKET (bucket de restauración NUEVO)}"
MC_ALIAS="${RESTORE_MC_ALIAS:-local}"
ADMIN_URL="${RESTORE_PSQL_ADMIN_URL:?Defina RESTORE_PSQL_ADMIN_URL (con permiso de creacion)}"
PSQL_URL=$(printf '%s' "$DB_URL" | sed -E 's/\?schema=public$//')
DB_NAME=$(printf '%s' "$DB_URL" | sed -E 's#.*/([a-z_0-9]+)\?.*#\1#')
if [ "$DB_NAME" = "$(jq -r .originDatabase "$MANIFEST" 2>/dev/null || cat "$MANIFEST" | grep -o '"originDatabase": "[^"]*"' | cut -d'"' -f4)" ]; then
  echo "ABORT: la base de restauración debe ser independiente del origen" >&2; exit 1
fi
if ! printf '%s' "$DB_URL" | grep -Eq '/(ioter_taller_qa|ioter_u10_[a-z0-9_]+)\?'; then
  echo "ABORT: la base destino no está en la lista blanca" >&2; exit 1
fi

echo "== 1. Verificar integridad del respaldo =="
EXPECT=$(grep -o '"pgDumpSha256": "[^"]*"' "$MANIFEST" | cut -d'"' -f4)
ACTUAL=$(sha256sum "$PG_FILE" | cut -d' ' -f1)
[ "$EXPECT" = "$ACTUAL" ] || { echo "ABORT: checksum del pg_dump no coincide" >&2; exit 1; }

echo "== 2. Crear base y bucket de restauración =="
OWNER=$(printf '%s' "$DB_URL" | sed -E 's#.*://([^:]+):.*#\1#')
psql "$ADMIN_URL" -Atc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1 || psql "$ADMIN_URL" -c "CREATE DATABASE $DB_NAME OWNER $OWNER"
psql "$ADMIN_URL" -Atc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1 || exit 1
mc mb --ignore-existing "$MC_ALIAS/$BUCKET"

echo "== 3. Restaurar PostgreSQL =="
pg_restore --no-owner --role="$OWNER" -d "$PSQL_URL" "$PG_FILE"

echo "== 4. Restaurar objetos MinIO =="
mc mirror "$OBJ_DIR" "$MC_ALIAS/$BUCKET"
echo "RESTAURACIÓN COMPLETA: base=$DB_NAME bucket=$BUCKET"
