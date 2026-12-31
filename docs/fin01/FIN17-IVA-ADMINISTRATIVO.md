# FIN17 — IVA administrativo · propuesta de reglas

Estado: APROBADO por el propietario para implementación.
Base: main 9969e004 (FIN16 integrado). MXN; fechas operativas America/Merida.
Extensión administrativa de ADR-05/06/07, 14 y 15. No representa determinación, declaración o asesoría fiscal.

## Objetivo

Control mensual de IVA contratado, cobrado, pagado, potencialmente recuperable, validado para reserva administrativa y pago real al SAT. Separar flujo, utilidad y obligaciones fiscales. El contador valida CFDI, complementos, deducibilidad, tasas, retenciones y declaración; este sistema no los sustituye. Referencias de orientación: LIVA arts. 1-B y 5, https://wwwmatnp.sat.gob.mx/articulo/09020/articulo-1-b y https://wwwmat.sat.gob.mx/articulo/46936/articulo-5.

## Reglas propuestas

1. Reporte por mes natural con fecha operativa de cobro o desembolso. El IVA pactado de proyectos activos no es IVA cobrado. Borradores, contratos de mantenimiento, obligaciones impagadas, nómina, capital de créditos, transferencias internas, aperturas, aportaciones y retiros no generan IVA por sí mismos. Intereses y comisiones solo si existe gasto con IVA expresamente clasificado. Sin sumar Payment y su TreasuryOperation como ingresos distintos.
2. Venta: saleTax es el IVA pactado, separado de saleAmount (no inferir 16% por defecto). Cada Payment nuevo asigna de manera inmutable base e IVA dentro de la transacción existente. Para un anticipo o parcialidad, IVA = redondear(importe * IVA pendiente / saldo bruto pendiente, 2), con límites en los saldos de ambos componentes; la liquidación asigna exactamente el IVA restante. Montos y redondeo Decimal en centavos, sin float. El snapshot es un hecho de asignación, no un saldo acumulado. Si el precio cambia, no redistribuir cobros anteriores: calcular los siguientes sobre los componentes pendientes; rechazar importes de venta/IVA que queden por debajo de sus componentes ya asignados. Escalar casos que exijan reclasificación o notas de crédito. Conservar auditoría del precio.
3. Compra: usar Expense/GeneralExpense y los PaymentApplication asociados. El gross de cada origen es netAmount + taxAmount. No añadir el IVA a la rentabilidad salvo impuesto no recuperable ya previsto en ADR-07. El actual taxAmount es genérico; no asumir que todo es IVA. ADMIN/FINANCE clasifican explícitamente IVA contenido e IVA no recuperable, incluyendo cero cuando corresponda; restricciones de coherencia con taxAmount y nonRecoverableTax. IVA recuperable potencial = IVA contenido − IVA no recuperable. Los casos sin clasificación muestran impuesto pagado no clasificado y no reducen reserva. La validación administrativa del comprobante es explícita, con actor, fecha y referencia; no implica acreditamiento fiscal automático.
4. Compras parciales: prorratear IVA y partes recuperable/no recuperable sobre el bruto de la compra usando Decimal. Asignaciones por abono trazables, residual del último abono absorbe centavos, reversión devuelve exactamente la asignación original. Si una compra se paga con tarjeta corporativa, se reconoce la aplicación al proveedor una sola vez; el posterior abono de tarjeta no genera IVA. Gastos con payable: usar aplicaciones y fechas de TreasuryOperation, nunca también Expense.paidOn. Gasto legado sin payable y paidOn válido: contar solo tras clasificación/revisión histórica, en ese día, señalado como histórico sin movimiento vinculado. Sin fecha de pago, no estimar IVA pagado.
5. Anulación/reversión: conservar registro original y compensación exactamente una vez, por fecha operativa de reversión; para legados sin reversión de tesorería usar fecha operativa de anulación, marcada como histórica. No confundir correcciones con devoluciones reales de fondos; estas últimas y notas de crédito siguen fuera de alcance. No alterar o eliminar meses anteriores silenciosamente. El reporte es dinámico y muestra fecha de consulta y partidas que requieren revisión por capturas tardías; no es cierre fiscal inmutable. Una corrección de clasificación requiere motivo e historial, no editar una asignación histórica sin traza.
6. Históricos: no reconstruir IVA de cobros anteriores usando los precios actuales sin revisión. Mostrar importe sin asignación por separado y señal de revisión; permitir conciliación histórica explícita de base/IVA por cobro sin crear movimientos de efectivo. Si existen cambios de precio, usar evidencia de esa captura. No contar dos veces importes asociados al corte de tesorería. El propietario define corte y saldos conciliados antes de operación real.
7. Retenciones y saldos anteriores: no deducir ni calcular automáticamente retenciones, compensaciones, devoluciones o saldos fiscales a favor. Registrar solo ajustes administrativos manuales confirmados por ADMIN con periodo, tipo, importe firmado, motivo y referencia/evidencia del contador; distinguir las retenciones de IVA del ISR. Un ajuste afecta la estimación, no genera efectivo ni modifica la venta o gasto. No registrar automáticamente un saldo a favor como activo, crédito disponible o reducción del siguiente mes.
8. Tesorería: el pago efectivo al SAT, cuando se registre, será una operación explícita con periodo de IVA al que corresponde y cuenta bancaria/caja, fecha, importe positivo, referencia, actor y clave idempotente; verificar saldo y usar reversión trazable. No genera gasto operativo adicional ni reduce el IVA cobrado del periodo. Un mismo pago no se registra también como gasto o movimiento manual; si existe previo, conciliar sin duplicar. No iniciar pago bancario ni calcular recargos o multas.
9. Permisos: ADMIN/FINANCE consultan detalle y registran clasificaciones/pagos; solo ADMIN confirma ajustes manuales y revisiones de histórico. SUPERVISOR/VIEWER y sin sesión no reciben detalle ni agregados; control en backend. Idempotencia, transacciones, FKs, auditoría, protección de datos y concurrencia conforme ADR-14/15.
10. Ninguna nueva tasa, regla fiscal automática, timbrado, CFDI, declaración SAT, contabilidad formal ni determinación de ISR. FIN18 consumirá la reserva administrativa sin contar el IVA dos veces; FIN19 decidirá reconocimiento de ventas/costos por periodo independientemente de cobros.

