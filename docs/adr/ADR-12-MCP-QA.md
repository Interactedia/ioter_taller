# ADR-12 — Arquitectura MCP y QA mediante Inteligencia Artificial

**Versión:** 1.0.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-21  
**Dependencias para cierre:** 01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 11.  

## 1. Identificación

| Campo | Valor |
|---|---|
| Proyecto | IOTER Taller |
| Documento | ADR-12 |
| Versión | 1.0.0 |
| Estado | APROBADO |
| Fase | Integración MCP y QA inteligente |
| Dependencias | ADR-01 a ADR-11 |
| Backend base | U01-U10 VERIFIED |
| Responsable de implementación | OpenCode |
| Autoridad de desarrollo | ChatGPT |
| Autoridad de producto | Propietario de IOTER |

## 2. Contexto

Dependencias ratificadas: ADR-01@1.1.0, ADR-02@1.0.0, ADR-03@1.1.0, ADR-04@1.0.0, ADR-05@1.0.0, ADR-06@1.2.0, ADR-07@1.2.0, ADR-08@1.1.0, ADR-09@1.1.0, ADR-10@1.0.0, ADR-11@1.0.0. IOTER Taller dispone de un backend funcional verificado mediante pruebas reales sobre NestJS, PostgreSQL 16 y MinIO.

El sistema cuenta con:

- 19 tablas de aplicaciones.
- Cuatro roles de usuario.
- API REST documentada mediante OpenAPI.
- Autenticación mediante sesiones.
- Gestión operativa y financiera.
- Gestión documental.
- Indicadores globales.
- Pruebas funcionales reproducibles.
- Procedimientos de respaldo y restauración verificados.

Se requiere incorporar una capa de integración mediante Model Context Protocol (MCP) que permita a clientes de inteligencia artificial interactuar con el backend, ejecutar escenarios funcionales, identificar defectos y producir evidencia reproducible.

El MCP no sustituirá al backend ni al sistema de QA existente.

## 3. Objetivos

1. Permitir que clientes MCP interactúen con IOTER Taller.
2. Exponer operaciones de negocio controladas.
3. Automatizar pruebas funcionales.
4. Ejecutar pruebas exploratorias mediante inteligencia artificial.
5. Detectar inconsistencias financieras, operativas y de autorización.
6. Ejecutar pruebas adversariales sobre reglas de negocio.
7. Generar evidencia reproducible.
8. Convertir defectos descubiertos en regresiones permanentes.
9. Mantener independencia respecto del proveedor de inteligencia artificial.
10. Proteger completamente el entorno productivo.

## 4. Arquitectura aprobada

```text
AI CLIENT
    |
    v
IOTER QA MCP SERVER
    |
    +-- MCP Transport
    +-- Tool Registry
    +-- Environment Guard
    +-- REST API Client
    +-- Role Session Manager
    +-- QA Scenario Runner
    +-- Assertion Engine
    +-- Evidence Collector
    |
    v
IOTER BACKEND REST API
    |
    +-- PostgreSQL QA
    +-- MinIO QA
```

El MCP constituye una capa independiente de integración y ejecución.

El backend conserva la responsabilidad exclusiva sobre las reglas de negocio, autorización, persistencia y cálculos financieros.

## 5. Decisiones arquitectónicas aprobadas

### MCP-01 — Independencia del servidor

El servidor MCP será un componente independiente del backend NestJS.

No se implementará dentro de los módulos funcionales existentes.

### MCP-02 — Tecnología

El servidor MCP utilizará:

- TypeScript.
- Node.js.
- npm.
- Dependencias reproducibles mediante lockfile.

### MCP-03 — SDK oficial

Se utilizará el SDK oficial de Model Context Protocol.

No se desarrollará una implementación propia del protocolo ni de JSON-RPC.

### MCP-04 — Organización del repositorio

El MCP residirá en el directorio `/mcp` del mismo repositorio de IOTER Taller.

Contará con configuración, dependencias, compilación y documentación independientes.

### MCP-05 — Transporte

El transporte inicial será stdio.

El transporte remoto Streamable HTTP se implementará posteriormente, una vez verificada la seguridad del servidor local.

### MCP-06 — Integración REST

Todas las operaciones de negocio se ejecutarán mediante la API REST existente.

