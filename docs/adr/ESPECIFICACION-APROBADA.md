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
- ADR-12-MCP-QA: 1.0.0 (APROBADO)
- ADR-13-FRONTEND: 1.0.0 (APROBADO)
- ADR-14-TESORERIA: 1.0.0 (APROBADO)
- ADR-15-PERMISOS: 1.0.0 (APROBADO)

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


## Extensión FIN17 · IVA administrativo

La extensión FIN17 incorpora asignaciones de IVA por cobro, revisiones de clasificación de compras, asignaciones por abono, ajustes manuales y liquidaciones administrativas de IVA. Los saldos y totales del reporte son derivados, no persistidos. Véanse los contratos en [FIN17](../fin01/FIN17-IVA-ADMINISTRATIVO.md).

## Extensión FIN18 · Flujo proyectado

La proyección es una lectura consistente de tesorería y obligaciones. Los eventos incluyen origen, vencimiento original, fecha proyectada, dirección, monto y marca de simulación. Las hipótesis viven en la solicitud. Sin persistencia, tablas nuevas ni cambios en la cartera. [Contrato](../fin01/FIN18-FLUJO-PROYECTADO.md).

## FIN19 · Resultados administrativos

DeliveryReview referencia una reapertura de producción por su evento único. Conserva decisión, motivo, referencia, usuario y fecha. El reporte mensual y los saldos por folio se calculan al consultar. Ver [FIN19](../fin01/FIN19-RESULTADOS-ADMINISTRATIVOS.md).

## FIN20 · Comportamiento de costos

CostRule contiene una sola referencia a categoría, trabajador, gasto de proyecto, gasto general o nómina. Revisiones inmutables por origen y mes de vigencia, con autor, fecha, motivo y evidencia. El historial no sobrescribe el documento original.

## FIN21 — Dashboard ejecutivo

Vista calculada en MXN de liquidez, proyección, cartera y compromisos, resultados, equilibrio y conciliaciones. Sin persistencia adicional.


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


## Extensión FIN17 · IVA administrativo

Las rutas privadas de FIN17 se documentan en [FIN17](../fin01/FIN17-IVA-ADMINISTRATIVO.md); reutilizan permisos financieros y las reglas de actor, fecha, idempotencia y reversión. ADMIN confirma conciliaciones de históricos, ajustes y vínculo de pagos manuales.

## Extensión FIN18 · Flujo proyectado

GET /cash-forecast y POST /cash-forecast/simulate requieren cash-forecast:read (ADMIN). HTTP 200, respuestas privadas sin caché, fecha local de Mérida, MXN decimal como texto. HTTP 400 para origen inválido, importe excesivo o repetido y fecha fuera del horizonte. [Contrato y escenarios](../fin01/FIN18-FLUJO-PROYECTADO.md).

## FIN19 · Resultados administrativos

GET /management-results?period=AAAA-MM admite page y limit, compara contra el mes anterior y pagina las líneas. POST /management-results/reopenings/{eventId}/review recibe decision (REWORK o INVALIDATE), reason y reference. HTTP 201 en revisión y repetición idéntica, 409 ante cambio o evento no elegible. Ambas rutas privadas son exclusivas de ADMIN.

## FIN20 · Punto de equilibrio

GET /break-even y POST /break-even/simulate calculan el equilibrio histórico y la planificación. GET y POST /break-even/rules consultan el historial y crean revisiones. Solo ADMIN. Contrato y límites en [FIN20](../fin01/FIN20-PUNTO-EQUILIBRIO.md).

## FIN21 — Dashboard ejecutivo

GET /api/v1/dashboard/executive?period=AAAA-MM. Solo ADMIN, sin caché. El mes es opcional y no admite fechas futuras.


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


## Extensión FIN17 · IVA administrativo

FIN17 amplía la guardia de cambio de saleAmount/saleTax: además del total comercial, cada componente debe cubrir lo asignado a cobros vigentes. Los cobros históricos sin asignación se concilian antes de capturas nuevas o cambios de precio/IVA de ese proyecto. No se recalcula la asignación histórica por cambiar el precio. La clasificación de compras no modifica costos históricos ni la contabilidad fiscal; conservar revisiones y mostrar datos incompletos. Ver [FIN17](../fin01/FIN17-IVA-ADMINISTRATIVO.md).

## Extensión FIN18 · Flujo proyectado

Horizonte móvil de 13 semanas. Cobros vencidos y sin fecha pendientes de reprogramación, salidas vencidas al primer día. Crédito separado de efectivo. Reserva de FIN17 por periodo desde el mes del corte. La salida simulada al SAT libera la porción correspondiente. Los abonos de deuda se confirman por cuenta manualmente para evitar sumar corte y MSI. Ver [FIN18](../fin01/FIN18-FLUJO-PROYECTADO.md).

## FIN19 · Resultados administrativos

Reconocer ventas y liberar costos en la entrega efectiva del proyecto, por historial de estados y precio histórico. Conciliar por separado nómina y horas. El cierre administrativo y su reapertura no repiten el ingreso. Mantener la entrega durante retrabajos y compensar una invalidación explícita en el mes de revisión. Ver [reglas FIN19](../fin01/FIN19-RESULTADOS-ADMINISTRATIVOS.md).

## FIN20 · Punto de equilibrio

Clasificar costos por comportamiento al variar el volumen, respetar vigencias y prioridad de excepciones por documento. Reutilizar entregas y costos de FIN19, retener el origen hasta su liberación y conciliar el diferencial fijo. No publicar un umbral definitivo con datos incompletos. Ver [FIN20](../fin01/FIN20-PUNTO-EQUILIBRIO.md).

## FIN21 — Dashboard ejecutivo

El periodo selecciona resultados, equilibrio e IVA mensual. La reserva acumulada y la previsión de 91 días se calculan al día local de Mérida en una misma transacción de solo lectura. Las alertas no generan movimientos.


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


---

# ADR-12 — Arquitectura MCP y QA mediante Inteligencia Artificial

**Versión:** 1.0.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-21  
**Dependencias para cierre:** 01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 11.  

## 1. Identificación

| Campo | Valor |
|---|---|
| Proyecto | IOTER Taller |
| Documento | ADR-12 |
| Versión | 1.0.0 |
| Estado | APROBADO |
| Fase | Integración MCP y QA inteligente |
| Dependencias | ADR-01 a ADR-11 |
| Backend base | U01-U10 VERIFIED |
| Responsable de implementación | OpenCode |
| Autoridad de desarrollo | ChatGPT |
| Autoridad de producto | Propietario de IOTER |

## 2. Contexto

Dependencias ratificadas: ADR-01@1.1.0, ADR-02@1.0.0, ADR-03@1.1.0, ADR-04@1.0.0, ADR-05@1.0.0, ADR-06@1.2.0, ADR-07@1.2.0, ADR-08@1.1.0, ADR-09@1.1.0, ADR-10@1.0.0, ADR-11@1.0.0. IOTER Taller dispone de un backend funcional verificado mediante pruebas reales sobre NestJS, PostgreSQL 16 y MinIO.

El sistema cuenta con:

- 19 tablas de aplicaciones.
- Cuatro roles de usuario.
- API REST documentada mediante OpenAPI.
- Autenticación mediante sesiones.
- Gestión operativa y financiera.
- Gestión documental.
- Indicadores globales.
- Pruebas funcionales reproducibles.
- Procedimientos de respaldo y restauración verificados.

Se requiere incorporar una capa de integración mediante Model Context Protocol (MCP) que permita a clientes de inteligencia artificial interactuar con el backend, ejecutar escenarios funcionales, identificar defectos y producir evidencia reproducible.

El MCP no sustituirá al backend ni al sistema de QA existente.

## 3. Objetivos

