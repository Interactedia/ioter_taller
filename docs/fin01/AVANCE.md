# IOTER · Mapa de avance al presentar FIN05

La fase 1 de proyectos está cerrada. La fase 1.5 de autenticación sigue pospuesta. FIN corresponde al backend de administración financiera. Integrado significa incorporado a main, sin implicar despliegue.

| Unidad | Entregable | Estado |
|---|---|---|
| FIN00 y R01 | Diagnóstico y permisos de dashboard | Integrado · PR #1 |
| FIN01 | Arquitectura y permisos de tesorería | Integrado · PR #2 |
| FIN02 | Catálogo de cuentas y auditoría | Integrado · PR #3 |
| FIN03 | Apertura, historial, saldos y tarjetas con saldo a favor | Integrado · PR #4 |
| FIN04 | Transferencias, disposiciones, pagos y reversiones | Integrado · PR #5 |
| FIN05 | Cobros de proyectos vinculados a cuentas | En revisión |
| FIN06–09 | Obligaciones, parcialidades, gastos de proyecto, generales y recurrentes | Pendiente |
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
