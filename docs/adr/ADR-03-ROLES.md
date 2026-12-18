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
