# FIN21 — Dashboard ejecutivo de IOTER

Backend aprobado e implementado. Base main f52038e0. Una empresa, MXN y America/Merida. La interfaz financiera y FIN22 quedan fuera de esta unidad.

## Preguntas de dirección en orden de prioridad

1. ¿Cuánto efectivo puedo utilizar hoy? Mostrar banco y caja de cuentas con apertura, reserva de IVA pendiente desde el mes del corte y disponible tras reserva. Mostrar deuda y crédito disponible por separado. Sin corte o sin apertura de efectivo, liquidez desconocida y aviso de configuración.
2. ¿Cuándo y cuánto puede faltar? Mostrar fecha del primer déficit, mínimo, fecha del mínimo y faltante máximo en 13 semanas, tanto en caja como después de reserva. Usar FIN18 base sin simulaciones. Separar ingresos y salidas de los próximos 7 y 30 días incluyendo hoy. Saldo real actual y saldo proyectado al final de hoy son importes distintos.
3. ¿Qué requiere acción hoy? Cartera FIN15 vigente, vencida y sin fecha. Proveedores FIN06–08 y nómina FIN13 pendientes, vencidos y próximos a vencer. Los vencidos no se suman otra vez al total. Mostrar gastos sin calendarizar, recurrencias sin importe y deuda que requiere confirmar pagos. No sumar cortes y MSI ni tratar cobros vencidos como entradas seguras.
4. ¿Qué resultado generaron las entregas? Para el mes elegido mostrar ventas netas, costo directo reconocido, utilidad y margen brutos, gastos generales, variación laboral, pérdidas por cancelación, operativo, margen operativo, resultado antes de ISR y trabajo en proceso final de FIN19. Comparar con el mes anterior y señalar si el periodo es parcial. No calcular crecimiento porcentual frente a bases cero o negativas. No equiparar venta contratada con ingreso reconocido.
5. ¿Se alcanzó el equilibrio? Mostrar contribución, tasa, costos fijos y variables, umbral, faltante o excedente y margen de seguridad de FIN20. Si hay bloqueos mostrar únicamente estimación identificada y motivos. Para el mes en curso informar avance provisional sin declarar una pérdida definitiva ni extrapolar ventas. Contribución no positiva y ventas cero conservan sus causas distintas.
6. ¿Qué cifras faltan por conciliar? Resumir pendientes de IVA FIN17, aperturas, nómina sin cobertura, historial de entrega, clasificaciones y diferencia de conciliación FIN20. Conservar estado de cada bloque, conteos y destino de revisión. Una cifra desconocida nunca se sustituye por cero.

## Contrato

GET /api/v1/dashboard/executive?period=AAAA-MM. Mes opcional, por defecto el local actual. Rechazar periodos futuros. El parámetro solo afecta resultados, equilibrio y desglose mensual de IVA. Tesorería, cartera, compromisos, reserva acumulada y proyección siempre reflejan la consulta actual. Incluir asOf, today, period, projectionEnd y estado por sección. No reconstruir saldos históricos con datos de hoy.

Solo ADMIN mediante permiso explícito de lectura. Mantener intactas las rutas existentes de dashboard para los demás roles. Sin datos individuales de trabajadores, socios o comprobantes. Cache-Control privado y sin almacenamiento. Sin escrituras, sincronizaciones ni generación automática de movimientos. Leer en una transacción consistente y de solo lectura. Extraer cálculos reutilizables de FIN17–20 que acepten la misma transacción y fecha. Calcular el historial de FIN19 una sola vez para resultados y equilibrio. No invocar endpoints internos en cascada ni sumar páginas parciales. Si falla una dependencia técnica, devolver error identificable en vez de cifras vacías.

## Alertas accionables

- Prioridad inmediata si el disponible actual tras reserva es negativo, hay faltante proyectado en los próximos siete días, nómina vencida u obligaciones comerciales vencidas. Indicar importe, fecha, origen y reporte al que acudir.
- Atención por faltante posterior dentro del horizonte, cobranza vencida, pérdidas de un mes completo o ventas por debajo del equilibrio definitivo. No fijar porcentajes arbitrarios de desempeño.
- Revisión por datos faltantes o contradictorios. Si una estimación presenta déficit y además está incompleta, mostrar ambas señales. No declarar situación favorable por ausencia de datos.
- Un aviso por causa y horizonte, sin duplicar el primer déficit en las ventanas anidadas. Orden estable por prioridad, fecha y código. Los avisos son informativos, sin correos ni pagos automáticos.

## Diez escenarios validados

| Caso | Comprobación |
|---|---|
| 1. Sin apertura | Liquidez nula, aviso y demás secciones independientes disponibles |
| 2. Banco 100000, caja 20000, crédito disponible 50000, reserva 16000 | Efectivo 120000 y disponible 104000 |
| 3. Pago SAT de 4000 contra esa reserva | Efectivo 116000, reserva 12000 y disponible 104000 |
| 4. Cobros vencidos, sin fecha y abonos a proveedor | Saldos de cartera y obligaciones iguales a sus fuentes, sin duplicar abonos |
| 5. Déficit en día 7, día 8 o al final del horizonte | Prioridad y fecha correctas, sin sumar ventanas solapadas |
| 6. Anticipo, entrega y cobro posterior | Meses de FIN19 coincidentes y tesorería actual independiente del selector |
| 7. Venta 1000000, variable 600000 y fijo 300000 | Umbral 750000, excedente 250000 y margen de seguridad 25% |
| 8. Cero ventas, contribución negativa o clasificación pendiente | Motivos diferenciados, sin umbral definitivo engañoso |
| 9. Horas sin cobertura, IVA en revisión y posible déficit | Advertencias simultáneas y trazables, sin datos personales |
| 10. Sin sesión, cuatro roles y consultas repetidas | 401, tres rechazos 403, ADMIN 200, permisos anteriores intactos y sin movimientos nuevos |

Los diez escenarios pasaron mediante HTTP en NestJS y PostgreSQL 16. Ejecutar `node qa/fin21.mjs` desde backend con la API local, una base ioter_taller_qa recién migrada y los cuatro roles de QA. El script genera datos sintéticos que permanecen en la base de pruebas.

La respuesta agrupa cartera y compromisos en dos campos, `receivables` y `obligations`. Los demás indicadores se consultan en `liquidity`, `projection`, `results`, `equilibrium` y `vat`. Las alertas se ordenan por prioridad (IMMEDIATE, ATTENTION, REVIEW), fecha y código. El día de consulta cuenta como día 1. La revisión del IVA de un mes histórico se informa sin modificar la disponibilidad actual.
