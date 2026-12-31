# IOTER · Mapa de avance financiero · 30 de diciembre de 2026

La fase 1 de proyectos está cerrada. La fase 1.5 de autenticación sigue pospuesta. FIN corresponde al backend de administración financiera. Integrado significa incorporado a main, sin implicar despliegue.

| Unidad | Entregable | Estado |
|---|---|---|
| FIN00 y R01 | Diagnóstico y permisos de dashboard | Integrado · PR #1 |
| FIN01 | Arquitectura y permisos de tesorería | Integrado · PR #2 |
| FIN02 | Catálogo de cuentas y auditoría | Integrado · PR #3 |
| FIN03 | Apertura, historial, saldos y tarjetas con saldo a favor | Integrado · PR #4 |
| FIN04 | Transferencias, disposiciones, pagos y reversiones | Integrado · PR #5 |
| FIN05 | Cobros de proyectos vinculados a cuentas | Integrado · PR #6 |
| FIN06 | Obligaciones y pagos parciales | Integrado · PR #7 |
| FIN07 | Integración de gastos de proyecto | Integrado · PR #8 |
| FIN08 | Gastos generales y comprobantes | Integrado · PR #9 |
| FIN09 | Gastos recurrentes | Integrado · PR #10 |
| FIN10 | Consulta financiera, comprobantes de abonos y conciliación | Integrado · PR #11 |
| FIN11 | Financiamientos | Integrado · PR #12 |
| FIN12 | Movimientos de socios | Integrado · PR #13 |
| FIN13 | Nómina administrativa | Integrado · PR #14 |
| FIN14 | Comparación de nómina y horas por proyecto | Integrado · PR #15 |
| FIN15 | Cartera y cuentas por cobrar | Integrado · PR #16 |
| FIN16 | Contratos de mantenimiento y proyectos por periodo | Integrado · PR #17 · 9969e004 |
| FIN17 | IVA administrativo | Integrado · PR #18 · c2df2d25 · [reglas y QA](FIN17-IVA-ADMINISTRATIVO.md) |
| FIN18 | Flujo de efectivo proyectado | Integrado · PR #19 · 98a1c86f · [reglas y QA](FIN18-FLUJO-PROYECTADO.md) |
| FIN19 | Estado de resultados administrativo | Integrado · PR #20 · adcd8b11 · [reglas y QA](FIN19-RESULTADOS-ADMINISTRATIVOS.md) |
| FIN20 | Punto de equilibrio mensual | Integrado · PR #21 · f52038e0 · [reglas y QA](FIN20-PUNTO-EQUILIBRIO.md) |
| FIN21 | Dashboard ejecutivo | Integrado · PR #22 · e32ab07a · [indicadores y QA](FIN21-DASHBOARD-EJECUTIVO.md) |
| FIN22 | QA integral | Integrado · PR #23 · 6df182ef · [QA local](FIN22-QA-INTEGRAL.md) |
| UI-FIN01 | Dashboard ejecutivo en /finance, solo ADMIN | Integrado · PR #24 · 2d60b063 |
| UI-FIN02 | Tesorería, cobros y pagos | [En revisión](UI-FIN02-04.md) |
| UI-FIN03 | Gastos, nómina y financiamiento | [En revisión](UI-FIN02-04.md) |
| UI-FIN04 | Reportes financieros e IVA | [En revisión](UI-FIN02-04.md) |
| Fase 3 | CRM y cotizador | Pendiente |

## Alcance de FIN04

POST /api/v1/treasury/transfers registra una salida y una entrada iguales en MXN. Usa sourceId, destinationId, amount positivo como texto, occurredOn, reason y clientRequestId. POST /api/v1/treasury/operations/{id}/reverse recibe fecha, motivo y clave de solicitud, y calcula las líneas opuestas desde el original. No envía instrucciones al banco.

