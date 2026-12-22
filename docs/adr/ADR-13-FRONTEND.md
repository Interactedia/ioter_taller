# ADR-13 — Arquitectura y experiencia de usuario del frontend

**Versión:** 1.0.0  
**Estado:** APROBADO  
**Fecha:** 2026-12-21 (aprobación del propietario, 2026-12-21; decisiones FRONT-01–FRONT-20 aprobadas explícitamente)  
**Proyecto:** IOTER Taller  
**Dependencias para cierre:** 01, 03, 06, 07, 08, 09, 10, 11.  
**Base de referencia:** commit `72df26e98030dc90fba6e642b4746a75316d2342`; backend U01–U10 y MCP M01–M03.3 VERIFIED según reportes; escenario independiente INDQA-1797873674383-05727b PASS según reporte de Codex. No constituye certificación productiva.

## 1. Contexto y objetivo

Entregar una aplicación web interna para administrar fabricación personalizada, centrada en el expediente de proyecto. Debe permitir operar los recorridos aprobados sin usar Swagger, terminal ni MCP. El backend NestJS existente es la autoridad sobre autorización, persistencia, transiciones, costos, saldos y avances. No se desarrolla un ERP generalista. Dependencias ratificadas: ADR-01@1.1.0.

La primera versión debe ser usable en escritorio, tablet y celular; priorizar la captura en taller y la consulta financiera en administración. El MCP local permanece exclusivamente en QA; M04–M09 quedan pospuestas. El frontend no requiere MCP ni IA para funcionar.

## 2. Decisiones aprobadas (FRONT-01–FRONT-20, propietario, 2026-12-21)

| ID | Decisión |
|---|---|
| FRONT-01 | Next.js App Router, React y TypeScript estricto; versiones compatibles fijadas mediante lockfile. |
| FRONT-02 | Tailwind CSS y shadcn/ui; Lucide para iconos; componentes compartidos. |
| FRONT-03 | TanStack Query para estado remoto; estado local para interacción; sin almacén global adicional inicialmente. |
| FRONT-04 | React Hook Form y Zod para formularios y validación de entrada, sin sustituir DTO ni reglas del servidor. |
| FRONT-05 | Tipos generados desde OpenAPI real; generación reproducible y revisión de diferencias. |
| FRONT-06 | Expediente del proyecto como centro de operación. |
| FRONT-07 | Dashboard diferenciado por permisos y rol. |
| FRONT-08 | Navegación y acciones adaptadas a ADR-03, ADR-06 y ADR-07. |
| FRONT-09 | Interfaz responsiva para escritorio, tablet y celular. |
| FRONT-10 | Interfaz en español (es-MX), MXN y zona America/Merida. |
| FRONT-11 | Código, rutas internas, identificadores y contratos en inglés. |
| FRONT-12 | BFF ligero de Next.js, mismo origen para navegador; sin lógica de negocio. |
| FRONT-13 | Sesión opaca existente protegida en cookie HttpOnly, Secure en producción, SameSite y protección CSRF. |
| FRONT-14 | Backend como única fuente de reglas y cálculos de negocio. |
| FRONT-15 | Sin acceso directo del frontend/BFF a PostgreSQL ni MinIO. |
| FRONT-16 | Sin dependencia de MCP para ejecución del frontend. |
| FRONT-17 | QA funcional en navegador real con Playwright contra backend QA real. |
| FRONT-18 | Sistema visual compartido; tema claro inicial, accesibilidad y componentes consistentes. |
| FRONT-19 | Web responsiva; sin aplicaciones nativas ni modo offline inicialmente. |
| FRONT-20 | Directorio frontend/ en mismo repositorio, npm e instalación nativa sin Docker. |

Complementos propuestos: TanStack Table para tablas que lo requieran; Recharts para gráficas con datos existentes, solo cuando mejoren la comprensión; ningún paquete adicional por anticipación. No se fijan versiones concretas hasta inspeccionar compatibilidad y dependencias del repositorio.

## 3. Arquitectura de ejecución

```text
Browser (same origin)
  -> Next.js UI / Route Handlers (BFF)
  -> NestJS REST /api/v1 (Bearer session)
  -> PostgreSQL / MinIO

MCP QA -> NestJS QA (independent, local only)
```

