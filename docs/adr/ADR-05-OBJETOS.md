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
