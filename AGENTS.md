# AGENTS.md — IOTER Taller

Version: 1.0.0 | Baseline documental: IOTER-TALLER-ADR-v1.0.0

## 1. Misión y autoridad
Construir un sistema interno de fabricación por proyecto, sencillo, confiable y rápido de mantener. Entregar funcionalidades reales antes que infraestructura, pruebas o documentación especulativas.

- El propietario aprueba decisiones de producto y arquitectura; ChatGPT dirige las unidades y evalúa evidencia; OpenCode inspecciona, implementa, ejecuta y reporta.
- Fuente normativa: `docs/adr/00-INDICE-MAESTRO.md`, los ADR aprobados y `docs/adr/DECISIONES-CIERRE.md`. `ESPECIFICACION-APROBADA.md` es su consolidación, no una fuente independiente.
- Este archivo regula la ejecución, no reemplaza los ADR. Leer el índice y los ADR afectados antes de modificar código. Si faltan, discrepan o una decisión material no está definida, reportar el bloqueo; no improvisar ni modificar los ADR sin autorización.
- Ejecutar únicamente la unidad o porción autorizada. No avanzar automáticamente a otra unidad por haber terminado la actual.

## 2. Arquitectura obligatoria
- NestJS + TypeScript, PostgreSQL 16, Prisma, REST `/api/v1`, Swagger/OpenAPI, MinIO privado, npm con lockfile.
- Instalación nativa, sin Docker. Una empresa, una API, una base de datos, monolito modular, MXN. Sin multitenancy.
- Repositorio único: `backend/`, `docs/adr/`; `frontend/` únicamente en fase 2 tras aceptación del backend.
- Código, tablas y API en inglés. UUID para identificadores, folio comercial independiente; PostgreSQL snake_case y JSON camelCase.
- Módulos NestJS con controllers, services y DTOs explícitos. Prisma directamente desde servicios; reglas de negocio en servicios, no en controllers ni futuro frontend.
- No agregar Redis, microservicios, CQRS, event bus, colas, repositorios genéricos, CRUD genérico, capas de dominio duplicadas ni herramientas de monorepo. No agregar dependencias sin necesidad concreta.
- Crear módulos, tablas, migraciones y funciones cuando el caso de uso autorizado los requiera; no generar scaffolding vacío.
- Fuera de fase 1: frontend, inventarios, almacenes, compras, nómina, CFDI, contabilidad, CRM de prospectos, cotizador, portal de cliente, cronómetros y automatizaciones no aprobadas.

## 3. Método de ejecución
1. Inspeccionar el repositorio, instrucciones locales, estado Git, migraciones, configuración y ruta activa. Para un defecto, reproducirlo antes de corregirlo. Distinguir código activo de legado o rutas de prueba.
2. Identificar el escenario de negocio observable, las reglas aplicables y las regresiones afectadas. Si el cambio solicitado excede el alcance, detener esa parte y escalar.
3. Hacer el cambio mínimo completo: persistencia, servicio, permisos, DTO y endpoint cuando correspondan. Reutilizar código existente; evitar refactorizaciones ajenas.
4. Levantar la aplicación real y ejecutar el escenario cuanto antes. Corregir errores concretos y volver a ejecutar el recorrido afectado.
5. Ejecutar typecheck, build y regresiones relevantes; actualizar Swagger desde los contratos implementados. Entregar RUN_REPORT breve con resultados reales.

No modificar cambios ajenos del worktree, borrar datos, resetear Git, publicar, desplegar ni ejecutar migraciones destructivas en entornos compartidos sin autorización expresa. No registrar secretos ni incluirlos en commits o reportes.

## 4. Invariantes de negocio y datos
Consultar ADR-04, ADR-05, ADR-06 y ADR-07 para contratos completos; estas reglas son recordatorios, no un esquema alternativo.

