# ADR-07 — Reglas de negocio

**Versión:** 1.2.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** 02,03.  
**Dependencias ratificadas:** ADR-02@1.0.0, ADR-03@1.1.0.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.

## Decisiones y especificación

## 7. Reglas operativas

### Proyectos y producción

- Crear borrador con cliente existente, precio acordado, nombre y fechas opcionales. Precio ≥ 0, fecha de entrega no anterior a inicio. No habilitar clientes archivados para nuevos proyectos. Folio visible `IOT-{folio}`.
- Un proyecto se activa con al menos una partida activa con etapas. Se puede crear la primera partida y copiar plantilla en la misma transacción. Si no se selecciona plantilla, crear etapas manualmente antes de activar.
- Plantilla inicial sugerida: medidas, diseño, aprobación, compra, preparación, fabricación, ensamble, acabados, calidad, instalación, entrega. Pesos iniciales respectivamente 5, 10, 5, 10, 5, 30, 10, 10, 5, 8, 2; ajustables.
- Copiar plantilla a partida; modificaciones posteriores no afectan proyectos existentes. No mantener sincronización. Reordenar todas las posiciones en una transacción, validando el conjunto completo y evitando colisiones de índices (posiciones temporales).
- Etapas y tareas se pueden ejecutar en paralelo; posición es presentación, no dependencia obligatoria. Avance de etapa manual 0–100, estado ordinario derivado del avance: 0 PENDING, mayor que 0 y menor que 100 IN_PROGRESS, 100 COMPLETED. BLOCKED conserva avance y exige motivo; SKIPPED exige motivo, excluye peso y no admite progreso mientras esté omitida. Reabrir restablece estado ordinario según avance (si COMPLETED o SKIPPED, reinicia a 0); no omitir la última etapa aplicable. Para completar, todas sus tareas deben estar DONE; tareas no calculan avance automáticamente. No agregar/reabrir tareas en etapa completada sin reabrir etapa explícitamente. Conservar fechas y resetear completed_at al reabrir.
- No borrar etapas con horas, documentos, tareas o progreso. Permitir borrar etapas vacías solo en DRAFT o ACTIVE y mantener al menos una etapa por partida activa. No borrar partidas con registros asociados; cancelación explícita con razón (en status event o campo de razón según se confirme), conserva costos. Añadir campos `cancelled_at`, `cancellation_reason` a project_items al implementar.
- Partida completa cuando todas sus etapas aplicables están completas y existe al menos una aplicable; recalcular estado en transacción. Partida cancelada no se incluye en denominador de avance, sí en costos. Proyecto no puede entregarse si no tiene al menos una partida no cancelada y todas esas partidas completas.
- Transiciones: DRAFT→ACTIVE/CANCELLED; ACTIVE→ON_HOLD/DELIVERED/CANCELLED; ON_HOLD→ACTIVE/CANCELLED; DELIVERED→CLOSED/ACTIVE (reapertura a producción solo ADMIN y con motivo); CLOSED→DELIVERED (reapertura admin con motivo); CANCELLED terminal. Motivo obligatorio al cancelar, pausar y reabrir. Evento por cambio, incluida creación. No editar producción en DELIVERED/CLOSED/CANCELLED; reabrir primero. En DELIVERED la producción sigue congelada y solo es actualizable la estimación de costo restante; precio, impuesto y presupuesto se rechazan completos, sin aplicación parcial, y para modificarlos el proyecto debe regresar antes a ACTIVE por transición autorizada. Permitir cobros/gastos/horas en ACTIVE, ON_HOLD y DELIVERED; no en DRAFT, CLOSED o CANCELLED. DRAFT permite definir alcance. Cancelación con movimientos financieros pendientes de regularizar requiere resolución administrativa fuera del MVP; bloquear cancelación si existen cobros no anulados, en vez de ocultar deuda o asumir reembolso. No anular dinero realmente recibido para simular reembolso. Reembolsos y notas de crédito quedan fuera del MVP.
- Cierre exclusivamente ADMIN exige DELIVERED, saldo cero, todos los gastos vigentes pagados y remaining_cost_estimate = 0. Cancelación y cualquier reapertura exclusivamente ADMIN con motivo. ADMIN/SUPERVISOR ejecutan las restantes transiciones. No cambiar precio o IVA si los cobros acumulados superan el nuevo total comercial. Reapertura permite corrección trazable. No automatizar cierre.
- Avance de partida = sum(peso_etapa × avance_etapa)/sum(peso_etapa), excluyendo SKIPPED. Avance de proyecto = sum(peso_partida × avance_partida)/sum(peso_partida). Peso de partida positivo, por defecto 1. Sin etapas, avance cero; excluir canceladas. Redondear únicamente presentación a 2 decimales.

