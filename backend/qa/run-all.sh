#!/usr/bin/env bash
# QA integral IOTER Taller (ADR-09): regresiones U01-U09 (+U07-R01, U08-R01) y escenario integral U10.
# Uso:
#   npm run qa                        — regresiones completas (base de certificación por defecto)
#   npm run qa -- --scenario u10      — solo escenario integral U10
#   QA_DATABASE_URL=... npm run qa    — base explícita (lista blanca)
# Aislamiento: jamas ejecuta contra ioter_taller; guarda en cada orquestador.
set -euo pipefail
cd "$(dirname "$0")/.."
QA_DATABASE_URL="${QA_DATABASE_URL:-postgresql://ioter_u10_app:U10certPass2026x@127.0.0.1:5432/ioter_u10_regression_r01?schema=public}"
export QA_DATABASE_URL
if ! printf '%s' "$QA_DATABASE_URL" | grep -Eq '/(ioter_taller_qa|ioter_u10_regression_r01)\?'; then
  echo "ABORT: la base destino no está en la lista blanca de QA/certificación" >&2
  exit 1
fi
echo "Base de regresión: $(printf '%s' "$QA_DATABASE_URL" | sed -E 's#.*/([a-z_0-9]+)\?.*#\1#')"

if [ "${1:-}" = "--scenario" ] && [ "${2:-}" = "u10" ]; then
  bash qa/run-u10.sh
  exit 0
fi
bash qa/run-u01.sh
bash qa/run-u02.sh
bash qa/run-u03.sh
bash qa/run-u04.sh
bash qa/run-u05.sh
bash qa/run-u06.sh
bash qa/run-u07.sh
bash qa/run-u07-r01.sh
bash qa/run-u08.sh
bash qa/run-u09.sh
echo "QA INTEGRAL COMPLETO: PASS"