1. Permitir que clientes MCP interactúen con IOTER Taller.
2. Exponer operaciones de negocio controladas.
3. Automatizar pruebas funcionales.
4. Ejecutar pruebas exploratorias mediante inteligencia artificial.
5. Detectar inconsistencias financieras, operativas y de autorización.
6. Ejecutar pruebas adversariales sobre reglas de negocio.
7. Generar evidencia reproducible.
8. Convertir defectos descubiertos en regresiones permanentes.
9. Mantener independencia respecto del proveedor de inteligencia artificial.
10. Proteger completamente el entorno productivo.

## 4. Arquitectura aprobada

```text
AI CLIENT
    |
    v
IOTER QA MCP SERVER
    |
    +-- MCP Transport
    +-- Tool Registry
    +-- Environment Guard
    +-- REST API Client
    +-- Role Session Manager
    +-- QA Scenario Runner
    +-- Assertion Engine
    +-- Evidence Collector
    |
    v
IOTER BACKEND REST API
    |
    +-- PostgreSQL QA
    +-- MinIO QA
```

El MCP constituye una capa independiente de integración y ejecución.

El backend conserva la responsabilidad exclusiva sobre las reglas de negocio, autorización, persistencia y cálculos financieros.

## 5. Decisiones arquitectónicas aprobadas

### MCP-01 — Independencia del servidor

El servidor MCP será un componente independiente del backend NestJS.

No se implementará dentro de los módulos funcionales existentes.

### MCP-02 — Tecnología

El servidor MCP utilizará:

- TypeScript.
- Node.js.
- npm.
- Dependencias reproducibles mediante lockfile.

### MCP-03 — SDK oficial

Se utilizará el SDK oficial de Model Context Protocol.

No se desarrollará una implementación propia del protocolo ni de JSON-RPC.

### MCP-04 — Organización del repositorio

El MCP residirá en el directorio `/mcp` del mismo repositorio de IOTER Taller.

Contará con configuración, dependencias, compilación y documentación independientes.

### MCP-05 — Transporte

El transporte inicial será stdio.

El transporte remoto Streamable HTTP se implementará posteriormente, una vez verificada la seguridad del servidor local.

### MCP-06 — Integración REST

Todas las operaciones de negocio se ejecutarán mediante la API REST existente.

Queda prohibido modificar datos directamente en PostgreSQL o MinIO desde herramientas MCP.

### MCP-07 — Contratos de herramientas

Las herramientas podrán derivarse del contrato OpenAPI existente.

Cada herramienta deberá revisarse explícitamente antes de exponerse.

No se expondrán automáticamente todos los endpoints.

### MCP-08 — Sesiones independientes

El MCP utilizará sesiones independientes para los roles:

- ADMIN.
- FINANCE.
- SUPERVISOR.
- VIEWER.

No se simularán permisos ni se sustituirá la autorización del backend.

### MCP-09 — Entorno exclusivo QA

IOTER QA MCP utilizará exclusivamente infraestructura de pruebas.

La infraestructura incluirá:

- Backend QA.
- PostgreSQL QA.
- MinIO QA.
- Usuarios QA.
- Credenciales QA.
- Datos ficticios.

### MCP-10 — Prohibición de producción

IOTER QA MCP no podrá conectarse a producción.

No existirá una herramienta que permita cambiar arbitrariamente el destino de las solicitudes REST.

El aislamiento deberá comprobarse antes de habilitar operaciones.

### MCP-11 — Modalidades de QA

Existirán dos modalidades:

**QA determinista:** escenarios conocidos con resultados esperados reproducibles.

**QA exploratorio:** escenarios diseñados o ampliados por inteligencia artificial para descubrir comportamientos inesperados.

Ambas modalidades permanecerán claramente diferenciadas.

### MCP-12 — Assertions independientes

La determinación objetiva de resultados corresponderá a un motor de assertions independiente de la inteligencia artificial.

La IA podrá proponer expectativas, pero estas deberán contrastarse con las reglas aprobadas y los resultados reales.

### MCP-13 — Resultados estructurados

Las ejecuciones deberán producir resultados estructurados que permitan identificar:

- Operación ejecutada.
- Actor y rol.
- Parámetros autorizados.
- Resultado esperado.
- Resultado observado.
- Código HTTP.
- Tiempo de ejecución.
- Estado de la comprobación.
- Evidencia asociada.

### MCP-14 — Regresiones permanentes

Los defectos confirmados deberán poder reproducirse mediante escenarios deterministas.

La incorporación de nuevas regresiones permanentes requerirá revisión de la autoridad de desarrollo.

### MCP-15 — Separación entre QA y corrección

El agente de QA no modificará automáticamente el código fuente.

La corrección de defectos corresponderá a OpenCode mediante paquetes autorizados.

### MCP-16 — Clientes locales

La primera versión deberá funcionar con clientes MCP locales compatibles con stdio.

No dependerá inicialmente de una conexión remota con ChatGPT.

### MCP-17 — Integración remota

La exposición remota será una etapa posterior.

Requerirá autenticación, autorización, transporte seguro, aislamiento y controles de acceso adecuados.

### MCP-18 — Preservación del modelo de datos

El MCP no incorporará modificaciones a las 19 tablas existentes como parte de su arquitectura inicial.

No duplicará entidades del backend.

### MCP-19 — Independencia del proveedor IA

El MCP no dependerá obligatoriamente de OpenAI, Anthropic ni otro proveedor específico de inteligencia artificial.

Las operaciones deterministas podrán ejecutarse sin utilizar un modelo de IA.

### MCP-20 — Componentes reales

Las pruebas funcionales utilizarán componentes reales:

- Servidor MCP.
- API REST.
- NestJS.
- PostgreSQL.
- MinIO cuando corresponda.

No se utilizarán mocks para certificar recorridos funcionales.

### MCP-21 — Aislamiento por ejecución

Cada ejecución de QA deberá identificar sus propios recursos.

No se permitirá eliminar indiscriminadamente información de otras ejecuciones.

Las operaciones de limpieza deberán limitarse a recursos propios y respetar las reglas de negocio.

### MCP-22 — Límites de recursos

El MCP deberá incorporar límites configurables de:

- Tiempo de ejecución.
- Duración de solicitudes.
- Concurrencia.
- Cantidad de operaciones.
- Tamaño de archivos.
- Volumen de resultados.
- Reintentos.
- Consumo de recursos.

No se permitirán ejecuciones ilimitadas.

## 6. Responsabilidades de los componentes

| Componente | Responsabilidad |
|---|---|
| MCP Transport | Comunicación con clientes MCP |
| Tool Registry | Registro y descubrimiento de herramientas |
| Environment Guard | Protección y aislamiento del entorno |
| REST API Client | Comunicación con el backend |
| Role Session Manager | Gestión de sesiones por rol |
| QA Scenario Runner | Ejecución de escenarios deterministas |
| Assertion Engine | Comprobación objetiva de resultados |
| Evidence Collector | Registro de evidencia y reproducción |
| Backend | Reglas de negocio y persistencia |
| IA | Diseño y exploración de escenarios |
| OpenCode | Implementación de correcciones autorizadas |

Estos componentes se implementarán progresivamente.

No se crearán módulos vacíos ni estructuras especulativas para funcionalidades futuras.

## 7. Organización del repositorio

```text
ioter/
├── backend/
├── frontend/
├── mcp/
│   ├── src/
│   │   ├── server.ts
│   │   ├── config/
│   │   ├── transport/
│   │   ├── api-client/
│   │   ├── auth/
│   │   ├── tools/
│   │   ├── guards/
│   │   ├── scenarios/
│   │   ├── assertions/
│   │   └── evidence/
│   ├── qa/
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   ├── .env.example
│   └── README.md
└── docs/
    └── adr/
        └── ADR-12-MCP-QA.md
```

La estructura es orientativa. Cada unidad incorporará únicamente los componentes necesarios para su alcance funcional.