- Next.js App Router con layout protegido; componentes de servidor para shell y lecturas cuando convenga, componentes cliente para interacción, formularios y consultas TanStack Query.
- Un cliente HTTP de navegador hacia BFF y un cliente REST de servidor hacia NestJS; no mantener dos mecanismos divergentes de sesión. No hidratar secretos ni campos no autorizados.
- BFF: destinos, métodos y rutas explícitamente autorizados; validar parámetros de ruta y query; no proxy abierto, URL arbitraria, redirecciones upstream ni ejecución de comandos. Conservar códigos HTTP, errores y requestId sanitizados. Timeout finito; cancelar lecturas cuando sea pertinente. No reintentar mutaciones ambiguas automáticamente.
- El origen del backend es configuración privada del servidor; nunca NEXT_PUBLIC para secretos. No exponer directamente infraestructura de almacenamiento. QA separado de producción. No usar credenciales MCP para la sesión web.
- Versiones Node y npm compatibles con el repo; lockfile propio; no herramientas de monorepo, Redis, WebSockets, microservicios o base adicional por anticipación.

Estructura orientativa, crear solo archivos con uso real:

```text
frontend/
  src/
    app/                 # login, layout, routes, BFF handlers
    components/          # UI primitives and shared patterns
    features/            # customers, projects, production, finance, workforce, documents, dashboard, admin
    lib/                 # server-only auth/api, browser api, query, formatting
    types/               # generated OpenAPI contracts
  e2e/                   # Playwright real QA
  package.json
  package-lock.json
  .env.example
  README.md
```

## 4. Seguridad y sesiones (FRONT-12/13)

- Login envía credenciales al BFF por mismo origen; BFF invoca login real NestJS, almacena token opaco en cookie HttpOnly de host (sin Domain), Path=/, Secure bajo HTTPS, SameSite=Lax como mínimo, vencimiento no superior a las 12 h absolutas del backend. Preferir prefijo __Host- en producción. En QA local HTTP solo excepción explícita en loopback; no habilitarla en producción.
- El token no llega a JavaScript, localStorage, sessionStorage, HTML/RSC serializado, logs, query strings ni respuestas JSON. Cookie no contiene identidad confiable adicional; rol vigente se consulta al backend mediante /auth/me. No emitir JWT ni sesión paralela de negocio. No extender expiración artificialmente.
- BFF agrega Bearer a llamadas autorizadas. Sin fallback de identidad privilegiada. Toda petición privada sigue pasando por guards NestJS. Ocultar acciones en UI no sustituye autorización real. No confiar en role recibido desde navegador.
- CSRF: validar Origin exacto autorizado en toda mutación (incluyendo login/logout y multipart); rechazar origen ausente, null o no autorizado en rutas de mutación del navegador. Token CSRF impredecible ligado a sesión/flujo mediante mecanismo robusto (p. ej., double-submit firmado vinculado a sesión, o equivalente), enviado en header; validar antes de llamar upstream. SameSite es defensa adicional, no única. No CORS permisivo ni credenciales cross-origin. GET sin mutaciones.
- 401: invalidar estado de sesión local, limpiar caché privada, redirigir a login sin bucles; no renovar sesión automáticamente. 403: mensaje de acceso denegado sin reintentar con otro rol. Logout revoca sesión real, limpia cookie y caché. Si revocación falla por red, limpiar estado local y comunicar que no pudo confirmarse la revocación remota. Cambio/reset de contraseña y desactivación respetan revocaciones del backend.
- Cache-Control no-store para respuestas privadas y sesión; no caché compartida SSR/CDN, no generación estática de páginas privadas. TanStack Query aislado por identidad; limpiar al cerrar sesión/cambiar identidad; evitar retener datos financieros al perder acceso. Revalidar identidad y datos al retornar a pantalla cuando corresponda.
- Validar host/origen configurado, proteger frente a open redirects, XSS (sin HTML arbitrario), clickjacking y fuga de secretos; CSP y headers adecuados al despliegue. HTTPS obligatorio en producción; Swagger deshabilitado/protegido según ADR-08.
- Pruebas negativas FE01: usuario no autenticado no accede a rutas privadas; cookie inaccesible a JS; CSRF inválido no llega a backend; 403 real; sesión revocada/expirada no permite acceso; datos de cuenta anterior no aparecen tras cambiar usuario; login/logout reales. Usar cuentas QA de prueba, no alterar cuentas productivas.

