# FIN02 — Catálogo de cuentas de tesorería

**Propuesta para la siguiente unidad.** Backend NestJS, Prisma, PostgreSQL 16 y Swagger. Iniciar tras ratificar FIN01 y sus dependencias. Sin movimientos, saldos, carga de históricos, frontend ni acceso a producción.

## Modelo y API

TreasuryAccount en treasury_accounts con UUID, code único normalizado, name, type, currency fija MXN, creditLimit opcional Decimal(14,2), createdAt, updatedAt, archivedAt y auditoría de actor. Usar restricciones en BD y DTO. Límite positivo obligatorio para CARD y CREDIT_LINE, prohibido para BANK y CASH. Tipo, moneda y código inmutables. Permitir varias cuentas del mismo tipo. Archivar conserva referencias y código. Al incorporar movimientos impedir archivo con saldo o compromisos abiertos.

| Método | Ruta bajo /api/v1 | Permiso |
|---|---|---|
| GET | /treasury/accounts | treasury:accounts:read |
| GET | /treasury/accounts/:id | treasury:accounts:read |
| POST | /treasury/accounts | treasury:accounts:manage |
| PATCH | /treasury/accounts/:id | treasury:accounts:manage |
| POST | /treasury/accounts/:id/archive | treasury:accounts:manage |

Listar con la paginación existente, orden estable y filtro de archivo. Crear con code, name, type y creditLimit según tipo. Editar nombre o límite, auditar cambios y exigir motivo de archivo. Rechazar campos desconocidos. Devolver 409 por código duplicado incluso concurrente. No sembrar cuentas reales ni asumir montos de apertura. Exponer catálogo sin mostrar saldos ficticios.

## Aceptación de FIN02

1. En ioter_taller_qa aislada, aplicar migración aditiva y verificar que no cambien las tablas operativas existentes. Registrar banco, caja, tarjeta y línea con límites ficticios. Agregar un segundo banco.
2. Comprobar listado, detalle, filtros, archivo, unicidad normalizada y carreras de creación. Rechazar límite inválido, tipo desconocido, cambio de moneda e intentos de escribir un saldo.
3. Probar la matriz de ADR-15 por HTTP. Confirmar que ADMIN administra, FINANCE consulta y los demás roles carecen de acceso. Verificar auditoría y ausencia de efectos en solicitudes denegadas.
4. Validar Prisma, tipos, build y Swagger. Ejecutar regresión U09 incluyendo project-series. Informar evidencia y límites del entorno. Un commit de implementación y PR independiente sin fusión automática.

## Escenario de referencia para FIN03–08

En MXN, abrir banco con 100 000 y las demás cuentas en cero. Transferir 10 000 a caja. Registrar una obligación de proveedor de 5 800, formada por 5 000 netos y 800 recuperables en el escenario. Abonar 2 000 desde banco y 3 800 con tarjeta. Pagar 1 000 de tarjeta con banco.

| Indicador | Esperado |
|---|---:|
| Banco | 87 000 |
| Caja | 10 000 |
| Liquidez | 97 000 |
| Deuda de tarjeta | 2 800 |
| Deuda con proveedor | 0 |
| Costo directo si el gasto pertenece al proyecto | 5 000 |

Reintentar el pago con la misma clave mantiene los saldos. Revertir solo el último abono devuelve banco a 88 000 y tarjeta a 3 800 de deuda. Forzar fallo de la segunda línea de una transferencia en QA debe dejar ambas cuentas intactas.
