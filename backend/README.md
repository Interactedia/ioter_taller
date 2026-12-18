# IOTER Taller — Backend (fase 1)

API interna de fabricación por proyecto. NestJS + TypeScript + PostgreSQL 16 + Prisma + MinIO nativo. REST `/api/v1`, Swagger/OpenAPI, npm con lockfile. Una empresa, una API, una base de datos, monolito modular, MXN.

Fuente normativa: `docs/adr/` (ADR-01..ADR-11) y `docs/adr/ESPECIFICACION-APROBADA.md`.

## 1. Requisitos

- Node.js 20+ (verificado con 24), PostgreSQL 16, MinIO (servidor nativo), npm.
- Sin Docker: instalación nativa.

## 2. Instalación nativa

```bash
cd backend
npm ci                 # dependencias exactas del lockfile
cp .env.example .env   # ajustar valores; sin secretos en el archivo de ejemplo
npx prisma generate
```

## 3. PostgreSQL

```bash
# Rol de aplicación (sin privilegios de superusuario)
psql -U postgres -c "CREATE ROLE ioter_app LOGIN PASSWORD '<secreto>'"
# Base
psql -U postgres -c "CREATE DATABASE ioter_taller OWNER ioter_app"
# Migraciones desde base vacía
DATABASE_URL='postgresql://ioter_app:<secreto>@127.0.0.1:5432/ioter_taller?schema=public' npx prisma migrate deploy
```

Resultado verificable: 19 tablas de aplicación (`users`, `sessions`, `customers`, `projects`, `project_status_events`, `project_financial_changes`, `production_templates`, `template_stages`, `project_items`, `project_stages`, `stage_tasks`, `payments`, `suppliers`, `expense_categories`, `expenses`, `workers`, `worker_rates`, `time_entries`, `documents`), 8 tipos enum, FK/restauraciones, índice único de folios (`projects_folio_key`).

## 4. MinIO

```bash
minio server /datos/minio --address :9010 --console-address :9011
mc alias set local http://127.0.0.1:9010 <ACCESS_KEY> <SECRET_KEY>
mc mb local/ioter-taller
mc anonymous get local/ioter-taller   # debe responder "private"
```

Credenciales: usuario dedicado con acceso solo al bucket de la aplicación (nunca root en producción).

## 5. Administrador inicial (CLI)

```bash
IOTER_BOOTSTRAP_PASSWORD='<secreto>' npm run cli:bootstrap-admin -- --email admin@empresa.mx --name 'Administrador' --role ADMIN
```

Sin contraseña predeterminada; el primer ADMIN se crea por CLI segura.

## 6. Arranque y apagado

```bash
npm run build
npm run start:prod     # node dist/main.js
# desarrollo: npm run start:dev
```

Health: `GET /api/v1/health/live` (público, estado mínimo) y `GET /api/v1/health/ready` (verifica PostgreSQL). Swagger: `/api/docs` solo cuando `NODE_ENV != production` y `SWAGGER_ENABLED=true`; en producción responde 404.

Apagado: detener el proceso (`kill <pid>`). PostgreSQL y MinIO se administran con sus mecanismos nativos (`pg_ctlcluster`, `systemctl` o servicio propio).

## 7. Configuración (.env)