## Resumen mensual propuesto

- IVA contratado y pendiente de cobrar como información de cartera, claramente separado del IVA cobrado del mes.
- IVA cobrado neto de reversiones del periodo; base cobrada.
- IVA total pagado, parte no recuperable, parte potencialmente recuperable y parte validada para reserva; mostrar pendientes de clasificación/comprobante.
- Ajustes manuales confirmados, desglosados; estimación firmada = IVA cobrado neto − IVA recuperable validado neto + ajustes confirmados.
- Reserva administrativa = max(0, estimación firmada). Exceso estimado = max(0, −estimación firmada), no saldo fiscal a favor.
- IVA efectivamente pagado al SAT para ese periodo, neto de reversiones, separado de la reserva. Pendiente administrativo = max(0, reserva − pago confirmado). No descontar pagos de otros periodos.
- Reporte resumido y detalle paginado conciliable por origen, proyecto/proveedor y fecha, sin datos privados de nómina/socios. Mostrar indicadores de datos incompletos: si hay IVA histórico sin clasificar, el resumen no es definitivo ni debe usarse como declaración.

## Escenarios de aceptación

| Escenario | Resultado esperado |
|---|---|
| Proyecto 100000 + 16000, anticipo 58000 en enero y liquidación 58000 en febrero | IVA 8000 por cada mes; cartera y tesorería sin duplicar |
| Gasto 20000 + 3200 recuperables, primero 11600 y luego 11600 | IVA potencial 1600 por abono, reserva solo disminuye tras validación |
| Gasto general 5000 + 800, con 200 no recuperables, pago completo | IVA recuperable potencial 600; costo 5200 conforme ADR-07, no 5800 |
| Cobro 58000; precio cambia después del anticipo | La asignación de 8000 queda intacta; recalcular solo remanente; rechazar reducción que invalide componentes asignados |
| Compra con tarjeta y liquidación de tarjeta | IVA al pagar proveedor una vez, cero al transferir a tarjeta |
| Reversión de enero en febrero | Compensar en febrero exactamente el IVA de origen, sin otra reversión |
| Datos históricos sin asignación o impuesto sin clasificar | Advertencia y subtotal no conciliado; no inventar IVA recuperable |
| Retención/ajuste autorizado y pago al SAT | Ajuste sin movimiento; pago real único, afecta tesorería sin gasto duplicado |
| Dos parciales/reintentos concurrentes, redondeo y cuatro roles | No duplicar ni superar IVA/bruto; centavos exactos; rechazos 401/403 |

Ejemplo mensual sin históricos ni ajustes: venta 100000 + 16000 con cobro 58000; material 20000 + 3200 con pago completo, gasto general 5000 + 800 con pago completo e IVA validado. IVA cobrado 8000, IVA recuperable validado 4000, reserva estimada 4000. Si solo se paga un abono de 11600 al material, IVA validado 1600 + 800 = 2400, reserva 5600. No constituye cálculo fiscal.

## Plan de ejecución una vez ratificado

