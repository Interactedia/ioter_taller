#!/usr/bin/env bash
# Estación de pruebas de IOTER. Ejecutar como usuario normal.
set -Eeuo pipefail
umask 077
cd "$(dirname "$0")/../.."
state="${XDG_DATA_HOME:-$HOME/.local/share}/ioter-qa"
pgbin=${PG16_BIN:-/usr/lib/postgresql/16/bin}
die() { printf '%s\n' "$*" >&2; exit 1; }
[[ $EUID != 0 ]] || die "No usar sudo."
[[ ${1:-} =~ ^(install|start|admin|check)$ ]] || die "Uso: bash deploy/qa/office.sh install|start|admin|check"
for tool in node npm curl flock; do command -v "$tool" >/dev/null || die "Falta $tool"; done
node -e 'process.exit(Number(process.versions.node.split(".")[0])===24?0:1)' || die "Usa Node.js 24."
[[ -x $pgbin/pg_ctl && $("$pgbin/postgres" --version) == *" 16."* ]] || die "Falta PostgreSQL 16 en $pgbin"
for f in backend/.env frontend/.env{,.local,.production,.production.local}; do
  [[ ! -e $f ]] || die "Usa una copia limpia para QA, sin $f"
done
mkdir -p "$state"
[[ -O $state && ! -L $state ]] || die "Directorio de QA inseguro."
chmod 700 "$state"
exec 9>"$state/lock"
flock -n 9 || die "Cierra primero la otra sesión de IOTER QA."
if [[ $1 == check || $1 == install || $1 == start ]]; then
  echo "Node y PostgreSQL compatibles. Directorio privado: $state"
  for tool in minio mc; do command -v "$tool" || die "Falta MinIO o su cliente mc"; done
  [[ $1 != check ]] || exit 0
fi
if [[ $1 == install ]]; then
  (cd backend && npm ci --include=dev && npm run prisma:generate && npm run build)
  (cd frontend && npm ci --include=dev && npm run build)
fi
[[ -s backend/dist/main.js && -s frontend/.next/BUILD_ID ]] || die "Primero ejecuta install."
if [[ ! -f $state/secret ]]; then
  [[ $1 == install && ! -e $state/pg && ! -e $state/objects ]] || die "Falta la configuración original."
  node -e 'for(let i=0;i<4;i++)console.log(require("node:crypto").randomBytes(32).toString("hex"))' > "$state/secret"
fi
mapfile -t keys < "$state/secret"
[[ ${#keys[@]} == 4 ]] || die "Configuración incompleta."
for k in "${keys[@]}"; do [[ $k =~ ^[0-9a-f]{64}$ ]] || die "Configuración inválida."; done
pgdata="$state/pg"
if [[ ! -e $pgdata ]]; then
  [[ $1 == install ]] || die "No hay base de pruebas."
  "$pgbin/initdb" -D "$pgdata" -U qa_owner -A scram-sha-256 --pwfile=<(printf '%s\n' "${keys[0]}") --no-locale -E UTF8
fi
[[ $(cat "$pgdata/PG_VERSION") == 16 ]] || die "Versión de datos incorrecta."
pg=0; storage=''; api=''; web=''
cleanup(){
  trap - EXIT
  for pid in "$web" "$api" "$storage"; do
    if [[ -n $pid ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  if [[ $pg == 1 ]]; then "$pgbin/pg_ctl" -D "$pgdata" -m fast -w stop; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM
"$pgbin/pg_ctl" -D "$pgdata" -l "$state/postgres.log" -o "-h 127.0.0.1 -p 55432 -k ''" -w start
pg=1
export QA_ENV=ioter_taller_qa NODE_ENV=production TZ=America/Merida SWAGGER_ENABLED=false IOTER_LOCAL_ONLY=true PORT=3311
export DATABASE_URL="postgresql://qa_runtime:${keys[1]}@127.0.0.1:55432/ioter_taller_qa?schema=public"
export MINIO_ENDPOINT=127.0.0.1 MINIO_PORT=9010 MINIO_USE_SSL=false MINIO_BUCKET=ioter-taller-qa
export MINIO_ACCESS_KEY=ioter_qa_files MINIO_SECRET_KEY="${keys[3]}"
if [[ $1 == install ]]; then
  (cd backend
   export QA_OWNER_PASSWORD="${keys[0]}" QA_RUNTIME_PASSWORD="${keys[1]}"
   node ../deploy/qa/database.cjs prepare
   DATABASE_URL="postgresql://qa_owner:${keys[0]}@127.0.0.1:55432/ioter_taller_qa?schema=public" npm run prisma:migrate
   node ../deploy/qa/database.cjs grants)
fi
if [[ $1 == admin ]]; then
  [[ ${2:-} == *@* && -n ${3:-} ]] || die 'Uso: admin correo nombre'
  unset IOTER_BOOTSTRAP_PASSWORD
  (cd backend && node dist/cli/bootstrap-admin.js --email "$2" --name "$3" --role ADMIN)
  [[ $1 != check ]] || exit 0
fi
wait_http(){
  for _ in {1..60}; do
    kill -0 "$1" 2>/dev/null || return 1
    if curl --noproxy '*' --max-time 2 -fsS "$2" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  return 1
}
MINIO_ROOT_USER=qa_storage_owner MINIO_ROOT_PASSWORD="${keys[2]}" env -u MINIO_ACCESS_KEY -u MINIO_SECRET_KEY minio server "$state/objects" --address 127.0.0.1:9010 --console-address 127.0.0.1:9011 >"$state/minio.log" 2>&1 &
storage=$!
wait_http "$storage" http://127.0.0.1:9010/minio/health/ready || die "Revisa $state/minio.log"
if [[ $1 == install ]]; then
  (export MC_HOST_office="http://qa_storage_owner:${keys[2]}@127.0.0.1:9010" MC_CONFIG_DIR="$state/mc"
   mc mb --ignore-existing office/ioter-taller-qa
   mc admin policy create office ioter-qa deploy/qa/bucket.json
   if ! mc admin user info office ioter_qa_files >/dev/null 2>&1; then
     mc admin user add office ioter_qa_files "$MINIO_SECRET_KEY"
   fi
   mc admin policy attach office ioter-qa --user ioter_qa_files)
fi
node deploy/qa/check.cjs
(cd backend && exec node dist/main.js) >"$state/api.log" 2>&1 &
api=$!
wait_http "$api" http://127.0.0.1:3311/api/v1/health/ready || die "Revisa $state/api.log"
unset DATABASE_URL MINIO_ACCESS_KEY MINIO_SECRET_KEY
if [[ $1 == install ]]; then echo "Instalación verificada. Crea las dos cuentas con admin y ejecuta start."; exit 0; fi
export BACKEND_API_URL=http://127.0.0.1:3311 FRONTEND_ALLOWED_ORIGINS=http://localhost:3200
(cd frontend && exec node_modules/.bin/next start -H 127.0.0.1 -p 3200) >"$state/web.log" 2>&1 &
web=$!
wait_http "$web" http://127.0.0.1:3200/login || die "Revisa $state/web.log"
echo "Abre http://localhost:3200 en esta computadora. Para detener, usa Ctrl+C."
wait -n "$api" "$web" "$storage"
exit 1
