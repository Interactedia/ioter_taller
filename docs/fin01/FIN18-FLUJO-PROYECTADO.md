# FIN18 — Proyección administrativa de flujo de efectivo

Estado: reglas aprobadas por el propietario para implementación.
Base: main c2df2d25 (FIN17 integrado). MXN; fechas operativas America/Merida.

## Objetivo y límites

Anticipar faltantes diarios de liquidez de la empresa y separar compromisos, supuestos y efectivo real. No equivale a estado de resultados ni autorización bancaria. FIN19 tratará devengo, FIN20 equilibrio y FIN21 dashboard. No crear cobros, pagos, nóminas, obligaciones, recurrencias ni movimientos de tesorería como efecto de consultar o simular.

## Reglas aprobadas

1. Horizonte móvil de 91 días (13 semanas), configurable a 30, 60 o 90/91 días. Fecha base = hoy operativo. Saldo inicial = posición real de BANK y CASH de todas las cuentas con apertura conciliada, incluidos movimientos del día hasta ese instante. El primer día muestra eventos aún pendientes, no repite los hechos ya incluidos. Sin corte, no afirmar saldo inicial cero ni proyección operativa; devolver estado incompleto. Fecha/hora de cálculo y lectura consistente en una transacción de solo lectura. Agregar por día y semana relativa desde hoy; mostrar mínimo diario, fecha del primer déficit, saldo final y faltante máximo. Saldo proyectado negativo permitido como aviso, no como autorización.
2. Cartera FIN15: incluir solo ACTIVE/ON_HOLD/DELIVERED, saldo bruto vigente después de cobros; usar último CollectionTerm, nunca fecha de entrega. Vencimientos hoy/futuros se proyectan como entradas esperadas (no garantizadas). Vencidos y sin fecha quedan fuera del flujo base y visibles en pendientes sin programar; incorporar con fecha explícita por escenario. Excluir DRAFT/CANCELLED/CLOSED, mantenimiento no activado y futuras ventas sin contrato de cobro confirmado. Reversión repone saldo por las reglas actuales.
3. Obligaciones FIN06–08: saldo bruto original menos aplicaciones vigentes, sin duplicar el gasto causante. Vencidos se proyectan como salida inmediata (hoy) por prudencia; los demás, en dueDate. Gastos no conciliados sin obligación ni fecha de pago deben aparecer como pendiente no calendarizado (no inferir vencimiento). Supuesto base: desembolso en banco/caja. Una compra ya liquidada al proveedor con tarjeta no vuelve a entrar como deuda comercial; su efecto futuro es financiero.
4. FIN09: las ocurrencias confirmadas se incluyen exclusivamente por su obligación vigente. Simular futuras recurrencias fijas activas con periodicidad, anclaje y dueDays vigentes, incluso las ocurrencias pendientes aún no confirmadas; deduplicar por recurrencia y fecha. No regenerar ocurrencias históricas canceladas/confirmadas ni crear registros. Variables sin importe explícito se listan como faltantes, no cero implícito; cobertura del escenario será parcial. Detención cancela futuras estimaciones, no obligaciones ya creadas.
5. FIN11: mostrar por separado deuda utilizada, saldo a favor, límite y crédito disponible; jamás sumar crédito disponible al efectivo. Un estado de cuenta puede contener MSI, y el sistema no asigna automáticamente abonos a cuotas/cortes. Por tanto mostrar calendarios pendientes de revisión como compromisos candidatos, no sumar ciegamente estados de cuenta + MSI + capital. Para flujo base, incluir exclusivamente desembolsos de deuda validados explícitamente en un escenario (por cuenta y fecha), limitados a deuda vigente y distinguir capital de cargos; cuotas y corte son evidencia, no obligaciones duplicadas. Intereses/comisiones ya registrados como payable entran únicamente por esa obligación. No proyectar disposiciones automáticas ni intereses futuros.
6. FIN13–14: incluir solo saldo pendiente de nómina devengada, con vencidos hoy; no repetir horas ni devengos liquidados. Nómina futura todavía no devengada queda fuera del base; prever importes agregados manuales en escenario por fecha, separados de nómina real, retirarlos/revisarlos cuando se devengue el periodo. FIN12: no derivar calendario de préstamos de socios ni retiros por porcentaje; solo flujos futuros confirmados manualmente como supuestos, sin alterar capital ni participación.
7. FIN17: IVA de ventas y gastos ya forma parte de los importes brutos; no descontarlo de cada flujo. Exponer la reserva administrativa pendiente por periodo y sus indicadores de revisión; no inventar saldos anteriores ni compensar excesos sin autorización. Usar una reserva de efectivo separada del saldo de banco/caja para periodos revisados desde corte/periodo explícito de inicio; pendientes no conciliados siguen destacándose. Sin fecha confirmada de pago SAT, no fabricar una salida en calendario ni asumir día fiscal. Escenario puede programar salida SAT por periodo con importe explícito, y liberar de la reserva exclusivamente la parte cubierta para no descontar dos veces. Los pagos reales anteriores ya están en tesorería y FIN17. No proyectar automáticamente IVA futuro como cálculo fiscal.
8. Escenarios: una vista base de compromisos conocidos con advertencias; simulación manual de fechas/importes para cartera vencida, gastos sin fecha, nómina futura, deuda, socios, IVA, recurrencias variables y gastos de proyecto no registrados. Usar POST de simulación sin persistencia ni movimiento; identificador de origen para reprogramar una partida existente, nunca copiarla como adicional. Validar montos y fechas; no superar saldo pendiente ni repetir origen; impedir partidas manuales que se presenten como hechos reales. Impuesto/venta futura y compras no contratadas se mantienen como supuestos. Podrán persistirse planes versionados en una entrega posterior si el propietario lo requiere.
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