## 8. Catálogo inicial de herramientas

### 8.1 Entorno y descubrimiento

| Herramienta | Propósito |
|---|---|
| get_environment | Consultar identidad del entorno QA |
| get_backend_health | Consultar disponibilidad real del backend |
| list_api_operations | Descubrir operaciones autorizadas |
| get_api_contract | Consultar contratos disponibles |

### 8.2 Clientes y proyectos

| Herramienta | Propósito |
|---|---|
| create_customer | Crear cliente |
| create_project | Crear proyecto |
| list_projects | Listar proyectos |
| get_project | Consultar proyecto |
| update_project | Actualizar campos autorizados |
| transition_project | Ejecutar transición autorizada |

### 8.3 Producción

| Herramienta | Propósito |
|---|---|
| create_project_item | Crear partida |
| get_project_items | Consultar partidas |
| get_project_stages | Consultar etapas |
| update_stage_progress | Actualizar avance |
| complete_stage | Completar etapa |
| update_stage_task | Actualizar tarea |

### 8.4 Finanzas

| Herramienta | Propósito |
|---|---|
| register_payment | Registrar cobro |
| void_payment | Anular cobro |
| register_expense | Registrar gasto |
| mark_expense_paid | Registrar pago de gasto |
| void_expense | Anular gasto |
| get_financial_summary | Consultar rentabilidad |

### 8.5 Mano de obra

| Herramienta | Propósito |
|---|---|
| create_worker | Crear trabajador |
| create_worker_rate | Crear tarifa histórica |
| register_time_entry | Registrar duración |
| void_time_entry | Anular registro |
| get_time_entries | Consultar registros autorizados |

### 8.6 Documentos

| Herramienta | Propósito |
|---|---|
| upload_document | Cargar documento de prueba |
| list_documents | Consultar documentos |
| download_document | Recuperar documento autorizado |
| delete_document | Ejecutar eliminación autorizada |

### 8.7 Indicadores

| Herramienta | Propósito |
|---|---|
| get_operations_dashboard | Consultar operación |
| get_finance_dashboard | Consultar finanzas |
| get_workforce_dashboard | Consultar mano de obra |

### 8.8 QA

| Herramienta | Propósito |
|---|---|
| start_qa_run | Inicializar ejecución |
| execute_as_role | Ejecutar operación con rol autorizado |
| run_parallel_requests | Ejecutar concurrencia controlada |
| run_regression | Ejecutar regresión autorizada |
| assert_status | Comprobar código HTTP |
| assert_field | Comprobar valor |
| assert_decimal | Comprobar importe exacto |
| assert_field_absent | Comprobar ausencia de información |
| assert_invariant | Comprobar regla de negocio |
| assert_binary_hash | Comprobar integridad binaria |
| get_qa_report | Consultar resultados |
| export_reproduction | Exportar reproducción |
| finish_qa_run | Finalizar ejecución |

El catálogo representa el alcance funcional previsto, no una obligación de implementar una herramienta distinta por cada operación REST.

Podrá consolidarse cuando resulte técnicamente conveniente, conservando autorización, claridad y capacidad de prueba.

## 9. Seguridad y aislamiento

### 9.1 Environment Guard

Antes de habilitar herramientas, el servidor comprobará que opera exclusivamente contra infraestructura QA autorizada.

No bastará comprobar el nombre de una base, un puerto o NODE_ENV.

El aislamiento deberá sustentarse en:

- Instancia backend dedicada.
- Identidad verificable del entorno.
- Destino REST fijo y autorizado.
- Credenciales QA exclusivas.
- Base de datos exclusiva.
- Bucket privado exclusivo.
- Restricciones de conectividad.
- Prohibición de redirecciones hacia destinos no autorizados.

Si no puede comprobarse el aislamiento, el servidor no habilitará operaciones.

### 9.2 Operaciones prohibidas

No se expondrán herramientas que permitan:

- Ejecutar SQL arbitrario.
- Ejecutar comandos arbitrarios del sistema.
- Leer archivos arbitrarios.
- Modificar código fuente.
- Cambiar destinos REST.
- Acceder a producción.
- Obtener contraseñas.
- Obtener tokens de sesión.
- Obtener credenciales de MinIO.
- Ejecutar scripts no autorizados.

### 9.3 Credenciales

Las credenciales se gestionarán externamente al código fuente.

No se incluirán secretos en:

- Git.
- Archivos de ejemplo.
- Respuestas MCP.
- Logs.
- Evidencias.
- Reportes.
- Reproducciones exportadas.

### 9.4 Gestión de sesiones

Las sesiones utilizarán los mecanismos existentes del backend.

Cada rol utilizará su propia identidad QA.

El MCP no podrá promover un usuario a otro rol ni sustituir su token mediante parámetros arbitrarios.

### 9.5 Transporte

El transporte stdio reservará stdout exclusivamente para mensajes del protocolo.

Los logs operativos se enviarán a stderr.

El transporte remoto requerirá controles adicionales antes de habilitarse.

## 10. Motor de escenarios

Los escenarios deterministas deberán representar secuencias de operaciones reales.

Cada escenario incluirá:

- Identificador.
- Descripción.
- Precondiciones.
- Datos de entrada.
- Roles participantes.
- Operaciones.
- Assertions.
- Resultados esperados.
- Evidencia.
- Resultado final.

Los escenarios deberán poder reproducirse sin intervención de inteligencia artificial.

Se reutilizarán los recorridos existentes del backend cuando corresponda.

No se desarrollará un segundo framework de QA que duplique innecesariamente las funcionalidades existentes.

## 11. Motor de assertions

El motor deberá soportar comprobaciones de:

- Códigos HTTP.
- Valores exactos.
- Campos presentes o ausentes.
- Importes decimales.
- Estados.
- Identificadores.
- Conteos.
- Integridad de relaciones.
- Idempotencia.
- Integridad documental SHA-256.
- Resultados concurrentes.
- Invariantes de negocio.

Las expectativas financieras se basarán en los ADR aprobados.

No se utilizarán respuestas del backend como única fuente para calcular sus propios resultados esperados.

El motor no modificará sus expectativas automáticamente para convertir resultados incorrectos en PASS.

## 12. QA exploratorio mediante IA

La inteligencia artificial podrá:

- Diseñar escenarios nuevos.
- Combinar operaciones existentes.
- Identificar casos límite.
- Explorar transiciones de estados.
- Proponer escenarios adversariales.
- Ejecutar solicitudes concurrentes controladas.
- Detectar posibles exposiciones de información.
- Formular hipótesis de defectos.
- Solicitar reproducciones.

La inteligencia artificial no podrá:

- Modificar producción.
- Alterar las reglas de aceptación.
- Certificar funcionalidades sin evidencia.
- Modificar código automáticamente.
- Ignorar fallos.
- Ejecutar operaciones fuera del alcance autorizado.

Las hipótesis de defectos deberán contrastarse mediante assertions y evidencia real.

## 13. Evidencia y reproducción

Cada ejecución deberá generar un registro que permita reconstruir las operaciones realizadas.

La evidencia podrá almacenarse inicialmente mediante archivos estructurados JSON o JSONL en un directorio controlado.

No se requiere una base de datos adicional.

Cada resultado deberá identificar:

- runId.
- scenarioId.
- Fecha y hora.
- Versión del MCP.
- Versión o commit del backend.
- Rol utilizado.
- Operación.
- Parámetros sanitizados.
- Código HTTP.
- Respuesta sanitizada.
- Resultado esperado.
- Resultado observado.
- Assertion ejecutada.
- Estado PASS, FAIL o BLOCKED.
- Duración.
- Referencia de reproducción.

Los resultados deberán distinguir:

- Defecto confirmado.
- Hipótesis no confirmada.
- Error de infraestructura.
- Error del escenario.
- Limitación de ejecución.
- Comportamiento esperado.