Queda prohibido modificar datos directamente en PostgreSQL o MinIO desde herramientas MCP.

### MCP-07 — Contratos de herramientas

Las herramientas podrán derivarse del contrato OpenAPI existente.

Cada herramienta deberá revisarse explícitamente antes de exponerse.

No se expondrán automáticamente todos los endpoints.

### MCP-08 — Sesiones independientes

El MCP utilizará sesiones independientes para los roles:

- ADMIN.
- FINANCE.
- SUPERVISOR.
- VIEWER.

No se simularán permisos ni se sustituirá la autorización del backend.

### MCP-09 — Entorno exclusivo QA

IOTER QA MCP utilizará exclusivamente infraestructura de pruebas.

La infraestructura incluirá:

- Backend QA.
- PostgreSQL QA.
- MinIO QA.
- Usuarios QA.
- Credenciales QA.
- Datos ficticios.

### MCP-10 — Prohibición de producción

IOTER QA MCP no podrá conectarse a producción.

No existirá una herramienta que permita cambiar arbitrariamente el destino de las solicitudes REST.

El aislamiento deberá comprobarse antes de habilitar operaciones.

### MCP-11 — Modalidades de QA

Existirán dos modalidades:

**QA determinista:** escenarios conocidos con resultados esperados reproducibles.

**QA exploratorio:** escenarios diseñados o ampliados por inteligencia artificial para descubrir comportamientos inesperados.

Ambas modalidades permanecerán claramente diferenciadas.

### MCP-12 — Assertions independientes

La determinación objetiva de resultados corresponderá a un motor de assertions independiente de la inteligencia artificial.

La IA podrá proponer expectativas, pero estas deberán contrastarse con las reglas aprobadas y los resultados reales.

### MCP-13 — Resultados estructurados

Las ejecuciones deberán producir resultados estructurados que permitan identificar:

- Operación ejecutada.
- Actor y rol.
- Parámetros autorizados.
- Resultado esperado.
- Resultado observado.
- Código HTTP.
- Tiempo de ejecución.
- Estado de la comprobación.
- Evidencia asociada.

### MCP-14 — Regresiones permanentes

Los defectos confirmados deberán poder reproducirse mediante escenarios deterministas.

La incorporación de nuevas regresiones permanentes requerirá revisión de la autoridad de desarrollo.

### MCP-15 — Separación entre QA y corrección

El agente de QA no modificará automáticamente el código fuente.

La corrección de defectos corresponderá a OpenCode mediante paquetes autorizados.

### MCP-16 — Clientes locales

La primera versión deberá funcionar con clientes MCP locales compatibles con stdio.

No dependerá inicialmente de una conexión remota con ChatGPT.

### MCP-17 — Integración remota

La exposición remota será una etapa posterior.

Requerirá autenticación, autorización, transporte seguro, aislamiento y controles de acceso adecuados.

### MCP-18 — Preservación del modelo de datos

El MCP no incorporará modificaciones a las 19 tablas existentes como parte de su arquitectura inicial.

No duplicará entidades del backend.

### MCP-19 — Independencia del proveedor IA

El MCP no dependerá obligatoriamente de OpenAI, Anthropic ni otro proveedor específico de inteligencia artificial.

Las operaciones deterministas podrán ejecutarse sin utilizar un modelo de IA.

### MCP-20 — Componentes reales

Las pruebas funcionales utilizarán componentes reales:

- Servidor MCP.
- API REST.
- NestJS.
- PostgreSQL.
- MinIO cuando corresponda.

No se utilizarán mocks para certificar recorridos funcionales.

### MCP-21 — Aislamiento por ejecución

Cada ejecución de QA deberá identificar sus propios recursos.

No se permitirá eliminar indiscriminadamente información de otras ejecuciones.

Las operaciones de limpieza deberán limitarse a recursos propios y respetar las reglas de negocio.

### MCP-22 — Límites de recursos

El MCP deberá incorporar límites configurables de:

- Tiempo de ejecución.
- Duración de solicitudes.
- Concurrencia.
- Cantidad de operaciones.
- Tamaño de archivos.
- Volumen de resultados.
- Reintentos.
- Consumo de recursos.

No se permitirán ejecuciones ilimitadas.