Ejecutar QA HTTP real con NestJS y PostgreSQL 16, persistencia y ausencia de escrituras. Regresiones FIN03, FIN05/FIN15, FIN06, FIN09, FIN11, FIN12, FIN13/14, FIN16 y FIN17 pertinentes. No afirmar VERIFIED antes de probar. Sin migración nueva.

## Decisiones ratificadas

A. Base prudente: cobros vencidos no se consideran inmediatamente cobrables; obligaciones vencidas sí se consideran exigibles hoy.
B. Horizonte diario de 13 semanas y simulaciones manuales sin guardar, para no crear otro registro financiero.
C. Acceso ADMIN exclusivo y reserva IVA separada, con fecha de pago y financiamientos validados manualmente.

## Contrato HTTP

Solo ADMIN. GET /api/v1/cash-forecast?days=91 y POST /api/v1/cash-forecast/simulate. En POST enviar days opcional e items (1 a 200). Se admiten 30, 60, 90 y 91 días incluyendo hoy. Cada elemento contiene kind, date (AAAA-MM-DD dentro del horizonte), amount (cadena MXN positiva, hasta 12 enteros y dos decimales) y, donde corresponda, source.

| kind | source | Efecto |
|---|---|---|
| RESCHEDULE | key de un evento original | Mover hasta el saldo o asignar un importe a una recurrencia variable. El resto queda en su posición original. Una vez por origen. |
| DEBT | accountId de debts | Salida de capital. Una por cuenta y día. Suma limitada a la deuda actual. |
| VAT | period de vat | Salida SAT y liberación de reserva por el mismo importe. Una por periodo y día, con límite acumulado. |
| FUTURE_PAYROLL, PARTNER_OUT, NEW_EXPENSE | Omitir | Salida hipotética adicional. Revisar que el concepto no esté ya en el calendario. |
| PARTNER_IN | Omitir | Entrada hipotética adicional. |

Los importes sin origen son supuestos del administrador. El sistema no puede detectar coincidencias económicas con una factura o nómina que ya exista. Consultar de nuevo antes de simular. No se guardan escenarios.

El resultado incluye opening, cutover, today, end, asOf, events, unscheduled, outside, debts, candidates, vat y projection. La lista de candidatos refleja calendarios informativos originales, incluso importes pasados que podrían estar pagados. No se aplica al saldo. El disponible técnico de préstamos no implica disposición autorizada. La reserva suma los pendientes administrativos estimados desde el mes del corte, incluso provisionales con aviso de revisión. Un corte a mitad del mes requiere conciliar ese mes completo. Los totales de vat corresponden a la base real. La liberación simulada se consulta en projection.daily[].reserved.

INCOMPLETE devuelve opening y projection nulos si no hay corte o cuenta de efectivo abierta. PARTIAL indica advertencias. KNOWN_FLOWS cubre los datos conocidos. Ninguno garantiza cobros, suficiencia de nómina futura ni solvencia intradía. Los mínimos se toman al cierre de cada día. Cada semana abarca hasta siete días consecutivos desde hoy. Todas las lecturas financieras se ejecutan dentro de una transacción PostgreSQL REPEATABLE READ y READ ONLY. El origen temporal es America/Merida. Los límites de mes se envían a PostgreSQL como fechas civiles para evitar que la conversión desde UTC retroceda un día.

## QA funcional

Estado VERIFIED en QA aislado. Sin despliegue. Ejecutar desde backend con PostgreSQL 16, instalación limpia en ioter_taller_qa, los cuatro usuarios QA, Swagger y API local compilada bajo node dist/main.js. Ejecutar node qa/fin18.mjs antes de las demás pruebas de tesorería, pues el primer caso requiere que no exista corte.

- Dos ejecuciones completas de FIN18 tras corregir la fecha de inicio mensual. Typecheck y build correctos. Las 21 migraciones existentes aplicaron sobre PostgreSQL 16.13.
- 158000 en caja y banco después de cobrar 58000. Proveedor vencido por 23200 y nómina de 50000 resultaron en 84800. El saldo vencido del cliente quedó fuera. Reprogramar 58000 y simular 4000 de pago SAT produjo 138800 en caja y 133200 disponibles tras reservar 5600. Una salida adicional de 200000 en un escenario independiente mostró un faltante de 115200.
- Verificados permisos, falta de apertura, pago con tarjeta y MSI, topes acumulados, reversiones, recurrencias, escenarios inválidos y conteos financieros intactos. La prueba ampliada comprueba la aportación de efectivo de un préstamo de socio y el IVA de 80 por un cobro de 580 en el último día del mes anterior.
- Regresiones ejecutadas con éxito en QA durante la entrega: FIN03, FIN04, FIN05/15, FIN06, FIN07, FIN09, FIN11, FIN13/14, FIN16 y FIN17. El caso de cliente archivado de FIN16 provoca los errores de generación esperados. Se probó la integración de socios en FIN18, sin la suite documental completa FIN12 que requiere MinIO. Quedan fuera la interfaz, la carga de comprobantes, el histórico real y la prueba integral de FIN22.