Se permite una reversión por operación manual o transferencia. No admite aperturas ni cadenas de reversiones. Antes del corte, probar las migraciones históricas y conciliar saldos. No duplicar en tesorería manual los cobros o pagos que se integren posteriormente.

## FIN05 · Cobros y tesorería

POST /api/v1/projects/{projectId}/payments acepta treasuryAccountId (UUID). Antes del corte se conserva el flujo anterior sin cuenta. La primera apertura establece el corte global. Desde entonces toda alta requiere banco o caja con apertura vigente y fecha igual o posterior al corte. El medio de pago del cliente no determina la cuenta de destino. Una cuenta de tarjeta corporativa no es destino de cobro.

Payment sigue determinando el saldo del proyecto. La respuesta incluye treasuryOperationId, nulo para cobros sin vínculo. La anulación de un cobro vinculado solo se permite por POST /api/v1/payments/{id}/void con motivo. Compensa la entrada en la fecha operativa de anulación en Mérida. Si no hay fondos o la cuenta está archivada, se rechaza toda la operación. Los cobros históricos sin vínculo no generan movimientos al anularse. Conciliar diferencias de apertura por separado.

No activar el corte en producción hasta contar con el selector de cuenta en el frontend y la integración de gastos. Evitar capturar un cobro también como movimiento manual. Ejecutar qa/fin05.mjs después de FIN02–04 en QA aislado con las mismas variables y fecha de corte de las pruebas.

## FIN06 · Obligaciones y aplicaciones de pago

ADMIN y FINANCE pueden incorporar explícitamente un gasto pendiente mediante POST /api/v1/payables con expenseId y dueDate. GET /api/v1/payables lista obligaciones por vencimiento. GET /api/v1/payables/{id} entrega el detalle. El importe exigible es neto más impuesto total. El costo del proyecto continúa usando solo impuestos no recuperables.

POST /api/v1/payables/{id}/payments recibe accountId, amount positivo en texto, occurredOn, clientRequestId y reason. Cada solicitud aplica un desembolso a una obligación. POST /api/v1/payables/{id}/payments/{applicationId}/reverse recibe occurredOn, reason y una clave clientRequestId nueva. Reintentar la misma solicitud devuelve la posición actual sin repetir el movimiento. La reversión requiere una cuenta activa y conserva el historial.

El estado PENDING, PARTIAL o PAID y el indicador independiente overdue se calculan al consultar. Si hay saldo pendiente, paidOn queda vacío. No marcar como pagado por la ruta anterior un gasto incorporado. Para anularlo se deben revertir sus pagos vigentes. Las obligaciones de gastos anulados salen de la cartera activa.

El frontend financiero y las obligaciones sin proyecto siguen pendientes. Para probar, ejecutar qa/fin06.mjs después de FIN05 en QA aislado con las mismas variables.

## FIN07 · Gastos de proyecto

POST /api/v1/projects/{projectId}/expenses conserva clientRequestId. Los importes son cadenas decimales MXN. Solo ADMIN y FINANCE registran términos y pagos. Tras el corte se requiere cuenta para pagar.

| Escenario | Campos adicionales | Resultado |
|---|---|---|
| Pago completo | paidOn, treasuryAccountId | Salida por el bruto y obligación liquidada |
| Abono | paidOn, treasuryAccountId, initialPayment, dueDate | Salida por el abono y obligación por el saldo |
| A crédito | dueDate | Obligación pendiente sin movimiento |
| Captura pendiente de clasificación | Ninguno | Gasto sin vencimiento, fuera de la cartera hasta incorporarlo vía FIN06 |

No inferir vencimientos para gastos sin términos. Conciliar pendientes sin clasificar antes de usar el reporte de cartera. El supervisor conserva esta captura. Para compras liquidadas sin plazo explícito se usa la fecha de pago como vencimiento técnico.

