# FIN01 — Administración y finanzas de IOTER

**Estado** Aprobado. Documento de diseño, sin cambios de ejecución.  
**Base** 2d1a1f5 · Una empresa · MXN · America/Merida.

La fase de finanzas se identifica por el prefijo FIN. La fase 2 mencionada en los ADR originales corresponde al frontend de la primera entrega.

- [ADR-14 · Tesorería, obligaciones y corte](ADR-14-TESORERIA.md)
- [ADR-15 · Acceso y trazabilidad](ADR-15-PERMISOS.md)
- [FIN02 · Primer paquete de backend y escenarios de aceptación](FIN02-CUENTAS.md)

## Alcance y compatibilidad

Estas decisiones amplían el alcance de ADR-02 y ADR-04 exclusivamente para FIN. Incorporan cuentas, gastos generales, obligaciones, parcialidades y nómina administrativa. Mantienen los proyectos como origen de la venta, los cuatro roles, las claves UUID, las reglas de costos y los saldos calculados. La autorización de FIN00-R01 se conserva.

Los ADR de la entrega anterior siguen vigentes. El índice y el consolidador incluyen los dos ADR financieros como extensión separada. Al cambiar contratos, actualizar ADR-05/06 y especificar la transición de ADR-07 para cierre y anulación.

## Orden de entrega

| Unidades | Resultado verificable |
|---|---|
| FIN02–04 | Catálogo, apertura y movimientos por cuenta, transferencias, reversión y conciliación |
| FIN05–08 | Cobros vinculados, pagos parciales de obligaciones, gastos de proyecto y generales con comprobantes |
| FIN09–12 | Recurrencias, gestión documental ampliada, crédito y movimientos de socios |
| FIN13–17 | Nómina y productividad, cartera, mantenimiento recurrente e IVA administrativo |
| FIN18–22 | Flujo proyectado, resultados de gestión, equilibrio mensual, dashboard ejecutivo y QA integral |

El corte operativo requiere que todos los canales de cobro y pago estén integrados. Hasta entonces, las pruebas se hacen en QA. Se mantienen fuera inventarios, depreciaciones, autorizaciones previas de compras, contabilidad fiscal, timbrado, CRM y cotizador. La fase 1.5 sigue pospuesta.

## Decisiones pendientes del propietario

1. Antes del corte, fijar fecha, límites y saldos conciliados. Una base de desarrollo vacía no determina los saldos reales.
2. Antes de FIN17–20, definir reconocimiento de ventas y costos por periodo, clasificación de costos variables y tratamiento administrativo del IVA y retenciones. Los anticipos y el total contratado por sí solos no determinan la utilidad mensual.
