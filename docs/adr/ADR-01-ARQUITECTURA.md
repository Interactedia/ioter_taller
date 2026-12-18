# ADR-01 — Arquitectura

**Versión:** 1.1.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-15  
**Dependencias para cierre:** Ninguna.  
**Dependencias ratificadas:** Ninguna.  
**Aprobación:** propietario del producto, 2026-12-15, aprobación integral.
**Aprobación:** Propietario del producto, 2026-12-15; respuestas D01B, D02A, D03A, D04A, D05A, D06A de arquitectura.

## Decisiones y especificación

## 1. Contexto y decisión

Administrar pedidos de fabricación personalizada, avances, archivos, cobros, gastos y horas por trabajador. Obtener margen directo por proyecto sin implantar un ERP. Una instalación para IOTER, una moneda (MXN), sin multitenancy. El frontend será una segunda fase, fuera de este ADR.

Stack acordado: NestJS, TypeScript, PostgreSQL 16, Prisma, REST, Swagger/OpenAPI y MinIO. Monolito modular, una API y una base de datos. Versiones compatibles fijadas en lockfile; no incorporar servicios adicionales. Instalación nativa, sin Docker. Node.js, PostgreSQL 16 y MinIO se ejecutan como servicios nativos; gestión de procesos y configuración específica del servidor se definirán al desplegar.

Alternativas rechazadas: ERP generalista, microservicios, frontend simultáneo, inventario, contabilidad fiscal, nómina, CRM de prospectos, portal de clientes, cotizador, colas y cronómetros. No implementar extensiones anticipadas.

## 2. Decisiones aprobadas

| ID | Decisión |
|---|---|
| ARC-D01 | Instalación nativa, sin Docker |
| ARC-D02 | Identificadores UUID |
| ARC-D03 | Código, tablas y API en inglés |
| ARC-D04 | npm y package-lock.json |
| ARC-D05 | Un repositorio con backend/ y frontend/ (este último solo en fase 2), docs/ compartido |
| ARC-D06 | Totales y avances derivados de registros originales; no persistir saldos ni márgenes calculados |

Zona horaria operativa propuesta: America/Merida; confirmar junto a reglas de negocio. No imponer una tecnología de frontend ni gestor de procesos. Sin Redis, colas, caché externa, WebSockets inicialmente, microservicios ni event bus. Sin herramientas adicionales de monorepo. Las tarifas históricas y presupuestos son hechos de negocio, no totales derivados.

## 3. Estructura del código

Estructura interna de `backend/` (la documentación ADR vive en `docs/adr/` en la raíz):

```text
src/
  main.ts
  app.module.ts
  config/
  common/              # guard, errores, paginación, serialización
  prisma/              # cliente y ciclo de vida
  auth/
  users/
  customers/
  projects/            # partidas y resumen individual
  production/          # plantillas, etapas y tareas
  finance/             # cobros, gastos, resumen financiero
  workforce/           # trabajadores, tarifas, horas
  documents/           # MinIO y metadatos
  dashboard/           # consultas agregadas
prisma/
  schema.prisma
  migrations/
qa/                    # escenarios HTTP reproducibles, no unit tests
```

Cada módulo: controller, service y DTOs. Prisma directo en servicios; no repositorios genéricos, CQRS, event bus, clases base ni capas de dominio duplicadas. Extraer funciones compartidas solo cuando haya uso real. Las consultas y cálculos pertenecen al módulo dueño; dashboard reutiliza reglas financieras, no las redefine. Swagger se genera desde DTOs; no mantener otra especificación OpenAPI manual.

## 11. Dashboard y eficiencia

Operations: proyectos por estado, activos vencidos (due_date < fecha local y ACTIVE/ON_HOLD), próximas entregas 7 días, avance por proyecto. Finance: ventas, cobrado, saldo y costo directo para conjunto filtrado por estado/cliente; por defecto ACTIVE/ON_HOLD/DELIVERED, excluir DRAFT/CANCELLED/CLOSED. Proyecciones con estimación faltante reportan cantidad sin estimación; no sumar null como cero ni mostrar margen total engañoso. Workforce: minutos por trabajador/proyecto y rango, costo solo ADMIN/FINANZAS. Rango por fecha de movimiento cuando se consulta actividad, no confundir con filtro de cartera por proyecto; documentar semántica en Swagger.

Usar agregaciones SQL/Prisma por conjunto, evitar N+1. Agregar pagos, gastos y horas separadamente antes de combinar con proyectos para evitar multiplicación de filas. Resumen coherente mediante una consulta o snapshot transaccional. No cache, vistas materializadas ni tablas de saldos hasta que mediciones reales lo justifiquen. Paginación y select de columnas; índices indicados. No introducir objetivo de latencia inventado: registrar tiempos en QA y optimizar solo cuellos observados.

Los límites de producto se gobiernan en ADR-02; la autenticación en ADR-08.

## Cierre

Las seis decisiones de arquitectura están aprobadas. Los límites funcionales y la autenticación siguen sujetos a sus ADR propietarios. Los criterios del dashboard se ratifican y se concretan en ADR-06.

## Historial

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1.0 | 2026-12-15 | Separación del ADR original; propuesta sin aprobar |

| 1.0.0 | 2026-12-15 | Aprobación de ARC-D01 a ARC-D06 |

**Cierre documental:** 1.1.0 — ratificación integral y armonización del 2026-12-15. No acredita implementación ni ejecución de QA.
