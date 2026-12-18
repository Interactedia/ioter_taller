# Cierre transversal — decisiones aprobadas

Ratificadas por el propietario el 2026-12-15.

| ID | Propuesta concreta |
|---|---|
| INT-01 | Proyecto DRAFT, ACTIVE, ON_HOLD, DELIVERED, CLOSED, CANCELLED; estados de etapa PENDING, IN_PROGRESS, BLOCKED, COMPLETED, SKIPPED. DRAFT admite preparación; ACTIVE producción; entrega exige partidas aplicables completas. BLOCKED conserva avance; SKIPPED requiere motivo y excluye peso. No permitir que todas las etapas aplicables desaparezcan. |
| INT-02 | Bloquear cancelación si hay cobros vigentes. Reembolsos reales fuera del MVP; no simularlos anulando pagos válidos. Mantener gastos e historial. |
| INT-03/04 | Añadir expenses.non_recoverable_tax (decimal 0..tax_amount); costo directo = net_amount + non_recoverable_tax. Captura explícita, sin cálculo fiscal automático. |
| INT-05 | Peso positivo configurable por partida, 1 por defecto. Excluir canceladas del avance, no de costos. |
| INT-06 | Anular y registrar reemplazo para importes y horas; motivo y actor. Marcar gasto pagado es transición explícita, no edición del importe. |
| INT-07/08 | Cierre ADMIN con entrega, saldo cero, estimación restante cero y gastos pagados; bloquear modificaciones de negocio después del cierre; reapertura ADMIN con motivo, historial y retorno a DELIVERED. |
| INT-09 | Supervisor solo campos operativos y comprobante propio; FINANCE y ADMIN campos financieros. ADMIN cierre/reapertura; FINANCE no modifica producción. Sin comentarios independientes ni bitácora genérica: notas y eventos existentes; matriz armonizada. |
| INT-10 | Mantener 19 tablas; no crear tablas de totales. Añadir motivo de SKIPPED y campo de impuesto no recuperable, validar pertenencia de IDs y concurrencia. |
| INT-11/12 | Saldo = venta neta + IVA de venta − cobros brutos vigentes; margen sobre venta neta y costo directo con impuesto no recuperable. |

