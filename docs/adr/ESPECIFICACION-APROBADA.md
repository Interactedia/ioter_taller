# IOTER Taller — Especificación consolidada

Estado: APROBADA DOCUMENTALMENTE

- ADR-01-ARQUITECTURA: 1.1.0 (APROBADO)
- ADR-02-ALCANCE: 1.0.0 (APROBADO)
- ADR-03-ROLES: 1.1.0 (APROBADO)
- ADR-04-MODELO-DATOS: 1.0.0 (APROBADO)
- ADR-05-OBJETOS: 1.0.0 (APROBADO)
- ADR-06-API-REST: 1.2.0 (APROBADO)
- ADR-07-REGLAS-NEGOCIO: 1.2.0 (APROBADO)
- ADR-08-SEGURIDAD: 1.1.0 (APROBADO)
- ADR-09-QA: 1.1.0 (APROBADO)
- ADR-10-ROADMAP: 1.0.0 (APROBADO)
- ADR-11-ACEPTACION: 1.0.0 (APROBADO)

---

# ADR-01 — Arquitectura

**Versión:** 1.1.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** Ninguna.  
**Dependencias ratificadas:** Ninguna.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.
**Aprobación:** Propietario del producto, 2026-12-15; respuestas D01B, D02A, D03A, D04A, D05A, D06A de arquitectura.

## Decisiones y especificación

## 1. Contexto y decisión

Administrar pedidos de fabricación personalizada, avances, archivos, cobros, gastos y horas por trabajador. Obtener margen directo por proyecto sin implantar un ERP. Una instalación para IOTER, una moneda (MXN), sin multitenancy. El frontend será una segunda fase, fuera de este ADR.

Stack acordado: NestJS, TypeScript, PostgreSQL 16, Prisma, REST, Swagger/OpenAPI y MinIO. Monolito modular, una API y una base de datos. Versiones compatibles fijadas en lockfile; no incorporar servicios adicionales. Instalación nativa, sin Docker. Node.js, PostgreSQL 16 y MinIO se ejecutan como servicios nativos; gestión de procesos y configuración específica del servidor se definirán al desplegar.

Alternativas rechazadas: ERP generalista, microservicios, frontend simultáneo, inventario, contabilidad fiscal, nómina, CRM de prospectos, portal de clientes, cotizador, colas y cronómetros. No implementar extensiones anticipadas.

## 2. Decisiones aprobadas

| ID | Decisión |
|---|---|
| ARC-D01 | Instalación nativa, sin Docker |
| ARC-D02 | Identificadores UUID |
| ARC-D03 | Código, tablas y API en inglés |
| ARC-D04 | npm y package-lock.json |
| ARC-D05 | Un repositorio con backend/ y frontend/ (este último solo en fase 2), docs/ compartido |
| ARC-D06 | Totales y avances derivados de registros originales; no persistir saldos ni márgenes calculados |

Zona horaria operativa propuesta: America/Merida; confirmar junto a reglas de negocio. No imponer una tecnología de frontend ni gestor de procesos. Sin Redis, colas, caché externa, WebSockets inicialmente, microservicios ni event bus. Sin herramientas adicionales de monorepo. Las tarifas históricas y presupuestos son hechos de negocio, no totales derivados.

## 3. Estructura del código

Estructura interna de `backend/` (la documentación ADR vive en `docs/adr/` en la raíz):

```text
src/
  main.ts
  app.module.ts
  config/
  common/              # guard, errores, paginación, serialización
  prisma/              # cliente y ciclo de vida
  auth/
  users/
  customers/
  projects/            # partidas y resumen individual
  production/          # plantillas, etapas y tareas
  finance/             # cobros, gastos, resumen financiero
  workforce/           # trabajadores, tarifas, horas
  documents/           # MinIO y metadatos
  dashboard/           # consultas agregadas
prisma/
  schema.prisma
  migrations/
qa/                    # escenarios HTTP reproducibles, no unit tests
```

Cada módulo: controller, service y DTOs. Prisma directo en servicios; no repositorios genéricos, CQRS, event bus, clases base ni capas de dominio duplicadas. Extraer funciones compartidas solo cuando haya uso real. Las consultas y cálculos pertenecen al módulo dueño; dashboard reutiliza reglas financieras, no las redefine. Swagger se genera desde DTOs; no mantener otra especificación OpenAPI manual.

## 11. Dashboard y eficiencia

Operations: proyectos por estado, activos vencidos (due_date < fecha local y ACTIVE/ON_HOLD), próximas entregas 7 días, avance por proyecto. Finance: ventas, cobrado, saldo y costo directo para conjunto filtrado por estado/cliente; por defecto ACTIVE/ON_HOLD/DELIVERED, excluir DRAFT/CANCELLED/CLOSED. Proyecciones con estimación faltante reportan cantidad sin estimación; no sumar null como cero ni mostrar margen total engañoso. Workforce: minutos por trabajador/proyecto y rango, costo solo ADMIN/FINANZAS. Rango por fecha de movimiento cuando se consulta actividad, no confundir con filtro de cartera por proyecto; documentar semántica en Swagger.

Usar agregaciones SQL/Prisma por conjunto, evitar N+1. Agregar pagos, gastos y horas separadamente antes de combinar con proyectos para evitar multiplicación de filas. Resumen coherente mediante una consulta o snapshot transaccional. No cache, vistas materializadas ni tablas de saldos hasta que mediciones reales lo justifiquen. Paginación y select de columnas; índices indicados. No introducir objetivo de latencia inventado: registrar tiempos en QA y optimizar solo cuellos observados.

Los límites de producto se gobiernan en ADR-02; la autenticación en ADR-08.

## Cierre

Las seis decisiones de arquitectura están aprobadas. Los límites funcionales y la autenticación siguen sujetos a sus ADR propietarios. Los criterios del dashboard se ratifican y se concretan en ADR-06.

## Historial

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1.0 | 2026-12-15 | Separación del ADR original; propuesta sin aprobar |

| 1.0.0 | 2026-12-15 | Aprobación de ARC-D01 a ARC-D06 |

**Cierre documental:** 1.1.0 — ratificación integral y armonización del 2026-12-15. No acredita implementación ni ejecución de QA.


---

# ADR-02 — Alcance

**Versión:** 1.0.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** 01.  
**Dependencias ratificadas:** ADR-01@1.1.0.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.

## Decisiones
Alcance ratificado expresamente por el propietario.

- ALC-D01 B: proyecto con una o más partidas independientes.
- ALC-D02 A: cotización externa adjunta.
- ALC-D03 A: gastos directos sin autorización previa.
- ALC-D04 A: supervisor registra horas.
- ALC-D05 A: duración manual, sin cronómetro.
- ALC-D06 B: catálogo simple de proveedores.
- ALC-D07 A: inicio desde pedido aprobado.

Incluye usuarios, cuatro roles según ADR-03, clientes, proveedores, proyectos, partidas, plantillas, etapas, tareas, avances, cobros, gastos incurridos, trabajadores, tarifas, horas, documentos, rentabilidad, indicadores y trazabilidad relevante. Una empresa y MXN. Fase 1 exclusivamente backend; fase 2 frontend. Fuera: inventario, almacenes, compras, CFDI, contabilidad, nómina, CRM de prospectos, cotizador, portal de cliente, multimoneda, multiempresa, notificaciones, WhatsApp e IA. No cuentas por pagar completas ni cronómetro.

## Historial
- 0.1.0: propuesta inicial.
- 1.0.0: adopción de recomendaciones de alcance, 2026-12-15.