## 14. Escenario integral objetivo

El escenario funcional de referencia será:

1. Crear cliente.
2. Crear proyecto.
3. Crear partidas de fabricación.
4. Configurar etapas.
5. Registrar avance.
6. Registrar cobros.
7. Registrar gastos.
8. Registrar trabajadores y tarifas.
9. Registrar horas trabajadas.
10. Consultar resumen financiero.
11. Cargar y descargar documentos.
12. Verificar permisos por rol.
13. Ejecutar operaciones inválidas.
14. Completar producción.
15. Entregar proyecto.
16. Liquidar saldo.
17. Cerrar proyecto.
18. Verificar protección posterior al cierre.
19. Generar reporte estructurado.

Los resultados financieros se comprobarán contra las reglas vigentes del backend.

## 15. Roadmap de implementación

### M01 — Servidor MCP básico

Objetivo:

Demostrar conexión MCP real mediante stdio y consultas autenticadas al backend QA.

Alcance inicial:

- get_environment.
- get_backend_health.
- list_projects.
- get_project.
- Cuenta VIEWER dedicada.
- Environment Guard.
- Comparación con REST directo.

### M02 — Herramientas de negocio

Incorporar operaciones REST de creación, consulta y modificación autorizadas.

Mantener aislamiento y permisos existentes.

### M03 — Sesiones y seguridad por rol

Incorporar gestión independiente de sesiones ADMIN, FINANCE, SUPERVISOR y VIEWER.

Verificar que ninguna herramienta permite evadir las restricciones del backend.

### M03.3 — Cierre de la fase MCP funcional local (VERIFIED, decisión de producto)

Completar herramientas de trabajadores y horas (U06), documentos (U08),
dashboards (U09) y ciclo de vida DRAFT→ACTIVE→DELIVERED→CLOSED con reapertura.

Recorrido integral real mediante cliente MCP por stdio con cliente/proyecto propio,
avance ponderado 65%→100%, cobranza exacta, gastos pagados, costo laboral 4000.00
con snapshot histórico inmutable, documentos en MinIO QA con SHA-256 verificado,
protección post-cierre y persistencia tras reinicio del proceso. Regresiones
M01-M03.2 y aislamiento QA preservadas al cierre.

Alcance cerrado por decisión de producto: la fase MCP funcional local queda VERIFIED.

### M04 — Motor de escenarios (DEFERRED por decisión de producto)

Ejecutar escenarios deterministas reproducibles mediante MCP.

Reutilizar las regresiones funcionales existentes.

### M05 — Assertions y concurrencia (DEFERRED por decisión de producto)

Incorporar comprobaciones objetivas de resultados y ejecución concurrente controlada.

Verificar integridad financiera, idempotencia y reglas de negocio.

### M06 — Evidencia y reproducción (DEFERRED por decisión de producto)

Generar reportes estructurados, reproducibles y sanitizados.

Permitir exportar secuencias de operaciones que reproduzcan defectos.

### M07 — QA exploratorio mediante IA (DEFERRED por decisión de producto)

Permitir que un cliente de inteligencia artificial diseñe y ejecute escenarios nuevos utilizando las herramientas aprobadas.

Validar los hallazgos mediante el motor determinista.


---

# ADR-13 — Arquitectura y experiencia de usuario del frontend

**Versión:** 1.0.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-21 (aprobación del propietario, 2026-12-21; decisiones FRONT-01–FRONT-20 aprobadas explícitamente)  
**Proyecto:** IOTER Taller  
**Dependencias para cierre:** 01, 03, 06, 07, 08, 09, 10, 11.  
**Base de referencia:** commit `72df26e98030dc90fba6e642b4746a75316d2342`; backend U01–U10 y MCP M01–M03.3 VERIFIED según reportes; escenario independiente INDQA-1797873674383-05727b PASS según reporte de Codex. No constituye certificación productiva.

## 1. Contexto y objetivo

Entregar una aplicación web interna para administrar fabricación personalizada, centrada en el expediente de proyecto. Debe permitir operar los recorridos aprobados sin usar Swagger, terminal ni MCP. El backend NestJS existente es la autoridad sobre autorización, persistencia, transiciones, costos, saldos y avances. No se desarrolla un ERP generalista. Dependencias ratificadas: ADR-01@1.1.0.

La primera versión debe ser usable en escritorio, tablet y celular; priorizar la captura en taller y la consulta financiera en administración. El MCP local permanece exclusivamente en QA; M04–M09 quedan pospuestas. El frontend no requiere MCP ni IA para funcionar.

## 2. Decisiones aprobadas (FRONT-01–FRONT-20, propietario, 2026-12-21)

| ID | Decisión |
|---|---|
| FRONT-01 | Next.js App Router, React y TypeScript estricto; versiones compatibles fijadas mediante lockfile. |
| FRONT-02 | Tailwind CSS y shadcn/ui; Lucide para iconos; componentes compartidos. |
| FRONT-03 | TanStack Query para estado remoto; estado local para interacción; sin almacén global adicional inicialmente. |
| FRONT-04 | React Hook Form y Zod para formularios y validación de entrada, sin sustituir DTO ni reglas del servidor. |
| FRONT-05 | Tipos generados desde OpenAPI real; generación reproducible y revisión de diferencias. |
| FRONT-06 | Expediente del proyecto como centro de operación. |
| FRONT-07 | Dashboard diferenciado por permisos y rol. |
| FRONT-08 | Navegación y acciones adaptadas a ADR-03, ADR-06 y ADR-07. |
| FRONT-09 | Interfaz responsiva para escritorio, tablet y celular. |
| FRONT-10 | Interfaz en español (es-MX), MXN y zona America/Merida. |
| FRONT-11 | Código, rutas internas, identificadores y contratos en inglés. |
| FRONT-12 | BFF ligero de Next.js, mismo origen para navegador; sin lógica de negocio. |
| FRONT-13 | Sesión opaca existente protegida en cookie HttpOnly, Secure en producción, SameSite y protección CSRF. |
| FRONT-14 | Backend como única fuente de reglas y cálculos de negocio. |
| FRONT-15 | Sin acceso directo del frontend/BFF a PostgreSQL ni MinIO. |
| FRONT-16 | Sin dependencia de MCP para ejecución del frontend. |
| FRONT-17 | QA funcional en navegador real con Playwright contra backend QA real. |
| FRONT-18 | Sistema visual compartido; tema claro inicial, accesibilidad y componentes consistentes. |
| FRONT-19 | Web responsiva; sin aplicaciones nativas ni modo offline inicialmente. |
| FRONT-20 | Directorio frontend/ en mismo repositorio, npm e instalación nativa sin Docker. |

Complementos propuestos: TanStack Table para tablas que lo requieran; Recharts para gráficas con datos existentes, solo cuando mejoren la comprensión; ningún paquete adicional por anticipación. No se fijan versiones concretas hasta inspeccionar compatibilidad y dependencias del repositorio.

## 3. Arquitectura de ejecución

```text
Browser (same origin)
  -> Next.js UI / Route Handlers (BFF)
  -> NestJS REST /api/v1 (Bearer session)
  -> PostgreSQL / MinIO

MCP QA -> NestJS QA (independent, local only)
```

- Next.js App Router con layout protegido; componentes de servidor para shell y lecturas cuando convenga, componentes cliente para interacción, formularios y consultas TanStack Query.
- Un cliente HTTP de navegador hacia BFF y un cliente REST de servidor hacia NestJS; no mantener dos mecanismos divergentes de sesión. No hidratar secretos ni campos no autorizados.
- BFF: destinos, métodos y rutas explícitamente autorizados; validar parámetros de ruta y query; no proxy abierto, URL arbitraria, redirecciones upstream ni ejecución de comandos. Conservar códigos HTTP, errores y requestId sanitizados. Timeout finito; cancelar lecturas cuando sea pertinente. No reintentar mutaciones ambiguas automáticamente.
- El origen del backend es configuración privada del servidor; nunca NEXT_PUBLIC para secretos. No exponer directamente infraestructura de almacenamiento. QA separado de producción. No usar credenciales MCP para la sesión web.
- Versiones Node y npm compatibles con el repo; lockfile propio; no herramientas de monorepo, Redis, WebSockets, microservicios o base adicional por anticipación.