POST /api/v1/expenses/{id}/mark-paid recibe paidOn, treasuryAccountId y clientRequestId. Liquida solo el saldo pendiente. Las anulaciones de abonos se hacen desde FIN06. Un gasto con pagos vigentes no se anula directamente. El frontend debe incorporar PARTIAL y los nuevos campos antes de activar el corte.

### Prueba de aceptación de negocio

Ejecutar qa/fin07.mjs en QA aislado tras FIN06. Con un gasto de 5 000 más 800 recuperables, comparar los siguientes importes con registros independientes.

| Paso | Banco | Caja | Pagado | Pendiente | Costo |
|---|---:|---:|---:|---:|---:|
| Abonar 2 000 desde banco | 18 000 | 20 000 | 2 000 | 3 800 | 5 000 |
| Liquidar desde caja | 18 000 | 16 200 | 5 800 | 0 | 5 000 |
| Revertir liquidación | 18 000 | 20 000 | 2 000 | 3 800 | 5 000 |

Antes de producción, repetir por interfaz con usuarios operativos. Contrastar una semana de operaciones con recibos, estados de cuenta y arqueo de caja. Resolver toda diferencia y probar restauración y migraciones completas en una copia aislada.


## FIN08 · Gastos generales

ADMIN y FINANCE usan POST /api/v1/general-expenses sin proyecto ni partida. Reutiliza categoría activa, proveedor opcional y los términos de FIN07. Exigir vencimiento si queda saldo. GET acepta from y to inclusivos sobre incurredOn y pagina gastos vigentes. GET /api/v1/general-expenses/{id} conserva el detalle de anulados. El costo operativo es neto más impuesto no recuperable. No sumarlo al costo directo de los proyectos.

Cada obligación tiene exactamente un origen. Los consumidores de payables deben admitir projectId y expenseId nulos cuando generalExpenseId tiene valor. Aplicar y revertir abonos desde FIN06. Para anular, revertir antes los abonos y enviar reason a POST /api/v1/general-expenses/{id}/void.

Adjuntar por POST /api/v1/general-expenses/{id}/receipts con file multipart. GET /api/v1/general-expenses/{id}/receipts/{receiptId}/download solo entrega comprobantes READY con integridad verificada. Conservarlos tras anulación. La conciliación de cargas interrumpidas se describe en FIN10.

### SIM-IOTER-01 · Primer corte

Ejecutar node qa/fin08.mjs tras el corte de FIN03 con las variables de QA, MinIO y bucket ioter-taller-qa. Para probar exclusivamente el rechazo por almacenamiento fuera de servicio, iniciar la API con MinIO inaccesible y usar QA_STORAGE_OFFLINE=1. Esta modalidad no acredita carga ni descarga.

En una fecha de operación, crear 8 clientes, 6 trabajadores y 10 proyectos de 80 000 sin IVA. Cobrar 15 veces 20 000 y comprar 30 veces 1 000. Diez compras van a tarjeta y veinte al banco. Disponer tres veces 1 000 de la línea al banco. Transferir 15 000 a caja. Pagar renta con 10 000 de banco y 15 000 de caja, revertir y repetir la liquidación ocho veces. Dejar pendiente la luz por 5 000 más 800 recuperables.

| Control | Esperado MXN |
|---|---:|
| Banco desde apertura cero | 258 000 |
| Caja | 0 |
| Posición de tarjeta | −10 000 |
| Posición de línea | −3 000 |
| Saldo comercial de luz | 5 800 |
| Por cobrar en los diez proyectos | 500 000 |
| Costo directo por proyecto | 3 000 |

El escenario no cubre devengo de nómina, recurrencia ni cierre mensual. Es una prueba de backend con datos sintéticos.

FIN08 pasó también con MinIO en línea en QA local. Se compiló MinIO con dirección local 127.0.0.1 cuando el entorno impide enumerar interfaces. Se verificaron descarga, contenido, tamaño, SHA-256, permisos, vínculo con el gasto y rechazo de lectura anónima del objeto. No acredita despliegue en producción.

## FIN09 · Gastos recurrentes

