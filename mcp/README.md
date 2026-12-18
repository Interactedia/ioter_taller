# IOTER QA MCP (M01)

Servidor MCP local (stdio) que permite a clientes MCP consultar información real del backend IOTER mediante REST, con aislamiento QA y cuenta VIEWER de solo lectura.

## Requisitos

- Node.js >= 22.
- Backend IOTER levantado contra la base QA exclusiva (`ioter_taller_qa`), puerto QA (p. ej. 3311).

## Instalación

```bash
cd mcp
npm install
cp .env.example .env   # editar credenciales; no versionar .env
npm run build
```

## Configuración

| Variable | Descripción |
|---|---|
| `IOTER_QA_BASE_URL` | URL fija del backend QA (el destino no es controlado por la IA). |
| `IOTER_QA_IDENTITY` | Identidad QA que el backend debe reportar en `/health/ready` (`qaEnv`). |
| `IOTER_QA_USER_EMAIL` / `IOTER_QA_USER_PASSWORD` | Cuenta VIEWER dedicada de QA. |
| `IOTER_QA_TIMEOUT_MS` | Timeout finito de REST (1000–60000 ms). |
| `IOTER_QA_ENV_NAME` | Nombre de entorno expuesto por `get_environment`. |

## Conexión de cliente MCP local

Ejemplo de configuración (claude/opencode style):

```json
{
  "mcpServers": {
    "ioter-qa": {
      "command": "node",
      "args": ["/ruta/al/repo/mcp/dist/server.js"],
      "env": { "IOTER_QA_BASE_URL": "http://127.0.0.1:3311", "IOTER_QA_IDENTITY": "ioter_taller_qa", "IOTER_QA_USER_EMAIL": "viewer@ioter.mx", "IOTER_QA_USER_PASSWORD": "..." }
    }
  }
}
```

Logs operativos por stderr; stdout reservado al protocolo MCP.

## Herramientas

| Herramienta | Descripción |
|---|---|
| `get_environment` | Identidad del entorno, backend autorizado, versión MCP, aislamiento verificado. |
| `get_backend_health` | Estado real de `/health/live` y `/health/ready` con HTTP y duración. |
| `list_projects` | Listado paginado de proyectos (filtros `page`, `limit`, `q`). |
| `get_project` | Detalle de proyecto por UUID; error explícito si no existe. |

Todas de solo lectura. Sin tokens, secretos ni datos financieros restringidos en las respuestas.

## Environment Guard

Antes de habilitar herramientas, el servidor verifica:

1. URL destino fija por configuración del proceso (host y puerto autorizados; solicitudes con `redirect: 'error'`).
2. `/health/ready` real del backend responde `ready` con base de datos activa.
3. El backend reporta `qaEnv` igual a `IOTER_QA_IDENTITY` declarada en configuración.

Si alguna verificación falla, el servidor no habilita operaciones.

## QA funcional

Requiere el backend QA corriendo en la URL configurada:

```bash
npm run qa
```

Ejecuta los escenarios A–H del packet con un cliente MCP real por stdio.

## Seguridad

- Cuenta VIEWER QA exclusiva; token solo en memoria del proceso.
- Sin SQL arbitrario, sin comandos, sin acceso a archivos ni a PostgreSQL directo.
- Prohibido apuntar a producción: destino fijo + identidad verificable.