Estructura orientativa, crear solo archivos con uso real:

```text
frontend/
  src/
    app/                 # login, layout, routes, BFF handlers
    components/          # UI primitives and shared patterns
    features/            # customers, projects, production, finance, workforce, documents, dashboard, admin
    lib/                 # server-only auth/api, browser api, query, formatting
    types/               # generated OpenAPI contracts
  e2e/                   # Playwright real QA
  package.json
  package-lock.json
  .env.example
  README.md
```

## 4. Seguridad y sesiones (FRONT-12/13)

- Login envía credenciales al BFF por mismo origen; BFF invoca login real NestJS, almacena token opaco en cookie HttpOnly de host (sin Domain), Path=/, Secure bajo HTTPS, SameSite=Lax como mínimo, vencimiento no superior a las 12 h absolutas del backend. Preferir prefijo __Host- en producción. En QA local HTTP solo excepción explícita en loopback; no habilitarla en producción.
- El token no llega a JavaScript, localStorage, sessionStorage, HTML/RSC serializado, logs, query strings ni respuestas JSON. Cookie no contiene identidad confiable adicional; rol vigente se consulta al backend mediante /auth/me. No emitir JWT ni sesión paralela de negocio. No extender expiración artificialmente.
- BFF agrega Bearer a llamadas autorizadas. Sin fallback de identidad privilegiada. Toda petición privada sigue pasando por guards NestJS. Ocultar acciones en UI no sustituye autorización real. No confiar en role recibido desde navegador.
- CSRF: validar Origin exacto autorizado en toda mutación (incluyendo login/logout y multipart); rechazar origen ausente, null o no autorizado en rutas de mutación del navegador. Token CSRF impredecible ligado a sesión/flujo mediante mecanismo robusto (p. ej., double-submit firmado vinculado a sesión, o equivalente), enviado en header; validar antes de llamar upstream. SameSite es defensa adicional, no única. No CORS permisivo ni credenciales cross-origin. GET sin mutaciones.
- 401: invalidar estado de sesión local, limpiar caché privada, redirigir a login sin bucles; no renovar sesión automáticamente. 403: mensaje de acceso denegado sin reintentar con otro rol. Logout revoca sesión real, limpia cookie y caché. Si revocación falla por red, limpiar estado local y comunicar que no pudo confirmarse la revocación remota. Cambio/reset de contraseña y desactivación respetan revocaciones del backend.
- Cache-Control no-store para respuestas privadas y sesión; no caché compartida SSR/CDN, no generación estática de páginas privadas. TanStack Query aislado por identidad; limpiar al cerrar sesión/cambiar identidad; evitar retener datos financieros al perder acceso. Revalidar identidad y datos al retornar a pantalla cuando corresponda.
- Validar host/origen configurado, proteger frente a open redirects, XSS (sin HTML arbitrario), clickjacking y fuga de secretos; CSP y headers adecuados al despliegue. HTTPS obligatorio en producción; Swagger deshabilitado/protegido según ADR-08.
- Pruebas negativas FE01: usuario no autenticado no accede a rutas privadas; cookie inaccesible a JS; CSRF inválido no llega a backend; 403 real; sesión revocada/expirada no permite acceso; datos de cuenta anterior no aparecen tras cambiar usuario; login/logout reales. Usar cuentas QA de prueba, no alterar cuentas productivas.

## 5. Contratos, estado remoto y reglas de datos

- Generar tipos a partir de Swagger/OpenAPI de la versión efectiva QA; no mantener un contrato paralelo inventado. Si OpenAPI omite una restricción real, documentar discrepancia y elevarla; no cambiar backend sin autorización.
- Usar DTO camelCase, UUID opacos, folio como string, fechas de negocio YYYY-MM-DD, timestamps UTC, importes como strings decimales según contrato. Mostrar dinero en es-MX/MXN con dos decimales; tarifas con precisión aprobada; no usar float para operaciones monetarias. No calcular margen oficial ni saldo en UI. Diferenciar venta neta y total contratado con IVA, sin mezclarlos.
- Mostrar null de costo estimado o margen no aplicable como 'Sin estimación'/'No aplica', nunca cero; no mostrar datos de otros roles ni derivarlos mediante peticiones indirectas.
- Paginación, filtros y orden según endpoints activos. No fingir búsqueda global o filtros no soportados; permitir navegación y retorno preservando filtros en URL cuando aplique. Invalidar consultas afectadas tras mutación confirmada; refrescar resumen, expediente y dashboard. No asumir éxito optimista de movimientos financieros.
- Mantener clientRequestId estable por intención de cobro, gasto u horas; reutilizar misma clave para reconciliar solicitud ambigua, nunca generar otra automáticamente. Deshabilitar doble envío mientras esté pendiente. Si endpoint no idempotente da timeout, mostrar resultado indeterminado y consultar antes de repetir.
- Mostrar errores de validación junto al campo, conflictos con explicación y recuperación, 404 sin revelar existencia de recurso restringido, 429 sin eludir límites, errores de infraestructura con opción de reintentar lecturas. No mostrar trazas internas. Estados vacíos, carga y error explícitos; ningún dato ficticio en runtime.

## 6. Navegación y rutas propuestas

| Ruta UI | Propósito |
|---|---|
| /login | Iniciar sesión |
| / | Inicio por rol, dashboard progresivo |
| /projects | Listado filtrado de proyectos |
| /projects/new | Alta de proyecto autorizado |
| /projects/[id] | Expediente con pestañas y enlaces profundos |
| /customers | Clientes |
| /production | Vista operativa transversal cuando los endpoints la soporten |
| /finance | Cartera e indicadores financieros autorizados |
| /workforce | Trabajadores, tarifas y horas según rol |
| /catalogs | Proveedores, categorías, plantillas según permisos |
| /admin/users | Gestión de usuarios ADMIN |
| /account | Perfil, cambio de contraseña y logout |

La navegación muestra solo módulos disponibles y autorizados. No mostrar enlaces o botones sin implementación. Las rutas no son contratos API nuevos. Tabs del expediente pueden usar segmentos o query URL estable; preservar regreso al listado. Si no existe consulta global para un módulo, dirigir al expediente o usar vistas existentes; no construir agregaciones arbitrarias en BFF.

## 7. Experiencia central: expediente de proyecto

Cabecera: folio, nombre, cliente, estado real, fecha de entrega, avance, acciones autorizadas. Separar claramente información operativa y financiera.

| Pestaña | Contenido y acciones |
|---|---|
| Resumen | Datos generales, avance, próximas obligaciones; indicadores financieros solo autorizados. |
| Producción | Partidas con peso, etapas, tareas, progreso, motivos de bloqueo/omisión y transiciones válidas. |
| Cobros | Movimientos válidos/anulados, saldo, nuevo cobro y anulación trazable. |
| Gastos | Categoría, proveedor, partida opcional, impuestos, estado de pago, comprobante; supervisor limitado a alta y comprobante propio según contrato. |
| Horas | Trabajador, fecha, duración, registro y anulación; costos/tarifas solo autorizados. |
| Documentos | Clasificación, asociaciones, estado, carga y descarga autorizadas, eliminación según contrato. |
| Historial | Eventos de estado y cambios financieros disponibles según autorización; sin inventar auditoría general. |