A. Contratos de dato y migración no destructiva de snapshots/registro de clasificación y conciliación; mantener APIs anteriores compatibles, sin backfill inventado. B. Lecturas mensuales, detalle y ajustes/pago manual. C. QA real PostgreSQL 16 con escenarios anteriores, pruebas de regresión FIN03–09, FIN15 y FIN16 afectadas; no declarar VERIFIED sin ejecutar. Actualizar ADR-05/06/07 y extensión financiera solo tras aprobación del propietario.


## Contratos implementados

Todas las rutas bajo `/api/v1/administrative-vat`. Campo period AAAA-MM, moneda MXN, fechas operativas de Mérida.

| Método/ruta | Permisos | Datos/efecto |
|---|---|---|
| GET / | ADMIN/FINANCE | period, projectId?, supplierId?, page?, limit?. Resumen, detalle paginado de movimientos, ajustes y liquidaciones del periodo. Los filtros excluyen ajustes/pagos globales; no usar el subconjunto como reserva global. |
| POST /sales/{paymentId}/reconcile | ADMIN | vatAmount, reason, reference. Vincula la asignación explícita de un cobro histórico; no mueve tesorería. |
| GET /purchases/{PROJECT o GENERAL}/{id}/classifications | ADMIN/FINANCE | Historial de revisiones; el informe usa la última revisión, con actor y fecha. |
| POST /purchases/{PROJECT o GENERAL}/{id}/classifications | ADMIN/FINANCE | revision (0 inicial), vatAmount, nonRecoverableVat, validated, reason, reference. La revisión siguiente conserva asignaciones de la anterior. |
| POST /adjustments | ADMIN | clientRequestId, period, kind (IVA_WITHHELD, PRIOR_BALANCE, OTHER), amount con signo, reason, reference. Corrección por otro ajuste firmado. |
| POST /settlements | ADMIN/FINANCE | clientRequestId, accountId, period, amount positivo, occurredOn, reason, reference. Registra solamente hechos reales, una salida de banco/caja por pago. |
| POST /settlements/{operationId}/reverse | ADMIN/FINANCE | clientRequestId, occurredOn, reason. Compensa el original, no se revierte vía ruta genérica. |
| POST /settlements/{operationId}/link | ADMIN | period, reason, reference. Vincula una salida manual elegible sin duplicar efectivo. |

Las asignaciones de venta nuevas son atómicas con Payment. Se rechazan pagos nuevos y cambios de precio/IVA de proyectos con cobros vigentes sin asignación hasta conciliar dichos cobros; no se deduce retrospectivamente la tasa. El cálculo proporcional usa el remanente y asigna el último centavo al liquidar. Las asignaciones de compras clasificadas son atómicas con PaymentApplication; un gasto aún no clasificado sigue el flujo existente y presenta importe/impuesto estimado sin validar, sin reducir reserva. Para gastos ya clasificados se usa el último historial, pero una revisión conserva los valores anteriores, recalcula con evidencia y puede actualizar el reporte de un mes previo (aviso lateCount); no hay cierre fiscal endurecido. Referencias de pago al SAT únicas dentro de cada periodo. `vatCollected`, `validatedRecoverable`, `reserve`, `satPaid` y `administrativePending` son cadenas decimales derivadas. `needsReview` debe verse en la futura interfaz. No se presenta un histórico sin asignación como reserva definitiva. El resumen de cartera de IVA es la foto actual, no la cartera al cierre del periodo histórico.

QA: `node qa/fin17.mjs` con NestJS compilado, Swagger, PostgreSQL 16 y cuatro sesiones en ioter_taller_qa. Usa solo datos propios; simula un cobro legado quitando la asignación de esa fixture. No utiliza MinIO, porque no prueba descarga/validación fiscal de CFDI. Los comprobantes se revisan administrativamente mediante la referencia capturada.

## Resultado QA — 2026-12-30

Estado: VERIFIED en entorno QA aislado; pendiente aprobación y merge, no OPERATIVE.
- PostgreSQL 16.13, instalación limpia: 21/21 migraciones aplicadas, health ready.
- Prisma validate/generate, TypeScript typecheck y Nest build: PASS.
- FIN17 HTTP real: PASS en dos ejecuciones sobre bases limpias, incluyendo snapshots, cambios de precio, conciliación histórica, clasificación/revisión, parcialidades, tarjeta, reversiones, centavos, cuatro roles, ajustes, pago SAT y vinculación concurrente idempotente.
- Regresiones HTTP FIN03, FIN04, FIN05/FIN15, FIN06, FIN07, FIN09 y FIN16: PASS. El caso negativo de cliente archivado FIN16 generó el error esperado y completó PASS.
- No ejecutado: QA integral U10, MinIO/CFDI, frontend, despliegue ni datos reales de producción. Antes de operar, definir corte y conciliar históricos con administración y contador.
