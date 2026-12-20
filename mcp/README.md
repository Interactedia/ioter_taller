# IOTER QA MCP (M03)

Servidor MCP local (stdio) que permite a clientes MCP consultar y —de forma controlada— crear información real del backend IOTER mediante REST, con aislamiento QA verificado y sesiones separadas por rol.

## PostgreSQL QA independiente (M02-R02)

La instancia QA es PostgreSQL 16 **nativa e independiente** del clúster productivo:

- Puerto: `5434` (configurable con `IOTER_QA_PGPORT`).
- Directorio de datos: `~/qa-pg-data` (configurable con `IOTER_QA_PGDATA`); initdb con superusuario propio `ioter_qa_admin`.
- Solo escucha en `127.0.0.1`; contiene únicamente `ioter_taller_qa` (sin bases productivas).
- Identidades separadas: `ioter_qa_app` (migraciones, owner) e `ioter_qa_runtime` (ejecución backend, solo DML, sin superusuario/createrole/createdb ni membresías).

## Arranque y apagado del stack QA

```bash
# arranque (instancia + backend QA); credenciales por entorno, nunca versionadas
IOTER_QA_INSTANCE_SUPER=... IOTER_QA_DB_RUN_PASSWORD=... \
IOTER_QA_MINIO_ACCESS_KEY=... IOTER_QA_MINIO_SECRET_KEY=... \
backend/scripts/qa-stack.sh start

backend/scripts/qa-stack.sh status   # estado de instancia y backend
backend/scripts/qa-stack.sh stop     # apagado
```

## Requisitos de aislamiento QA (M02-R01)

Antes de habilitar escritura, la infraestructura QA debe cumplir:

- **PostgreSQL**: identidad de ejecución QA dedicada (p. ej. `ioter_qa_runtime`) sobre una base QA propia (p. ej. `ioter_taller_qa_r01`), sin superusuario, sin `CREATEROLE`/`CREATEDB`, sin membresías de otros roles y sin privilegios en bases productivas. Credenciales administrativas/migración (`ioter_qa_app`) separadas de las de ejecución.
- **MinIO**: identidad de aplicación QA (no root) con política restringida exclusivamente al bucket QA; sin permisos de creación de buckets ni administración.
- **Backend QA**: configuración local con las credenciales dedicadas anteriores y `QA_ENV` distintivo que `/health/ready` reporta como `qaEnv`.

## Verificación reproducible del aislamiento

Con el backend QA levantado y `mc` configurado con el alias del servidor MinIO:

```bash
# psql y mc disponibles; credenciales solo en el entorno local
IOTER_QA_DB_NAME=ioter_taller_qa_r01 \
IOTER_QA_DB_USER=ioter_qa_runtime \
IOTER_QA_DB_PASSWORD=... \
IOTER_QA_DB_PROD_NAME=ioter_taller \
IOTER_QA_MC_ALIAS=localqa \
node qa/isolation-check.mjs
```

Verifica identidad efectiva PostgreSQL, flags del rol, ausencia de membresías, denegación de DDL en QA, ausencia de privilegios efectivos en la base productiva y restricción MinIO al bucket QA. **No habilitar escritura si este check no pasa.**

## QA funcional

```bash
npm run qa        # smoke M01 (lectura, 10 escenarios)
node qa/m02.mjs   # M02: escritura controlada, financiero, negativos, persistencia
node qa/m03.mjs   # M03: sesiones por rol (ADMIN/FINANCE/SUPERVISOR/VIEWER), permisos ADR-03, negativos A-J
```

M03 exige las cuatro identidades QA configuradas (`IOTER_QA_ROLE_*_EMAIL/PASSWORD`).

## Identidades por rol (M03)

Cada operación MCP puede ejecutarse con una identidad QA independiente mediante el
parámetro opcional `role` (enum: `ADMIN | FINANCE | SUPERVISOR | VIEWER`):

- Cada rol corresponde a una **cuenta QA real** configurada por el operador; no hay simulación de roles ni elevación.
- Al abrir sesión, el servidor verifica con `GET /auth/me` que el rol efectivo del backend coincide con el solicitado; si difiere, la sesión se rechaza (`identity_mismatch`) y no se ejecuta ninguna operación.
- Los tokens viven solo en memoria del proceso y **nunca se comparten entre roles**. Un 403 se devuelve tal cual: **sin fallback ADMIN** ni reintento con otra identidad.
- La reautenticación por expiración/revocación (401) afecta únicamente a la sesión implicada; las demás permanecen intactas.
- Las lecturas de proyectos y clientes usan VIEWER por defecto; `get_financial_summary` usa la identidad financiera configurada (ADMIN o FINANCE, permiso `projects:financial`, ADR-03). El backend conserva la decisión final de autorización.

## Configuración

