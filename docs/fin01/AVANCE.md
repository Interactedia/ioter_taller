# IOTER · Mapa de avance al presentar FIN08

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
| FIN08 | Gastos generales y comprobantes | En revisión · falta validar MinIO en línea |
| FIN09 | Gastos recurrentes | Pendiente |
| FIN10–12 | Documentos, financiamientos y socios | Pendiente |
| FIN13–17 | Nómina, productividad, cartera, mantenimiento recurrente e IVA | Pendiente |
| FIN18–22 | Proyecciones, resultados, equilibrio, dashboard y QA integral | Pendiente |
| Después | Frontend financiero y posteriormente fase 3 CRM y cotizador | Pendiente |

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

Adjuntar por POST /api/v1/general-expenses/{id}/receipts con file multipart. GET /api/v1/general-expenses/{id}/receipts/{receiptId}/download solo entrega comprobantes READY con integridad verificada. Conservarlos tras anulación. La limpieza de archivos pendientes tras interrupción y la gestión documental ampliada quedan pendientes.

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