## 5. Contratos, estado remoto y reglas de datos

- Generar tipos a partir de Swagger/OpenAPI de la versión efectiva QA; no mantener un contrato paralelo inventado. Si OpenAPI omite una restricción real, documentar discrepancia y elevarla; no cambiar backend sin autorización.
- Usar DTO camelCase, UUID opacos, folio como string, fechas de negocio YYYY-MM-DD, timestamps UTC, importes como strings decimales según contrato. Mostrar dinero en es-MX/MXN con dos decimales; tarifas con precisión aprobada; no usar float para operaciones monetarias. No calcular margen oficial ni saldo en UI. Diferenciar venta neta y total contratado con IVA, sin mezclarlos.
- Mostrar null de costo estimado o margen no aplicable como 'Sin estimación'/'No aplica', nunca cero; no mostrar datos de otros roles ni derivarlos mediante peticiones indirectas.
- Paginación, filtros y orden según endpoints activos. No fingir búsqueda global o filtros no soportados; permitir navegación y retorno preservando filtros en URL cuando aplique. Invalidar consultas afectadas tras mutación confirmada; refrescar resumen, expediente y dashboard. No asumir éxito optimista de movimientos financieros.
- Mantener clientRequestId estable por intención de cobro, gasto u horas; reutilizar misma clave para reconciliar solicitud ambigua, nunca generar otra automáticamente. Deshabilitar doble envío mientras esté pendiente. Si endpoint no idempotente da timeout, mostrar resultado indeterminado y consultar antes de repetir.
- Mostrar errores de validación junto al campo, conflictos con explicación y recuperación, 404 sin revelar existencia de recurso restringido, 429 sin eludir límites, errores de infraestructura con opción de reintentar lecturas. No mostrar trazas internas. Estados vacíos, carga y error explícitos; ningún dato ficticio en runtime.

## 6. Navegación y rutas propuestas

| Ruta UI | Propósito |
|---|---|
| /login | Iniciar sesión |
| / | Inicio por rol, dashboard progresivo |
| /projects | Listado filtrado de proyectos |
| /projects/new | Alta de proyecto autorizado |
| /projects/[id] | Expediente con pestañas y enlaces profundos |
| /customers | Clientes |
| /production | Vista operativa transversal cuando los endpoints la soporten |
| /finance | Cartera e indicadores financieros autorizados |
| /workforce | Trabajadores, tarifas y horas según rol |
| /catalogs | Proveedores, categorías, plantillas según permisos |
| /admin/users | Gestión de usuarios ADMIN |
| /account | Perfil, cambio de contraseña y logout |

La navegación muestra solo módulos disponibles y autorizados. No mostrar enlaces o botones sin implementación. Las rutas no son contratos API nuevos. Tabs del expediente pueden usar segmentos o query URL estable; preservar regreso al listado. Si no existe consulta global para un módulo, dirigir al expediente o usar vistas existentes; no construir agregaciones arbitrarias en BFF.

## 7. Experiencia central: expediente de proyecto

Cabecera: folio, nombre, cliente, estado real, fecha de entrega, avance, acciones autorizadas. Separar claramente información operativa y financiera.

| Pestaña | Contenido y acciones |
|---|---|
| Resumen | Datos generales, avance, próximas obligaciones; indicadores financieros solo autorizados. |
| Producción | Partidas con peso, etapas, tareas, progreso, motivos de bloqueo/omisión y transiciones válidas. |
| Cobros | Movimientos válidos/anulados, saldo, nuevo cobro y anulación trazable. |
| Gastos | Categoría, proveedor, partida opcional, impuestos, estado de pago, comprobante; supervisor limitado a alta y comprobante propio según contrato. |
| Horas | Trabajador, fecha, duración, registro y anulación; costos/tarifas solo autorizados. |
| Documentos | Clasificación, asociaciones, estado, carga y descarga autorizadas, eliminación según contrato. |
| Historial | Eventos de estado y cambios financieros disponibles según autorización; sin inventar auditoría general. |

