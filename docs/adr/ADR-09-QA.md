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
