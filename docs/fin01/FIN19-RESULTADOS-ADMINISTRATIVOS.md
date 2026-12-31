# FIN19 — Estado de resultados administrativo mensual

Reglas aprobadas por el propietario. Base main 98a1c86f. Alcance de gestión interna de IOTER, en MXN. Quedan fuera la declaración fiscal, ISR, contabilidad formal, inventarios, depreciación y distribución de utilidades.

## Qué responde

Cuánto ganó o perdió el taller antes de ISR por las entregas del mes, qué costos siguen en trabajos abiertos y cómo se concilia el resultado con la nómina. Comparar con FIN18 por separado. Un resultado positivo puede coexistir con falta de efectivo.

## Política aprobada

1. Mes natural en America/Merida. Intervalo desde el primer día incluido hasta el primer día siguiente excluido. Para instantes UTC convertir primero a hora local. Fechas civiles se conservan. Mes actual parcial hasta hoy. No incluir simulaciones, estimaciones pendientes de costo ni ventas futuras. Importes Decimal en centavos. Emitir fecha de consulta, alcance, incidencias y trazabilidad por origen.
2. Reconocer el precio neto acordado en la primera entrega efectiva ACTIVE → DELIVERED de cada proyecto, usando ProjectStatusEvent y el precio vigente en ese instante reconstruido con ProjectFinancialChange. Excluir saleTax. Ni anticipo, pago final, fecha prevista, avance físico ni CLOSED generan ventas. Un mantenimiento sigue la misma regla por proyecto de servicio efectivamente entregado. Sin entregas parciales en esta versión.
3. CLOSED → DELIVERED solo reabre administración. El campo deliveredAt puede reescribirse. No usarlo como fuente única. DELIVERED → ACTIVE requiere distinguir retrabajo de entrega invalidada. Por defecto conservar la entrega y enviar la reapertura a revisión ADMIN. En retrabajo mantener la venta, cargar costos posteriores cuando se incurran y reconocer solo el cambio neto de precio al volver a entregar. Una entrega invalidada requiere decisión explícita con actor, fecha, motivo y referencia. Compensar venta y devolver el costo original a trabajos en proceso en el mes de la corrección. Al entregar de nuevo reconocer precio y costo completos una sola vez. Sin historial suficiente o cancelación tras entrega sin resolver, marcar incompleto. Nunca deducir devoluciones de dinero ni notas de crédito por un cambio de estado.
4. Acumular gastos directos vigentes por incurredOn, pagados o pendientes, a netAmount + nonRecoverableTax, y horas vigentes por workedOn a laborCost histórico. Mantenerlos por proyecto en una conciliación administrativa de trabajo en proceso hasta la entrega. Sin asientos, inventario físico ni escrituras en tesorería. El costo incurrido y el margen operativo acumulado de proyecto de ADR-07 siguen visibles sin cambios. Las partidas canceladas conservan su costo. Una cancelación de proyecto antes de entrega libera el acumulado como pérdida operativa separada en el mes de cancelación. Conservar gastos posteriores a la entrega como costo directo posterior, identificados por folio. Si se capturan tarde con fecha anterior, recalcular desde la fecha económica y advertir los meses afectados.
5. Conciliar por trabajador y periodo vigente de FIN13. Prorratear el devengo que cruce meses por días naturales inclusivos con residual al último mes. Asignar horas al mes efectivamente trabajado. Diferencia del mes = nómina devengada menos costo de horas cubiertas por esa nómina, incluidas las destinadas a proyectos sin entregar. Mostrarla con signo como variación laboral del periodo. No sumar nómina completa otra vez al costo por horas. Si las horas exceden el devengo, conservar el signo y requerir revisión antes de dar resultado definitivo. Las horas sin cobertura quedan identificadas con su costo histórico provisional. No compensarlas con nómina de otros trabajadores. Señalar nómina no capturada y periodos incompletos. El pago de nómina no genera otro gasto. La distribución mensual de FIN19 no modifica la métrica de productividad de FIN14.
6. Gastos generales vigentes por fecha de incidencia, neto más impuesto no recuperable. Las recurrencias cuentan solo al generar o confirmar un gasto real. Intereses y comisiones vinculados a FIN11 salen de su rubro original y se presentan una vez como costo financiero en incurredOn, incluso si el gasto tiene proyecto. Mostrar el puente al margen de proyecto. En FIN12, usar intereses efectivamente registrados por fecha de operación y restar reversiones en la fecha compensatoria, identificando esta excepción de base de efectivo. Excluir capital, préstamos, aportaciones, retiros, transferencias, aperturas, cupos de crédito, reservas y pagos de IVA al SAT. No restar IVA recuperable ni presumir que todo impuesto es recuperable. No deducir dos veces cargos de socios y proveedores. Señalar duplicados dudosos para conciliación.
7. El reporte es dinámico. Anular una captura errónea de gasto, nómina u horas corrige su periodo económico y dependencias, con traza y aviso. No cambiar meses anteriores sin señalarlo. Las compensaciones explícitas de entrega se muestran en el mes de corrección. Sin cierre mensual inmutable en esta unidad. Recomendar primera conciliación de proyectos abiertos, nómina y saldos de costos anteriores al periodo. El corte de tesorería no fija el inicio del resultado. Históricos faltantes, cargos sin clasificar o decisiones pendientes impiden presentar una cifra como definitiva.
8. Solo ADMIN por nómina y socios, sin ampliar permisos de los demás roles. Consultar GET /api/v1/management-results?period=YYYY-MM con comparación contra mes anterior, desglose por folio y rubro, incidencias y detalle paginado. Sin caché compartida. Cuando haya datos faltantes, exponer subtotales conocidos y advertencias, con resultado definitivo nulo. Mes en curso rotulado parcial. No crear movimientos con la consulta. Las decisiones sobre reapertura exigen registro auditado independiente si el historial actual no las distingue.