ADMIN y FINANCE usan GET y POST /api/v1/recurring-expenses. Es una plantilla de gasto general. No genera cargos bancarios ni modifica proyectos.

- clientRequestId UUID estable por intento, categoryId activo, supplierId opcional, description y startsOn desde hoy en Mérida. No generar deudas previas al alta. Registrar históricos por FIN08 si corresponde.
- intervalMonths admite 1, 2, 3 o 12. Si el día original no existe se usa el último día del mes y se recupera el día original en el periodo siguiente. dueDays indica días naturales entre la fecha programada y el vencimiento, de 0 a 365.
- Para renta fija enviar fixed con netAmount, taxAmount y opcionalmente nonRecoverableTax en cadenas decimales. Generar el gasto y su obligación pendiente en la misma transacción. La plantilla conserva el autor y el periodo documenta el origen automático.
- Para luz variable omitir fixed. El periodo queda WAITING sin gasto ni obligación. Confirmar importes reales en POST /api/v1/recurring-expenses/occurrences/{id}/confirm con netAmount, taxAmount y opcionalmente nonRecoverableTax. La fecha de referencia sigue siendo la programada.
- GET /api/v1/recurring-expenses/occurrences permite filtrar por recurringExpenseId y status (WAITING, GENERATED, VOID). Pagar desde FIN06. Anular el gasto conserva el periodo y evita regeneración automática.
- POST /api/v1/recurring-expenses/{id}/stop exige reason. Detener impide nuevos periodos y conserva los existentes, incluidos los que esperan confirmación. Para cambios futuros detener y crear otra plantilla sin solapar fechas.
- La API examina fechas al arrancar y cada minuto para recuperar periodos vencidos. Cada ejecución recupera hasta 24 periodos por plantilla y continúa en el siguiente ciclo. Cada periodo se serializa con bloqueo de fila y tiene clave única. Si falla, no avanza nextOn y se reintenta. Con la API apagada la recuperación espera al reinicio. Revisar registros de error y plantillas activas con nextOn atrasado, especialmente al archivar proveedores o categorías.

Ejecutar node qa/fin09.mjs en QA aislado con cuatro usuarios y API activa. La prueba compara movimientos de tesorería antes y después, por lo que requiere ausencia de otras capturas simultáneas en esa base.

## FIN10 · Documentación financiera

ADMIN y FINANCE pueden consultar GET /api/v1/financial-documents. Combina comprobantes de gastos generales y documentos financieros vigentes de proyectos. Excluye operativos y cargas incompletas. Solo muestra metadatos y referencias, sin claves internas de MinIO. Las rutas de descarga autorizadas de cada origen siguen vigentes.

- Filtros opcionales source (PROJECT o GENERAL), projectId, generalExpenseId, paymentApplicationId, q (texto literal en nombre de archivo, proyecto o concepto general), from y to (fecha de carga inclusiva en Mérida). Paginación con page y limit.
- Registrar un comprobante de abono vigente con POST /api/v1/general-expenses/{id}/payments/{applicationId}/receipts y campo multipart file. Usar el identificador de la aplicación de pago, no el de la operación de tesorería. El sistema comprueba la pertenencia al gasto. Para una factura general, conservar POST /api/v1/general-expenses/{id}/receipts.
- Conservar los comprobantes históricos. El índice indica voided cuando el gasto o cobro se anula y reversed cuando se revierte el abono general. Una reversión no permite adjuntar un comprobante nuevo a ese abono.

### Recuperación de cargas generales interrumpidas

Desde backend, verificar primero la base y el bucket de destino. Ejecutar `npm run cli:reconcile-receipts` para diagnosticar sin cambios. Se revisan registros PENDING y FAILED con más de 24 horas de antigüedad. Para limitar la operación a un comprobante usar `npm run cli:reconcile-receipts -- --id UUID`.

