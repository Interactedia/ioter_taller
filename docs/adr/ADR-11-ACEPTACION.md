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