Usar estados reales DRAFT, ACTIVE, ON_HOLD, DELIVERED, CLOSED, CANCELLED con etiquetas españolas consistentes: Borrador, En fabricación, En espera, Entregado, Cerrado, Cancelado. Las etiquetas de etapas y partidas deben derivar de enums reales; no añadir estados. Entrega, cierre, reapertura, cancelación y anulaciones requieren confirmación contextual y motivo cuando el backend lo exige. Mostrar condiciones de cierre pendientes con datos disponibles; backend decide definitivamente. No introducir devolución de dinero ni borrado físico de movimientos.

## 8. Pantallas y permisos

ADR-03 y contratos vigentes mandan; esta tabla describe experiencia, no una nueva matriz de seguridad.

| Rol | Experiencia prioritaria |
|---|---|
| ADMIN | Operación, finanzas, usuarios, tarifas y catálogos; acciones sensibles confirmadas. |
| FINANCE | Clientes, proyectos y campos financieros autorizados, cobros, gastos, proveedores, documentos y rentabilidad; producción solo lectura. |
| SUPERVISOR | Proyectos operativos, fabricación, trabajadores, horas, alta de gastos y comprobante propio; sin costos consolidados ni tarifas. |
| VIEWER | Consulta operativa permitida; sin mutaciones ni importes restringidos. |

Verificar permisos específicos antes de cada herramienta UI. No asumir que ADMIN puede realizar cualquier acción independientemente del estado. No presentar registro de gastos al supervisor como acceso al listado financiero de terceros. La UI no permite seleccionar otra identidad como hace MCP QA.

### 8.1 Inicio y proyectos

Inicio: proyectos por estado, activos vencidos, próximas entregas dentro de ventana aprobada, indicadores financieros solo autorizados, productividad sin costo para roles restringidos. Respetar filtros y alcance de U09; no sumar estimaciones null como cero. Mostrar fecha y alcance de los indicadores.

Listado: folio, nombre, cliente, estado, avance y entrega; importes únicamente según rol; filtros soportados, paginación real, acción de alta cuando autorizada, fila accesible con enlace. No depender de gráficas decorativas.

### 8.2 Producción y móvil

Vista de lista jerárquica como interacción primaria: proyecto > partida > etapa > tarea. Tarjetas/columnas de estado opcionales cuando aporten valor y existan datos suficientes. No drag-and-drop obligatorio: botones accesibles para acciones y motivos. Supervisor puede operar desde celular, con controles de captura táctil, cámara/selector de archivos y confirmación clara. No exigir instalación nativa.

### 8.3 Finanzas, trabajadores y catálogos

Formularios de cobros, gastos, tarifas e historial de horas con validación de DTO y mensajes útiles. Mostrar monto neto, impuesto, no recuperable, pago y costo como conceptos distintos cuando correspondan. No modificar registros inmutables. Gestionar usuarios sin registro público; proteger último ADMIN mediante backend. Trabajador independiente de cuenta de usuario. Los catálogos archivados no se ofrecen para asignaciones nuevas, pero los históricos se conservan.

## 9. Documentos

- Carga multipart mediante BFF y API existente, sin base64 obligatorio en web; backend conserva validación de firma MIME y tamaño. Límite backend 25 MiB para PDF, JPEG, PNG, WebP; alinear límite de proxy/BFF (incluido overhead multipart) sin truncar; mostrar límites y errores. El límite MCP 24 MiB no aplica al frontend.
- Descarga autorizada mediante BFF, conservar Content-Disposition attachment y headers seguros, transmitir binario sin convertirlo a JSON; no URL pública ni acceso directo a MinIO. No previsualizar contenido activo. Mostrar estado READY y errores reales de almacenamiento; no declarar éxito si upload o eliminación fallan.
- Validar clasificación/asociación y excepción de comprobante propio supervisor. Las restricciones de documentos financieros y proyecto cerrado provienen del backend. Verificar con PDF/imagen real QA, descarga byte-exacta y rol no autorizado.

## 10. Sistema visual propuesto

Referencia: tres conceptos visuales generados anteriormente (dashboard, listado, expediente), ilustrativos y no normativa de campos ni números. Estilo minimalista empresarial/Swiss, densidad moderada para tablas; sin landing comercial ni decoración innecesaria. Paleta derivada de la propuesta previa y consulta local de diseño; se descarta patrón comercial Hero/CTA del catálogo por no corresponder a una app interna.

| Token | Valor inicial |
|---|---|
| primary / on-primary | #2563EB / #FFFFFF |
| background | #F8FAFC |
| surface | #FFFFFF |
| foreground | #1E293B |
| muted / muted-foreground | #E9EFF8 / #475569 |
| border | #E2E8F0 |
| accent | #EA580C (texto oscuro si cumple contraste) |
| success | #166534 |
| warning | #92400E |
| destructive | #DC2626 |
| focus | #2563EB |

Tipografía propuesta: sans-serif legible (sistema o Fira Sans local si se incorpora), cifras tabulares para importes; no depender de CDN de fuentes. Escala base 16px, jerarquía clara, texto auxiliar legible, espaciado consistente 4/8/12/16/24/32px, bordes discretos. Sidebar escritorio colapsable y drawer móvil; contenido sin scroll horizontal global (tablas anchas con región propia o tarjetas). Probar 375, 768, 1024 y 1440px. Controles táctiles preferentemente 44x44px; etiquetas visibles, foco de teclado, navegación por teclado, diálogos con foco restaurado, contraste WCAG AA, estados con texto además de color, reducción de movimiento. SVG Lucide con nombres accesibles; sin emojis como iconos funcionales. Gráficas solo con leyendas, unidades y alternativa tabular. No usar animaciones complejas ni dark mode obligatorio en MVP.

Paleta, tipografía y detalle visual son propuestas a aprobar; no se presume identidad corporativa definitiva ni se inventa logotipo.

## 11. Roadmap y aceptación incremental

| Unidad | Resultado utilizable | Evidencia mínima real |
|---|---|---|
| FE01 | Login, sesión, layout protegido, navegación y cuenta básica | Login/logout, recarga, roles, CSRF y sesión revocada; navegador real. |
| FE02 | Clientes y alta/listado de proyectos | Crear cliente y proyecto desde UI, folio generado, recargar y recuperar; VIEWER sin alta. |
| FE03 | Expediente y resumen | Navegar desde listado, datos reales por rol, historial permitido, filtros y errores. |
| FE04 | Producción | Crear partidas, etapas/tareas conforme contrato, avance 65%→100%, rechazar entrega incompleta. |
| FE05 | Cobranza y gastos | Cobros/gastos reales, idempotencia, pago y anulación, importes exactos, supervisor limitado. |
| FE06 | Trabajadores, tarifas y horas | Registro de horas, snapshot histórico, costo correcto y restricciones por rol. |
| FE07 | Documentos | Carga, descarga íntegra, permisos, eliminación autorizada y error real. |
| FE08 | Dashboards y rentabilidad | Tres dashboards, filtros, null, importes y permisos; sin cálculos duplicados. |
| FE09 | Usuarios y catálogos | Alta/edición/archivo/reset según contrato; último admin protegido; completar cambio de contraseña si no se hizo antes. |
| FE10 | Recorrido integral de navegador | Proyecto nuevo desde alta hasta CLOSED, datos persistentes, protección posterior y regresiones esenciales. |

Cada unidad debe ejecutar el recorrido principal mediante navegador real contra NestJS/PG QA/MinIO cuando aplique. Usar Playwright sin page.route que simule endpoints requeridos, sin mocks de negocio ni fixtures precargados como sustituto de acciones UI. Preparar catálogos por API solo cuando se declare y la UI correspondiente aún esté fuera de alcance. No exigir que una pantalla futura exista en una unidad anterior; no dejar controles activos que aparenten funcionar.

## 12. QA y criterios de aceptación