**Cierre documental:** 1.0.0 — ratificación integral y armonización del 2026-12-15. No acredita implementación ni ejecución de QA.


---

# ADR-03 — Roles y permisos

**Versión:** 1.1.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** 02.
**Dependencias ratificadas:** ADR-02@1.0.0.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.

Matriz ratificada; ADR-06 concreta las acciones y ADR-07 sus restricciones de estado.

| ID | Decisión |
|---|---|
| ROL-D01 | Cuatro roles: ADMIN, SUPERVISOR, FINANCE, VIEWER |
| ROL-D02 | Un rol por usuario |
| ROL-D03 | Permisos definidos en código |
| ROL-D04 | Supervisor puede registrar gastos |
| ROL-D05 | Supervisor no consulta costos consolidados ni rentabilidad |
| ROL-D06 | Trabajadores sin cuenta obligatoria |
| ROL-D07 | Supervisor administra todos los proyectos |

C=crear, R=leer, U=actualizar, A=archivar, X=anular; —=denegado.

| Recurso | ADMIN | SUPERVISOR | FINANCE | VIEWER |
|---|---|---|---|---|
| Usuarios | CRUA | — | — | — |
| Clientes | CRUA | R | CRU | R |
| Proveedores | CRUA | R | CRU | — |
| Plantillas | CRUA | CRU | R | R |
| Categorías de gastos | CRUA | R | R | — |
| Proyectos | CRU | RU operativo | CRU financiero y alta | R operativo |
| Partidas, etapas, tareas | CRUA | CRUA | R | R |
| Avances, responsables, fechas operativas | CRU | CRU | R | R |
| Documentos operativos | CRUA | CRUA | CRU | R |
| Precio y presupuesto | CRU | — | CRU | — |
| Cobros | CRX | — | CRX | — |
| Gastos | CRX | C + comprobante propio | CRX | — |
| Tarifas laborales | CR | — | R | — |
| Costos, rentabilidad | R | — | R | — |
| Documentos financieros | CRUA | — | CRUA | — |
| Trabajadores y especialidades | CRUA | CRU | R | R |
| Horas | CRX | CRX | R | R |
| Dashboard y reportes operativos/productividad | R | R | R | R |
| Dashboard y reportes financieros | R | — | R | — |
| Bitácora operativa | R | R | R | — |
| Bitácora financiera | R | — | R | — |
| Logs de seguridad (acceso operativo, sin API propia) | R | — | — | — |

Reglas ROL-01–14: autenticación en operaciones privadas; autorización servidor; denegar por defecto; un rol; solo ADMIN asigna roles; trabajador independiente de usuario; usuarios inactivos sin acceso; no borrar registros financieros; anulación trazable; no exponer campos financieros por ninguna ruta; cambio de contraseña propio; proteger último administrador activo; clasificación operativa/financiera de documentos; cambios de permisos efectivos en sesiones existentes. AuthGuard, PermissionsGuard, decorador RequirePermissions, mapa central RolePermissions y DTO de salida; sin tablas dinámicas de permisos. Catálogo exacto de permisos y transición de estados se concreta en ADR-06 y ADR-07, respetando esta matriz. La consulta del comprobante propio no habilita consulta de otros gastos.

## Historial

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1.0 | 2026-12-15 | Propuesta inicial |
| 1.0.0 | 2026-12-15 | Aprobación de cuatro roles y matriz revisada |


**Cierre documental:** 1.1.0 — ratificación integral y armonización del 2026-12-15. No acredita implementación ni ejecución de QA.


---

# ADR-04 — Modelo de datos

**Versión:** 1.0.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** 02,03,07,08.  
**Dependencias ratificadas:** ADR-02@1.0.0, ADR-03@1.1.0, ADR-07@1.2.0, ADR-08@1.1.0.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.

## Decisiones y especificación

## 5. Convenciones de datos

- PostgreSQL, nombres snake_case, Prisma camelCase con mapeo. PK UUID generada por servidor; fechas de eventos timestamptz UTC; fechas de negocio date, interpretadas en America/Merida.
- Dinero numeric(14,2); tarifa numeric(12,4); porcentajes numeric(5,2); pesos integer positivos; duración integer en minutos. Usar Prisma.Decimal y redondeo decimal half-up a dos decimales por registro laboral. Nunca float para dinero.
- created_at y updated_at en tablas mutables; created_by en operaciones relevantes. Los movimientos anulables incluyen voided_at, voided_by, void_reason; jamás borrar o editar un movimiento ya registrado, corregir anulando y creando otro.
- FK restrict para datos históricos. Archivar catálogos referenciados; proyectos nunca se borran. No soft-delete genérico. No persistir totales derivados, saldo, costo acumulado, porcentaje global ni contadores de dashboard.
- Restricciones CHECK mediante migraciones SQL cuando Prisma no pueda expresarlas. Índices FK para rutas consultadas; no duplicar índices de UNIQUE. Transacciones en operaciones compuestas; bloquear fila de proyecto o partida según corresponda al modificar estados y dependencias; orden de bloqueo proyecto → partida → etapa. Reintentar conflictos transaccionales acotadamente o responder 409.
- Idempotencia de creación para pagos, gastos y horas: UUID client_request_id único por tabla, guardar hash del payload normalizado; misma clave y payload devuelve recurso existente, mismo ID y payload diferente devuelve 409. Verificar autorización antes de resolver replay. Mantener claves aun al anular.

## 6. Modelo de datos lógico

Campos requeridos salvo `?`. PK `id` y timestamps comunes omitidos en listado. `ref` indica FK; valores monetarios no negativos salvo que se indique. No crear tablas para enums. Este modelo es especificación, no migración ejecutada.

| Tabla | Campos específicos | Restricciones e índices |
|---|---|---|
| users | email, password_hash, name, role, active | email normalizado UNIQUE; password_hash nunca en respuestas |
| customers | name, email?, phone?, address?, notes?, archived_at? | index(name); no exigir email único |
| projects | folio bigint, customer_id ref, name, description?, status, sale_amount, sale_tax, budget_amount?, remaining_cost_estimate?, start_date?, due_date?, delivered_at?, closed_at?, cancellation_reason?, responsible_user_id? ref | folio UNIQUE generado por secuencia, sin obligación de numeración continua; index(status,due_date), index(customer_id) |
| project_items | project_id ref, name, description?, weight, position, status, cancelled_at?, cancellation_reason? | weight > 0; UNIQUE(project_id,position) |
| production_templates | name, description?, active | index(active,name) |
| template_stages | template_id ref, name, weight, position | weight > 0; UNIQUE(template_id,position) |
| project_stages | item_id ref, name, weight, position, status, progress, planned_start?, planned_end?, started_at?, completed_at?, responsible_user_id? ref, notes?, skip_reason?, block_reason? | weight > 0; 0 ≤ progress ≤ 100; UNIQUE(item_id,position) |
| stage_tasks | stage_id ref, title, description?, status, responsible_user_id? ref, due_date?, completed_at? | index(stage_id,status) |
| payments | project_id ref, amount, paid_on, method, reference?, notes?, client_request_id, request_hash, created_by, voided_at?, voided_by?, void_reason? | amount > 0; UNIQUE(client_request_id); index(project_id,paid_on) |
| expenses | project_id ref, item_id? ref, category_id ref, description, supplier_id? ref, net_amount, tax_amount, non_recoverable_tax, incurred_on, paid_on?, reference?, client_request_id, request_hash, created_by, voided_at?, voided_by?, void_reason? | net_amount + tax_amount > 0; 0 <= non_recoverable_tax <= tax_amount; UNIQUE(client_request_id); index(project_id,incurred_on); item del mismo proyecto |
| workers | name, specialty?, active | index(active,name) |
| worker_rates | worker_id ref, effective_from date, hourly_rate | hourly_rate ≥ 0; UNIQUE(worker_id,effective_from); histórico inmutable |
| time_entries | project_id ref, item_id? ref, stage_id? ref, worker_id ref, worked_on, minutes, hourly_rate_snapshot, labor_cost, notes?, client_request_id, request_hash, created_by, voided_at?, voided_by?, void_reason? | minutes 1..1440; UNIQUE(client_request_id); index(project_id,worked_on), index(worker_id,worked_on); etapa de partida indicada, partida del proyecto |
| documents | project_id ref, item_id? ref, stage_id? ref, payment_id? ref, expense_id? ref, classification, original_name, object_key, content_type, size_bytes, sha256, status, created_by, deleted_at? | object_key UNIQUE; index(project_id,status); máximo un destino específico (item, stage, payment, expense); todos pertenecen al proyecto; comprobantes financieros obligatoriamente FINANCIAL |
| project_status_events | project_id ref, from_status?, to_status, reason?, actor_id ref, created_at | append-only; index(project_id,created_at) |