## 6. Responsabilidades de los componentes

| Componente | Responsabilidad |
|---|---|
| MCP Transport | Comunicación con clientes MCP |
| Tool Registry | Registro y descubrimiento de herramientas |
| Environment Guard | Protección y aislamiento del entorno |
| REST API Client | Comunicación con el backend |
| Role Session Manager | Gestión de sesiones por rol |
| QA Scenario Runner | Ejecución de escenarios deterministas |
| Assertion Engine | Comprobación objetiva de resultados |
| Evidence Collector | Registro de evidencia y reproducción |
| Backend | Reglas de negocio y persistencia |
| IA | Diseño y exploración de escenarios |
| OpenCode | Implementación de correcciones autorizadas |

Estos componentes se implementarán progresivamente.

No se crearán módulos vacíos ni estructuras especulativas para funcionalidades futuras.

## 7. Organización del repositorio

```text
ioter/
├── backend/
├── frontend/
├── mcp/
│   ├── src/
│   │   ├── server.ts
│   │   ├── config/
│   │   ├── transport/
│   │   ├── api-client/
│   │   ├── auth/
│   │   ├── tools/
│   │   ├── guards/
│   │   ├── scenarios/
│   │   ├── assertions/
│   │   └── evidence/
│   ├── qa/
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   ├── .env.example
│   └── README.md
└── docs/
    └── adr/
        └── ADR-12-MCP-QA.md
```

La estructura es orientativa. Cada unidad incorporará únicamente los componentes necesarios para su alcance funcional.

## 8. Catálogo inicial de herramientas

### 8.1 Entorno y descubrimiento

| Herramienta | Propósito |
|---|---|
| get_environment | Consultar identidad del entorno QA |
| get_backend_health | Consultar disponibilidad real del backend |
| list_api_operations | Descubrir operaciones autorizadas |
| get_api_contract | Consultar contratos disponibles |

### 8.2 Clientes y proyectos

| Herramienta | Propósito |
|---|---|
| create_customer | Crear cliente |
| create_project | Crear proyecto |
| list_projects | Listar proyectos |
| get_project | Consultar proyecto |
| update_project | Actualizar campos autorizados |
| transition_project | Ejecutar transición autorizada |

### 8.3 Producción

| Herramienta | Propósito |
|---|---|
| create_project_item | Crear partida |
| get_project_items | Consultar partidas |
| get_project_stages | Consultar etapas |
| update_stage_progress | Actualizar avance |
| complete_stage | Completar etapa |
| update_stage_task | Actualizar tarea |

### 8.4 Finanzas

| Herramienta | Propósito |
|---|---|
| register_payment | Registrar cobro |
| void_payment | Anular cobro |
| register_expense | Registrar gasto |
| mark_expense_paid | Registrar pago de gasto |
| void_expense | Anular gasto |
| get_financial_summary | Consultar rentabilidad |

### 8.5 Mano de obra

| Herramienta | Propósito |
|---|---|
| create_worker | Crear trabajador |
| create_worker_rate | Crear tarifa histórica |
| register_time_entry | Registrar duración |
| void_time_entry | Anular registro |
| get_time_entries | Consultar registros autorizados |

### 8.6 Documentos

| Herramienta | Propósito |
|---|---|
| upload_document | Cargar documento de prueba |
| list_documents | Consultar documentos |
| download_document | Recuperar documento autorizado |
| delete_document | Ejecutar eliminación autorizada |

### 8.7 Indicadores

| Herramienta | Propósito |
|---|---|
| get_operations_dashboard | Consultar operación |
| get_finance_dashboard | Consultar finanzas |
| get_workforce_dashboard | Consultar mano de obra |

### 8.8 QA

| Herramienta | Propósito |
|---|---|
| start_qa_run | Inicializar ejecución |
| execute_as_role | Ejecutar operación con rol autorizado |
| run_parallel_requests | Ejecutar concurrencia controlada |
| run_regression | Ejecutar regresión autorizada |
| assert_status | Comprobar código HTTP |
| assert_field | Comprobar valor |
| assert_decimal | Comprobar importe exacto |
| assert_field_absent | Comprobar ausencia de información |
| assert_invariant | Comprobar regla de negocio |
| assert_binary_hash | Comprobar integridad binaria |
| get_qa_report | Consultar resultados |
| export_reproduction | Exportar reproducción |
| finish_qa_run | Finalizar ejecución |