| Variable | Descripción |
|---|---|
| `IOTER_QA_BASE_URL` | URL fija del backend QA (el destino no es controlado por la IA). |
| `IOTER_QA_IDENTITY` | Identidad QA que el backend debe reportar en `/health/ready` (`qaEnv`). |
| `IOTER_QA_ROLE_ADMIN_EMAIL` / `_PASSWORD` | Cuenta QA real con rol ADMIN. |
| `IOTER_QA_ROLE_FINANCE_EMAIL` / `_PASSWORD` | Cuenta QA real con rol FINANCE. |
| `IOTER_QA_ROLE_SUPERVISOR_EMAIL` / `_PASSWORD` | Cuenta QA real con rol SUPERVISOR. |
| `IOTER_QA_ROLE_VIEWER_EMAIL` / `_PASSWORD` | Cuenta QA real con rol VIEWER (identidad de lectura predeterminada). |
| `IOTER_QA_USER_EMAIL` / `IOTER_QA_USER_PASSWORD` | Compatibilidad M01/M02: alternativa para el rol VIEWER. |
| `IOTER_QA_WRITE_ENABLED` | `false` por defecto. `true` solicita herramientas de mutación (Write Guard obligatorio). |
| `IOTER_QA_WRITE_EMAIL` / `IOTER_QA_WRITE_PASSWORD` | Compatibilidad M02: cuenta ADMIN de escritura (rol ADMIN). Solo con `IOTER_QA_WRITE_ENABLED=true`. |
| `IOTER_QA_TIMEOUT_MS` | Timeout finito de REST (1000–60000 ms). |
| `IOTER_QA_ENV_NAME` | Nombre de entorno expuesto por `get_environment`. |

## Activación segura de escritura

1. Asegurar el stack QA levantado (`backend/scripts/qa-stack.sh start`) y el checker `qa/isolation-check.mjs` en 8/8 PASS.
2. Habilitar `IOTER_QA_WRITE_ENABLED=true` **solo en la configuración del proceso MCP** (nunca desde el cliente MCP), junto con `IOTER_QA_DB_RUN_USER`/`IOTER_QA_DB_RUN_PASSWORD` y `IOTER_QA_MC_ALIAS` del entorno QA.
3. El servidor ejecuta el **Write Guard** al arrancar: verifica identidad runtime efectiva, base QA, flags del rol, denegación de DDL, ausencia de bases productivas en la instancia y restricción MinIO al bucket QA. Si algo falla, las herramientas de mutación no se registran y el error se reporta por stderr. `IOTER_QA_WRITE_ENABLED=true` por sí sola **no habilita escritura**.
4. Usar credenciales de la cuenta de escritura QA dedicada; nunca productivas. La IA no puede pasar credenciales ni parámetros al Write Guard: todo se toma del entorno del proceso.

Con `IOTER_QA_WRITE_ENABLED=false` (por defecto), `create_customer` y `create_project` no se registran ni se anuncian; ninguna identidad puede mutar.

`get_financial_summary` es una **lectura**, no una mutación: se registra siempre que el proceso tenga configurada una identidad financiera autorizada (rol ADMIN o FINANCE). Por defecto usa esa identidad; con `role=SUPERVISOR` o `role=VIEWER` el backend responde 403 real (ADR-03) y el servidor no reintenta con otra identidad.

## Herramientas

| Herramienta | Escritura | Descripción |
|---|---|---|
| `get_environment` | no | Identidad del entorno, backend autorizado, versión MCP, aislamiento verificado. |
| `get_backend_health` | no | Estado real de `/health/live` y `/health/ready` con HTTP y duración. |
| `list_projects` / `get_project` | no | Proyectos; sin datos financieros restringidos. |
| `list_customers` / `get_customer` | no | Catálogo y detalle de clientes. |
| `create_customer` | sí | POST `/customers` con identidad autorizada (parámetro `role`, por defecto ADMIN); sin reintentos ante timeout ambiguo. |
| `create_project` | sí | POST `/projects`; folio y estado generados por el backend. |
| `get_financial_summary` | no | GET `/projects/:id/financial-summary`; exige identidad con permiso `projects:financial` (ADMIN o FINANCE, ADR-03). Registrada solo si hay identidad financiera configurada. |

## Environment Guard

1. URL destino fija por configuración del proceso (host y puerto autorizados; solicitudes con `redirect: 'error'`).
2. `/health/ready` real del backend responde `ready` con base de datos activa.
3. El backend reporta `qaEnv` igual a `IOTER_QA_IDENTITY` declarada en configuración.

`qaEnv` es comprobación de identidad del backend, **no** prueba de aislamiento PostgreSQL/MinIO; esa prueba es `qa/isolation-check.mjs`.

## Seguridad

- Una sesión independiente por rol (ADMIN, FINANCE, SUPERVISOR, VIEWER); tokens solo en memoria del proceso; nunca impresos, compartidos ni devueltos.
- Identidad verificada con `GET /auth/me` al abrir cada sesión; rol efectivo distinto => sesión rechazada.
- Sin fallback de privilegios: un 403 se devuelve tal cual; nunca se repite la operación con otra identidad.
- Las herramientas aceptan únicamente el enum de roles configurados; no aceptan tokens, contraseñas, IDs de usuario ni URLs arbitrarias.
- Sin SQL arbitrario, sin comandos, sin acceso directo a PostgreSQL o MinIO.
- POST sin reintentos automáticos ante timeout ambiguo: resultado indeterminado reportado.
- Prohibido apuntar a producción: destino fijo + identidad verificable + aislamiento de dependencias verificado.
