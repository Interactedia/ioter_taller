# FIN22 — QA integral

Base e32ab07a. Backend NestJS vía HTTP, PostgreSQL 16 local, 23 migraciones y datos sintéticos. Sin cambios en cálculos productivos.

## Conciliación de enero de 2024

Al compartir la base entre FIN18, FIN19 y FIN20, el caso de frontera horaria de FIN19 reconoce 700 en enero. Con ventas de 1000700 y variables clasificadas de 600000, la contribución es 400700. Restar 300000 fijos da 100700 ordinarios. El puente por horas capitalizadas agrega 4000. Restar las nóminas pendientes de clasificar de 5000 y 1000 y el gasto general de 6000 da 92700 operativos, exactamente FIN19. Los materiales de 26000 y las horas de 4000 siguen en proceso. Hay cinco partidas sin clasificar y una entrega histórica sin fecha (MISSING_DELIVERY). El residual de -12000 y el umbral definitivo nulo eran correctos.

FIN20 ahora detecta proyectos previos antes de crear sus datos. Se verificó el rechazo explícito en la base compartida y el umbral de 750000 en la base independiente. Se conservaron las expectativas financieras originales.

## Reproducción

Desde backend con API compilada, Swagger, cuatro usuarios QA y sus variables QA_*_PASSWORD, ejecutar node qa/finNN.mjs por cada número de la tabla. Usar una base local ioter_taller_qa recién migrada por script. Los scripts dejan datos. Para FIN05–08 ejecutar primero FIN03 en la misma base para establecer el corte. FIN16 requiere dos puertos adicionales. No ejecutar en producción.

| Scripts | Resultado |
|---|---|
| FIN02–07, FIN09, FIN11, FIN13, FIN16–21 | PASS. FIN05 cubre FIN15 y FIN13 cubre FIN14 |
| FIN08, FIN10, FIN12 | PASS con S3rver local, bucket ioter-taller-qa. Incluye carga y descarga. No certifica MinIO real |
| FIN19, FIN20, FIN21 | 9/9, 10/10 y 10/10 respectivamente |
| FIN22 | PASS en dos instalaciones independientes |

## Ciclo compartido de FIN22

Ejecutar node qa/fin22.mjs sobre otra base limpia. El script genera las operaciones por API. Verifica que el reintento del anticipo no duplique ingresos y que el saldo pendiente bloquee el cierre.

- Banco inicial 100000. Dos cobros de 58000 por venta de 100000 más IVA. Materiales pagados 23200 con IVA acreditable de 3200. Gasto general 6000 y nómina 1000.
- Ocho horas a 100 generan 800 de costo y 200 de variación laboral. En proceso 20800 antes de entregar y cero tras la entrega. Margen bruto 79200. Cartera, proveedores y nómina pendientes en cero al cierre.
- Operativo 73000. Contribución 80000 y fijos 7000. Equilibrio provisional 8750 con residual cero. El mes abierto no admite umbral definitivo.
- Banco 185800 menos reserva 12800 da 173000 disponibles. Tras liquidar IVA, banco y proyección de 91 días de 173000 sin otros flujos. El pago no cambia el resultado operativo.

Pendientes externos al ensayo local: almacenamiento MinIO real, corte con histórico operativo y frontend.