- PostgreSQL es fuente de verdad. Usar FK, restricciones, índices y transacciones. No persistir totales, saldos, márgenes o avances derivados. Conservar tarifas históricas y costo laboral individual conforme al ADR.
- Dinero con Decimal/NUMERIC, nunca float para cálculos financieros; serializar importes como strings decimales. Duración en minutos enteros. Eventos UTC y fechas operativas según ADR.
- Separar estado operativo de cobranza. Estados de proyecto: DRAFT, ACTIVE, ON_HOLD, DELIVERED, CLOSED, CANCELLED. No inventar estados alternativos.
- Copiar plantillas a partidas; cambios de plantilla no alteran proyectos existentes. Avance ponderado por pesos positivos de etapas y partidas; excluir etapas SKIPPED y partidas canceladas del avance, no sus costos históricos.
- Saldo = venta neta + IVA de venta − cobros vigentes. Rechazar sobrepagos incluso bajo concurrencia. Margen sobre venta neta; costo directo incluye gastos netos, IVA no recuperable y costo laboral. Estimación ausente no equivale a cero.
- Registrar costos incurridos aunque estén impagados. Mano de obra interna solo mediante horas, no duplicarla como gasto. Tarifa vigente en fecha trabajada, snapshot histórico, máximo 1440 minutos diarios por trabajador, también bajo concurrencia.
- Cobros, gastos y horas: idempotencia conforme al ADR (misma clave y payload devuelve el registro existente; payload diferente genera conflicto). Validar pertenencia de partida/etapa al proyecto. Correcciones por anulación y reemplazo, con actor y motivo; no eliminación física de movimientos.
- Cancelación con cobros vigentes prohibida; no simular reembolsos anulando pagos válidos. Cierre ADMIN exige entrega, saldo cero, estimación restante cero y gastos pagados. Bloquear mutaciones de negocio en cerrados; reapertura ADMIN con motivo e historial.
- Agregar pagos, gastos y horas por separado antes de combinar resultados; evitar multiplicación por joins y N+1. Paginar, seleccionar campos necesarios, reutilizar fórmulas del dominio y obtener resúmenes consistentes. Optimizar únicamente problemas medidos.

## 5. Seguridad no negociable
- Autenticación local por correo y contraseña Argon2id; sesiones opacas de 12 horas con hash en PostgreSQL. Nunca almacenar token original. Primer ADMIN por CLI segura; sin registro público ni refresh tokens.
- Roles únicos ADMIN, SUPERVISOR, FINANCE, VIEWER; permisos definidos en código, denegación por defecto. Consultar matriz ADR-03 para cada operación y campo. No confiar en el frontend.
- Validar sesión y usuario activo en cada solicitud; revocar según ADR-08. Proteger último administrador activo, también ante concurrencia. Limitar intentos de login, validar DTOs y rechazar propiedades desconocidas.
- SUPERVISOR no recibe precios, tarifas, cobros ni costos consolidados; solo puede acceder a su propio registro de gasto conforme a la matriz. Proteger respuestas anidadas, listados, reportes, documentos y campos de entrada, no únicamente rutas.
- MinIO privado, acceso mediante backend autorizado, límite 25 MiB y tipos reales admitidos por ADR-08. Validar metadatos y consistencia entre objeto y registro; gestionar fallos sin afirmar que existe un archivo inexistente.
- HTTPS en producción; PostgreSQL y MinIO no públicos; Swagger protegido en producción. Configuración por entorno, `.env.example` sin secretos. No usar credenciales por defecto ni fallbacks inseguros.

