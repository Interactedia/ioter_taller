# ADR-14 — Tesorería, obligaciones y corte

**Versión:** 1.0.0  
**Estado:** APROBADO  
**Dependencias para cierre:** 02, 04, 05, 06, 07.

**Dependencias ratificadas:** ADR-02@1.0.0, ADR-04@1.0.0, ADR-05@1.0.0, ADR-06@1.2.0, ADR-07@1.2.0.

## Decisión

Separar el hecho operativo del movimiento de dinero. Una captura origina ambos registros en la misma transacción cuando hay pago. Ampliar únicamente Payment y Expense dejaría sin origen las transferencias y el financiamiento. Un libro mayor fiscal excede el alcance. Se propone un registro de tesorería con operaciones vinculadas y balance obligatorio entre cuentas internas.

| Pregunta | Fuente exclusiva |
|---|---|
| ¿Cuánto debe el cliente? | Venta con impuestos menos Payment vigentes por proyecto elegible |
| ¿Cuánto costó el proyecto? | Expense neto más impuesto no recuperable y TimeEntry.laborCost vigentes |
| ¿Cuánto queda por pagar? | Obligación bruta menos aplicaciones vigentes |
| ¿Cuánto hay en una cuenta? | Suma firmada de sus movimientos, incluidas apertura y reversiones |
| ¿Cuánto costó el personal en el mes? | Nómina devengada conciliada contra la asignación por horas |

Nunca sumar Payment y su entrada de tesorería como dos cobros. Las horas asignan costos y no mueven efectivo. Devengar nómina genera una obligación. Pagarla reduce esa obligación y la liquidez. Ejemplo con nómina de 150 000 y asignación de 120 000 al mismo periodo y personal, el costo laboral total es 150 000 y la diferencia es 30 000. Si la asignación supera el devengo, conservar la diferencia con signo y señalarla para revisión.

Las operaciones que dejarían BANK o CASH en negativo se rechazan por completo, incluidas aperturas y reversiones. Comprobar el saldo bajo bloqueo, también en fechas intermedias ante movimientos retroactivos.

## Modelo

- TreasuryAccount identifica la cuenta, tipo, moneda, límite cuando corresponda y estado. BANK y CASH son activos. CARD y CREDIT_LINE representan deuda. El crédito disponible se muestra aparte de la liquidez.
- TreasuryOperation agrupa fecha operativa, tipo, motivo, actor, instante UTC, clientRequestId único y huella normalizada versionada. TreasuryMovement contiene operación, cuenta y variación firmada distinta de cero. FK restrictivas, sin borrado ni edición de movimientos confirmados. Importes Decimal(14,2), entrada y salida JSON como texto decimal. Agregaciones sin truncar a la precisión de una sola línea.
- Usar relaciones explícitas con FK y unicidad por cobro o desembolso. Evitar referencias libres de tipo e identificador. Una operación contabilizada debe tener el número de líneas y los signos propios de su tipo.
- Payable referencia exactamente un origen válido mediante FK, inicialmente Expense o GeneralExpense. Unicidad por origen. El importe procede del documento original. PaymentApplication vincula un desembolso con una obligación y un importe positivo. La suma aplicada coincide con el desembolso. Las parcialidades pueden salir de cuentas diferentes.
- GeneralExpense comparte proveedor y categorías compatibles. Mantener Expense.projectId obligatorio. Para comprobantes generales, añadir una relación financiera explícita con almacenamiento privado y autorización propia. No crear proyectos ficticios ni relajar Document.projectId globalmente.

## Convención de signos

Posición de activos positiva y deuda negativa. Deuda utilizada = max(0, −posición). Disponible de crédito = max(0, límite − deuda utilizada). Mostrar excesos por separado. Una compra a crédito con proveedor crea deuda comercial sin salida bancaria. Pagarla con tarjeta liquida al proveedor y aumenta la deuda de tarjeta.

| Operación de ejemplo | Banco | Caja | Tarjeta | Línea | Efecto |
|---|---:|---:|---:|---:|---|
| Transferir a caja | −10 000 | +10 000 | 0 | 0 | Liquidez total sin cambio |
| Disponer crédito | +20 000 | 0 | 0 | −20 000 | Aumentan efectivo y deuda |
| Liquidar proveedor con tarjeta | 0 | 0 | −5 800 | 0 | Se extinguen 5 800 por pagar al proveedor |
| Abonar a tarjeta | −2 000 | 0 | +2 000 | 0 | Disminuye deuda sin repetir el gasto |
| Pagar intereses | −300 | 0 | 0 | 0 | Gasto financiero separado del capital |

Una transferencia interna requiere dos cuentas distintas y activas, líneas opuestas de igual magnitud y suma cero. El cobro externo normal tiene una entrada. Payment.method describe el medio y no identifica la cuenta receptora. Una venta cobrada con tarjeta del cliente no aumenta la deuda de la tarjeta corporativa.

## Integridad y compatibilidad

1. Validar autorización, fecha, importe y referencias. En una transacción bloquear primero proyecto, después obligaciones y finalmente cuentas, ordenando los UUID dentro de cada grupo. Revalidar estado, límites y saldos bajo bloqueo. Ante fallo de cualquier línea revertir todo.
2. Usar el patrón de idempotencia existente. Mismo identificador y contenido devuelve la operación original. Contenido diferente devuelve 409. Proteger concurrencia con unicidad en BD. Preservar las huellas de solicitudes antiguas.
3. Registrar una reversión con referencia única al original, actor, fecha y motivo. Compensar todas las líneas exactamente una vez. La suma incluye original y reversión. Anular el origen y revertir sus efectos juntos cuando proceda. Distinguir corrección de captura de devolución real de fondos. Respetar bloqueos de proyectos cerrados.
4. Mantener PENDING, PARTIAL y PAID derivados. Vencimiento es una condición independiente cuando queda saldo y dueDate es anterior a hoy en Mérida. Rechazar exceso aplicado. El cierre exige saldo de cada gasto vigente igual a cero y conserva las demás reglas de ADR-07. El flujo mark-paid deberá aplicar el saldo restante con cuenta explícita. Derivar paidOn de la liquidación total para compatibilidad.
5. Una recurrencia genera una obligación por periodo con clave única, sin movimiento hasta el pago. El mantenimiento sigue siendo proyecto, agrupado por contrato con periodos identificables. Los cobros permanecen asociados al proyecto.

## Corte

Registrar una fecha única de inicio, responsable y evidencia de conciliación. Para cada cuenta capturar la posición real al cierre del día anterior. Una apertura por cuenta, sin efecto en ventas ni resultados. Si es cero, registrar confirmación sin movimiento de importe cero. Conservar históricos previos sin imputar cuentas por su medio de pago. Impedir altas retroactivas que alteren la apertura sin revisión.

Conciliar obligaciones pendientes y saldos de clientes sin volver a registrar ventas, gastos ni pagos previos. Las liquidaciones posteriores al corte sí generan movimientos. Verificar antes de activar que la suma de aperturas coincida con banco y caja, que los pasivos coincidan con estados de crédito y que se preserven los márgenes históricos. Ante diferencias detener la activación y conservar el informe.