Añadir `--apply` tras revisar el diagnóstico. Un PENDING con objeto íntegro pasa a READY. Si el objeto falta, pasa a FAILED. Un tamaño o hash distinto mantiene el archivo pendiente y reporta el identificador para revisión. Un objeto residual FAILED se elimina de MinIO conservando el registro. Los archivos READY no se modifican. Revisar la salida y repetir el diagnóstico. Ante inconsistencias o errores la herramienta termina con código distinto de cero.

Para probar, compilar el backend y ejecutar `node qa/fin10.mjs` con PostgreSQL y MinIO locales exclusivos de QA, Swagger y las variables de usuarios de FIN08. La prueba crea sus propios datos y altera solo un comprobante de prueba para reproducir fallos de carga.

### Cierre de FIN10

El [PR #11](https://github.com/Interactedia/ioter_taller/pull/11) se integró en `main` con el commit `c471638d`. En QA aislada pasaron Prisma validate, typecheck, build, FIN02–FIN10, U09 y SIM-IOTER-01. También se verificaron los límites de fecha de Mérida y el rechazo de cargas con MinIO fuera de servicio. Queda pendiente ensayar la migración con una copia del histórico antes del despliegue.

## FIN11 · Financiamientos

El propietario aprobó los cinco escenarios con intereses manuales. La deuda vigente se calcula con los movimientos de FIN04. Los calendarios son informativos. No se suman entre sí ni al saldo, porque un corte puede incluir mensualidades de una compra ya registrada.

### Captura en /api/v1/financings

1. ADMIN registra por POST una cuenta activa con apertura (accountId) y su tipo (kind). CARD usa una tarjeta. CREDIT_LINE, BANK_LOAN y PERSONAL_LOAN usan cada uno su propia cuenta CREDIT_LINE. Para un préstamo usar el límite autorizado y registrar la disposición por transferencia o la deuda histórica por apertura, una sola vez. El disponible técnico de una cuenta de préstamo no implica autorización para volver a disponer.
2. ADMIN y FINANCE consultan GET /financings y GET /financings/{id}/entries con page y limit. El primero devuelve deuda y saldo a favor. El segundo pagina registros por primer vencimiento y muestra el calendario de cada plan. Los movimientos y comprobantes se consultan en sus rutas originales.
3. Los siguientes POST bajo /financings/{id} requieren clientRequestId UUID. Reutilizarlo al reintentar la misma captura.

| Ruta | Datos | Resultado |
|---|---|---|
| statements | cutoff, dueDate, minimum, noInterestPayment | Un corte por fecha y tarjeta. amount representa el pago para no generar intereses. |
| installments | applicationId, months, dueDate | Compra a MSI desde una aplicación vigente de esa tarjeta. Primera mensualidad en dueDate, de 2 a 120 meses. Los centavos sobrantes se distribuyen desde la primera cuota. Se ajusta el día en meses cortos. |
| principal | dueDate, amount | Un vencimiento de capital por registro para líneas y préstamos. |
| charges | kind INTEREST o FEE, payableId | Clasifica el total de un gasto exclusivo de intereses o comisión. Registrar antes el gasto manual en FIN07 o FIN08 según corresponda a un proyecto o a administración. |

Los abonos parciales y las liquidaciones anticipadas se registran en FIN04 mediante transferencia a la cuenta de deuda. El pago de capital no es gasto. El pago del interés sigue el flujo de la obligación original. Revertir la compra desactiva su calendario y anular el gasto desactiva su clasificación. Se conserva el historial.

Sin cálculo automático de intereses, aplicación automática de pagos a cuotas, edición de cortes ni recálculo de calendarios por prepago. Para QA aislada ejecutar node qa/fin11.mjs tras desplegar las migraciones en la base de pruebas y preparar los cuatro usuarios de FIN10.

### Cierre de FIN11

[PR #12](https://github.com/Interactedia/ioter_taller/pull/12) integrado en main con el commit b2cdab4. FIN02–11 y SIM-IOTER-01 pasaron en QA antes de la integración. Pendiente ensayo con histórico productivo.

## FIN12 · Movimientos de socios

Integrado en main (200648f), sin despliegue.

### Controles de aceptación según ADR-15

- Solo ADMIN puede registrar, consultar y revertir operaciones de socios. Verificar también las rutas generales de tesorería, los reintentos y las descargas.
- FINANCE conserva el saldo global. Excluir originales y reversiones privados de los registros y del conteo paginado. No devolver motivos, identificadores, comprobantes ni referencias al socio. Reconocer que los saldos permiten inferir diferencias.
- Probar una entrada y su reversión con los cuatro roles. Comprobar que la reversión genérica no permita eludir el permiso de origen y que el reintento no duplique el movimiento.
- Comprobar que una operación sin fondos se rechace completa y que los movimientos ordinarios de FIN04 sigan visibles para los roles autorizados.

### Operación para ADMIN

Bajo /api/v1/shareholders, GET lista socios con paginación y el porcentaje total asignado. POST registra name, percentage y reason. POST /{id}/participation cambia percentage con reason. La suma puede ser inferior al 100% durante la captura. Para reasignar participación, reducir primero el porcentaje del cedente. Se guarda el porcentaje anterior, el nuevo, la fecha y el actor. Los cambios no modifican operaciones anteriores.

GET /{id}/movements devuelve historial paginado y acumulados del socio para todas las páginas. POST en la misma ruta recibe clientRequestId UUID, accountId, occurredOn (AAAA-MM-DD en Mérida), reason, kind y amount positivo en MXN como cadena decimal. Usar una cuenta bancaria o caja activa con apertura. La dirección es relativa a la empresa.

| Entrada | Salida | Tratamiento |
|---|---|---|
| CONTRIBUTION | WITHDRAWAL | Acumulados independientes de aportaciones y retiros por socio |
| BORROW_FROM_PARTNER | REPAY_PARTNER | Capital que la empresa debe al socio |
| COLLECT_PRINCIPAL | LEND_TO_PARTNER | Capital que el socio debe a la empresa |
| INTEREST_RECEIVED | INTEREST_PAID | Interés efectivamente cobrado o pagado, capturado manualmente |

No compensar los préstamos de sentidos opuestos. Un abono no puede exceder el capital pendiente al cierre de ningún día afectado. Los intereses no modifican capital. Registrar cada flujo una sola vez. Los retiros no reparten utilidades ni dependen del porcentaje. No se calcula devengo ni se importan saldos previos. Para saldos históricos, conciliar antes del corte sin duplicar las aperturas de tesorería.

POST /{id}/movements/{op}/reverse requiere clientRequestId, occurredOn y reason. Genera una operación opuesta sin borrar el original. Para adjuntar un comprobante usar POST /movements/{op}/receipts con file multipart. Descargar con GET /movements/{op}/receipts/{receiptId}/download. Los comprobantes siguen disponibles tras la reversión y se excluyen del índice de documentos financieros.

### QA

Ejecutar node qa/fin12.mjs con la API compilada, Swagger, PostgreSQL 16 de QA sin socios previos, MinIO privado y los cuatro usuarios de FIN10. El escenario crea dos socios, comprueba el límite conjunto con escrituras simultáneas, mantiene ambos préstamos abiertos, verifica retiros y comprobantes y prueba las reversiones y los rechazos de acceso. No ejecutar sobre datos operativos.

## FIN13 · Nómina administrativa

Integrado en main (d28629a) después de FIN12. Solo ADMIN. La nómina se registra por trabajador, en MXN, con fechas inclusivas. Cada periodo representa el importe total a pagar al trabajador. No incluye timbrado, cálculo de impuestos, retenciones, anticipos ni programación automática.

### Registrar y consultar

- POST /api/v1/payroll recibe workerId, startsOn, endsOn, dueDate, amount, reason y clientRequestId. El periodo debe haber terminado en Mérida y el vencimiento debe ser igual o posterior a su fin. Un trabajador no puede tener dos periodos vigentes superpuestos. El registro genera la obligación de nómina sin afectar caja ni banco.
- GET /api/v1/payroll admite workerId, page y limit. Devuelve importe original, pagado, pendiente, estado y señal de vencimiento. VOID conserva el importe para auditoría y tiene saldo pendiente cero.
- GET /api/v1/payroll/{id} incluye el historial de pagos y la suma de laborCost de horas vigentes del trabajador en ese periodo. La diferencia es devengado menos asignado. Si es negativa, needsReview se activa. Las horas se recalculan en cada consulta. No sumar horas y nómina como dos costos. Una nómina anulada no participa en la conciliación.

### Pagos y correcciones

- POST /api/v1/payroll/{id}/payments recibe accountId, amount positivo, occurredOn, reason y clientRequestId. Permite pagos parciales desde banco o caja con apertura vigente, desde el fin del periodo hasta hoy. El pago reduce el pendiente y la liquidez. No registrar un segundo gasto general.
- POST /api/v1/payroll/{id}/payments/{op}/reverse recibe occurredOn, reason y clientRequestId. Genera el movimiento compensatorio. La ruta genérica de tesorería no revierte nómina. Reutilizar la misma clave UUID al reintentar una solicitud sin cambios.
- POST /api/v1/payroll/{id}/void requiere reason. Revertir previamente los pagos vigentes. Para corregir el importe, anular y registrar un nuevo devengo.
- FINANCE conserva los saldos globales de tesorería. Movimientos de nómina y reversiones quedan excluidos de sus listados y conteos. Las diferencias de saldo pueden permitir inferencias.

### Prueba

Ejecutar node qa/fin13.mjs en la base aislada ioter_taller_qa, con las cuatro sesiones de QA y Swagger. La prueba usa ocho horas a 100 MXN, compara con devengos de 1 000 y 700, verifica las dos diferencias con signo, prueba liquidaciones concurrentes y comprueba el saldo después de revertir.

## FIN14 · Nómina y trabajo registrado

Solo ADMIN. GET /api/v1/payroll/productivity?from=2026-12-01&to=2026-12-31 acepta fechas inclusivas y filtros opcionales workerId, page y limit. Incluye a quienes tengan horas vigentes o nómina vigente en el intervalo. Cada fila muestra los minutos y costos por proyecto, el total asignado y el importe devengado independientemente de cuándo se pagó.

El porcentaje de asignación divide el costo de las horas registradas entre la nómina devengada y lo multiplica por 100. La diferencia resta el costo asignado del devengo. Si las horas cuestan más que la nómina, revisar tarifas, fechas y capturas. Este indicador no mide por sí solo producción física, calidad, rentabilidad ni desempeño individual.

Si el rango corta un periodo de nómina, ampliar las fechas para incluirlo completo. Si existen horas sin nómina, revisar uncoveredMinutes. En ambos casos el porcentaje y la diferencia quedan en null. También se señalan los trabajadores con nómina sin horas. No se modifican costos de proyectos ni se crean movimientos de tesorería.

Pruebas de FIN14 en node qa/fin13.mjs junto con los escenarios de nómina. No requiere migración adicional.

## FIN15 · Cartera y cuentas por cobrar

ADMIN y FINANCE consultan GET /api/v1/receivables. Incluye proyectos ACTIVE, ON_HOLD y DELIVERED con saldo positivo. Se calcula venta más impuesto menos cobros vigentes. El saldo contractual no implica que todo el importe sea exigible hoy. Las anulaciones reponen saldo y las liquidaciones salen del reporte. Los movimientos se registran exclusivamente en FIN05.

Filtros customerId y bucket, con page y limit. outstanding, overdue y undated suman todo el conjunto filtrado. El día de vencimiento sigue vigente en Mérida. Los grupos son UNDATED, CURRENT, D1_30, D31_60, D61_90 y D91_PLUS. La fecha de entrega no determina vencimiento.

POST /api/v1/receivables/{projectId}/terms registra una fecha para el saldo completo del proyecto. Enviar dueDate en AAAA-MM-DD o null para retirarla, reason y la revision devuelta por el reporte (0 al inicio). Se conserva cada revisión con actor y fecha. Ante TERM_CHANGED volver a consultar. Sin calendario de parcialidades ni avisos automáticos. No crea cobros ni movimientos.

QA aislada con node qa/fin05.mjs después de FIN03. Incluye antigüedad, permisos, revisión obsoleta, abono, anulación y liquidación.


## FIN16 · Mantenimiento recurrente

ADMIN y FINANCE administran contratos bajo `/api/v1/maintenance-contracts`. Un contrato agrupa proyectos reales, no es un proyecto ni una obligación financiera. No sustituye FIN05 ni FIN15.

- POST recibe `clientRequestId` UUID, `customerId` activo, `name`, `description` opcional, `startsOn` (AAAA-MM-DD, hoy o posterior en Mérida), `intervalMonths` (1, 2, 3, 12), `saleAmount` y `saleTax` como cadenas decimales MXN. Repetir la clave con la misma captura es idempotente; contenido o actor distinto devuelve 409.
- GET lista contratos con `customerId`, `page` y `limit`. GET `/{id}/periods` lista los periodos reales con `scheduledOn`, `projectId`, folio y estado actual del proyecto. No expone la huella interna.
- Cada fecha programada genera un proyecto DRAFT con folio independiente, fecha de inicio programada, nombre con fecha y copia del precio e IVA acordados. No asigna plantilla, responsable, fecha de entrega ni vencimiento de cobro; el equipo completa el alcance y activa el proyecto por el flujo habitual. El proyecto se revisa y factura/cobra por separado. No genera pagos, obligaciones, movimientos de tesorería ni cartera en DRAFT.
- Si falta el día original en un mes, usar su último día, recuperando el día original en el siguiente mes aplicable. Inicio y cada minuto de API revisan periodos pendientes, hasta 24 por contrato por ciclo. El proyecto, evento DRAFT, vínculo y avance de calendario se confirman en una transacción bajo bloqueo de contrato, con unicidad por contrato y fecha. Si el cliente se archiva o falla la generación, no avanzar calendario; revisar y resolver el motivo.
- POST `/{id}/stop` exige `reason`. Detener conserva todo lo ya generado, no cancela proyectos y no recupera periodos pendientes después de la detención. Para reanudar o cambiar términos futuros, detener y crear otro contrato sin solapar. No hay edición retroactiva, reactivación automática ni calendario de cobranza independiente.
- Los permisos reutilizan `projects:create` y `projects:financial` de ADR-03. Los proyectos siguen siendo visibles por la proyección habitual de cada rol.

### QA local

`node qa/fin16.mjs` contra API compilada, Swagger, cuatro usuarios de QA y PostgreSQL 16 aislado (base `ioter_taller_qa`). Reservar también los dos puertos inmediatos superiores al puerto de la API. El escenario genera datos propios, prepara fechas de calendario atrasadas exclusivamente en sus contratos de QA y arranca dos instancias NestJS sobre la misma base. No ejecutar sobre datos operativos.

Observado: Prisma validate, generate, typecheck y build PASS; 20 migraciones aplicadas en PostgreSQL 16.13 limpio. FIN16 PASS: 23 periodos recuperados, ajuste de fin de mes, folios y proyectos distintos, concurrencia, permisos de cuatro roles y sin sesión, idempotencia, cliente archivado, detención, auditoría, borradores sin impacto en cartera ni tesorería, y activación/cancelación por rutas vigentes. FIN03, FIN05/FIN15 y FIN09 PASS. La prueba no requiere MinIO. No acredita el corte productivo, frontend ni el ensayo con histórico real.
