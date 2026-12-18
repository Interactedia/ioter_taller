#!/usr/bin/env bash
# QA U07-R01 — protección financiera de proyectos entregados (D-U07-01, D-U07-02):
# en DELIVERED solo se actualiza la estimación de costo restante y la transición
# DELIVERED -> ACTIVE exige ADMIN y motivo, con regresión dirigida U02, U04, U05 y U07.
# No ejecuta contra ioter_taller: aborta si el destino no es ioter_taller_qa.
set -euo pipefail
cd "$(dirname "$0")/.."
BASE_URL="${QA_BASE_URL:-http://127.0.0.1:3311}"
PORT="${PORT:-3311}"
APP_URL=$(grep -E '^DATABASE_URL=' .env | cut -d= -f2-)
QA_DATABASE_URL="${QA_DATABASE_URL:-$(printf '%s' "$APP_URL" | sed -E 's#/ioter_taller\?#/ioter_taller_qa?#')}"
if ! printf '%s' "$QA_DATABASE_URL" | grep -Eq '/(ioter_taller_qa|ioter_u10_regression_r01)\?'; then
  echo "ABORT: el destino efectivo no es ioter_taller_qa" >&2
  exit 1
fi
export DATABASE_URL="$QA_DATABASE_URL"
PSQL_URL=$(printf '%s' "$QA_DATABASE_URL" | sed -E 's/\?schema=public$//')
export PORT
export NODE_ENV=development
export SWAGGER_ENABLED=true

echo "== 1. Build (dist con U07-R01) =="
npm run build >/dev/null
echo "== 2. Migraciones =="
npx prisma migrate deploy >/dev/null
echo "== 3. Limpieza de datos QA (el catalogo inicial sembrado por la migracion se conserva) =="
psql "$PSQL_URL" -c 'TRUNCATE TABLE time_entries, worker_rates, workers, expenses, suppliers, payments, stage_tasks, project_stages, project_items, template_stages, production_templates, project_financial_changes, project_status_events, projects, customers, sessions, users CASCADE;' >/dev/null
echo "== 4. Arranque de la API contra la base QA =="
node dist/main.js &
APP_PID=$!
trap 'kill $APP_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do
  if curl -fsS "${BASE_URL}/api/v1/health/ready" >/dev/null 2>&1; then break; fi
  sleep 0.5
done
curl -fsS "${BASE_URL}/api/v1/health/ready" >/dev/null
echo "== 5. Bootstrap de usuarios por CLI =="
IOTER_BOOTSTRAP_PASSWORD='QaAdmin#2026' npx ts-node -T src/cli/bootstrap-admin.ts --email admin@ioter.mx --name 'Administrador QA' --role ADMIN
IOTER_BOOTSTRAP_PASSWORD='QaSuper#2026' npx ts-node -T src/cli/bootstrap-admin.ts --email supervisor@ioter.mx --name 'Supervisor QA' --role SUPERVISOR
IOTER_BOOTSTRAP_PASSWORD='QaFin#2026' npx ts-node -T src/cli/bootstrap-admin.ts --email finance@ioter.mx --name 'Finanzas QA' --role FINANCE
IOTER_BOOTSTRAP_PASSWORD='QaView#2026' npx ts-node -T src/cli/bootstrap-admin.ts --email viewer@ioter.mx --name 'Vista QA' --role VIEWER
echo "== 6. Regresion dirigida U02, U04, U05 y U07 (mas U03 y U06 por tocar transiciones) =="
node qa/u02.mjs
node qa/u03.mjs
node qa/u04.mjs
node qa/u05.mjs
node qa/u06.mjs
node qa/u07.mjs
echo "== 7. Recorrido dirigido QA U07-R01 (gates A-E) =="
node qa/u07-r01.mjs
echo "== 8. Reinicio de la API y verificacion de persistencia =="
kill $APP_PID
wait $APP_PID 2>/dev/null || true
node dist/main.js &
APP_PID=$!
trap 'kill $APP_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do
  if curl -fsS "${BASE_URL}/api/v1/health/ready" >/dev/null 2>&1; then break; fi
  sleep 0.5
done
curl -fsS "${BASE_URL}/api/v1/health/ready" >/dev/null
node qa/u07.mjs restart
node qa/u07-r01.mjs restart
node qa/u06.mjs restart
node qa/u05.mjs restart
node qa/u04.mjs restart
node qa/u03.mjs restart
node qa/u02.mjs restart
echo "== 9. Regresion QA U01 (despues: u01 desactiva al viewer al terminar) =="
node qa/u01.mjs
echo "QA U07-R01 COMPLETO: PASS"