Usar estados reales DRAFT, ACTIVE, ON_HOLD, DELIVERED, CLOSED, CANCELLED con etiquetas españolas consistentes: Borrador, En fabricación, En espera, Entregado, Cerrado, Cancelado. Las etiquetas de etapas y partidas deben derivar de enums reales; no añadir estados. Entrega, cierre, reapertura, cancelación y anulaciones requieren confirmación contextual y motivo cuando el backend lo exige. Mostrar condiciones de cierre pendientes con datos disponibles; backend decide definitivamente. No introducir devolución de dinero ni borrado físico de movimientos.

## 8. Pantallas y permisos

ADR-03 y contratos vigentes mandan; esta tabla describe experiencia, no una nueva matriz de seguridad.

| Rol | Experiencia prioritaria |
|---|---|
| ADMIN | Operación, finanzas, usuarios, tarifas y catálogos; acciones sensibles confirmadas. |
| FINANCE | Clientes, proyectos y campos financieros autorizados, cobros, gastos, proveedores, documentos y rentabilidad; producción solo lectura. |
| SUPERVISOR | Proyectos operativos, fabricación, trabajadores, horas, alta de gastos y comprobante propio; sin costos consolidados ni tarifas. |
| VIEWER | Consulta operativa permitida; sin mutaciones ni importes restringidos. |

Verificar permisos específicos antes de cada herramienta UI. No asumir que ADMIN puede realizar cualquier acción independientemente del estado. No presentar registro de gastos al supervisor como acceso al listado financiero de terceros. La UI no permite seleccionar otra identidad como hace MCP QA.

### 8.1 Inicio y proyectos

Inicio: proyectos por estado, activos vencidos, próximas entregas dentro de ventana aprobada, indicadores financieros solo autorizados, productividad sin costo para roles restringidos. Respetar filtros y alcance de U09; no sumar estimaciones null como cero. Mostrar fecha y alcance de los indicadores.

Listado: folio, nombre, cliente, estado, avance y entrega; importes únicamente según rol; filtros soportados, paginación real, acción de alta cuando autorizada, fila accesible con enlace. No depender de gráficas decorativas.

### 8.2 Producción y móvil

Vista de lista jerárquica como interacción primaria: proyecto > partida > etapa > tarea. Tarjetas/columnas de estado opcionales cuando aporten valor y existan datos suficientes. No drag-and-drop obligatorio: botones accesibles para acciones y motivos. Supervisor puede operar desde celular, con controles de captura táctil, cámara/selector de archivos y confirmación clara. No exigir instalación nativa.

### 8.3 Finanzas, trabajadores y catálogos

Formularios de cobros, gastos, tarifas e historial de horas con validación de DTO y mensajes útiles. Mostrar monto neto, impuesto, no recuperable, pago y costo como conceptos distintos cuando correspondan. No modificar registros inmutables. Gestionar usuarios sin registro público; proteger último ADMIN mediante backend. Trabajador independiente de cuenta de usuario. Los catálogos archivados no se ofrecen para asignaciones nuevas, pero los históricos se conservan.

## 9. Documentos

- Carga multipart mediante BFF y API existente, sin base64 obligatorio en web; backend conserva validación de firma MIME y tamaño. Límite backend 25 MiB para PDF, JPEG, PNG, WebP; alinear límite de proxy/BFF (incluido overhead multipart) sin truncar; mostrar límites y errores. El límite MCP 24 MiB no aplica al frontend.
- Descarga autorizada mediante BFF, conservar Content-Disposition attachment y headers seguros, transmitir binario sin convertirlo a JSON; no URL pública ni acceso directo a MinIO. No previsualizar contenido activo. Mostrar estado READY y errores reales de almacenamiento; no declarar éxito si upload o eliminación fallan.
- Validar clasificación/asociación y excepción de comprobante propio supervisor. Las restricciones de documentos financieros y proyecto cerrado provienen del backend. Verificar con PDF/imagen real QA, descarga byte-exacta y rol no autorizado.

## 10. Sistema visual propuesto

