# IOTER · Mapa de avance al presentar FIN04

La fase 1 de proyectos está cerrada. La fase 1.5 de autenticación sigue pospuesta. FIN corresponde al backend de administración financiera. Integrado significa incorporado a main, sin implicar despliegue.

| Unidad | Entregable | Estado |
|---|---|---|
| FIN00 y R01 | Diagnóstico y permisos de dashboard | Integrado · PR #1 |
| FIN01 | Arquitectura y permisos de tesorería | Integrado · PR #2 |
| FIN02 | Catálogo de cuentas y auditoría | Integrado · PR #3 |
| FIN03 | Apertura, historial, saldos y tarjetas con saldo a favor | Integrado · PR #4 |
| FIN04 | Transferencias, disposiciones, pagos y reversiones | En revisión |
| FIN05 | Cobros de proyectos vinculados a cuentas | Siguiente |
| FIN06–09 | Obligaciones, parcialidades, gastos de proyecto, generales y recurrentes | Pendiente |
| FIN10–12 | Documentos, financiamientos y socios | Pendiente |
| FIN13–17 | Nómina, productividad, cartera, mantenimiento recurrente e IVA | Pendiente |
| FIN18–22 | Proyecciones, resultados, equilibrio, dashboard y QA integral | Pendiente |
| Después | Frontend financiero y posteriormente fase 3 CRM y cotizador | Pendiente |

## Alcance de FIN04

POST /api/v1/treasury/transfers registra una salida y una entrada iguales en MXN. Usa sourceId, destinationId, amount positivo como texto, occurredOn, reason y clientRequestId. POST /api/v1/treasury/operations/{id}/reverse recibe fecha, motivo y clave de solicitud, y calcula las líneas opuestas desde el original. No envía instrucciones al banco.

Se permite una reversión por operación manual o transferencia. No admite aperturas ni cadenas de reversiones. En FIN05 ligar la reversión al origen del cobro y validar permisos en la misma transacción. Antes del corte, probar las migraciones históricas y conciliar saldos. No duplicar en tesorería manual los cobros o pagos que se integren posteriormente.