Sin inventarios, productos maestros, empleados de nómina, cuentas bancarias ni libro mayor. Categorías editables aprobadas. Catálogo de proveedores incluido según ADR-02. Mano de obra interna excluida de gastos. Se requiere captura manual de categoría correcta; no se puede detectar duplicidad económica por sí sola.

### Relaciones

```text
Customer 1─N Project 1─N ProjectItem 1─N ProjectStage 1─N StageTask
Template 1─N TemplateStage (copia al ProjectStage)
Project 1─N Payment / Expense / TimeEntry / Document / StatusEvent
Worker 1─N WorkerRate / TimeEntry
User 1─N registros de responsabilidad y auditoría
```

### Enums

- Role: ADMIN, SUPERVISOR, FINANCE, VIEWER.
- ProjectStatus: DRAFT, ACTIVE, ON_HOLD, DELIVERED, CLOSED, CANCELLED.
- ItemStatus: ACTIVE, COMPLETED, CANCELLED.
- StageStatus: PENDING, IN_PROGRESS, BLOCKED, COMPLETED, SKIPPED.
- TaskStatus: PENDING, IN_PROGRESS, DONE.
- PaymentMethod: TRANSFER, CASH, CARD, OTHER.
- DocumentClassification: OPERATIONAL, FINANCIAL.
- DocumentStatus: PENDING, READY, DELETE_PENDING, DELETED, FAILED.

### Tablas adicionales y extensiones

| Tabla | Campos específicos | Restricciones |
|---|---|---|
| sessions | user_id ref, token_hash, created_at, expires_at, revoked_at? | token_hash UNIQUE; index(user_id,expires_at); nunca almacenar token original |
| expense_categories | name, active | name UNIQUE; archivar en lugar de eliminar referencias |
| suppliers | name, contact_name?, email?, phone?, archived_at? | index(name) |
| project_financial_changes | project_id ref, actor_id ref, changed_at, before_json, after_json | append-only; index(project_id,changed_at); cambios de precio, impuesto y presupuesto en la misma transacción |

No users.token_version: las sesiones opacas se revocan directamente. 19 tablas aprobadas incluyendo suppliers. Los snapshots y labor_cost redondeado son valores históricos por movimiento, no totales acumulados. `paid_on` de expense opcional registra pago total, no cuentas por pagar ni abonos a proveedores. Los comprobantes se autorizan según ADR-03 y ADR-08.

## Historial

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1.0 | 2026-12-15 | Separación del ADR original; propuesta sin aprobar |

| 0.2.0 | 2026-12-15 | Incorporación de sesiones, impuestos, categorías y propuesta de proveedores |

| 0.3.0 | 2026-12-15 | Alcance ratificado; 19 tablas mantenidas, sin congelar esquema |

## Restricciones de cierre
El esquema incorpora non_recoverable_tax obligatorio (0 si recuperable), razones de bloqueo y omisión, cancelación de partidas y FK de actores. Las operaciones de pago de gasto conservan paid_on, paid_recorded_by y paid_recorded_at; los registros inicialmente pagados guardan esos mismos datos. Para evitar inconsistencias, validar pertenencia de IDs dentro de la transacción y bloquear el proyecto antes de toda modificación de negocio; revalidar estado tras el bloqueo.

**Cierre documental:** 1.0.0 — ratificación integral y armonización del 2026-12-15. No acredita implementación ni ejecución de QA.


---

# ADR-05 — Objetos, DTO y contratos de datos

**Versión:** 1.0.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** 03,04,07.
**Dependencias ratificadas:** ADR-03@1.1.0, ADR-04@1.0.0, ADR-07@1.2.0.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.

## Decisión
Prisma para persistencia; clases DTO de NestJS para validar entrada y proyectar salida; servicios para negocio y controllers para HTTP. Sin entidades duplicadas ni repositorios genéricos. Validación estricta global, rechazo de campos desconocidos, sin coerción implícita de tipos. Respuestas construidas por selección explícita de campos; nunca devolver un modelo Prisma completo por defecto.

## Convenciones
JSON camelCase; UUID string; folio bigint como string; dinero decimal string con dos decimales, tarifa con cuatro; porcentajes como number de hasta dos decimales; pesos y minutos enteros positivos; fecha de negocio YYYY-MM-DD, eventos ISO 8601 UTC. Campos opcionales omitidos al crear o actualizar; null solo en campos anulables explícitamente. PATCH omitido conserva el valor; null elimina un valor opcional. No aceptar IDs generados, snapshots, totales, hashes, timestamps de auditoría ni campos de estado mediante PATCH genérico. IDs de recursos padre por ruta, no duplicados en body. Límites de longitud y formato se cierran en contratos de API y esquema.

## DTO de entrada (campos requeridos salvo ?)
| Operación | Campos |
|---|---|
| Login | email, password |
| ChangePassword | currentPassword, newPassword |
| ResetPassword | newPassword |
| CreateUser | email, name, password, role |
| UpdateUser | name?, email?, role?, active? (ADMIN, protección último admin) |
| CreateCustomer | name, email?, phone?, address?, notes? |
| CreateSupplier | name, contactName?, email?, phone? |
| CreateProject | customerId, name, description?, saleAmount, saleTax, budgetAmount?, remainingCostEstimate?, startDate?, dueDate?, responsibleUserId? |
| UpdateProjectOperational | name?, description?, startDate?, dueDate?, responsibleUserId? |
| UpdateProjectFinancial | saleAmount?, saleTax?, budgetAmount?, remainingCostEstimate? |
| CreateItem | name, description?, weight?, templateId? |
| CreateTemplate | name, description?, stages (name, weight, position) |
| CreateStage | name, weight, plannedStart?, plannedEnd?, responsibleUserId? |
| UpdateStage | name?, weight?, plannedStart?, plannedEnd?, responsibleUserId?, notes? |
| SetStageProgress | progress, notes? |
| SetStageStatus | status, reason? (según ADR-07) |
| Reorder | orderedIds (UUID[], conjunto exacto sin duplicados) |
| CreateTask | title, description?, responsibleUserId?, dueDate? |
| SetTaskStatus | status |
| CreatePayment | clientRequestId, amount (bruto), paidOn, method, reference?, notes? |
| CreateExpense | clientRequestId, categoryId, description, netAmount, taxAmount, nonRecoverableTax, incurredOn, paidOn?, supplierId?, itemId?, reference? |
| MarkExpensePaid | paidOn |
| CreateExpenseCategory | name |
| CreateWorker | name, specialty? |
| CreateWorkerRate | effectiveFrom, hourlyRate |
| CreateTimeEntry | clientRequestId, workerId, workedOn, minutes, itemId?, stageId?, notes? |
| VoidMovement | reason |
| TransitionProject | status, reason? |
| UploadDocument | multipart file, classification, itemId?, stageId?, paymentId?, expenseId? (máximo un destino específico) |

