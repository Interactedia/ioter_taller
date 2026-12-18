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
