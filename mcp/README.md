# IOTER QA MCP (M03.3 — fase MCP funcional local cerrada)

Servidor MCP local (stdio) que permite a clientes MCP consultar y —de forma controlada— crear información real del backend IOTER mediante REST, con aislamiento QA verificado y sesiones separadas por rol.

**Alcance de la fase (M01-M03.3, decisión de producto):** creación de cliente/proyecto, producción (plantillas, partidas, etapas, tareas, transiciones), cobranza, gastos, finanzas, trabajadores y horas, documentos en MinIO, dashboards y ciclo de vida completo DRAFT→ACTIVE→DELIVERED→CLOSED con reapertura. M04-M09 DEFERRED.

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
npm run qa            # smoke M01 (lectura, 10 escenarios)
npm run qa:m02        # M02: escritura controlada, financiero, negativos, persistencia
npm run qa:m03        # M03: sesiones por rol (ADMIN/FINANCE/SUPERVISOR/VIEWER), permisos ADR-03
npm run qa:m03-1      # M03.1: produccion (plantillas, partidas, etapas, tareas, transiciones)
npm run qa:m03-2      # M03.2: cobranza, gastos, finanzas con idempotencia
npm run qa:m03-3      # M03.3: recorrido integral (workforce, documentos, dashboards, ciclo CLOSED)
npm run qa:isolation  # aislamiento PostgreSQL/MinIO (8/8 exigido antes de escritura)
npm run qa:all        # suite completa de regresiones MCP (smoke + m02 + m03* )
```

M03 exige las cuatro identidades QA configuradas (`IOTER_QA_ROLE_*_EMAIL/PASSWORD`).
Todos los QA requieren backend QA levantado e `IOTER_QA_WRITE_ENABLED=true` para los
escenarios de mutación; cada script levanta procesos MCP reales por stdio (sin mocks).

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

Catálogo completo (M01-M03.3). Las herramientas de mutación solo se registran con escritura habilitada (Write Guard).

### Entorno y lectura base
| Herramienta | Escritura | Descripción |
|---|---|---|
| `get_environment` | no | Identidad del entorno, backend autorizado, versión MCP, aislamiento verificado. |
| `get_backend_health` | no | Estado real de `/health/live` y `/health/ready` con HTTP y duración. |
| `list_projects` / `get_project` | no | Proyectos; sin datos financieros restringidos. |
| `list_customers` / `get_customer` | no | Catálogo y detalle de clientes. |
| `get_financial_summary` | no | GET `/projects/:id/financial-summary`; exige `projects:financial` (ADMIN o FINANCE, ADR-03). |

### Mutaciones básicas (M02)
| Herramienta | Descripción |
|---|---|
| `create_customer` | POST `/customers` (parámetro `role`, por defecto ADMIN). |
| `create_project` | POST `/projects`; folio y estado generados por el backend. |

### Producción (M03.1)
| Herramienta | Descripción |
|---|---|
| `list_production_templates` | GET `/templates` (con etapas opcionales). |
| `create_project_item` | POST `/projects/:id/items` (peso y plantilla opcional). |
| `list_project_items` / `list_project_stages` / `list_stage_tasks` | Lecturas de producción. |
| `update_stage_progress` | POST `/stages/:id/progress` (0-100; 100 exige tareas DONE). |
| `transition_stage` | POST `/stages/:id/status` y `/reopen` (BLOCKED/SKIPPED exigen motivo). |
| `create_stage_task` / `update_stage_task` | Tareas de etapa. |
| `transition_project` | POST `/projects/:id/transition` (matriz ADR-07; reapertura exige motivo). |

### Cobranza, gastos y finanzas (M03.2)
| Herramienta | Descripción |
|---|---|
| `list_expense_categories` / `create_expense_category` | Catálogo de categorías. |
| `list_suppliers` / `create_supplier` | Catálogo de proveedores. |
| `register_payment` / `list_payments` / `void_payment` | Cobros idempotentes por `clientRequestId` (200=replay, 201=creado). |
| `register_expense` / `list_expenses` / `get_expense` / `mark_expense_paid` / `void_expense` | Gastos con IVA, estado de pago y baja trazable. |
| `update_project_financial` | PATCH `/projects/:id/financial` (null = desconocido, nunca cero). |

### Trabajadores y horas (M03.3, U06)
| Herramienta | Descripción |
|---|---|
| `list_workers` / `get_worker` | Catálogo sin tarifas (todos los roles). |
| `create_worker` | ADMIN y SUPERVISOR; sin cuenta de usuario. |
| `create_worker_rate` | Solo ADMIN; tarifa con vigencia (`effectiveFrom`, 4 decimales). |
| `list_worker_rates` | Solo ADMIN y FINANCE; historial de tarifas. |
| `register_time_entry` | ADMIN y SUPERVISOR; idempotente por `clientRequestId`; el backend aplica tarifa histórica, snapshot y límite diario 1440 min. Expone `idempotentReplay`. |
| `list_time_entries` | Horas operativas (todos); totales financieros solo ADMIN/FINANCE. |
| `void_time_entry` | Solo ADMIN; anulación trazable que conserva tarifa y costo históricos. |

### Documentos (M03.3, U08)
| Herramienta | Descripción |
|---|---|
| `list_documents` | Lista autorizada por rol (SUPERVISOR: operativos + sus comprobantes propios). |
| `upload_document` | ADMIN (cualquier clasificación), FINANCE (solo FINANCIAL), SUPERVISOR (OPERATIONAL o su comprobante). Contenido binario como base64 **en memoria** (nunca rutas de archivos); límite MCP de 24 MiB aplicado antes de decodificar (backend admite 25 MiB). Tipos: PDF/JPEG/PNG/WebP con validación de firma real. |
| `download_document` | Contenido como base64 + SHA-256. Descargas de documentos FINANCIAL por identidades no autorizadas devuelven `not_found` por diseño (no revela existencia). Nunca devuelve URLs privadas ni credenciales. |
| `delete_document` | Baja lógica trazable con motivo. FINANCE no elimina comprobantes FINANCIAL (`FINANCIAL_DOCUMENT_IMMUTABLE`; la vía trazable es anular el movimiento). |

### Dashboards (M03.3, U09)
| Herramienta | Descripción |
|---|---|
| `get_operations_dashboard` | Conteos por estado, atrasos y próximas entregas (todos los roles). |
| `get_finance_dashboard` | Agregados financieros (solo ADMIN y FINANCE); proyección null si falta cualquier estimación. |
| `get_workforce_dashboard` | Horas por trabajador/proyecto (todos); costo laboral solo ADMIN y FINANCE. |

## Configuración genérica de cliente stdio

```json
{
  "mcpServers": {
    "ioter-qa": {
      "command": "node",
      "args": ["/ruta/absoluta/a/mcp/dist/server.js"],
      "env": {
        "IOTER_QA_BASE_URL": "http://127.0.0.1:3311",
        "IOTER_QA_IDENTITY": "ioter_taller_qa",
        "IOTER_QA_WRITE_ENABLED": "false",
        "IOTER_QA_ROLE_ADMIN_EMAIL": "...", "IOTER_QA_ROLE_ADMIN_PASSWORD": "...",
        "IOTER_QA_ROLE_FINANCE_EMAIL": "...", "IOTER_QA_ROLE_FINANCE_PASSWORD": "...",
        "IOTER_QA_ROLE_SUPERVISOR_EMAIL": "...", "IOTER_QA_ROLE_SUPERVISOR_PASSWORD": "...",
        "IOTER_QA_ROLE_VIEWER_EMAIL": "...", "IOTER_QA_ROLE_VIEWER_PASSWORD": "..."
      }
    }
  }
}
```

La escritura se habilita **solo** cambiando `IOTER_QA_WRITE_ENABLED=true` en el env del
proceso (nunca desde el cliente) y tras `qa:isolation` en 8/8 PASS. La URL destino y las
credenciales son configuración del proceso; el cliente MCP no puede modificarlas.

## Limitaciones conocidas

- Solo transporte stdio local; sin transporte remoto ni acceso productivo (M08/M09 DEFERRED).
- `upload_document`/`download_document` transportan base64 en texto: práctico para archivos pequeños de QA; el límite duro MCP es 24 MiB.
- El MCP no calcula indicadores ni importes: todo proviene de los endpoints REST vigentes; sin fallback de privilegios en ningún caso.
- Nota para clientes MCP externos (p. ej. Codex): la conexión stdio es estándar; no se ejecutó verificación con un cliente específico durante el cierre de fase, por lo que no se declara VERIFIED para ese cliente.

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
