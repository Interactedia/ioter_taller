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
