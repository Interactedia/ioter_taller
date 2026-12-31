# FIN22 — QA integral

Base main e32ab07a. Backend NestJS y PostgreSQL 16 local con datos sintéticos. Sin cambios productivos.

## Primer ensayo

Sobre una base ioter_taller_qa limpia con 23 migraciones y cuatro roles, ejecutar desde backend los scripts de qa con Node en orden FIN18, FIN19 y FIN20 sin borrar datos entre ellos. FIN18 y FIN19 pasaron. FIN20 se detuvo en la primera comparación de enero de 2024 (fin20.mjs, línea 166). El umbral definitivo fue null frente a 750000.00 esperados y el resultado ordinario fue 100700.00 frente a 100000.00. FIN20 pasó los diez casos en base independiente.

FIN19 y FIN20 generan datos en el mismo mes y FIN20 compara totales globales contra su propio escenario. Esa comparación no sirve como criterio de aceptación conjunto. Falta conciliar las partidas adicionales y comprobar la causa del bloqueo antes de atribuirlo al producto.

## Plan y criterios de cierre

1. Ejecutar cada script FIN02–21 disponible en una base nueva. Registrar también cobertura indirecta de FIN14 y FIN15. Conservar las expectativas originales.
2. Crear un escenario compartido con saldos iniciales conocidos, anticipo, entrega, gastos, nómina y liquidación. Calcular importes esperados independientes por periodo. Contrastar cartera, tesorería, IVA, flujo, resultados, equilibrio y dashboard. Verificar el motivo de cualquier umbral nulo.
3. Probar anulaciones, reintentos, concurrencia y permisos de cuatro roles y sin sesión. Verificar que consultas repetidas no generen movimientos.
4. Repetir desde instalación limpia y documentar diferencias, incidencias y evidencia por caso. Mantener FIN22 abierto hasta conciliar los importes y resolver los defectos bloqueantes. El ensayo de corte con datos reales requiere un entorno separado.
