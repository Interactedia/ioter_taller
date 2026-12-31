# FIN18 — Proyección administrativa de flujo de efectivo

Estado: PROPUESTA para ratificación del propietario antes de fijar nuevas reglas de negocio.
Base: main c2df2d25 (FIN17 integrado). MXN; fechas operativas America/Merida.

## Objetivo y límites

Anticipar faltantes diarios de liquidez de la empresa y separar compromisos, supuestos y efectivo real. No equivale a estado de resultados ni autorización bancaria. FIN19 tratará devengo, FIN20 equilibrio y FIN21 dashboard. No crear cobros, pagos, nóminas, obligaciones, recurrencias ni movimientos de tesorería como efecto de consultar o simular.

## Reglas recomendadas

1. Horizonte móvil de 91 días (13 semanas), configurable a 30, 60 o 90/91 días. Fecha base = hoy operativo. Saldo inicial = posición real de BANK y CASH de todas las cuentas con apertura conciliada, incluidos movimientos del día hasta ese instante. El primer día muestra eventos aún pendientes, no repite los hechos ya incluidos. Sin corte, no afirmar saldo inicial cero ni proyección operativa; devolver estado incompleto. Fecha/hora de cálculo y lectura consistente en una transacción de solo lectura. Agregar por día y semana relativa desde hoy; mostrar mínimo diario, fecha del primer déficit, saldo final y faltante máximo. Saldo proyectado negativo permitido como aviso, no como autorización. 
2. Cartera FIN15: incluir solo ACTIVE/ON_HOLD/DELIVERED, saldo bruto vigente después de cobros; usar último CollectionTerm, nunca fecha de entrega. Vencimientos hoy/futuros se proyectan como entradas esperadas (no garantizadas). Vencidos y sin fecha quedan fuera del flujo base y visibles en pendientes sin programar; incorporar con fecha explícita por escenario. Excluir DRAFT/CANCELLED/CLOSED, mantenimiento no activado y futuras ventas sin contrato de cobro confirmado. Reversión repone saldo por las reglas actuales.
3. Obligaciones FIN06–08: saldo bruto original menos aplicaciones vigentes, sin duplicar el gasto causante. Vencidos se proyectan como salida inmediata (hoy) por prudencia; los demás, en dueDate. Gastos no conciliados sin obligación ni fecha de pago deben aparecer como pendiente no calendarizado (no inferir vencimiento). Supuesto base: desembolso en banco/caja. Una compra ya liquidada al proveedor con tarjeta no vuelve a entrar como deuda comercial; su efecto futuro es financiero.
4. FIN09: las ocurrencias confirmadas se incluyen exclusivamente por su obligación vigente. Simular futuras recurrencias fijas activas con periodicidad, anclaje y dueDays vigentes, incluso las ocurrencias pendientes aún no confirmadas; deduplicar por recurrencia y fecha. No regenerar ocurrencias históricas canceladas/confirmadas ni crear registros. Variables sin importe explícito se listan como faltantes, no cero implícito; cobertura del escenario será parcial. Detención cancela futuras estimaciones, no obligaciones ya creadas.
5. FIN11: mostrar por separado deuda utilizada, saldo a favor, límite y crédito disponible; jamás sumar crédito disponible al efectivo. Un estado de cuenta puede contener MSI, y el sistema no asigna automáticamente abonos a cuotas/cortes. Por tanto mostrar calendarios pendientes de revisión como compromisos candidatos, no sumar ciegamente estados de cuenta + MSI + capital. Para flujo base, incluir exclusivamente desembolsos de deuda validados explícitamente en un escenario (por cuenta y fecha), limitados a deuda vigente y distinguir capital de cargos; cuotas y corte son evidencia, no obligaciones duplicadas. Intereses/comisiones ya registrados como payable entran únicamente por esa obligación. No proyectar disposiciones automáticas ni intereses futuros.
6. FIN13–14: incluir solo saldo pendiente de nómina devengada, con vencidos hoy; no repetir horas ni devengos liquidados. Nómina futura todavía no devengada queda fuera del base; prever importes agregados manuales en escenario por fecha, separados de nómina real, retirarlos/revisarlos cuando se devengue el periodo. FIN12: no derivar calendario de préstamos de socios ni retiros por porcentaje; solo flujos futuros confirmados manualmente como supuestos, sin alterar capital ni participación.
7. FIN17: IVA de ventas y gastos ya forma parte de los importes brutos; no descontarlo de cada flujo. Exponer la reserva administrativa pendiente por periodo y sus indicadores de revisión; no inventar saldos anteriores ni compensar excesos sin autorización. Proponer una reserva de efectivo separada del saldo de banco/caja para periodos revisados desde corte/periodo explícito de inicio; pendientes no conciliados siguen destacándose. Sin fecha confirmada de pago SAT, no fabricar una salida en calendario ni asumir día fiscal. Escenario puede programar salida SAT por periodo con importe explícito, y liberar de la reserva exclusivamente la parte cubierta para no descontar dos veces. Los pagos reales anteriores ya están en tesorería y FIN17. No proyectar automáticamente IVA futuro como cálculo fiscal.
8. Escenarios: una vista base de compromisos conocidos con advertencias; simulación manual de fechas/importes para cartera vencida, gastos sin fecha, nómina futura, deuda, socios, IVA, recurrencias variables y gastos de proyecto no registrados. Proponer POST de simulación sin persistencia ni movimiento; identificador de origen para reprogramar una partida existente, nunca copiarla como adicional. Validar montos y fechas; no superar saldo pendiente ni repetir origen; impedir partidas manuales que se presenten como hechos reales. Impuesto/venta futura y compras no contratadas se mantienen como supuestos. Podrán persistirse planes versionados en una entrega posterior si el propietario lo requiere.
9. Caja proyectada = caja real + entradas esperadas - salidas esperadas; reserva pendiente separada. Disponible después de reserva = caja proyectada - reserva pendiente remanente, sin convertir crédito en liquidez. Transferencias BANK/CASH son neutras. Agrupar por categorías y cada evento trazable a fuente, fecha original y fecha usada. Mostrar fuera de horizonte, sin fecha, sin importe y sin conciliar; mínimo diario no acredita solvencia intradía ni exactitud del pronóstico.
10. Seguridad: solo ADMIN para proyección completa por incluir nómina y socios; FINANCE, SUPERVISOR y VIEWER no reciben agregados que revelen esos registros. FINANCE conserva sus reportes actuales. Extensión restringida de ADR-15, sin ampliar permisos existentes. Moneda Decimal MXN, no float; lecturas sin efectos y sin N+1. Actualizar ADR-05/06/07 y ADR-15 tras ratificar.