## Presentación y controles

- Ventas netas reconocidas menos costos directos reconocidos = utilidad bruta.
- Utilidad bruta menos gastos generales, variación laboral con signo y pérdidas por cancelación = resultado operativo.
- Resultado operativo más intereses ganados menos intereses y comisiones = resultado administrativo antes de ISR.
- Margen bruto y operativo sobre ventas netas positivas. Con ventas cero o negativas mostrar porcentaje nulo y conservar el resultado en pesos.
- Trabajo en proceso final = inicial + costos incorporados + costos restituidos por invalidación − costos liberados a entregas − pérdidas por cancelación. Los costos posteriores a entregas vigentes van directamente a resultados. Conciliar por folio y enlazar saldo inicial con el final anterior.
- Clasificación fijo/variable para FIN20 se resolverá por separado. Evitar llamar utilidad distribuible al saldo de este informe.

## Casos de aceptación verificados

| Caso | Resultado esperado |
|---|---|
| Enero, contrato 100000 + 16000 de IVA, anticipo 58000, materiales 26000 netos, horas 4000 cubiertas por nómina 5000, generales 6000 | Venta 0, trabajo en proceso 30000, variación laboral 1000, resultado −7000, margen nulo |
| Febrero, entrega anterior sin liquidar, generales 8000 e intereses 2000 | Venta 100000, costo 30000, utilidad bruta 70000, operativo 62000, antes de ISR 60000, proceso final 0 |
| Marzo, cobro restante de 58000, cierre y reapertura administrativa | Resultado incremental 0. Acumulado enero a marzo 53000 |
| Sin entrega, costo 12000 y cancelación | Pérdida 12000 una sola vez y proceso 0 |
| Retrabajo 2000 y nueva entrega por 105000 sobre precio original 100000 | Ingreso adicional 5000, costo adicional 2000. Sin segunda venta completa |
| Nómina 3100 del 22 de enero al 21 de febrero | Devengo 1000 en enero y 2100 en febrero. Sin repetir el desembolso |
| Gasto general 5000 + 800 de impuesto con 200 no recuperables, dos pagos | Gasto 5200 una sola vez |
| Costos de horas sin nómina, venta sin historial, mes incompleto o reapertura ambigua | Mostrar motivo y alcance provisional. No sustituir datos desconocidos por cero |
| Entrega 31 de enero local, 1 de febrero UTC, y consulta con cuatro roles | Venta en enero. Solo ADMIN recibe el informe. 401 sin sesión y 403 a los otros roles |

## Ejecución y límites

VERIFIED en PostgreSQL 16.13 de QA con 22 migraciones, Prisma validate y generate, npm run typecheck y npm run build. Arrancar node dist/main.js con Swagger, los cuatro usuarios de QA y una base ioter_taller_qa nueva y exclusiva. Ejecutar node qa/fin19.mjs una vez por base. La prueba prepara historiales sintéticos de 2024 directamente con Prisma y consulta por HTTP ambas rutas reales.

Pasaron los nueve escenarios. Enero −7000, febrero 60000 y marzo 0 suman 53000 antes de ISR en subtotales conocidos. También pasaron invalidación por 4000 con restitución de 1300, reintento de revisión, conflicto, paginación y conteo de operaciones sin cambios al consultar.

GET /api/v1/management-results?period=2024-02 devuelve knownBeforeTax, finalBeforeTax, previous, byProject, issues y líneas paginadas. Los rubros HOURS, COVERED, MATERIAL y ADDED sirven para conciliación y no deben sumarse de nuevo. Las incidencias incluyen antecedentes de meses anteriores. Sin nómina en el mes, con horas no cubiertas o con revisión pendiente se omite el resultado definitivo. El sistema no detecta trabajadores omitidos sin horas ni nómina. Revisar manualmente la integridad. La alerta de posible duplicado compara día e importe entre intereses pagados a socios y gastos financieros clasificados.

POST /api/v1/management-results/reopenings/{eventId}/review recibe decision, reason y reference. REWORK confirma retrabajo. INVALIDATE se admite antes de una nueva entrega o cancelación y se compensa en la fecha de revisión. Si existe un evento posterior incompatible se devuelve 409 y se requiere conciliación administrativa. No se modifica el historial original. Los costos de la misma fecha civil se procesan antes de las transiciones de ese día. Se reconstruye el historial en memoria antes de paginar. Medir volumen y latencia con una copia representativa antes de producción.
