#!/usr/bin/env bash
# QA U08 — documentos reales en MinIO contra NestJS, PostgreSQL 16 y MinIO reales.
# Base y bucket exclusivos de QA (parametrizables; aborta si el destino no está en lista blanca).
set -euo pipefail
cd "$(dirname "$0")/.."
BASE_URL="${QA_BASE_URL:-http://127.0.0.1:3311}"
PORT="${PORT:-3311}"
APP_URL=$(grep -E '^DATABASE_URL=' .env | cut -d= -f2-)
QA_DATABASE_URL="${QA_DATABASE_URL:-$(printf '%s' "$APP_URL" | sed -E 's#/ioter_taller\?#/ioter_taller_qa?#')}"
# Guarda de aislamiento: solo bases de QA/certificación en lista blanca; jamas ioter_taller.
if ! printf '%s' "$QA_DATABASE_URL" | grep -Eq '/(ioter_taller_qa|ioter_u10_regression_r01)\?'; then
  echo "ABORT: el destino efectivo no es una base de QA/certificacion permitida" >&2
  exit 1
fi
export DATABASE_URL="$QA_DATABASE_URL"
PSQL_URL=$(printf '%s' "$QA_DATABASE_URL" | sed -E 's/\?schema=public$//')
export PORT
export NODE_ENV=development
export SWAGGER_ENABLED=true
QA_BUCKET="${QA_BUCKET:-ioter-taller-qa}"
QA_MC_ALIAS="${QA_MC_ALIAS:-qaqa}"
export QA_PSQL_URL="$PSQL_URL" QA_BUCKET QA_MC_ALIAS
MINIO_ENDPOINT="${MINIO_ENDPOINT:-127.0.0.1}"; MINIO_PORT="${MINIO_PORT:-9010}"
export QA_MINIO_URL="http://${MINIO_ENDPOINT}:${MINIO_PORT}"

echo "== 1. Build =="
npm run build >/dev/null
echo "== 2. Migraciones =="
npx prisma migrate deploy >/dev/null
echo "== 3. Limpieza de datos QA =="
psql "$PSQL_URL" -c 'TRUNCATE TABLE time_entries, worker_rates, workers, expenses, suppliers, payments, stage_tasks, project_stages, project_items, template_stages, production_templates, project_financial_changes, project_status_events, projects, customers, sessions, users CASCADE;' >/dev/null
echo "== 4. Usuarios QA =="
IOTER_BOOTSTRAP_PASSWORD='QaAdmin#2026' npx ts-node -T src/cli/bootstrap-admin.ts --email admin@ioter.mx --name 'Administrador QA' --role ADMIN
IOTER_BOOTSTRAP_PASSWORD='QaSuper#2026' npx ts-node -T src/cli/bootstrap-admin.ts --email supervisor@ioter.mx --name 'Supervisor QA' --role SUPERVISOR
IOTER_BOOTSTRAP_PASSWORD='QaFin#2026' npx ts-node -T src/cli/bootstrap-admin.ts --email finance@ioter.mx --name 'Finanzas QA' --role FINANCE
IOTER_BOOTSTRAP_PASSWORD='QaView#2026' npx ts-node -T src/cli/bootstrap-admin.ts --email viewer@ioter.mx --name 'Vista QA' --role VIEWER
echo "== 5. Arranque de la API =="
DATABASE_URL="$QA_DATABASE_URL" MINIO_BUCKET="$QA_BUCKET" node dist/main.js &
APP_PID=$!
trap 'kill $APP_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do
  curl -fsS "${BASE_URL}/api/v1/health/ready" >/dev/null 2>&1 && break
  sleep 0.5
done
curl -fsS "${BASE_URL}/api/v1/health/ready" >/dev/null
echo "== 6. Recorrido QA U08 =="
node qa/u08.mjs
echo "== 7. Reinicio y verificación de persistencia =="
kill $APP_PID; wait $APP_PID 2>/dev/null || true
DATABASE_URL="$QA_DATABASE_URL" MINIO_BUCKET="$QA_BUCKET" node dist/main.js &
APP_PID=$!
for _ in $(seq 1 60); do
  curl -fsS "${BASE_URL}/api/v1/health/ready" >/dev/null 2>&1 && break
  sleep 0.5
done
curl -fsS "${BASE_URL}/api/v1/health/ready" >/dev/null
node qa/u08.mjs restart
echo "QA U08 COMPLETO: PASS"
