# FIN20 — Punto de equilibrio operativo mensual

Reglas aprobadas por el propietario sobre main adcd8b11. Unidad de gestión interna, MXN, mes natural de Mérida.

## Decisión de negocio

Estimar las ventas netas entregadas necesarias para cubrir la estructura operativa del taller. Separar el diagnóstico histórico del mes y la referencia para planear el siguiente. Consultar FIN18 para vencimientos y liquidez. El indicador no garantiza que se puedan pagar las obligaciones del día.

## Clasificación aprobada

Clasificar por comportamiento ante el volumen de trabajo dentro de la capacidad actual. La frecuencia o el importe de una recurrencia FIN09 no determinan este comportamiento. Un costo directo puede ser fijo y uno general puede ser variable.

| Origen | Tratamiento sugerido | Verificación |
|---|---|---|
| Renta, licencias y sueldo base garantizado | Fijo | Compromiso mensual incluso sin entregas |
| Tableros, herrajes, flete por pedido y maquila por pieza | Variable | Vinculación real con la producción entregada |
| Electricidad, sueldos con incentivos y transporte con cuota base | Mixto | Separar cuota fija documentada y residual variable |
| Pérdidas por cancelación y eventos excepcionales identificados | Separados | Conciliar contra FIN19 y mostrar impacto fuera del umbral ordinario |
| IVA recuperable, anticipos, capital, retiros, intereses y comisiones financieras | Excluidos del equilibrio operativo | El impuesto no recuperable sigue el costo de origen |

Son sugerencias. ADMIN confirma por categoría o concepto de nómina, con vigencia mensual, evidencia, actor y motivo. Permitir excepción por documento con prioridad sobre la regla vigente al incurrir. No modificar el histórico silenciosamente. Sin regla o sin desglose de un mixto, mostrar importe pendiente y bloquear la cifra definitiva. Monto fijo entre cero y costo admisible, variable por diferencia exacta. No aplicar dos veces una cuota mensual a varios documentos. No deducir consumo variable solo porque cambió el importe del recibo.

## Conciliación obligatoria

1. Ventas S según FIN19 sin IVA, por entrega efectiva y compensaciones documentadas. Mantener pendientes las reaperturas ambiguas. Excluir borradores, ventas previstas y cobros como fuente de ventas.
2. Costos variables V de fabricación cuando se liberan a resultados. Vincular los importes liberados, restituidos y posteriores a la entrega con sus gastos y horas de origen. Los totales RELEASED y RESTORED actuales no contienen el desglose suficiente. Reutilizar el cálculo de FIN19 con trazabilidad por origen. No clasificar el total liberado a ciegas. Variables generales según incidencia.
3. Costos fijos F por mes de devengo. Incluir el sueldo base completo una sola vez. Las horas asignadas distribuyen costos. No sumar nómina, horas y variación laboral como tres gastos. Para remuneración variable ligada a proyectos, requerir asignación verificable por trabajador y periodo. La porción sin asignación queda pendiente. No repartirla arbitrariamente.
4. Presentar puente por componentes hasta FIN19. Resultado ordinario = S − V − F. Para llegar al operativo FIN19 sumar el aumento del componente fijo en proceso o restar su disminución, restar las pérdidas excluidas y mostrar otras diferencias de asignación laboral identificadas con su signo. En cancelaciones excluir del puente fijo cualquier importe que ya se haya descontado por otra vía. Conciliar la nómina devengada contra las horas reconocidas y la variación de FIN19. Mostrar cada diferencia por origen. Un residuo inexplicado distinto de cero bloquea la publicación definitiva.
5. Ejemplo de sueldo fijo íntegro de 5000 con 4000 asignados a un proyecto abierto. FIN20 carga 5000 ese mes. FIN19 registra 1000 y mantiene 4000 en proceso. La diferencia es +4000 al conciliar hacia FIN19 y se revierte al liberar ese costo en la entrega posterior. No volver a cargar los 4000 como variable.

## Cálculos

- Contribución C = S − V. Tasa r = C / S si S es positiva.
- Equilibrio operativo = F / r. Ventas para una meta de utilidad operativa U = (F + U) / r, con U mayor o igual a cero. Margen de seguridad en pesos = S − equilibrio y porcentual = margen en pesos / S. Mostrar faltante y excedente por separado.
- Calcular con Decimal y razón completa. Redondear ventas requeridas hacia arriba a centavos. Si S es cero o negativa no calcular tasa histórica ni umbral histórico. Si C es cero o negativa no existe un umbral finito con esa mezcla y costos fijos positivos. Mostrar causa y valores nulos. Si F es cero y r positiva, equilibrio cero.
- Referencia de planificación sugerida para el siguiente mes: suma de contribuciones de los tres meses naturales anteriores completos dividida por sus ventas netas acumuladas. Incluir meses sin entregas. No promediar porcentajes. Usar estructura fija prevista confirmada por ADMIN, con comparación contra el promedio fijo histórico. Sin tres meses conciliados o sin estructura confirmada, permitir solo simulación manual identificada. Mostrar meses, supuestos y alertas al cambiar mezcla, precios o capacidad. Mes en curso siempre parcial.
- Solo ADMIN por la nómina. Consulta y simulación sin generar pagos ni alterar FIN19. Reglas de clasificación versionadas por separado. Fechas civiles, cifras con dos decimales y detalle paginado. No emitir resultado definitivo con datos incompletos, historial bloqueado o diferencias sin explicar.