Referencia: tres conceptos visuales generados anteriormente (dashboard, listado, expediente), ilustrativos y no normativa de campos ni números. Estilo minimalista empresarial/Swiss, densidad moderada para tablas; sin landing comercial ni decoración innecesaria. Paleta derivada de la propuesta previa y consulta local de diseño; se descarta patrón comercial Hero/CTA del catálogo por no corresponder a una app interna.

| Token | Valor inicial |
|---|---|
| primary / on-primary | #2563EB / #FFFFFF |
| background | #F8FAFC |
| surface | #FFFFFF |
| foreground | #1E293B |
| muted / muted-foreground | #E9EFF8 / #475569 |
| border | #E2E8F0 |
| accent | #EA580C (texto oscuro si cumple contraste) |
| success | #166534 |
| warning | #92400E |
| destructive | #DC2626 |
| focus | #2563EB |

Tipografía propuesta: sans-serif legible (sistema o Fira Sans local si se incorpora), cifras tabulares para importes; no depender de CDN de fuentes. Escala base 16px, jerarquía clara, texto auxiliar legible, espaciado consistente 4/8/12/16/24/32px, bordes discretos. Sidebar escritorio colapsable y drawer móvil; contenido sin scroll horizontal global (tablas anchas con región propia o tarjetas). Probar 375, 768, 1024 y 1440px. Controles táctiles preferentemente 44x44px; etiquetas visibles, foco de teclado, navegación por teclado, diálogos con foco restaurado, contraste WCAG AA, estados con texto además de color, reducción de movimiento. SVG Lucide con nombres accesibles; sin emojis como iconos funcionales. Gráficas solo con leyendas, unidades y alternativa tabular. No usar animaciones complejas ni dark mode obligatorio en MVP.

Paleta, tipografía y detalle visual son propuestas a aprobar; no se presume identidad corporativa definitiva ni se inventa logotipo.

## 11. Roadmap y aceptación incremental

| Unidad | Resultado utilizable | Evidencia mínima real |
|---|---|---|
| FE01 | Login, sesión, layout protegido, navegación y cuenta básica | Login/logout, recarga, roles, CSRF y sesión revocada; navegador real. |
| FE02 | Clientes y alta/listado de proyectos | Crear cliente y proyecto desde UI, folio generado, recargar y recuperar; VIEWER sin alta. |
| FE03 | Expediente y resumen | Navegar desde listado, datos reales por rol, historial permitido, filtros y errores. |
| FE04 | Producción | Crear partidas, etapas/tareas conforme contrato, avance 65%→100%, rechazar entrega incompleta. |
| FE05 | Cobranza y gastos | Cobros/gastos reales, idempotencia, pago y anulación, importes exactos, supervisor limitado. |
| FE06 | Trabajadores, tarifas y horas | Registro de horas, snapshot histórico, costo correcto y restricciones por rol. |
| FE07 | Documentos | Carga, descarga íntegra, permisos, eliminación autorizada y error real. |
| FE08 | Dashboards y rentabilidad | Tres dashboards, filtros, null, importes y permisos; sin cálculos duplicados. |
| FE09 | Usuarios y catálogos | Alta/edición/archivo/reset según contrato; último admin protegido; completar cambio de contraseña si no se hizo antes. |
| FE10 | Recorrido integral de navegador | Proyecto nuevo desde alta hasta CLOSED, datos persistentes, protección posterior y regresiones esenciales. |

Cada unidad debe ejecutar el recorrido principal mediante navegador real contra NestJS/PG QA/MinIO cuando aplique. Usar Playwright sin page.route que simule endpoints requeridos, sin mocks de negocio ni fixtures precargados como sustituto de acciones UI. Preparar catálogos por API solo cuando se declare y la UI correspondiente aún esté fuera de alcance. No exigir que una pantalla futura exista en una unidad anterior; no dejar controles activos que aparenten funcionar.

## 12. QA y criterios de aceptación