### Cobros y gastos

- Precio es importe acordado del pedido; cobro es dinero recibido, gasto es costo directo incurrido, pagado o no. No confundir flujo con margen. Registrar anticipos después de activar; fecha no futura para movimientos efectivos. No sobrepago en MVP; validar sumatoria dentro de transacción con bloqueo del proyecto. Exceso devuelve 409. Anulación con motivo y actor; no modificación de importe. No anular en CLOSED sin reabrir.
- Gastos positivos vinculados obligatoriamente al proyecto, opcionalmente a partida; categorías de catálogo editable. No inventario ni existencias. Comprobantes opcionales. Una partida cancelada conserva gastos anteriores y no acepta nuevos cargos específicos; gasto general puede registrarse si proyecto activo.
- No implementar impuestos automáticos, facturas CFDI, devoluciones, cuentas por pagar ni órdenes de compra. Acordar cómo se tratarán devoluciones antes de ampliar alcance.

### Horas y tarifas

- Captura manual de minutos por trabajador, día, proyecto y opcionalmente partida/etapa. Validar relaciones, fecha no futura, trabajador activo y tarifa vigente en fecha trabajada. Una etapa implica partida.
- Seleccionar última tarifa con effective_from ≤ worked_on; snapshot y costo calculado por servidor al crear. Nuevas tarifas no modifican registros anteriores. No editar ni eliminar tarifas usadas; insertar cambio con nueva fecha. No aceptar tarifas ni costo enviados por supervisor.
- Costo laboral = round(minutes × hourly_rate_snapshot / 60, 2). Suma de minutos no anulados de trabajador por día ≤ 1440; serializar registro mediante bloqueo de trabajador (después de proyecto) para evitar concurrencia. No controlar traslapes de reloj en MVP porque solo se capturan duraciones. No asignar mano de obra interna por gastos manuales.

### Rentabilidad

```text
collected = sum(payments.amount WHERE not voided) # efectivo recibido, IVA incluido
receivable = sale_amount + sale_tax - collected
expense_cost = sum(expenses.net_amount + expenses.non_recoverable_tax WHERE not voided)
labor_cost = sum(time_entries.labor_cost WHERE not voided)
direct_cost = expense_cost + labor_cost
current_direct_margin_amount = sale_amount - direct_cost
projected_cost = direct_cost + remaining_cost_estimate
projected_margin_amount = sale_amount - projected_cost
projected_margin_pct = projected_margin_amount / sale_amount * 100
budget_variance = budget_amount - projected_cost
```

Estimación pendiente y presupuesto son entradas opcionales; si faltan, sus indicadores son null, nunca cero implícito. Margen porcentual null cuando venta = 0. Margen acumulado no equivale a utilidad realizada antes de terminar. En proyectos cerrados, costo final = costo directo y margen final = venta menos costo directo. Sin gastos indirectos. Registrar base sin IVA e impuesto separado; incluir únicamente IVA no recuperable en costo directo. non_recoverable_tax entre cero y tax_amount, capturado explícitamente sin cálculo fiscal automático. Margen sobre base sin IVA. Cobranza y saldo contra total comercial con IVA. Cobrado menos gastos pagados es flujo directo parcial, excluye desembolso efectivo de nómina; no etiquetarlo como caja neta. Cancelados fuera de cartera activa y proyecciones, conservados en reportes históricos con estado explícito.

