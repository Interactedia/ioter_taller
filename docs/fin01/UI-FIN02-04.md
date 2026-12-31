# Operación financiera del taller

La ruta `/finance/operations` usa el mismo inicio de sesión de Fase 1. Se abre desde **Movimientos**. Los importes provienen del backend. Los datos se introducen una sola vez en su módulo de origen.

| Bloque | Acceso |
|---|---|
| UI-FIN02 | ADMIN y FINANCE consultan saldos, historial, cartera y obligaciones. Pueden transferir, abonar y registrar cobros en el proyecto. ADMIN da de alta y abre cuentas. |
| UI-FIN03 | Ambos gestionan gastos generales, recurrencias, calendario y cargos financieros. ADMIN vincula financiamientos y administra nómina, costo laboral y socios. |
| UI-FIN04 | Ambos consultan IVA, clasifican compras y registran pagos al SAT. ADMIN gestiona ajustes, flujo de caja, resultados, equilibrio y clasificaciones de costos. |
| Fase 1 | SUPERVISOR y VIEWER conservan su acceso operativo. No se exponen las vistas financieras nuevas. |

## Prueba de aceptación con datos ficticios

Usar una instalación de QA vacía. No introducir estas transacciones en el sistema operativo. Elegir la misma fecha local de Mérida dentro del mes en todos los pasos. La primera apertura fija el corte para todas las cuentas.

1. En **Movimientos → Tesorería** crear BANCO como cuenta bancaria. En **Saldo e historial** abrir con 100,000. Crear un cliente, una plantilla de una etapa, una categoría de materiales y un trabajador con tarifa de 100 por hora.
2. Crear un proyecto por 100,000 más IVA de 16,000 con presupuesto de 30,000. Agregar la partida de fabricación con la plantilla y activar. Registrar un anticipo de 58,000 en **Cobros**, por transferencia a BANCO. Verificar 158,000 en el banco y 58,000 por cobrar.
3. Registrar en **Gastos** materiales por 20,000 más 3,200 de IVA, pagados desde BANCO. Capturar 480 minutos del trabajador en ese proyecto. Completar la etapa al 100 % y fijar el costo restante en cero.
4. En **Gastos generales** registrar 6,000 sin IVA, con vencimiento hoy. En **Cuentas por pagar** liquidar esos 6,000. En **Nómina** devengar 1,000 por el día y abonarlos desde BANCO.
5. Entregar, verificar el saldo por cobrar de 58,000, registrar la segunda transferencia del cliente y cerrar el proyecto. Revisar cobros de 116,000 y saldo cero.
6. En **Equilibrio** clasificar materiales como variables, el trabajador y el gasto general como fijos. En **IVA** validar 3,200 acreditables del proyecto y cero del gasto general. Revisar la reserva antes de pagar 12,800 al SAT. Comprobar el resultado en **Finanzas** y **Movimientos → Resultados**.

| Control | Esperado en MXN |
|---|---:|
| Costo directo de materiales y horas | 20,800 |
| Margen final del proyecto | 79,200 |
| Gasto general y variación laboral | 6,000 y 200 |
| Resultado operativo del taller | 73,000 |
| Equilibrio provisional del mes abierto | 8,750 |
| Saldo bancario antes de liquidar IVA | 185,800 |
| Banco y disponible después de liquidar IVA | 173,000 |
| Cartera, proveedores, nómina pendiente, reserva y diferencia de conciliación | 0 |

La nómina reconoce 800 ya asignados a producción. Únicamente la variación de 200 reduce el margen adicionalmente. El pago del impuesto reduce banco y reserva por igual.

## Repetición técnica

Usar PostgreSQL 16 local con las 23 migraciones, API NestJS y frontend Next.js en orígenes de QA autorizados. Configurar las cuatro contraseñas QA_*_PASSWORD en el entorno del proceso de Playwright. En frontend usar un solo proyecto Chromium y un trabajador. El ciclo y la prueba de crédito exigen QA_FINANCIAL_CYCLE=isolated y escriben datos de prueba.

- Ejecutar primero `npx playwright test cycle.spec.ts --project=desktop`. El recorrido usa la interfaz para crear el proyecto, registrar movimientos, entregar y cerrar. Prepara catálogos, partida, horas, avance y estimación mediante las rutas autenticadas de Fase 1. Comprueba importes mediante la API y la interfaz.
- Ejecutar después `npx playwright test finance.spec.ts financial-access.spec.ts --project=desktop`. Verifica sesiones, roles, CSRF, lectura privada, cambio de mes y anchos de pantalla.
- Al final ejecutar `npx playwright test financing.spec.ts --project=desktop`. Comprueba una disposición de 2,000, reintento, programación de capital en la interfaz y reversión. La programación es informativa y la base debe descartarse después del ensayo.

No usar el ciclo sobre una base con historial previo. Los ensayos no certifican la migración del histórico operativo, almacenamiento real, obligaciones fiscales ni todas las combinaciones de reversión, MSI y movimientos de socios.