## Casos de aceptación

| Caso | Esperado |
|---|---|
| S 1000000, V 600000, F 300000 | C 400000, r 40%, equilibrio 750000, seguridad 250000 (25%), operativo ordinario 100000 |
| Meta operativa de 150000 con la misma estructura | Ventas requeridas 1125000 |
| Luz 10000 con base 3000 | F 3000 y V 7000. Rechazar base superior al total |
| Sueldo fijo de 5000 con 4000 en proceso | Puente +4000 y posterior −4000 sin duplicar |
| Anticipo sin entrega y venta cero | Sin tasa del mes, conservar compromisos fijos |
| V igual o superior a S con F positivo | Umbral nulo, advertencia de contribución insuficiente |
| Ventas 100000, 300000 y 0 con contribuciones 50000, 90000 y 0 | Referencia ponderada 35% |
| Proyecto cancelado, reentrega o corrección | Conciliar contra FIN19 por origen sin duplicar |
| Gasto sin clasificar, regla modificada o nómina incompleta | Aviso, historial auditable y cifra definitiva nula mientras exista un bloqueo |
| Cuatro roles y sin sesión | ADMIN autorizado, 403 para los demás y 401 sin sesión |

Referencia de método: ACCA, Cost-volume-profit analysis, https://www.accaglobal.com/gb/en/student/exam-support-resources/fundamentals-exams-study-resources/f5/technical-articles/CVP-analysis.html. La ventana de tres meses y el tratamiento de la estructura fija son decisiones de diseño propuestas para IOTER.

## Contrato de implementación

Solo ADMIN, bajo /api/v1. Las consultas y simulaciones financieras usan REPEATABLE READ y READ ONLY. Importes MXN como texto decimal, meses AAAA-MM. Las simulaciones no guardan planes.

- GET /break-even?period=2024-01&target=150000 admite page y limit para trazabilidad. Usar finalBreakEven para una cifra definitiva. breakEven y targetSales son cálculos sobre los importes conocidos, provisionales cuando complete es falso. Los detalles muestran orígenes y etapas de reconocimiento, no se deben sumar todas las líneas. fixedTiming representa la diferencia temporal del costo fijo, excluded las pérdidas y excepciones. ordinary + fixedTiming − excluded debe coincidir con operatingFIN19. Un residual no nulo bloquea la publicación.
- POST /break-even/simulate recibe period, fixed confirmado para el siguiente mes y opcionalmente target y manualPercent (porcentaje positivo hasta 100, máximo cuatro decimales). planning usa los tres meses completos más recientes hasta el periodo consultado, omitiendo el mes en curso si aún está abierto. Con historia incompleta solo se ofrece un cálculo manual identificado. Se conserva la alerta sobre mezcla, precios y capacidad.
- GET /break-even/rules pagina revisiones. POST /break-even/rules recibe scope, id UUID, period, revision (0 inicial, después la vigente para ese origen y mes), kind, reason y evidence. FIXED o VARIABLE pueden fijarse desde un mes por categoryId o workerId. El modelo de nómina actual no separa conceptos de pago. Se usa el trabajador como valor inicial y la nómina mensual como excepción. expenseId, generalId y payrollId prevalecen para ese documento y mes. MIXED requiere fixed explícito a nivel de documento, en nómina sobre la porción del mes. EXCEPTIONAL se admite únicamente en gastos generales. No cargar una cuota fija repetida a varios comprobantes. Un cambio retroactivo recalcula la historia y conserva versiones. Conflicto de revisión devuelve 409.
- El componente variable de nómina solo se considera conciliado si coincide exactamente con el costo de horas cubiertas del trabajador en esa nómina y mes. Si no coincide se marca pendiente sin inventar un reparto. Los cargos financieros identificados por FIN11 quedan fuera. Revisar manualmente cargos no identificados y documentos de una misma cuota. La consulta reutiliza el historial de FIN19 y pagina después del cálculo. Medir con volumen representativo antes del despliegue.

## Reproducción de QA

Usar PostgreSQL 16 local, base nueva ioter_taller_qa, migraciones, Swagger y los cuatro usuarios QA. Ejecutar node dist/main.js y node qa/fin20.mjs desde backend. La prueba carga históricos sintéticos de 2024 mediante Prisma y usa HTTP para las reglas, consultas, simulaciones y decisiones de reapertura. Ejecutar FIN18 y FIN19 en una segunda base limpia, en ese orden.

Estado VERIFIED en QA aislado. PostgreSQL 16.13, 23 migraciones aplicadas, validación y generación de Prisma, typecheck y build correctos. Pasaron los diez casos y la repetición ampliada con retrabajo e invalidación. Se verificaron el equilibrio de 750000, la meta de ventas de 1125000, el puente laboral de +4000 y −4000 con residual cero, la tasa ponderada de 35% y el redondeo hacia arriba. FIN18 y los nueve escenarios de FIN19 pasaron en otra base limpia. Sin despliegue, interfaz ni ensayo con datos productivos.