## Escenarios de aceptación

| Escenario | Resultado |
|---|---|
| Banco y caja total 100000, cobro 58000, obligación 23200, nómina 50000 | Saldo final 84800, sin repetir hechos de hoy |
| Cobro vencido 30000 y deuda comercial vencida 20000 | Cobro sin programar; salida 20000 hoy |
| Compra liquidada con tarjeta y MSI también incluido en corte | No duplicar proveedor/corte/MSI; deuda visible, proyección del abono solo con importe ratificado |
| Renta fija, luz variable, ocurrencia confirmada | Renta una vez; luz sin importe en revisión; obligación confirmada una vez |
| Reserva IVA 9600 y pago SAT simulado 4000 | Caja baja 4000; reserva restante 5600; disponible después de reserva no baja otra vez |
| Nómina futura, socios o gastos aún no registrados | Estimaciones separadas, no afectan datos reales |
| Proyección de caja negativa, reversión de cobro/pago, extremos de mes, cuatro roles | Alertas y saldos reproducibles, no ejecutar pagos, 401/403 según corresponda |
| Corte inexistente o información incompleta | No simular liquidez real desde cero; señalar limitación |

Ejecutar QA HTTP real con NestJS y PostgreSQL 16, persistencia y ausencia de escrituras. Regresiones FIN03, FIN05/FIN15, FIN06, FIN09, FIN11, FIN12, FIN13/14, FIN16 y FIN17 pertinentes. No afirmar VERIFIED antes de probar. Propuesta sin cambios de ejecución ni migración.

## Ratificación solicitada

A. Base prudente: cobros vencidos no se consideran inmediatamente cobrables; obligaciones vencidas sí se consideran exigibles hoy.
B. Horizonte diario de 13 semanas y simulaciones manuales sin guardar, para no crear otro registro financiero.
C. Acceso ADMIN exclusivo y reserva IVA separada, con fecha de pago y financiamientos validados manualmente.
