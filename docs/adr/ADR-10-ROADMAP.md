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