- Reutilizar stack QA independiente y controles de aislamiento existentes; confirmar destino efectivo antes de mutar. Frontend QA con configuración propia de servidor; sin producción ni credenciales reales. No requiere Write Guard MCP en la ruta web: autorización y aislamiento propios del entorno web y backend.
- Playwright ejecuta acciones de usuario visibles, verifica resultado UI y contraste REST bajo misma identidad cuando corresponda. Persistencia tras recarga/reinicio de cliente. Capturas como evidencia complementaria, no prueba única. Verificar ausencia de errores de consola y de peticiones inesperadas; no interceptar para fabricar éxito. Artefactos sanitizados, sin tokens, contraseñas ni datos productivos.
- Regresiones dirigidas por riesgo en cada unidad; FE10 recorre las funcionalidades esenciales del producto. No introducir nuevas suites unitarias por obligación ni cuotas arbitrarias de tests. Typecheck/build obligatorios como guardrails, no aceptación funcional.
- Escenario de referencia integral: venta neta 100000.00, IVA 16000.00, dos partidas iguales con avance 100/30 = 65%; cobros 58000 + 58000, gastos netos 26000, 40 h a 100 = 4000, costo directo 30000, estimación 30000 inicialmente, margen proyectado 40000 (40%); finalizar producción, entregar, liquidar, pagar gastos, estimación cero, cierre con margen final 70000 (70%) y saldo cero. Usar también negativos de permisos y cierre. El resultado esperado se calcula independientemente; adaptar campos al contrato real sin cambiar reglas.
- Aceptación por unidad: IMPLEMENTED no equivale a VERIFIED. RUN_REPORT con ruta activa, acciones de navegador, resultados observados, negativos, regresiones, sustituciones, archivos y commit. Sin código fantasma, respuestas hardcodeadas, pantallas desconectadas, botones ficticios ni cambios de backend no autorizados. Si un contrato bloquea, reportar defecto y solicitar corrección focalizada.
- FE10 VERIFIED no implica OPERATIVE: desplegar y probar infraestructura productiva, TLS, servicios, monitoreo, backups programados y restauración, migraciones consistentes, cuentas reales autorizadas y piloto con empleados antes de salida a producción.

## 13. Fuera de alcance

Inventario, compras, nómina, contabilidad fiscal/CFDI, cotizador, CRM de prospectos, portal de cliente, multiempresa, multimoneda, notificaciones avanzadas, PWA offline, apps nativas, IA integrada, MCP remoto/productivo, M04–M09, nuevas tablas o reglas de negocio sin decisión aprobada. No introducir funcionalidad a partir de elementos decorativos de las imágenes.

## 14. Riesgos y dependencias de salida

- BFF introduce superficie CSRF y riesgo de caché cruzada: mitigaciones y negativos FE01 obligatorios.
- OpenAPI puede no representar cada restricción de negocio: contrastar contratos vigentes, no inventar campos ni cambiar expectativas.
- Captura móvil en taller requiere validación real con empleados y archivos; no asumir offline.
- Incidente histórico U08 pendiente en producción; no manipular checksums ni historial de migraciones. Resolver mediante procedimiento autorizado antes de desplegar. No bloquea QA limpio.
- Guardar evidencia independiente de Codex fuera de /tmp mediante medio controlado y sanitizado. No certificar aquí la sesión interactiva Codex ni conexión ChatGPT.
- La versión de referencia de los ADR locales puede estar desactualizada respecto a Git; ratificar versiones efectivas antes de consolidar. No sobrescribir ADR-06/07 revisados ni ADR-12 vigente.

## 15. Aprobación, versionado y siguiente paso

Aprobado por el propietario del producto el 2026-12-21 (FRONT-01–FRONT-20). Primera unidad autorizada: FE01 — login real, sesión segura y layout protegido. No iniciar FE02 sin aceptación funcional de FE01.

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1.0 | 2026-12-21 | Propuesta integral de arquitectura frontend, seguridad, UX y roadmap. |
| 1.0.0 | 2026-12-21 | Aprobación explícita del propietario: FRONT-01–FRONT-20; dependencias ratificadas ADR-03@1.1.0, ADR-06@1.2.0, ADR-07@1.2.0, ADR-08@1.1.0, ADR-09@1.1.0, ADR-10@1.0.0, ADR-11@1.0.0; mecanismo CSRF aprobado: Origin exacto + token double-submit firmado (HMAC) ligado a la sesión. |


---

# ADR-14 — Tesorería, obligaciones y corte

**Versión:** 1.0.0  
**Estado:** APROBADO  
**Dependencias para cierre:** 02, 04, 05, 06, 07.

**Dependencias ratificadas:** ADR-02@1.0.0, ADR-04@1.0.0, ADR-05@1.0.0, ADR-06@1.2.0, ADR-07@1.2.0.

## Decisión

Separar el hecho operativo del movimiento de dinero. Una captura origina ambos registros en la misma transacción cuando hay pago. Ampliar únicamente Payment y Expense dejaría sin origen las transferencias y el financiamiento. Un libro mayor fiscal excede el alcance. Se propone un registro de tesorería con operaciones vinculadas y balance obligatorio entre cuentas internas.

| Pregunta | Fuente exclusiva |
|---|---|
| ¿Cuánto debe el cliente? | Venta con impuestos menos Payment vigentes por proyecto elegible |
| ¿Cuánto costó el proyecto? | Expense neto más impuesto no recuperable y TimeEntry.laborCost vigentes |
| ¿Cuánto queda por pagar? | Obligación bruta menos aplicaciones vigentes |
| ¿Cuánto hay en una cuenta? | Suma firmada de sus movimientos, incluidas apertura y reversiones |
| ¿Cuánto costó el personal en el mes? | Nómina devengada conciliada contra la asignación por horas |

Nunca sumar Payment y su entrada de tesorería como dos cobros. Las horas asignan costos y no mueven efectivo. Devengar nómina genera una obligación. Pagarla reduce esa obligación y la liquidez. Ejemplo con nómina de 150 000 y asignación de 120 000 al mismo periodo y personal, el costo laboral total es 150 000 y la diferencia es 30 000. Si la asignación supera el devengo, conservar la diferencia con signo y señalarla para revisión.

Las operaciones que dejarían BANK o CASH en negativo se rechazan por completo, incluidas aperturas y reversiones. Comprobar el saldo bajo bloqueo, también en fechas intermedias ante movimientos retroactivos.

## Modelo

- TreasuryAccount identifica la cuenta, tipo, moneda, límite cuando corresponda y estado. BANK y CASH son activos. CARD y CREDIT_LINE representan deuda. El crédito disponible se muestra aparte de la liquidez.
- TreasuryOperation agrupa fecha operativa, tipo, motivo, actor, instante UTC, clientRequestId único y huella normalizada versionada. TreasuryMovement contiene operación, cuenta y variación firmada distinta de cero. FK restrictivas, sin borrado ni edición de movimientos confirmados. Importes Decimal(14,2), entrada y salida JSON como texto decimal. Agregaciones sin truncar a la precisión de una sola línea.
- Usar relaciones explícitas con FK y unicidad por cobro o desembolso. Evitar referencias libres de tipo e identificador. Una operación contabilizada debe tener el número de líneas y los signos propios de su tipo.
- Payable referencia exactamente un origen válido mediante FK, inicialmente Expense o GeneralExpense. Unicidad por origen. El importe procede del documento original. PaymentApplication vincula un desembolso con una obligación y un importe positivo. La suma aplicada coincide con el desembolso. Las parcialidades pueden salir de cuentas diferentes.
- GeneralExpense comparte proveedor y categorías compatibles. Mantener Expense.projectId obligatorio. Para comprobantes generales, añadir una relación financiera explícita con almacenamiento privado y autorización propia. No crear proyectos ficticios ni relajar Document.projectId globalmente.

## Convención de signos

