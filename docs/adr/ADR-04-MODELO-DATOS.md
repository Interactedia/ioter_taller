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