PATCH de catálogos y tareas limitado a campos editables de creación, sin IDs ni cambios de estado implícitos. Archivar, anular, reabrir y transicionar mediante acciones explícitas. Pago de gasto es actualización de fecha trazable, no cambio de importe. Idempotencia obligatoria en altas de pagos, gastos y horas; misma clave y payload normalizado devuelve registro existente, conflicto 409 para payload distinto; validar autorización incluso en replay. Los DTO nunca sustituyen validación de relaciones, permisos o concurrencia en servicio.

## DTO de salida
- User: id, email, name, role, active; Session: token y expiresAt únicamente al iniciar sesión; nunca passwordHash/tokenHash.
- Customer/Supplier/Worker/Category: id y campos permitidos del catálogo, estado de archivo/actividad y fechas necesarias. Worker sin tarifa para roles no financieros.
- ProjectOperational: id, folio, customerId, name, description, status, progress, startDate, dueDate, deliveredAt, closedAt, responsibleUserId. Sin importes ni costos.
- ProjectFinancial: ProjectOperational más saleAmount, saleTax, budgetAmount, remainingCostEstimate y resumen financiero.
- Item/Stage/Task: id, IDs padre, campos operativos, posición, estado, progreso cuando aplique, fechas; sin costos para perfiles restringidos.
- Payment: id, projectId, amount, paidOn, method, reference, notes y datos de registro/anulación autorizados.
- Expense: id, projectId, itemId, categoryId, supplierId, description, netAmount, taxAmount, nonRecoverableTax, incurredOn, paidOn, reference y datos de registro/anulación. Supervisor solo su propio comprobante y registro; sin listado general.
- TimeEntryOperational: id, projectId, itemId, stageId, workerId, workedOn, minutes, notes y estado de anulación. TimeEntryFinancial agrega hourlyRateSnapshot, laborCost.
- WorkerRate: id, workerId, effectiveFrom, hourlyRate; exclusivamente roles autorizados.
- Document: id, projectId, destino específico, classification, originalName, contentType, sizeBytes, status, createdAt; nunca credenciales ni ruta de almacenamiento interna. Descarga autorizada separada.
- ProjectFinancialSummary: projectId, saleAmount, saleTax, saleTotal, collected, receivable, expenseCost, laborCost, directCost, budgetAmount, remainingCostEstimate, projectedCost, projectedMarginAmount, projectedMarginPct, budgetVariance, financialStatus. Estimaciones ausentes y margen porcentual sin denominador: null. Cobranza bruta, margen neto según ADR-07.
- ListResponse<T>: items, page, limit, total. Paginación por defecto 1/25, máximo 100; orden estable por criterio autorizado e id. Filtros tipados por recurso, sin SQL libre.
- ErrorResponse: statusCode, code, message, requestId, details? (errores de validación sin valores sensibles). 400 entrada inválida, 401 no autenticado, 403 sin permiso, 404 inexistente, 409 conflicto de negocio/concurrencia/idempotencia, 413 tamaño excedido, 415 tipo no permitido.

## Historial
- 0.1.0: propuesta inicial.
- 0.2.0: contratos de entrada/salida alineados con alcance, roles y seguridad; revisión pendiente.

## Contratos complementarios
CancelItem y ReopenStage: reason obligatorio. UpdateItem: name?, description?, weight?. UpdateTemplate: name?, description?. ReplaceTemplateStages: stages con name, weight, position. ReopenProject usa TransitionProject con reason. FinancialStatus: UNPAID, PARTIAL, PAID (total cero se considera PAID). El resumen incluye currentDirectMarginAmount y finalMarginAmount (este último solo CLOSED). Los campos de dashboard se definen en ADR-06.

**Cierre documental:** 1.0.0 — ratificación integral y armonización del 2026-12-15. No acredita implementación ni ejecución de QA.


---

# ADR-06 — API REST

**Versión:** 1.2.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** 03,04,05,07,08.
**Dependencias ratificadas:** ADR-03@1.1.0, ADR-04@1.0.0, ADR-05@1.0.0, ADR-07@1.2.0, ADR-08@1.1.0.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.

## Contrato común

Prefijo `/api/v1`. JSON camelCase; dinero decimal string, fechas operativas ISO date y eventos UTC. Paginación `page=1&limit=25`, máximo 100; respuesta `{items,page,limit,total}`; orden estable por fecha/id o posición/id. Error `{statusCode,code,message,requestId,details?}`. HTTP 200 consulta/edición/replay, 201 alta, 204 eliminación vacía/logout, 400 entrada inválida, 401 identidad, 403 permiso, 404 ausencia, 409 conflicto, 413 tamaño, 415 tipo, 503 dependencia no disponible. Swagger documenta DTO y errores reales. No devolver modelos Prisma directamente. IDs de padre exclusivamente en ruta; validar pertenencia y permisos también en recursos hijos.

## Catálogo de operaciones

A=ADMIN, S=SUPERVISOR, F=FINANCE, V=VIEWER; T=todos autenticados. `CRUD` significa GET colección, GET /:id, POST colección y PATCH /:id; no implica DELETE. En filas CRUD se indican permisos de lectura y escritura por separado. Campos restringidos y estados se validan antes de mutar; una ruta de lectura no otorga acceso a campos financieros.