Posición de activos positiva y deuda negativa. Deuda utilizada = max(0, −posición). Disponible de crédito = max(0, límite − deuda utilizada). Mostrar excesos por separado. Una compra a crédito con proveedor crea deuda comercial sin salida bancaria. Pagarla con tarjeta liquida al proveedor y aumenta la deuda de tarjeta.

| Operación de ejemplo | Banco | Caja | Tarjeta | Línea | Efecto |
|---|---:|---:|---:|---:|---|
| Transferir a caja | −10 000 | +10 000 | 0 | 0 | Liquidez total sin cambio |
| Disponer crédito | +20 000 | 0 | 0 | −20 000 | Aumentan efectivo y deuda |
| Liquidar proveedor con tarjeta | 0 | 0 | −5 800 | 0 | Se extinguen 5 800 por pagar al proveedor |
| Abonar a tarjeta | −2 000 | 0 | +2 000 | 0 | Disminuye deuda sin repetir el gasto |
| Pagar intereses | −300 | 0 | 0 | 0 | Gasto financiero separado del capital |

Una transferencia interna requiere dos cuentas distintas y activas, líneas opuestas de igual magnitud y suma cero. El cobro externo normal tiene una entrada. Payment.method describe el medio y no identifica la cuenta receptora. Una venta cobrada con tarjeta del cliente no aumenta la deuda de la tarjeta corporativa.

## Integridad y compatibilidad

1. Validar autorización, fecha, importe y referencias. En una transacción bloquear primero proyecto, después obligaciones y finalmente cuentas, ordenando los UUID dentro de cada grupo. Revalidar estado, límites y saldos bajo bloqueo. Ante fallo de cualquier línea revertir todo.
2. Usar el patrón de idempotencia existente. Mismo identificador y contenido devuelve la operación original. Contenido diferente devuelve 409. Proteger concurrencia con unicidad en BD. Preservar las huellas de solicitudes antiguas.
3. Registrar una reversión con referencia única al original, actor, fecha y motivo. Compensar todas las líneas exactamente una vez. La suma incluye original y reversión. Anular el origen y revertir sus efectos juntos cuando proceda. Distinguir corrección de captura de devolución real de fondos. Respetar bloqueos de proyectos cerrados.
4. Mantener PENDING, PARTIAL y PAID derivados. Vencimiento es una condición independiente cuando queda saldo y dueDate es anterior a hoy en Mérida. Rechazar exceso aplicado. El cierre exige saldo de cada gasto vigente igual a cero y conserva las demás reglas de ADR-07. El flujo mark-paid deberá aplicar el saldo restante con cuenta explícita. Derivar paidOn de la liquidación total para compatibilidad.
5. Una recurrencia genera una obligación por periodo con clave única, sin movimiento hasta el pago. El mantenimiento sigue siendo proyecto, agrupado por contrato con periodos identificables. Los cobros permanecen asociados al proyecto.

## Corte

Registrar una fecha única de inicio, responsable y evidencia de conciliación. Para cada cuenta capturar la posición real al cierre del día anterior. Una apertura por cuenta, sin efecto en ventas ni resultados. Si es cero, registrar confirmación sin movimiento de importe cero. Conservar históricos previos sin imputar cuentas por su medio de pago. Impedir altas retroactivas que alteren la apertura sin revisión.

Conciliar obligaciones pendientes y saldos de clientes sin volver a registrar ventas, gastos ni pagos previos. Las liquidaciones posteriores al corte sí generan movimientos. Verificar antes de activar que la suma de aperturas coincida con banco y caja, que los pasivos coincidan con estados de crédito y que se preserven los márgenes históricos. Ante diferencias detener la activación y conservar el informe.


---

# ADR-15 — Acceso y trazabilidad financiera

**Versión:** 1.0.0  
**Estado:** APROBADO  
**Dependencias para cierre:** 03, 08, 14.

**Dependencias ratificadas:** ADR-03@1.1.0, ADR-08@1.1.0, ADR-14@1.0.0.

Conservar los cuatro roles de ADR-03. El rol de una persona se asigna de manera explícita.

| Permiso nuevo | ADMIN | FINANCE | SUPERVISOR | VIEWER |
|---|---|---|---|---|
| treasury:accounts:read | Sí | Sí | — | — |
| treasury:accounts:manage | Sí | — | — | — |
| treasury:opening:write | Sí | — | — | — |
| treasury:movements:read | Sí | Sí | — | — |
| treasury:movements:write | Sí | Sí | — | — |
| treasury:movements:reverse | Sí | Sí | — | — |
| payables:read y payables:write | Sí | Sí | — | — |
| payroll:read y payroll:write | Sí | — | — | — |
| shareholder:read y shareholder:write | Sí | — | — | — |

## Reglas de integración

- Declarar permiso explícito en cada ruta privada. El guard actual deja pasar handlers sin metadatos de permiso. Verificar cada acción en el servicio cuando haya más de un origen. Usar las mismas claves en la interfaz y aislar la caché por usuario.
- Mantener la captura de gastos propios de proyecto del supervisor según ADR-03. No permitirle elegir cuentas, marcar pagos ni consultar saldos mediante esa vía. Revisar la compatibilidad del formulario antes de activar FIN07.
- ADMIN y FINANCE pueden anular movimientos de tesorería mediante reversión. Exigir motivo no vacío tras recortar espacios. Registrar actor, instante UTC, motivo, original y operación compensatoria en una sola transacción. Si falla la auditoría, revertir todo. Una única reversión por original, incluso con concurrencia.
- La reversión exige también permiso sobre el origen. Solo ADMIN puede consultar o modificar nómina y movimientos de socios. FINANCE no recibe sus registros individuales, comprobantes ni referencias. Los saldos globales incluyen todos los movimientos. Las diferencias pueden permitir inferencias.
- Si se requiere reabrir un proyecto o el actor carece de permiso sobre el origen, rechazar la operación completa. Probar ambas autorizaciones, motivo ausente, fallo de auditoría y reintento concurrente.
- Aplicar restricciones en backend a detalle, listados, búsquedas, agregados, exportaciones, documentos, errores y respuestas de reintento. La vista operativa de project-series conserva la protección de FIN00-R01.

## Evidencia

Registrar actor, fecha UTC, fecha operativa si aplica, recurso, acción y motivo de apertura, archivo, corrección o reversión. Conservar valores previos y posteriores de cambios de catálogo. Excluir secretos, credenciales y números completos de tarjeta.

En QA validar cada ruta con cuatro sesiones y sin sesión. Esperar 401 sin sesión y 403 sin permiso antes de consultar el recurso. Confirmar ausencia de escritura ante rechazo, incluso con solicitudes repetidas. Revisar datos anidados y cambio de sesión en el mismo navegador.

## Extensión FIN18 · Flujo proyectado

El permiso cash-forecast:read corresponde exclusivamente a ADMIN para consulta y simulación. Ambas incluyen información privada de nómina y posibles movimientos de socios. Restringir toda la respuesta antes de calcular, con HTTP 401 sin sesión y 403 para los demás roles. Conservar los permisos de las consultas previas.

## FIN19 · Resultados administrativos

Solo ADMIN dispone de results:read y results:review. Proteger la comparación mensual y toda la traza, incluidos movimientos de socios y nómina. Guardar una revisión por evento con evidencia y actor autenticado. El informe se calcula en una transacción de solo lectura y no permite caché compartida.

## FIN20 · Punto de equilibrio

Solo ADMIN tiene equilibrium:admin para informe, simulaciones e historial de reglas. Validar antes de consultar y evitar almacenamiento en caché compartida. Registrar cada revisión con el usuario autenticado y rechazar revisiones obsoletas.

## FIN21 — Dashboard ejecutivo

Lectura ejecutiva exclusiva de ADMIN. FINANCE, SUPERVISOR y VIEWER conservan sus accesos previos y reciben 403 en la nueva ruta.