El catálogo representa el alcance funcional previsto, no una obligación de implementar una herramienta distinta por cada operación REST.

Podrá consolidarse cuando resulte técnicamente conveniente, conservando autorización, claridad y capacidad de prueba.

## 9. Seguridad y aislamiento

### 9.1 Environment Guard

Antes de habilitar herramientas, el servidor comprobará que opera exclusivamente contra infraestructura QA autorizada.

No bastará comprobar el nombre de una base, un puerto o NODE_ENV.

El aislamiento deberá sustentarse en:

- Instancia backend dedicada.
- Identidad verificable del entorno.
- Destino REST fijo y autorizado.
- Credenciales QA exclusivas.
- Base de datos exclusiva.
- Bucket privado exclusivo.
- Restricciones de conectividad.
- Prohibición de redirecciones hacia destinos no autorizados.

Si no puede comprobarse el aislamiento, el servidor no habilitará operaciones.

### 9.2 Operaciones prohibidas

No se expondrán herramientas que permitan:

- Ejecutar SQL arbitrario.
- Ejecutar comandos arbitrarios del sistema.
- Leer archivos arbitrarios.
- Modificar código fuente.
- Cambiar destinos REST.
- Acceder a producción.
- Obtener contraseñas.
- Obtener tokens de sesión.
- Obtener credenciales de MinIO.
- Ejecutar scripts no autorizados.

### 9.3 Credenciales

Las credenciales se gestionarán externamente al código fuente.

No se incluirán secretos en:

- Git.
- Archivos de ejemplo.
- Respuestas MCP.
- Logs.
- Evidencias.
- Reportes.
- Reproducciones exportadas.

### 9.4 Gestión de sesiones

Las sesiones utilizarán los mecanismos existentes del backend.

Cada rol utilizará su propia identidad QA.

El MCP no podrá promover un usuario a otro rol ni sustituir su token mediante parámetros arbitrarios.

### 9.5 Transporte

El transporte stdio reservará stdout exclusivamente para mensajes del protocolo.

Los logs operativos se enviarán a stderr.

El transporte remoto requerirá controles adicionales antes de habilitarse.

## 10. Motor de escenarios

Los escenarios deterministas deberán representar secuencias de operaciones reales.

Cada escenario incluirá:

- Identificador.
- Descripción.
- Precondiciones.
- Datos de entrada.
- Roles participantes.
- Operaciones.
- Assertions.
- Resultados esperados.
- Evidencia.
- Resultado final.

Los escenarios deberán poder reproducirse sin intervención de inteligencia artificial.

Se reutilizarán los recorridos existentes del backend cuando corresponda.

No se desarrollará un segundo framework de QA que duplique innecesariamente las funcionalidades existentes.

## 11. Motor de assertions

El motor deberá soportar comprobaciones de:

- Códigos HTTP.
- Valores exactos.
- Campos presentes o ausentes.
- Importes decimales.
- Estados.
- Identificadores.
- Conteos.
- Integridad de relaciones.
- Idempotencia.
- Integridad documental SHA-256.
- Resultados concurrentes.
- Invariantes de negocio.

Las expectativas financieras se basarán en los ADR aprobados.

No se utilizarán respuestas del backend como única fuente para calcular sus propios resultados esperados.

El motor no modificará sus expectativas automáticamente para convertir resultados incorrectos en PASS.

## 12. QA exploratorio mediante IA

La inteligencia artificial podrá:

- Diseñar escenarios nuevos.
- Combinar operaciones existentes.
- Identificar casos límite.
- Explorar transiciones de estados.
- Proponer escenarios adversariales.
- Ejecutar solicitudes concurrentes controladas.
- Detectar posibles exposiciones de información.
- Formular hipótesis de defectos.
- Solicitar reproducciones.

La inteligencia artificial no podrá:

- Modificar producción.
- Alterar las reglas de aceptación.
- Certificar funcionalidades sin evidencia.
- Modificar código automáticamente.
- Ignorar fallos.
- Ejecutar operaciones fuera del alcance autorizado.