| Método y ruta | Roles | Servicio / resultado |
|---|---|---|
| GET /health/live; GET /health/ready | Público | Estado mínimo, readiness de dependencias requeridas por unidad |
| POST /auth/login | Público | login; token y expiración |
| GET /auth/me; POST /auth/logout; POST /auth/change-password | T | Identidad, revocar sesión, cambiar contraseña propia |
| CRUD /users; POST /users/:id/deactivate; POST /users/:id/reset-password | A | Catálogo, desactivación, reset; proteger último admin |
| CRUD /customers | R:T; W:A,F | Catálogo de clientes |
| POST /customers/:id/archive | A | Archivar cliente |
| CRUD /suppliers | R:A,S,F; W:A,F | Catálogo de proveedores |
| POST /suppliers/:id/archive | A | Archivar proveedor |
| CRUD /expense-categories | R:A,S,F; W:A | Catálogo editable |
| POST /expense-categories/:id/archive | A | Desactivar categoría |
| GET /projects; GET /projects/:id | T | Proyección operativa o financiera según rol |
| POST /projects | A,F | Crear pedido |
| PATCH /projects/:id | A,S | Solo campos operativos autorizados |
| PATCH /projects/:id/financial | A,F | Precio, impuesto, presupuesto, estimación; auditar; en DELIVERED solo estimación de costo restante, el resto se rechaza completo |
| POST /projects/:id/transition | A,S | Transición según matriz final de estados; cancelación, cierre y reapertura solo A; DELIVERED→ACTIVE solo A y con motivo obligatorio |
| GET /projects/:id/status-events | A,S,F | Historial operativo sin datos financieros |
| GET /projects/:id/financial-changes | A,F | Historial financiero |
| GET /projects/:id/items; GET /items/:id | T | Partidas |
| POST /projects/:id/items; PATCH /items/:id; DELETE /items/:id; POST /items/:id/cancel | A,S | Crear, editar, eliminar vacío, cancelar con motivo |
| CRUD /templates | R:T; W:A,S | Plantillas reutilizables |
| PUT /templates/:id/stages | A,S | Reemplazar etapas en transacción |
| POST /templates/:id/archive | A | Archivar plantilla |
| GET /items/:id/stages; GET /stages/:id | T | Etapas |
| POST /items/:id/stages; PATCH /stages/:id; DELETE /stages/:id | A,S | Crear, editar campos operativos, eliminar vacío |
| PUT /items/:id/stages/order | A,S | Reordenar conjunto exacto |
| POST /stages/:id/progress; POST /stages/:id/status; POST /stages/:id/reopen | A,S | Avance, estado, reapertura; reglas finales ADR-07 |
| GET /stages/:id/tasks; GET /tasks/:id | T | Tareas |
| POST /stages/:id/tasks; PATCH /tasks/:id; DELETE /tasks/:id; POST /tasks/:id/status | A,S | Gestionar tareas y estado |
| GET /projects/:id/payments | A,F | Cobros vigentes e históricos según filtro |
| POST /projects/:id/payments; POST /payments/:id/void | A,F | Registrar cobro bruto, anular con motivo |
| GET /projects/:id/expenses | A,F | Gastos del proyecto |
| GET /expenses/:id | A,F; S solo propio | Detalle de gasto autorizado |
| POST /projects/:id/expenses | A,S,F | Registrar costo incurrido |
| POST /expenses/:id/mark-paid; POST /expenses/:id/void | A,F | Registrar pago total o anular con motivo |
| CRUD /workers | R:T; W:A,S | Personal sin tarifas en respuesta operativa |
| POST /workers/:id/deactivate | A | Desactivar trabajador |
| GET /workers/:id/rates | A,F | Historial de tarifa |
| POST /workers/:id/rates | A | Insertar tarifa con vigencia; no edición retrospectiva |
| GET /projects/:id/time-entries; GET /workers/:id/time-entries | T | Horas; proyección financiera exclusiva A,F |
| POST /projects/:id/time-entries; POST /time-entries/:id/void | A,S | Registrar duración o anular; corrección por reemplazo |
| GET /projects/:id/financial-summary | A,F | Agregaciones de costos, cobros y margen |
| GET /projects/:id/documents | T | Listar exclusivamente documentos autorizados |
| POST /projects/:id/documents | A,S,F | Multipart; S operativo o comprobante de gasto propio |
| GET /documents/:id/download | T según clasificación | Descargar READY como attachment; S excepción comprobante propio |
| DELETE /documents/:id | A,S,F según clasificación | Baja trazable; S no elimina comprobantes financieros |
| GET /dashboard/operations; GET /dashboard/workforce | T | Indicadores operativos y horas sin costos restringidos |
| GET /dashboard/finance | A,F | Indicadores financieros |

Sin rutas de comentarios independientes, archivo de proyectos ni bitácora genérica. Corrección de horas por anulación y reemplazo. Logs de seguridad se consultan operativamente, no por API. No se agrega CRUD genérico.

## Filtros y consultas

Clientes/proveedores/trabajadores/plantillas/categorías: q, active o archived según entidad. Proyectos: q, customerId, status, responsibleUserId, dueFrom, dueTo. Movimientos: from, to (inclusive en fecha operativa), itemId, voided; gastos además categoryId, supplierId, paid; horas además workerId. Documentos: classification (solo autorizadas). Dashboard: filtros según contrato inferior. No exponer filtros financieros a roles restringidos. Listados no cargan binarios ni relaciones completas profundas.

## Integridad y funciones

- `createPayment`, `createExpense`, `createTimeEntry`: clientRequestId obligatorio; clave única por tabla, hash de payload normalizado incluyendo padre, autorización antes de replay; misma solicitud devuelve registro existente (200), distinta devuelve 409. Validar concurrencia en transacción; para cobros bloquear proyecto, para horas bloquear proyecto y trabajador en orden consistente.
- `voidPayment`, `voidExpense`, `voidTimeEntry`: razón obligatoria, actor y fecha; sin borrado físico ni cambio de importe. No usar anulación para simular devolución real.
- `updateProjectFinancial`: validar saldo contra precio bruto y registrar antes/después en la misma transacción.
- `calculateProjectProgress`, `calculateFinancialSummary`: cálculo desde registros vigentes; no tablas de totales; evitar N+1, agregar en PostgreSQL.
- `uploadDocument`, `downloadDocument`, `deleteDocument`: respetar estados y reconciliación MinIO de ADR-08.
- Permisos declarativos y selección de campos explícita en todos los caminos incluidos listados, dashboard, replay y errores. Rechazar propiedades desconocidas. No aceptar tarifas, costos, estados o auditoría mediante PATCH genérico.

## Decisiones recomendadas

API-D01 prefijo versionado; API-D02 acciones explícitas para cambios sensibles; API-D03 separar edición operativa y financiera; API-D04 idempotencia obligatoria en movimientos; API-D05 listados filtrados y paginados; API-D06 reportes mediante consultas existentes y dashboard, sin motor de reportes; API-D07 Swagger como contrato generado.

## Historial
- 0.1.0: propuesta inicial.
- 0.2.0: catálogo ampliado, autorización por operación y reconciliación de formato con ADR-05/08.
- 1.2.0: D-U07-01 y D-U07-02 — PATCH financial restringido en DELIVERED y DELIVERED→ACTIVE solo ADMIN con motivo obligatorio.

API-D08: autorización por operación y campo; API-D09: agregaciones en PostgreSQL; API-D10: sin CRUD genérico ni capas adicionales.

## Contrato dashboard
Operations: {countsByStatus, overdueCount, upcomingCount}; atraso ACTIVE/ON_HOLD con dueDate anterior a hoy local; próximas entregas ACTIVE/ON_HOLD desde hoy hasta hoy+7 días inclusive. El listado /projects aporta el avance por proyecto. Finance: {projectCount,saleAmount,saleTax,saleTotal,collected,receivable,directCost,projectedCost,projectedMarginAmount,missingEstimateCount}; filtra customerId/status, defecto ACTIVE/ON_HOLD/DELIVERED; proyectados null si falta estimación de cualquier proyecto seleccionado. Workforce: {minutes,totalEntries,byWorker,byProject}; from/to por workedOn inclusivo; agregar laborCost solo A/F. Los grupos contienen ID, minutes y, si autorizado, laborCost. No mezclar cartera con movimientos por periodo. Los importes usan cadenas decimales.

**Cierre documental:** 1.2.0 — incorporación de D-U07-01 y D-U07-02 (2026-12-17) sobre la ratificación integral del 2026-12-15. No acredita implementación ni ejecución de QA.


---

# ADR-07 — Reglas de negocio

**Versión:** 1.2.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** 02,03.  
**Dependencias ratificadas:** ADR-02@1.0.0, ADR-03@1.1.0.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.

## Decisiones y especificación

## 7. Reglas operativas

### Proyectos y producción

