#!/usr/bin/env bash
# Reinicio total del entorno QA para pruebas manuales desde cero.
#   1. Resetea la base QA (migraciones limpias).
#   2. Recrea las 4 cuentas de rol con las contrasenas demo de QA.
#   3. Vacia los objetos del bucket MinIO QA (documentos huerfanos).
#
# Uso: ./scripts/reset-qa.sh [--yes]
# Solo admite bases cuyo nombre empiece con ioter_taller_qa (nunca la de produccion).
set -euo pipefail

die() { echo "ERROR: $*" >&2; exit 1; }

BACKEND_DIR="$(cd "$(dirname "$0")/.." && pwd)"
QA_DB="${IOTER_QA_DB_NAME:-ioter_taller_qa}"
QA_PORT="${IOTER_QA_PGPORT:-5432}"
DB_USER="${IOTER_QA_DB_USER:-ioter_app}"
DB_PASSWORD="${IOTER_QA_DB_PASSWORD:?IOTER_QA_DB_PASSWORD requerido}"
export DATABASE_URL="postgresql://$DB_USER:$DB_PASSWORD@127.0.0.1:$QA_PORT/$QA_DB?schema=public"
MC_ALIAS="${IOTER_QA_MC_ALIAS:-localqa}"
BUCKET="${IOTER_QA_MINIO_BUCKET:-ioter-taller-qa}"

case "$QA_DB" in
  ioter_taller_qa*) ;;
  *) die "base no QA: $QA_DB (solo ioter_taller_qa*)" ;;
esac

if [ "${1:-}" != "--yes" ]; then
  echo "VA a borrar TODOS los datos de '$QA_DB' y recrear los roles de QA."
  read -r -p "Escribe 'si' para continuar: " answer
  [ "$answer" = "si" ] || die "cancelado"
fi

echo "==> Reiniciando $QA_DB"
npx prisma migrate reset --force --skip-seed --skip-generate >/dev/null
npx prisma generate >/dev/null

create_user() { # email nombre rol contrasena
  IOTER_BOOTSTRAP_PASSWORD="$4" npm run --silent cli:bootstrap-admin -- --email "$1" --name "$2" --role "$3"
}

echo "==> Creando cuentas de rol"
create_user admin@ioter.mx     'Administrador QA' ADMIN      "${IOTER_QA_ADMIN_PASSWORD:-QaAdmin#2026}"
create_user finance@ioter.mx   'Finanzas QA'      FINANCE    "${IOTER_QA_FINANCE_PASSWORD:-QaFin#2026}"
create_user supervisor@ioter.mx 'Supervisor QA'    SUPERVISOR "${IOTER_QA_SUPERVISOR_PASSWORD:-QaSuper#2026}"
create_user viewer-fe01@ioter.mx 'Vista QA FE01'   VIEWER    "${IOTER_QA_VIEWER_PASSWORD:-QaView#2026}"

echo "==> Vaciando bucket MinIO $MC_ALIAS/$BUCKET"
mc rm --recursive --force "$MC_ALIAS/$BUCKET/" >/dev/null 2>&1 || true

echo "Listo. Reinicia el backend y entra con admin@ioter.mx / ${IOTER_QA_ADMIN_PASSWORD:-QaAdmin#2026}"