## Historial

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1.0 | 2026-12-15 | Separación del ADR original |
| 1.0.0 | 2026-12-15 | Aprobación de las siete decisiones; detalles y dependencias pendientes de ratificación |
| 1.2.0 | 2026-12-17 | D-U07-01 protección financiera en DELIVERED y D-U07-02 reapertura a producción solo ADMIN con motivo |


## Reglas finales ratificadas
RN-D01 avance manual; D02 etapas paralelas; D03 neto e impuesto separado; D04 sin sobrepagos; D05 categorías editables; D06 cierre manual ADMIN; D07 costos incurridos; D08 protección financiera en DELIVERED: solo se actualiza la estimación de costo restante y toda presencia de precio, impuesto o presupuesto se rechaza completa, sin aplicación parcial, con permisos por rol sin cambios; D09 reapertura a producción DELIVERED→ACTIVE solo ADMIN y con motivo obligatorio, registrada como evento con actor y fecha e historial íntegro; las reglas de reapertura desde CLOSED no cambian. Estado financiero derivado: PAID si saldo cero, UNPAID si saldo positivo sin cobros, PARTIAL en otro caso. No existe OVERPAID. Toda modificación de negocio en CLOSED se rechaza salvo reapertura ADMIN. En CANCELLED no se admiten nuevos movimientos; historial permanece. No se anula dinero efectivamente recibido para simular reembolso.

**Cierre documental:** 1.2.0 — incorporación de D-U07-01 y D-U07-02 (2026-12-17) sobre la ratificación integral del 2026-12-15. No acredita implementación ni ejecución de QA.


## Extensión FIN17 · IVA administrativo

FIN17 amplía la guardia de cambio de saleAmount/saleTax: además del total comercial, cada componente debe cubrir lo asignado a cobros vigentes. Los cobros históricos sin asignación se concilian antes de capturas nuevas o cambios de precio/IVA de ese proyecto. No se recalcula la asignación histórica por cambiar el precio. La clasificación de compras no modifica costos históricos ni la contabilidad fiscal; conservar revisiones y mostrar datos incompletos. Ver [FIN17](../fin01/FIN17-IVA-ADMINISTRATIVO.md).

## Extensión FIN18 · Flujo proyectado

Horizonte móvil de 13 semanas. Cobros vencidos y sin fecha pendientes de reprogramación, salidas vencidas al primer día. Crédito separado de efectivo. Reserva de FIN17 por periodo desde el mes del corte. La salida simulada al SAT libera la porción correspondiente. Los abonos de deuda se confirman por cuenta manualmente para evitar sumar corte y MSI. Ver [FIN18](../fin01/FIN18-FLUJO-PROYECTADO.md).

## FIN19 · Resultados administrativos

Reconocer ventas y liberar costos en la entrega efectiva del proyecto, por historial de estados y precio histórico. Conciliar por separado nómina y horas. El cierre administrativo y su reapertura no repiten el ingreso. Mantener la entrega durante retrabajos y compensar una invalidación explícita en el mes de revisión. Ver [reglas FIN19](../fin01/FIN19-RESULTADOS-ADMINISTRATIVOS.md).

## FIN20 · Punto de equilibrio

Clasificar costos por comportamiento al variar el volumen, respetar vigencias y prioridad de excepciones por documento. Reutilizar entregas y costos de FIN19, retener el origen hasta su liberación y conciliar el diferencial fijo. No publicar un umbral definitivo con datos incompletos. Ver [FIN20](../fin01/FIN20-PUNTO-EQUILIBRIO.md).

## FIN21 — Dashboard ejecutivo

El periodo selecciona resultados, equilibrio e IVA mensual. La reserva acumulada y la previsión de 91 días se calculan al día local de Mérida en una misma transacción de solo lectura. Las alertas no generan movimientos.