Las hipótesis de defectos deberán contrastarse mediante assertions y evidencia real.

## 13. Evidencia y reproducción

Cada ejecución deberá generar un registro que permita reconstruir las operaciones realizadas.

La evidencia podrá almacenarse inicialmente mediante archivos estructurados JSON o JSONL en un directorio controlado.

No se requiere una base de datos adicional.

Cada resultado deberá identificar:

- runId.
- scenarioId.
- Fecha y hora.
- Versión del MCP.
- Versión o commit del backend.
- Rol utilizado.
- Operación.
- Parámetros sanitizados.
- Código HTTP.
- Respuesta sanitizada.
- Resultado esperado.
- Resultado observado.
- Assertion ejecutada.
- Estado PASS, FAIL o BLOCKED.
- Duración.
- Referencia de reproducción.

Los resultados deberán distinguir:

- Defecto confirmado.
- Hipótesis no confirmada.
- Error de infraestructura.
- Error del escenario.
- Limitación de ejecución.
- Comportamiento esperado.

## 14. Escenario integral objetivo

El escenario funcional de referencia será:

1. Crear cliente.
2. Crear proyecto.
3. Crear partidas de fabricación.
4. Configurar etapas.
5. Registrar avance.
6. Registrar cobros.
7. Registrar gastos.
8. Registrar trabajadores y tarifas.
9. Registrar horas trabajadas.
10. Consultar resumen financiero.
11. Cargar y descargar documentos.
12. Verificar permisos por rol.
13. Ejecutar operaciones inválidas.
14. Completar producción.
15. Entregar proyecto.
16. Liquidar saldo.
17. Cerrar proyecto.
18. Verificar protección posterior al cierre.
19. Generar reporte estructurado.

Los resultados financieros se comprobarán contra las reglas vigentes del backend.

## 15. Roadmap de implementación

### M01 — Servidor MCP básico

Objetivo:

Demostrar conexión MCP real mediante stdio y consultas autenticadas al backend QA.

Alcance inicial:

- get_environment.
- get_backend_health.
- list_projects.
- get_project.
- Cuenta VIEWER dedicada.
- Environment Guard.
- Comparación con REST directo.

### M02 — Herramientas de negocio

Incorporar operaciones REST de creación, consulta y modificación autorizadas.

Mantener aislamiento y permisos existentes.

### M03 — Sesiones y seguridad por rol

Incorporar gestión independiente de sesiones ADMIN, FINANCE, SUPERVISOR y VIEWER.

Verificar que ninguna herramienta permite evadir las restricciones del backend.

### M03.3 — Cierre de la fase MCP funcional local (VERIFIED, decisión de producto)

Completar herramientas de trabajadores y horas (U06), documentos (U08),
dashboards (U09) y ciclo de vida DRAFT→ACTIVE→DELIVERED→CLOSED con reapertura.

Recorrido integral real mediante cliente MCP por stdio con cliente/proyecto propio,
avance ponderado 65%→100%, cobranza exacta, gastos pagados, costo laboral 4000.00
con snapshot histórico inmutable, documentos en MinIO QA con SHA-256 verificado,
protección post-cierre y persistencia tras reinicio del proceso. Regresiones
M01-M03.2 y aislamiento QA preservadas al cierre.

Alcance cerrado por decisión de producto: la fase MCP funcional local queda VERIFIED.

### M04 — Motor de escenarios (DEFERRED por decisión de producto)

Ejecutar escenarios deterministas reproducibles mediante MCP.

Reutilizar las regresiones funcionales existentes.

### M05 — Assertions y concurrencia (DEFERRED por decisión de producto)

Incorporar comprobaciones objetivas de resultados y ejecución concurrente controlada.

Verificar integridad financiera, idempotencia y reglas de negocio.

### M06 — Evidencia y reproducción (DEFERRED por decisión de producto)

Generar reportes estructurados, reproducibles y sanitizados.

Permitir exportar secuencias de operaciones que reproduzcan defectos.

### M07 — QA exploratorio mediante IA (DEFERRED por decisión de producto)

Permitir que un cliente de inteligencia artificial diseñe y ejecute escenarios nuevos utilizando las herramientas aprobadas.

Validar los hallazgos mediante el motor determinista.
