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