- Crear borrador con cliente existente, precio acordado, nombre y fechas opcionales. Precio ≥ 0, fecha de entrega no anterior a inicio. No habilitar clientes archivados para nuevos proyectos. Folio visible `IOT-{folio}`.
- Un proyecto se activa con al menos una partida activa con etapas. Se puede crear la primera partida y copiar plantilla en la misma transacción. Si no se selecciona plantilla, crear etapas manualmente antes de activar.
- Plantilla inicial sugerida: medidas, diseño, aprobación, compra, preparación, fabricación, ensamble, acabados, calidad, instalación, entrega. Pesos iniciales respectivamente 5, 10, 5, 10, 5, 30, 10, 10, 5, 8, 2; ajustables.
- Copiar plantilla a partida; modificaciones posteriores no afectan proyectos existentes. No mantener sincronización. Reordenar todas las posiciones en una transacción, validando el conjunto completo y evitando colisiones de índices (posiciones temporales).
- Etapas y tareas se pueden ejecutar en paralelo; posición es presentación, no dependencia obligatoria. Avance de etapa manual 0–100, estado ordinario derivado del avance: 0 PENDING, mayor que 0 y menor que 100 IN_PROGRESS, 100 COMPLETED. BLOCKED conserva avance y exige motivo; SKIPPED exige motivo, excluye peso y no admite progreso mientras esté omitida. Reabrir restablece estado ordinario según avance (si COMPLETED o SKIPPED, reinicia a 0); no omitir la última etapa aplicable. Para completar, todas sus tareas deben estar DONE; tareas no calculan avance automáticamente. No agregar/reabrir tareas en etapa completada sin reabrir etapa explícitamente. Conservar fechas y resetear completed_at al reabrir.
- No borrar etapas con horas, documentos, tareas o progreso. Permitir borrar etapas vacías solo en DRAFT o ACTIVE y mantener al menos una etapa por partida activa. No borrar partidas con registros asociados; cancelación explícita con razón (en status event o campo de razón según se confirme), conserva costos. Añadir campos `cancelled_at`, `cancellation_reason` a project_items al implementar.
- Partida completa cuando todas sus etapas aplicables están completas y existe al menos una aplicable; recalcular estado en transacción. Partida cancelada no se incluye en denominador de avance, sí en costos. Proyecto no puede entregarse si no tiene al menos una partida no cancelada y todas esas partidas completas.
- Transiciones: DRAFT→ACTIVE/CANCELLED; ACTIVE→ON_HOLD/DELIVERED/CANCELLED; ON_HOLD→ACTIVE/CANCELLED; DELIVERED→CLOSED/ACTIVE (reapertura a producción solo ADMIN y con motivo); CLOSED→DELIVERED (reapertura admin con motivo); CANCELLED terminal. Motivo obligatorio al cancelar, pausar y reabrir. Evento por cambio, incluida creación. No editar producción en DELIVERED/CLOSED/CANCELLED; reabrir primero. En DELIVERED la producción sigue congelada y solo es actualizable la estimación de costo restante; precio, impuesto y presupuesto se rechazan completos, sin aplicación parcial, y para modificarlos el proyecto debe regresar antes a ACTIVE por transición autorizada. Permitir cobros/gastos/horas en ACTIVE, ON_HOLD y DELIVERED; no en DRAFT, CLOSED o CANCELLED. DRAFT permite definir alcance. Cancelación con movimientos financieros pendientes de regularizar requiere resolución administrativa fuera del MVP; bloquear cancelación si existen cobros no anulados, en vez de ocultar deuda o asumir reembolso. No anular dinero realmente recibido para simular reembolso. Reembolsos y notas de crédito quedan fuera del MVP.
- Cierre exclusivamente ADMIN exige DELIVERED, saldo cero, todos los gastos vigentes pagados y remaining_cost_estimate = 0. Cancelación y cualquier reapertura exclusivamente ADMIN con motivo. ADMIN/SUPERVISOR ejecutan las restantes transiciones. No cambiar precio o IVA si los cobros acumulados superan el nuevo total comercial. Reapertura permite corrección trazable. No automatizar cierre.
- Avance de partida = sum(peso_etapa × avance_etapa)/sum(peso_etapa), excluyendo SKIPPED. Avance de proyecto = sum(peso_partida × avance_partida)/sum(peso_partida). Peso de partida positivo, por defecto 1. Sin etapas, avance cero; excluir canceladas. Redondear únicamente presentación a 2 decimales.

### Cobros y gastos

- Precio es importe acordado del pedido; cobro es dinero recibido, gasto es costo directo incurrido, pagado o no. No confundir flujo con margen. Registrar anticipos después de activar; fecha no futura para movimientos efectivos. No sobrepago en MVP; validar sumatoria dentro de transacción con bloqueo del proyecto. Exceso devuelve 409. Anulación con motivo y actor; no modificación de importe. No anular en CLOSED sin reabrir.
- Gastos positivos vinculados obligatoriamente al proyecto, opcionalmente a partida; categorías de catálogo editable. No inventario ni existencias. Comprobantes opcionales. Una partida cancelada conserva gastos anteriores y no acepta nuevos cargos específicos; gasto general puede registrarse si proyecto activo.
- No implementar impuestos automáticos, facturas CFDI, devoluciones, cuentas por pagar ni órdenes de compra. Acordar cómo se tratarán devoluciones antes de ampliar alcance.

### Horas y tarifas

- Captura manual de minutos por trabajador, día, proyecto y opcionalmente partida/etapa. Validar relaciones, fecha no futura, trabajador activo y tarifa vigente en fecha trabajada. Una etapa implica partida.
- Seleccionar última tarifa con effective_from ≤ worked_on; snapshot y costo calculado por servidor al crear. Nuevas tarifas no modifican registros anteriores. No editar ni eliminar tarifas usadas; insertar cambio con nueva fecha. No aceptar tarifas ni costo enviados por supervisor.
- Costo laboral = round(minutes × hourly_rate_snapshot / 60, 2). Suma de minutos no anulados de trabajador por día ≤ 1440; serializar registro mediante bloqueo de trabajador (después de proyecto) para evitar concurrencia. No controlar traslapes de reloj en MVP porque solo se capturan duraciones. No asignar mano de obra interna por gastos manuales.

### Rentabilidad

```text
collected = sum(payments.amount WHERE not voided) # efectivo recibido, IVA incluido
receivable = sale_amount + sale_tax - collected
expense_cost = sum(expenses.net_amount + expenses.non_recoverable_tax WHERE not voided)
labor_cost = sum(time_entries.labor_cost WHERE not voided)
direct_cost = expense_cost + labor_cost
current_direct_margin_amount = sale_amount - direct_cost
projected_cost = direct_cost + remaining_cost_estimate
projected_margin_amount = sale_amount - projected_cost
projected_margin_pct = projected_margin_amount / sale_amount * 100
budget_variance = budget_amount - projected_cost
```

Estimación pendiente y presupuesto son entradas opcionales; si faltan, sus indicadores son null, nunca cero implícito. Margen porcentual null cuando venta = 0. Margen acumulado no equivale a utilidad realizada antes de terminar. En proyectos cerrados, costo final = costo directo y margen final = venta menos costo directo. Sin gastos indirectos. Registrar base sin IVA e impuesto separado; incluir únicamente IVA no recuperable en costo directo. non_recoverable_tax entre cero y tax_amount, capturado explícitamente sin cálculo fiscal automático. Margen sobre base sin IVA. Cobranza y saldo contra total comercial con IVA. Cobrado menos gastos pagados es flujo directo parcial, excluye desembolso efectivo de nómina; no etiquetarlo como caja neta. Cancelados fuera de cartera activa y proyecciones, conservados en reportes históricos con estado explícito.

## Historial

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1.0 | 2026-12-15 | Separación del ADR original |
| 1.0.0 | 2026-12-15 | Aprobación de las siete decisiones; detalles y dependencias pendientes de ratificación |
| 1.2.0 | 2026-12-17 | D-U07-01 protección financiera en DELIVERED y D-U07-02 reapertura a producción solo ADMIN con motivo |