## 6. QA funcional: probar el sistema, no funciones aisladas
- No crear pruebas unitarias, Jest, Vitest, mocks, stubs, DB en memoria ni métricas de cobertura. No borrar pruebas preexistentes sin autorización.
- Usar HTTP real contra NestJS levantado, PostgreSQL 16 real y MinIO real cuando el escenario lo requiera. Usar Swagger/curl o scripts Node fetch + `node:assert/strict`. Sin framework propio de QA.
- Base y bucket exclusivos de QA (`ioter_taller_qa`, `ioter-taller-qa`), credenciales sin acceso a producción. Antes de mutaciones o limpieza, verificar destino efectivo; si no es inequívocamente QA, detenerse. Datos propios y repetibles.
- Cada unidad: ejecutar recorrido principal, comprobar resultados esperados y observados, persistencia, caso negativo material y regresiones afectadas. Priorizar permisos, integridad, concurrencia e idempotencia donde corresponda.
- Mantener una línea base pequeña de recorridos reales reutilizables. Ejecutar QA integral en U10; no ejecutar toda la suite por rutina si el impacto no lo exige.
- Build/typecheck son guardrails, no evidencia funcional. No declarar VERIFIED si faltan servicios reales, se usaron simulaciones o no se ejercitó la ruta activa. No inventar resultados ni ocultar fallos.
- Política de Playwright aprobada por el propietario: Playwright solo puede utilizarse para reproducir, diagnosticar o verificar la corrección de un bug concreto. No ejecutar Playwright rutinariamente. No crear nuevas pruebas E2E. No repetir suites anteriores. No sustituirlas por automatización extensa mediante Chrome DevTools. FE10 será aceptación funcional manual. Preservar las pruebas existentes.

## 7. Roadmap y aceptación
| Unidad | Entrega observable |
|---|---|
| U01 | API, PostgreSQL, migraciones, CLI admin, login, roles, health y Swagger |
| U02 | Cliente y proyecto con folio |
| U03 | Partidas, plantillas, etapas, tareas y avance |
| U04 | Cobros, saldo, idempotencia y anulación |
| U05 | Proveedores, categorías, gastos, IVA y estado de pago |
| U06 | Trabajadores, tarifas históricas y horas |
| U07 | Rentabilidad, entrega, cierre y reapertura |
| U08 | Documentos reales en MinIO |
| U09 | Dashboard y consultas consolidadas |
| U10 | QA integral, instalación nativa y respaldo/restauración |

Seguir dependencias de ADR-10. Una unidad puede dividirse en entregas pequeñas sin cambiar el alcance autorizado. Estados: PENDING, IMPLEMENTED (código existe), VERIFIED (recorrido real comprobado), OPERATIVE (entorno previsto comprobado), BLOCKED. La autoridad de desarrollo decide PASS, REWORK, ESCALATE o BLOCKED; el ejecutor aporta evidencia. No declarar OPERATIVE por pruebas locales. No iniciar frontend antes de aceptación funcional de fase 1. No exigir cuotas de tests, archivos, líneas, capturas o reportes.

## 8. Formato de entrega
Reportar al terminar la tarea, sin duplicar documentación ni pegar logs extensos. Indicar explícitamente lo no ejecutado y por qué. Nunca presentar resultados esperados como observados.

```text
RUN_REPORT
Unidad / alcance:
Cambios: archivos y migraciones relevantes
Ruta activa / comando de arranque:
QA: endpoint, entrada, esperado, observado, PASS/FAIL
Persistencia / integraciones reales:
Caso negativo y regresiones afectadas:
Typecheck / build: comando y resultado
Pendientes / limitaciones:
STATUS: IMPLEMENTED | VERIFIED | OPERATIVE | BLOCKED
```

Si aparece una decisión material, un conflicto documental, un riesgo de seguridad/datos o un impedimento que no puede resolverse dentro del alcance:

```text
ESCALATION_REPORT
Unidad:
Bloqueo o decisión:
Evidencia observada:
Opciones y recomendación:
Impacto / trabajo que sí quedó verificado:
```

No solicitar permiso por detalles de implementación ordinarios compatibles con los ADR. Sí escalar cambios de alcance, contratos, arquitectura, seguridad y reglas financieras. Resolver errores acotados antes de reportar cierre. Prioridad permanente: funcionalidad real, integridad de datos y simplicidad.