Variables (ver `.env.example`, sin secretos): `NODE_ENV`, `PORT`, `DATABASE_URL`, `SWAGGER_ENABLED`, `TZ`, `CORS_ORIGINS`, `MINIO_ENDPOINT`, `MINIO_PORT`, `MINIO_USE_SSL`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET`. Nunca versionar el `.env` real.

## 8. QA (ADR-09)

HTTP real contra NestJS, PostgreSQL 16 y MinIO reales. Sin unit tests ni mocks.

```bash
npm run qa               # regresiones U01-U09 + U07-R01 + U08-R01 (base de certificación por defecto)
npm run qa:u10           # escenario integral de certificación U10
npm run qa -- --scenario u10
QA_DATABASE_URL='postgresql://usuario:clave@host:5432/<base_qa>?schema=public' npm run qa
```

Guardas: cada orquestador verifica que la base destino esté en la lista blanca (`ioter_taller_qa`, `ioter_u10_regression_r01`); `run-u10.sh` exige `ioter_u10_install_r01`. Jamás ejecutan contra `ioter_taller`. Los buckets QA (`ioter-taller-qa`, `ioter-u10-*-r01`) son privados y exclusivos.

## 9. Respaldo y restauración

Mecanismos nativos (`pg_dump`/`pg_restore`, `mc mirror`), ventana sin escrituras, manifest con checksums, permisos 600.

```bash
BACKUP_DB_URL='postgresql://usuario:clave@host:5432/<base_qa>?schema=public' \
BACKUP_BUCKET=<bucket_qa> BACKUP_MC_ALIAS=local BACKUP_DIR=/ruta/respaldo npm run backup

RESTORE_DIR=/ruta/respaldo \
RESTORE_DB_URL='postgresql://usuario:clave@host:5432/<base_nueva>?schema=public' \
RESTORE_BUCKET=<bucket_nuevo> RESTORE_MC_ALIAS=local \
RESTORE_PSQL_ADMIN_URL='postgresql://postgres:clave@host:5432/postgres' npm run restore
```

Verificación post-restauración (verificada en U10-R01): `node qa/verify-restore.mjs` con `RESTORE_BASE` y `U10_CTX` apuntando a la instancia restaurada — comprueba folio, estado, resumen financiero, movimientos, costos históricos y SHA-256 de documentos.

## 10. Incidente histórico de migración U08

La migración `20261217090000_u08_documents` fue modificada después de aplicarse en `ioter_taller`/`ioter_taller_qa` (checksum registrado `615b97df…` ≠ archivo). El archivo del repositorio quedó además inválido para base vacía; se corrigió para referenciar exactamente los enums de `schema.prisma` (`"DocumentClassification"`, `"DocumentStatus"`). Instalaciones nuevas funcionan; el drift de checksum persiste en las bases ya migradas y bloquea `prisma migrate deploy` contra ellas. Detalle y procedimiento de reconciliación autorizado: `docs/adr/INCIDENTE-U08-MIGRACION.md`.

## 11. Troubleshooting esencial

| Síntoma | Causa probable | Acción |
|---|---|---|
| `migrate deploy` falla con "modified after applied" en una base existente | drift histórico U08 | ver §10; no editar `_prisma_migrations` sin autorización |
| `relation "sessions" does not exist` al correr QA | base sin migrar | `DATABASE_URL=<qa> npx prisma migrate deploy` |
| `ABORT: el destino efectivo no es…` | base fuera de lista blanca | usar una base QA/certificación explícita |
| Health ready con `database: down` | PostgreSQL inaccesible | revisar servicio y `DATABASE_URL` |
| Error de storage al subir documento | MinIO caído o bucket inexistente | revisar MinIO, `mc mb` y credenciales |
| 429 en login | rate limit tras 5 fallos del mismo correo+IP | esperar ventana o reiniciar proceso (límite en memoria) |
| Swagger 404 | `NODE_ENV=production` | esperado; Swagger solo fuera de producción |

## 12. Limitaciones operativas pendientes (despliegue productivo)

- HTTPS/TLS en producción: pendiente de ejecución en el entorno productivo (no certificable desde QA).
- Rate limit en memoria: se reinicia al reiniciar el proceso; migrar a contador en PostgreSQL si el volumen lo exige.
- Arranque/reinicio de servicios como servicios del sistema (systemd): pendiente de configuración productiva.
- Comportamiento ante MinIO no disponible: la carga responde error explícito sin crear registros falsos (verificado en U08); monitoreo productivo pendiente.