## Reglas finales ratificadas
RN-D01 avance manual; D02 etapas paralelas; D03 neto e impuesto separado; D04 sin sobrepagos; D05 categorías editables; D06 cierre manual ADMIN; D07 costos incurridos; D08 protección financiera en DELIVERED: solo se actualiza la estimación de costo restante y toda presencia de precio, impuesto o presupuesto se rechaza completa, sin aplicación parcial, con permisos por rol sin cambios; D09 reapertura a producción DELIVERED→ACTIVE solo ADMIN y con motivo obligatorio, registrada como evento con actor y fecha e historial íntegro; las reglas de reapertura desde CLOSED no cambian. Estado financiero derivado: PAID si saldo cero, UNPAID si saldo positivo sin cobros, PARTIAL en otro caso. No existe OVERPAID. Toda modificación de negocio en CLOSED se rechaza salvo reapertura ADMIN. En CANCELLED no se admiten nuevos movimientos; historial permanece. No se anula dinero efectivamente recibido para simular reembolso.

**Cierre documental:** 1.2.0 — incorporación de D-U07-01 y D-U07-02 (2026-12-17) sobre la ratificación integral del 2026-12-15. No acredita implementación ni ejecución de QA.


---

# ADR-08 — Seguridad y archivos

**Versión:** 1.1.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** 01,02,03.  
**Dependencias ratificadas:** ADR-01@1.1.0, ADR-02@1.0.0, ADR-03@1.1.0.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.

## Decisiones y especificación

## 9. Documentos y MinIO

Bucket privado, credenciales por entorno, sin acceso anónimo. Clave aleatoria `projects/{projectId}/{uuid}` sin nombre original en ruta. Límite inicial aprobado 25 MiB; PDF, JPEG, PNG, WebP; validar tamaño y firma real del contenido, no confiar en extensión o header. Descargar como attachment con autorización por clasificación en API; no URL pública. No previsualizar contenido activo. No se incluye antivirus en MVP; restringir tipos y usuarios de carga, reconsiderar para producción.

PostgreSQL y MinIO no comparten transacción: crear metadato PENDING, subir objeto con hash/tamaño, marcar READY tras éxito; solo READY descargable. Si falla, marcar FAILED y eliminar objeto cuando sea posible. DELETE marca DELETE_PENDING, borra objeto y marca DELETED; reintento idempotente. CLI de reconciliación recupera pendientes/fallidos antiguos sin borrar READY y reporta inconsistencias; sin worker permanente. QA prueba caída de MinIO y recuperación con el almacenamiento real. Adjuntos de movimientos anulados permanecen disponibles para usuarios autorizados. Supervisor puede adjuntar y descargar exclusivamente comprobantes de gastos creados por él; no eliminar comprobantes financieros. Cambio de contraseña propia revoca todas las sesiones. Registrar eventos de seguridad en logs protegidos sin API independiente.

## 10. Seguridad y operación

- Validar variables al iniciar, secretos fuera de Git, TLS en exposición de producción, CORS allowlist, límite de solicitudes al login y cargas. No registrar contraseñas, tokens ni archivos en logs.
- Sesiones opacas aleatorias de 256 bits, solo hash SHA-256 en PostgreSQL; Bearer token por HTTPS; consultar sesión, expiración, usuario activo y rol vigente por solicitud. Expiración absoluta de 12 horas; logout revoca sesión; reset de contraseña o desactivación revoca todas las sesiones. Argon2id para contraseñas. Bootstrap admin por CLI sin contraseña predeterminada; sin registro público; proteger último administrador activo en transacción.
- Swagger protegido o deshabilitado en producción. Health público solo con estado mínimo. No publicar PostgreSQL ni MinIO directamente en internet.
- Migraciones versionadas, `prisma migrate deploy` para entornos compartidos; no `db push` en producción. Backups coordinados PostgreSQL y MinIO y restauración comprobada antes de declarar operativo. QA en DB/bucket separados y datos ficticios.
- Logs estructurados requestId, método, ruta, status, duración y actor cuando exista. Movimientos financieros inmutables con anulación trazable; no construir auditoría genérica. Cambios de precio/presupuesto son sensibles: registrar actor, antes/después y fecha en tabla `project_financial_changes` (id, project_id, actor_id, changed_at, before_json, after_json), insertada en la misma transacción; acceso ADMIN/FINANZAS por GET /projects/:id/financial-changes. Esta es la única tabla adicional de auditoría financiera.

## Decisiones aprobadas

SEC-D01 A: sesiones opacas; SEC-D02 A: 12 h; SEC-D03 A: reset por ADMIN; SEC-D04 A: bootstrap CLI; SEC-D05 A: archivos privados hasta 25 MiB; SEC-D06 B: Internet con HTTPS; SEC-D07 A: MFA diferido. Dependencias ratificadas.

## Historial

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1.0 | 2026-12-15 | Separación del ADR original |
| 0.2.0 | 2026-12-15 | Propuesta de sesiones opacas y revisión de seguridad |

| 1.0.0 | 2026-12-15 | Aprobación de las siete decisiones |


**Cierre documental:** 1.1.0 — ratificación integral y armonización del 2026-12-15. No acredita implementación ni ejecución de QA.


---

# ADR-09 — QA funcional

**Versión:** 1.1.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** 03,04,06,07,08.  
**Dependencias ratificadas:** ADR-03@1.1.0, ADR-04@1.0.0, ADR-06@1.2.0, ADR-07@1.2.0, ADR-08@1.1.0.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.

## Decisiones y especificación

## 12. Desarrollo y QA

Sin pruebas unitarias nuevas, Jest/Vitest ni cobertura como gate. Si el repositorio ya existe, no borrar pruebas existentes sin autorización. QA reproducible con HTTP real (curl o script Node fetch) sobre NestJS levantado, PostgreSQL real y MinIO real. Se pueden automatizar escenarios completos, no funciones aisladas. Swagger sirve para exploración manual, no sustituye evidencia de regresión. No mocks, stubs de éxito ni repositorios falsos.

### Escenario base QA-01

1. Crear ADMIN y autenticar SUPERVISOR y FINANCE; crear cliente y proyecto de 100000.00 netos, IVA 16000.00, presupuesto 60000.00 y estimación pendiente inicial 30000.00. Crear una partida con dos etapas peso 1 y activar.
2. Registrar anticipo 58000.00; saldo 58000.00. Repetir misma clave: un solo pago. Intentar 60000.00 adicional: 409 sin cambio.
3. Registrar materiales 20000.00 y servicios 6000.00, ambos pagados y con impuesto no recuperable cero. Crear trabajador tarifa 100.0000; registrar cinco jornadas de 480 minutos en fechas con tarifa vigente. Costo laboral 4000.00; gasto directo 26000.00; costo total 30000.00.
4. Completar una etapa, segunda en 30%: avance 65%. Resumen: costo proyectado 60000.00; margen proyectado 40000.00, 40%; desviación cero; costo acumulado 30000.00.
5. Crear nueva tarifa 120.0000 efectiva después de jornadas anteriores; costos históricos siguen en 4000.00. Registrar y anular un gasto de 100.00, verificar regreso a total anterior. Supervisor no puede leer importes ajenos, tarifas ni cobros; solo su propio gasto.
6. Subir PDF ficticio válido, descargar con hash idéntico; comprobante financiero inaccesible al supervisor. Reiniciar API, verificar registros persistentes. Completar etapas y liquidar 58000.00, fijar estimación restante cero, entregar y cerrar. Saldo 0.00, costo 30000.00, margen directo final 70000.00 (70%). Dashboard histórico filtrado incluye proyecto cerrado.

### Casos negativos esenciales por riesgo

