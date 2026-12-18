#!/usr/bin/env bash
# QA U10 — certificación integral contra entorno aislado ioter_u10_install_r01 / bucket ioter-u10-install-r01.
# Aborta si el destino efectivo no es la base de certificación U10.
set -euo pipefail
cd "$(dirname "$0")/.."
DB_URL="${U10_DB_URL:-postgresql://ioter_u10_app:U10certPass2026x@127.0.0.1:5432/ioter_u10_install_r01}"
if ! printf '%s' "$DB_URL" | grep -q 'ioter_u10_install_r01'; then
  echo "ABORT: el destino efectivo no es ioter_u10_install_r01" >&2
  exit 1
fi
export QA_DB_URL="$DB_URL"
export QA_BUCKET=ioter-u10-install-r01
export QA_BASE_URL="${QA_BASE_URL:-http://127.0.0.1:3100}"
export PORT=3100
export NODE_ENV=development
export SWAGGER_ENABLED=true
echo "== 1. Build =="
npm run build >/dev/null
echo "== 2. Migraciones =="
DATABASE_URL="$DB_URL" npx prisma migrate deploy >/dev/null
echo "== 3. Limpieza de datos de certificación (esquema intacto) =="
psql "$DB_URL" -q -c 'TRUNCATE TABLE time_entries, worker_rates, workers, expenses, suppliers, documents, payments, stage_tasks, project_stages, project_items, template_stages, production_templates, project_financial_changes, project_status_events, projects, customers, expense_categories, sessions CASCADE;'
echo "== 4. Usuarios de certificación (idempotente) =="
for spec in "admin@u10.ioter:U10Admin!Cert2026:ADMIN" "supervisor@u10.ioter:U10Super!Cert2026:SUPERVISOR" "finance@u10.ioter:U10Fin!Cert2026:FINANCE" "viewer@u10.ioter:U10View!Cert2026:VIEWER"; do
  IFS=: read -r email pw role <<< "$spec"
  DATABASE_URL="$DB_URL" IOTER_BOOTSTRAP_PASSWORD="$pw" npx ts-node -T src/cli/bootstrap-admin.ts --email "$email" --name "U10 $role" --role "$role" 2>&1 | grep -v "ya existe" || true
done
echo "== 5. Arranque de la API =="
if curl -fsS "${QA_BASE_URL}/api/v1/health/ready" >/dev/null 2>&1; then
  echo "API ya activa en ${QA_BASE_URL}; se reutiliza"
  APP_PID=""
else
  DATABASE_URL="$DB_URL" MINIO_BUCKET=ioter-u10-install-r01 node dist/main.js &
  APP_PID=$!
  trap '[ -n "$APP_PID" ] && kill $APP_PID 2>/dev/null || true' EXIT
  for _ in $(seq 1 60); do
    curl -fsS "${QA_BASE_URL}/api/v1/health/ready" >/dev/null 2>&1 && break
    sleep 0.5
  done
  curl -fsS "${QA_BASE_URL}/api/v1/health/ready" >/dev/null
fi
echo "== 6. Recorrido QA U10 =="
node qa/u10.mjs
echo "QA U10 COMPLETO: PASS"