- Reutilizar stack QA independiente y controles de aislamiento existentes; confirmar destino efectivo antes de mutar. Frontend QA con configuración propia de servidor; sin producción ni credenciales reales. No requiere Write Guard MCP en la ruta web: autorización y aislamiento propios del entorno web y backend.
- Playwright ejecuta acciones de usuario visibles, verifica resultado UI y contraste REST bajo misma identidad cuando corresponda. Persistencia tras recarga/reinicio de cliente. Capturas como evidencia complementaria, no prueba única. Verificar ausencia de errores de consola y de peticiones inesperadas; no interceptar para fabricar éxito. Artefactos sanitizados, sin tokens, contraseñas ni datos productivos.
- Regresiones dirigidas por riesgo en cada unidad; FE10 recorre las funcionalidades esenciales del producto. No introducir nuevas suites unitarias por obligación ni cuotas arbitrarias de tests. Typecheck/build obligatorios como guardrails, no aceptación funcional.
- Escenario de referencia integral: venta neta 100000.00, IVA 16000.00, dos partidas iguales con avance 100/30 = 65%; cobros 58000 + 58000, gastos netos 26000, 40 h a 100 = 4000, costo directo 30000, estimación 30000 inicialmente, margen proyectado 40000 (40%); finalizar producción, entregar, liquidar, pagar gastos, estimación cero, cierre con margen final 70000 (70%) y saldo cero. Usar también negativos de permisos y cierre. El resultado esperado se calcula independientemente; adaptar campos al contrato real sin cambiar reglas.
- Aceptación por unidad: IMPLEMENTED no equivale a VERIFIED. RUN_REPORT con ruta activa, acciones de navegador, resultados observados, negativos, regresiones, sustituciones, archivos y commit. Sin código fantasma, respuestas hardcodeadas, pantallas desconectadas, botones ficticios ni cambios de backend no autorizados. Si un contrato bloquea, reportar defecto y solicitar corrección focalizada.
- FE10 VERIFIED no implica OPERATIVE: desplegar y probar infraestructura productiva, TLS, servicios, monitoreo, backups programados y restauración, migraciones consistentes, cuentas reales autorizadas y piloto con empleados antes de salida a producción.

## 13. Fuera de alcance

Inventario, compras, nómina, contabilidad fiscal/CFDI, cotizador, CRM de prospectos, portal de cliente, multiempresa, multimoneda, notificaciones avanzadas, PWA offline, apps nativas, IA integrada, MCP remoto/productivo, M04–M09, nuevas tablas o reglas de negocio sin decisión aprobada. No introducir funcionalidad a partir de elementos decorativos de las imágenes.

## 14. Riesgos y dependencias de salida

- BFF introduce superficie CSRF y riesgo de caché cruzada: mitigaciones y negativos FE01 obligatorios.
- OpenAPI puede no representar cada restricción de negocio: contrastar contratos vigentes, no inventar campos ni cambiar expectativas.
- Captura móvil en taller requiere validación real con empleados y archivos; no asumir offline.
- Incidente histórico U08 pendiente en producción; no manipular checksums ni historial de migraciones. Resolver mediante procedimiento autorizado antes de desplegar. No bloquea QA limpio.
- Guardar evidencia independiente de Codex fuera de /tmp mediante medio controlado y sanitizado. No certificar aquí la sesión interactiva Codex ni conexión ChatGPT.
- La versión de referencia de los ADR locales puede estar desactualizada respecto a Git; ratificar versiones efectivas antes de consolidar. No sobrescribir ADR-06/07 revisados ni ADR-12 vigente.

## 15. Aprobación, versionado y siguiente paso

Aprobado por el propietario del producto el 2026-12-21 (FRONT-01–FRONT-20). Primera unidad autorizada: FE01 — login real, sesión segura y layout protegido. No iniciar FE02 sin aceptación funcional de FE01.

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1.0 | 2026-12-21 | Propuesta integral de arquitectura frontend, seguridad, UX y roadmap. |
| 1.0.0 | 2026-12-21 | Aprobación explícita del propietario: FRONT-01–FRONT-20; dependencias ratificadas ADR-03@1.1.0, ADR-06@1.2.0, ADR-07@1.2.0, ADR-08@1.1.0, ADR-09@1.1.0, ADR-10@1.0.0, ADR-11@1.0.0; mecanismo CSRF aprobado: Origin exacto + token double-submit firmado (HMAC) ligado a la sesión. |