- IDs ajenos a proyecto, tarea en etapa completada, avance fuera de rango, pago/gasto no positivo, horas negativas, día >1440 min, tarifa inexistente, edición de cerrado, eliminación de objeto referenciado: rechazo sin cambio persistente.
- Dos cobros concurrentes que juntos exceden saldo: solo uno puede confirmarse. Misma clave con payload distinto: 409. Dos registros concurrentes que superan límite diario: no exceder límite.
- Intento de asignar role, price, hourlyRateSnapshot, laborCost u otros campos no autorizados: rechazo; usuario desactivado no conserva acceso; último admin no se desactiva.
- Fallo MinIO real: no documento READY inexistente; reconciliación/reintento recuperable. No certificar recuperación si no se ejecutó.
- Presupuesto/estimación ausentes, precio cero, partida cancelada, varias partidas, múltiples pagos/gastos/horas: totales correctos, sin duplicación por joins.

## Historial

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1.0 | 2026-12-15 | Separación del ADR original; propuesta sin aprobar |

## Política aprobada y entorno

QA-D01–D08: exclusivamente HTTP real y componentes reales, Node fetch y node:assert/strict sin framework adicional, base y bucket exclusivos de QA, regresión por impacto, QA integral al final, evidencia breve y sin cuotas de pruebas ni cobertura. Prohibido ejecutar limpieza o mutaciones de QA contra producción; credenciales de QA sin acceso a producción. Los escenarios crean datos propios y pueden repetirse. Comandos previstos: npm run qa y npm run qa -- --scenario finance.

Escenario financiero adicional: venta neta 100000, IVA 16000, anticipo 58000, materiales 25000 y servicios 5000 netos, 80 horas a 100, IVA de gastos recuperable, estimación restante 20000. Esperado: saldo 58000, costo 38000, proyectado 58000, margen 42000 (42%), desviación favorable 2000.

Reporte: unidad, endpoint real, entrada, esperado/observado, persistencia, regresiones relevantes, compilación, pendientes, estado. No secretos.

QA adicional: gasto neto 100.00 con IVA 16.00 y no recuperable 6.00 aporta 106.00 al costo; gasto impagado bloquea cierre; etapa omitida excluye peso; cancelación con cobro vigente rechazada.

**Cierre documental:** 1.1.0 — ratificación integral y armonización del 2026-12-15. No acredita implementación ni ejecución de QA.


---

# ADR-10 — Roadmap

**Versión:** 1.0.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** 01,02,03,04,05,06,07,08,09,11.  
**Dependencias ratificadas:** ADR-01@1.1.0, ADR-02@1.0.0, ADR-03@1.1.0, ADR-04@1.0.0, ADR-05@1.0.0, ADR-06@1.2.0, ADR-07@1.2.0, ADR-08@1.1.0, ADR-09@1.1.0, ADR-11@1.0.0.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.

## Decisiones y especificación

### Secuencia de implementación (cada unidad runnable)

| Unidad | Entrega observable | QA principal |
|---|---|---|
| U01 | API, DB, migraciones, login y roles | Login real y endpoint protegido; reinicio mantiene usuario |
| U02 | Cliente y proyecto registrado | Crear cliente y proyecto, consultar folio y persistencia |
| U03 | Partidas, plantilla y avance | Copiar plantilla, añadir etapa, avanzar y validar pesos |
| U04 | Cobranza | Anticipo, saldo, replay y rechazo de sobrepago |
| U05 | Gastos | Costo directo y anulación |
| U06 | Trabajador, tarifa y horas | 40 horas repartidas en días; costo histórico |
| U07 | Resumen y ciclo de entrega | Conciliar totales, entregar, cerrar y reabrir |
| U08 | Archivos | Subir, descargar, verificar hash, eliminar y recuperar fallo |
| U09 | Dashboard | Agregados reconciliados con proyectos y permisos |
| U10 | QA integral y operación | Recorrido completo y restauración en entorno previsto |

U01 requiere las decisiones de arquitectura y seguridad aprobadas y autorización de inicio. Las decisiones de diseño están ratificadas; cualquier ampliación material se escala antes de implementar. No construir módulos vacíos ni endpoints que devuelvan resultados ficticios. Cada unidad modifica solo lo necesario, ejecuta su recorrido real y los recorridos previos afectados; no esperar U10 para validar.

## Historial

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1.0 | 2026-12-15 | Separación del ADR original; propuesta sin aprobar |

## Dependencias de implementación
U01 ninguna; U02 U01; U03 U02; U04 U02; U05 U03; U06 U03; U07 U04/U05/U06; U08 U02 y seguridad; U09 U03/U07; U10 todas.

Instalación nativa sin Docker. U01 incluye CLI de administrador, health, sesiones opacas y cuatro roles. U05 incluye proveedores, categorías, impuesto y fecha de pago. U08 usa MinIO real. U10 incluye instalación reproducible, restauración de respaldo, revisión de seguridad y rendimiento representativo. Fase 2 frontend únicamente tras aceptación funcional del backend. No implementar módulos vacíos, pruebas unitarias nuevas, mocks, refactorizaciones ajenas, dependencias o capas injustificadas. Mantener Swagger real.

**Cierre documental:** 1.0.0 — ratificación integral y armonización del 2026-12-15. No acredita implementación ni ejecución de QA.


---

# ADR-11 — Aceptación

**Versión:** 1.0.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** 06,07,08,09.  
**Dependencias ratificadas:** ADR-06@1.2.0, ADR-07@1.2.0, ADR-08@1.1.0, ADR-09@1.1.0.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.

## Decisiones y especificación

### Evidencia para aceptación

Por unidad: comando de arranque, versión/migración, endpoints reales ejercitados, inputs y outputs esperados/observados (sin secretos), persistencia o consulta posterior, casos negativos relevantes y regresiones afectadas. Typecheck y build como guardrails, no como prueba funcional. Reporte breve con archivos modificados, resultados y límites.

Estados: IMPLEMENTED (código existe), VERIFIED (recorrido real comprobado), OPERATIVE (entorno previsto y requisitos operativos verificados). PASS solo con evidencia funcional requerida; REWORK si fallo acotado; ESCALATE si decisión o riesgo nuevo. No número mínimo de pruebas, capturas ni documentación. Fase 2 solo cuando los casos funcionales acordados estén VERIFIED; producción exige además seguridad, backups y restauración comprobada.

## Historial

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1.0 | 2026-12-15 | Separación del ADR original; propuesta sin aprobar |

## Criterios de aceptación aprobados
ACE-01 funcionalidad solicitada; ACE-02 compila y typecheck; ACE-03 API real; ACE-04 resultados según negocio; ACE-05 persistencia; ACE-06 permisos; ACE-07 sin simulación; ACE-08 regresiones afectadas sin fallos conocidos; ACE-09 Swagger fiel; ACE-10 errores críticos resueltos; ACE-11 alcance respetado; ACE-12 sin decisiones improvisadas.

PENDING: pendiente; BLOCKED: impedimento. Decisiones de transición: PASS continuar; REWORK corregir fallo concreto; ESCALATE resolver decisión/riesgo; BLOCKED impedimento no resoluble por ejecutor. No auditorías adicionales sin riesgo identificado. Evidencia mínima por dominio: login/revocación, CRUD autorizado de catálogos, cliente/pedido, partidas y plantilla copiada, avance, cobro/saldo, gasto/impuesto/pago/anulación, trabajador/tarifa/horas, rentabilidad, archivo real autorizado, dashboard conciliado e historial sensible.

**Cierre documental:** 1.0.0 — ratificación integral y armonización del 2026-12-15. No acredita implementación ni ejecución de QA.
