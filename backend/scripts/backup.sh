#!/usr/bin/env bash
# Respaldo consistente de PostgreSQL + MinIO (mecanismos nativos) con manifest.
# Requiere: BACKUP_DB_URL, BACKUP_BUCKET, BACKUP_MC_ALIAS, BACKUP_DIR (opcionales).
# Seguro por diseño: aborta si la base destino no está en lista blanca (jamás producción).
set -euo pipefail
cd "$(dirname "$0")/.."
DB_URL="${BACKUP_DB_URL:?Defina BACKUP_DB_URL (base de certificación/QA exclusiva)}"
BUCKET="${BACKUP_BUCKET:?Defina BACKUP_BUCKET}"
MC_ALIAS="${BACKUP_MC_ALIAS:-local}"
OUT_DIR="${BACKUP_DIR:?Defina BACKUP_DIR}"
if ! printf '%s' "$DB_URL" | grep -Eq '/(ioter_taller_qa|ioter_u10_[a-z0-9_]+)\?'; then
  echo "ABORT: la base destino no está en la lista blanca de respaldo" >&2
  exit 1
fi
mkdir -p "$OUT_DIR"
TS=$(date -u +%Y%m%dT%H%M%SZ)
PG_FILE="$OUT_DIR/db-$TS.dump"
OBJ_DIR="$OUT_DIR/objects-$TS"
PSQL_URL=$(printf '%s' "$DB_URL" | sed -E 's/\?schema=public$//')
DB_NAME=$(printf '%s' "$DB_URL" | sed -E 's#.*/([a-z_0-9]+)\?.*#\1#')

echo "== 1. Ventana sin escrituras: verificar que no haya sesiones activas de la API =="
ACTIVE=$(psql "$PSQL_URL" -Atc "SELECT count(*) FROM pg_stat_activity WHERE datname='$DB_NAME' AND application_name<>'psql' AND pid<>pg_backend_pid()")
if [ "$ACTIVE" != "0" ]; then echo "ABORT: hay $ACTIVE conexiones activas; detenga la API antes de respaldar" >&2; exit 1; fi

echo "== 2. pg_dump (custom format) =="
pg_dump "$PSQL_URL" -Fc -f "$PG_FILE"
chmod 600 "$PG_FILE"

echo "== 3. Objetos MinIO (mc mirror) =="
mc mirror "$MC_ALIAS/$BUCKET" "$OBJ_DIR"
find "$OBJ_DIR" -type f -exec chmod 600 {} \;

echo "== 4. Manifest =="
MIGRATIONS=$(psql "$PSQL_URL" -Atc "SELECT migration_name FROM _prisma_migrations ORDER BY migration_name" | tr '\n' ';')
OBJ_COUNT=$(find "$OBJ_DIR" -type f | wc -l)
OBJ_SIZE=$(du -sb "$OBJ_DIR" | cut -f1)
PG_SHA=$(sha256sum "$PG_FILE" | cut -d' ' -f1)
cat > "$OUT_DIR/manifest-$TS.json" <<MANIFEST
{
  "createdAtUtc": "$TS",
  "originDatabase": "$DB_NAME",
  "originBucket": "$BUCKET",
  "pgDumpFile": "$(basename "$PG_FILE")",
  "pgDumpSha256": "$PG_SHA",
  "pgDumpSizeBytes": $(stat -c%s "$PG_FILE"),
  "minioObjects": $OBJ_COUNT,
  "minioObjectsDir": "$(basename "$OBJ_DIR")",
  "minioObjectsTotalBytes": $OBJ_SIZE,
  "migrations": [$(psql "$PSQL_URL" -Atc "SELECT '\"' || migration_name || '\"' FROM _prisma_migrations ORDER BY migration_name" | paste -sd, -)],
  "migrationsCompact": "$MIGRATIONS",
  "postgresVersion": "$(psql "$PSQL_URL" -Atc 'SELECT version()' | grep -oE 'PostgreSQL [0-9.]+' | head -1)",
  "prismaMigrationsApplied": $(psql "$PSQL_URL" -Atc 'SELECT count(*) FROM _prisma_migrations')
}
MANIFEST
chmod 600 "$OUT_DIR/manifest-$TS.json"
echo "== 5. Resumen =="
cat "$OUT_DIR/manifest-$TS.json"
echo "BACKUP COMPLETO: $OUT_DIR (db+objetos+manifest, permisos 600)"
