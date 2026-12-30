# ADR-15 — Acceso y trazabilidad financiera

**Versión:** 0.1.0  
**Estado:** PROPUESTO  
**Dependencias para cierre:** 03, 08, 14.

Conservar los cuatro roles de ADR-03. Propuesta inicial sujeta a ratificación. El rol de una persona se asigna de manera explícita.

| Permiso nuevo | ADMIN | FINANCE | SUPERVISOR | VIEWER |
|---|---|---|---|---|
| treasury:accounts:read | Sí | Sí | — | — |
| treasury:accounts:manage | Sí | — | — | — |
| treasury:opening:write | Sí | — | — | — |
| treasury:movements:read | Sí | Sí | — | — |
| treasury:movements:write | Sí | Sí | — | — |
| treasury:movements:reverse | Sí | — | — | — |
| payables:read y payables:write | Sí | Sí | — | — |
| payroll:read y payroll:write | Sí | — | — | — |
| shareholder:read y shareholder:write | Sí | — | — | — |

## Reglas de integración

- Declarar permiso explícito en cada ruta privada. El guard actual deja pasar handlers sin metadatos de permiso. Verificar cada acción en el servicio cuando haya más de un origen. Usar las mismas claves en la interfaz y aislar la caché por usuario.
- Mantener la captura de gastos propios de proyecto del supervisor según ADR-03. No permitirle elegir cuentas, marcar pagos ni consultar saldos mediante esa vía. Revisar la compatibilidad del formulario antes de activar FIN07.
- FINANCE conserva los permisos operativos vigentes. Si anular un cobro o gasto implica una reversión restringida, rechazar la operación completa sin cambiar el original. Definir antes de FIN05 si se delega esa reversión ligada al origen.
- Para conciliar, FINANCE puede ver en tesorería el total y fecha de una salida restringida con descripción neutra. Mantener privados beneficiarios individuales, desglose, referencias, enlaces y documentos de nómina y socios. Los saldos y cantidades pueden permitir inferencias. Ratificar esta visibilidad antes de activar el módulo.
- Aplicar restricciones en backend a detalle, listados, búsquedas, agregados, exportaciones, documentos, errores y respuestas de reintento. La vista operativa de project-series conserva la protección de FIN00-R01.

## Evidencia

Registrar actor, fecha UTC, fecha operativa si aplica, recurso, acción y motivo de apertura, archivo, corrección o reversión. Conservar valores previos y posteriores de cambios de catálogo. Excluir secretos, credenciales y números completos de tarjeta.

En QA validar cada ruta con cuatro sesiones y sin sesión. Esperar 401 sin sesión y 403 sin permiso antes de consultar el recurso. Confirmar ausencia de escritura ante rechazo, incluso con solicitudes repetidas. Revisar datos anidados y cambio de sesión en el mismo navegador.
