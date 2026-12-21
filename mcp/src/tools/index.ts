import { z } from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ApiClient } from '../api-client.js';
import { ApiCallError } from '../api-client.js';
import type { McpConfig, QaRole } from '../config.js';
import { QA_ROLES } from '../config.js';
import { verifyEnvironment } from '../environment-guard.js';

/**
 * Registro de herramientas iniciales M01 (solo lectura).
 * Ninguna herramienta expone tokens, credenciales ni configuracion de proceso.
 * Los errores del backend se traducen a resultados estructurados con isError,
 * conservando el detalle real sin inventar datos.
 */

interface ProjectItem {
  id: string;
  folio: string;
  name: string;
  status: string;
  progress?: number;
}

function textResult(payload: unknown): { content: [{ type: 'text'; text: string }] } {
  return { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] };
}

function errorResult(error: unknown): {
  content: [{ type: 'text'; text: string }];
  isError: true;
} {
  if (error instanceof ApiCallError) {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              error: true,
              kind: error.kind,
              message: error.message,
              ...(error.httpStatus !== undefined ? { httpStatus: error.httpStatus } : {}),
              ...(error.backendCode !== undefined ? { backendCode: error.backendCode } : {}),
            },
            null,
            2,
          ),
        },
      ],
      isError: true,
    };
  }
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          { error: true, kind: 'unexpected', message: String(error) },
          null,
          2,
        ),
      },
    ],
    isError: true,
  };
}

export interface RegisterOptions {
  writeEnabled: boolean;
}

/** Parametro opcional de seleccion de identidad: enum cerrado, sin valores libres. */
const roleParam = z
  .enum(QA_ROLES)
  .optional()
  .describe(
    'Identidad QA con la que ejecutar la operacion (ADMIN | FINANCE | SUPERVISOR | VIEWER). ' +
      'Por defecto VIEWER para lecturas. Cada rol corresponde a una cuenta QA dedicada verificada con GET /auth/me; ' +
      'el backend conserva la decision final de autorizacion (ADR-03).',
  );

function resolveRole(role: QaRole | undefined, fallback: QaRole = 'VIEWER'): QaRole {
  return role ?? fallback;
}

export function registerTools(
  server: McpServer,
  api: ApiClient,
  config: McpConfig,
  opts: RegisterOptions,
): void {
  server.registerTool(
    'get_environment',
    {
      description:
        'Identidad del entorno IOTER QA MCP: nombre, backend autorizado, version MCP y estado de aislamiento verificado. No devuelve secretos.',
      inputSchema: {},
    },
    async () => {
      try {
        const guard = await verifyEnvironment(config);
        return textResult({
          environment: config.environmentName,
          backend: config.baseUrl,
          mcpVersion: config.mcpVersion,
          isolationVerified: guard.ok,
          guardChecks: guard.checks,
          ...(guard.detail !== undefined ? { guardDetail: guard.detail } : {}),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_backend_health',
    {
      description:
        'Consulta los endpoints reales de health del backend QA (/health/live y /health/ready) y devuelve estado observado, HTTP y duracion.',
      inputSchema: {},
    },
    async () => {
      const results: Array<Record<string, unknown>> = [];
      for (const path of ['/api/v1/health/live', '/api/v1/health/ready']) {
        const started = Date.now();
        try {
          const response = await fetch(new URL(path, config.baseUrl), {
            redirect: 'error',
            signal: AbortSignal.timeout(config.timeoutMs),
          });
          const body = await response.json().catch(() => null);
          results.push({
            endpoint: path,
            httpStatus: response.status,
            durationMs: Date.now() - started,
            ok: response.ok,
            body,
          });
        } catch (error) {
          results.push({
            endpoint: path,
            ok: false,
            durationMs: Date.now() - started,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      const allOk = results.every((r) => r['ok'] === true);
      return {
        ...textResult({ healthy: allOk, checks: results }),
        isError: allOk ? undefined : true,
      };
    },
  );

  server.registerTool(
    'list_projects',
    {
      description:
        'Lista proyectos del backend QA mediante el endpoint REST autorizado. Solo lectura; sin informacion financiera restringida.',
      inputSchema: {
        page: z.number().int().min(1).optional().describe('Pagina (>=1).'),
        limit: z.number().int().min(1).max(100).optional().describe('Registros por pagina (1-100).'),
        q: z.string().max(320).optional().describe('Filtro por nombre o folio.'),
        role: roleParam,
      },
    },
    async ({ page, limit, q, role }) => {
      try {
        const params: Record<string, string> = {};
        if (page !== undefined) params['page'] = String(page);
        if (limit !== undefined) params['limit'] = String(limit);
        if (q !== undefined && q.length > 0) params['q'] = q;
        const body = (await api.getJson(resolveRole(role), '/projects', params)) as {
          items: ProjectItem[];
          page: number;
          limit: number;
          total: number;
        };
        return textResult({
          page: body.page,
          limit: body.limit,
          total: body.total,
          items: body.items.map((p) => ({
            id: p.id,
            folio: p.folio,
            name: p.name,
            status: p.status,
          })),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_project',
    {
      description:
        'Obtiene un proyecto por UUID mediante REST. Devuelve solo informacion autorizada para VIEWER; error explicito si no existe.',
      inputSchema: {
        projectId: z.string().uuid().describe('UUID del proyecto.'),
        role: roleParam,
      },
    },
    async ({ projectId, role }) => {
      try {
        const project = await api.getJson(resolveRole(role), `/projects/${projectId}`);
        return textResult(project);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'list_customers',
    {
      title: 'Listar clientes',
      description:
        'Lista clientes del backend QA mediante REST (GET /customers). Solo lectura. Rol requerido: cualquiera autenticado (CustomersRead). ' +
        'Errores: auth_failed, forbidden, backend_unreachable, timeout.',
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        page: z.number().int().min(1).optional().describe('Pagina (>=1).'),
        limit: z.number().int().min(1).max(100).optional().describe('Registros por pagina (1-100).'),
        q: z.string().max(320).optional().describe('Filtro por nombre.'),
        role: roleParam,
      },
    },
    async ({ page, limit, q, role }) => {
      try {
        const params: Record<string, string> = {};
        if (page !== undefined) params['page'] = String(page);
        if (limit !== undefined) params['limit'] = String(limit);
        if (q !== undefined && q.length > 0) params['q'] = q;
        const body = await api.getJson(resolveRole(role), '/customers', params);
        return textResult(body);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_customer',
    {
      title: 'Obtener cliente',
      description:
        'Obtiene un cliente por UUID mediante REST (GET /customers/:id). Solo lectura. Rol requerido: cualquiera autenticado. ' +
        'Errores: not_found si no existe, invalid_params por UUID invalido.',
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        customerId: z.string().uuid().describe('UUID del cliente.'),
        role: roleParam,
      },
    },
    async ({ customerId, role }) => {
      try {
        const customer = await api.getJson(resolveRole(role), `/customers/${customerId}`);
        return textResult(customer);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  if (opts.writeEnabled) {
  server.registerTool(
    'create_customer',
    {
      title: 'Crear cliente',
      description:
        'Crea un cliente mediante REST (POST /customers) usando la identidad de escritura dedicada. MODIFICA DATOS. ' +
        'Solo disponible si la escritura fue habilitada en la configuracion del proceso (IOTER_QA_WRITE_ENABLED=true). ' +
        'Rol requerido: CustomersWrite (ADMIN o FINANCE). Contrato: name obligatorio (1-200), email/phone/address/notes opcionales. ' +
        'Errores: forbidden si escritura deshabilitada o rechazo 403, invalid_params, timeout indeterminado (no se reintenta).',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        name: z.string().min(1).max(200).describe('Nombre del cliente (obligatorio, 1-200).'),
        email: z.string().max(320).optional().describe('Email valido (opcional).'),
        phone: z.string().max(50).optional().describe('Telefono (opcional).'),
        address: z.string().max(500).optional().describe('Direccion (opcional).'),
        notes: z.string().optional().describe('Notas (opcional).'),
        role: roleParam,
      },
    },
    async ({ name, email, phone, address, notes, role }) => {
      if (!config.writeEnabled) {
        return errorResult(
          new ApiCallError({
            kind: 'forbidden',
            message: 'Escritura deshabilitada: las herramientas de mutacion no estan habilitadas en este proceso.',
          }),
        );
      }
      try {
        const customer = await api.postJson(resolveRole(role, 'ADMIN'), '/customers', { name, email, phone, address, notes });
        return textResult(customer);
      } catch (error) {
        return errorResult(error);
      }
    },
  );
  }

  if (opts.writeEnabled) {
  server.registerTool(
    'create_project',
    {
      title: 'Crear proyecto',
      description:
        'Crea un proyecto mediante REST (POST /projects) usando la identidad de escritura dedicada. MODIFICA DATOS. ' +
        'Solo disponible si la escritura fue habilitada en la configuracion del proceso. Rol requerido: ProjectsCreate (ADMIN o FINANCE). ' +
        'El folio lo genera el backend; el estado inicial es DRAFT; importes como strings decimales no negativos. ' +
        'Errores: forbidden, not_found si customerId inexistente, invalid_params, timeout indeterminado (no se reintenta).',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        customerId: z.string().uuid().describe('UUID del cliente existente al que pertenece el proyecto.'),
        name: z.string().min(1).max(200).describe('Nombre del proyecto (1-200).'),
        saleAmount: z.string().regex(/^\d+(\.\d{1,2})?$/).describe('Venta neta, string decimal no negativo.'),
        saleTax: z.string().regex(/^\d+(\.\d{1,2})?$/).describe('IVA de venta, string decimal no negativo.'),
        budgetAmount: z.string().regex(/^\d+(\.\d{1,2})?$/).optional().describe('Presupuesto (opcional).'),
        remainingCostEstimate: z.string().regex(/^\d+(\.\d{1,2})?$/).optional().describe('Estimacion de costo restante (opcional).'),
        startDate: z.string().optional().describe('Fecha de inicio ISO (opcional).'),
        dueDate: z.string().optional().describe('Fecha limite ISO (opcional).'),
        description: z.string().optional().describe('Descripcion (opcional).'),
        role: roleParam,
      },
    },
    async ({ customerId, name, saleAmount, saleTax, budgetAmount, remainingCostEstimate, startDate, dueDate, description, role }) => {
      if (!config.writeEnabled) {
        return errorResult(
          new ApiCallError({
            kind: 'forbidden',
            message: 'Escritura deshabilitada: las herramientas de mutacion no estan habilitadas en este proceso.',
          }),
        );
      }
      try {
        const project = await api.postJson(resolveRole(role, 'ADMIN'), '/projects', {
          customerId,
          name,
          saleAmount,
          saleTax,
          budgetAmount,
          remainingCostEstimate,
          startDate,
          dueDate,
          description,
        });
        return textResult(project);
      } catch (error) {
        return errorResult(error);
      }
    },
  );
  }

  // ---------- M03.1: herramientas de produccion ----------
  // Catálogo derivado exclusivamente de los contratos REST vigentes (U03,
  // production.controller / templates.controller / projects.transition).
  // El MCP no recalcula avance: el backend es la unica fuente de verdad.
  // Escrituras: ProductionWrite (ADMIN o SUPERVISOR, ADR-03). Lecturas: ProductionRead
  // o TemplatesRead (los cuatro roles). Sin fallback de privilegios.

  const productionWriteDesc =
    'MODIFICA DATOS. Rol requerido: ProductionWrite (ADMIN o SUPERVISOR, ADR-03). ' +
    'Solo disponible con escritura habilitada; FINANCE y VIEWER reciben el 403 real del backend.';

  /** Guard compartido de mutaciones de produccion: Write Guard + rol autorizado. */
  function requireProductionWrite(role: QaRole | undefined): QaRole | { error: ReturnType<typeof errorResult> } {
    if (!config.writeEnabled) {
      return {
        error: errorResult(
          new ApiCallError({
            kind: 'forbidden',
            message: 'Escritura deshabilitada: las herramientas de mutacion no estan habilitadas en este proceso.',
          }),
        ),
      };
    }
    return resolveRole(role, 'ADMIN');
  }

  server.registerTool(
    'list_production_templates',
    {
      title: 'Listar plantillas de fabricacion',
      description:
        'Lista plantillas de fabricacion mediante REST (GET /templates). Solo lectura; opcionalmente con sus etapas. ' +
        'Rol requerido: TemplatesRead (todos los roles QA). Errores: forbidden, backend_unreachable, timeout.',
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        q: z.string().max(320).optional().describe('Filtro por nombre de plantilla.'),
        includeStages: z.boolean().optional().describe('Si es true, consulta el detalle de cada plantilla (GET /templates/:id) con sus etapas y pesos.'),
        role: roleParam,
      },
    },
    async ({ q, includeStages, role }) => {
      try {
        const params: Record<string, string> = {};
        if (q !== undefined && q.length > 0) params['q'] = q;
        const templates = (await api.getJson(resolveRole(role), '/templates', params)) as Array<{ id: string; name: string; description?: string | null }>;
        if (includeStages !== true) {
          return textResult(templates);
        }
        const detailed = await Promise.all(
          templates.map(async (t) => ({
            ...t,
            stages: await api.getJson(resolveRole(role), `/templates/${t.id}`),
          })),
        );
        return textResult(detailed);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  if (opts.writeEnabled) {
    server.registerTool(
      'create_project_item',
      {
        title: 'Crear partida',
        description:
          `Crea una partida de proyecto mediante REST (POST /projects/:projectId/items). ${productionWriteDesc} ` +
          'Si se indica templateId, el backend copia las etapas de la plantilla a la partida; cambios posteriores de la plantilla no alteran partidas existentes. ' +
          'weight es peso relativo entero positivo (>=1); el avance ponderado lo calcula el backend. ' +
          'Errores: forbidden, not_found si proyecto/plantilla inexistente, conflict si proyecto no admite partidas, timeout indeterminado (no se reintenta).',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
        inputSchema: {
          projectId: z.string().uuid().describe('UUID del proyecto al que pertenece la partida.'),
          name: z.string().min(1).max(200).describe('Nombre de la partida (1-200).'),
          description: z.string().optional().describe('Descripcion (opcional).'),
          weight: z.number().int().min(1).optional().describe('Peso relativo de la partida (entero >=1, por defecto 1).'),
          templateId: z.string().uuid().optional().describe('UUID de plantilla cuyas etapas se copian (opcional).'),
          role: roleParam,
        },
      },
      async ({ projectId, name, description, weight, templateId, role }) => {
        const selected = requireProductionWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          const item = await api.postJson(selected, `/projects/${projectId}/items`, { name, description, weight, templateId });
          return textResult(item);
        } catch (error) {
          return errorResult(error);
        }
      },
    );
  }

  server.registerTool(
    'list_project_items',
    {
      title: 'Listar partidas',
      description:
        'Lista las partidas de un proyecto mediante REST (GET /projects/:projectId/items) con su avance ponderado calculado por el backend. ' +
        'Solo lectura. Rol requerido: ProductionRead (todos los roles QA). Las partidas canceladas aparecen excluidas del avance del proyecto. ' +
        'Errores: forbidden, not_found, invalid_params.',
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        projectId: z.string().uuid().describe('UUID del proyecto.'),
        role: roleParam,
      },
    },
    async ({ projectId, role }) => {
      try {
        const items = await api.getJson(resolveRole(role), `/projects/${projectId}/items`);
        return textResult(items);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'list_project_stages',
    {
      title: 'Listar etapas de partida',
      description:
        'Lista las etapas de una partida ordenadas por posicion mediante REST (GET /items/:itemId/stages). ' +
        'Solo lectura; incluye estado (PENDING/IN_PROGRESS/BLOCKED/COMPLETED/SKIPPED), avance y motivo de bloqueo/omision. ' +
        'Rol requerido: ProductionRead. Errores: forbidden, not_found si la partida no existe.',
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        itemId: z.string().uuid().describe('UUID de la partida.'),
        role: roleParam,
      },
    },
    async ({ itemId, role }) => {
      try {
        const stages = await api.getJson(resolveRole(role), `/items/${itemId}/stages`);
        return textResult(stages);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  if (opts.writeEnabled) {
    server.registerTool(
      'update_stage_progress',
      {
        title: 'Registrar avance de etapa',
        description:
          `Registra avance manual 0-100 de una etapa mediante REST (POST /stages/:stageId/progress). ${productionWriteDesc} ` +
          'El estado ordinario se deriva en el backend (0=PENDING, 100=COMPLETED, intermedio=IN_PROGRESS). ' +
          'Completar (100) exige que las tareas requeridas esten DONE; el backend rechaza en caso contrario. ' +
          'Errores: forbidden, conflict por reglas de fabricacion (tareas pendientes, etapa bloqueada/omitida o proyecto no activo), timeout indeterminado.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
        inputSchema: {
          stageId: z.string().uuid().describe('UUID de la etapa.'),
          progress: z.number().int().min(0).max(100).describe('Avance entero 0-100.'),
          notes: z.string().max(500).optional().describe('Notas del registro de avance (opcional).'),
          role: roleParam,
        },
      },
      async ({ stageId, progress, notes, role }) => {
        const selected = requireProductionWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          const stage = await api.postJson(selected, `/stages/${stageId}/progress`, { progress, notes });
          return textResult(stage);
        } catch (error) {
          return errorResult(error);
        }
      },
    );

    server.registerTool(
      'transition_stage',
      {
        title: 'Cambiar estado de etapa',
        description:
          `Cambia el estado de una etapa mediante REST (POST /stages/:stageId/status) o la reabre (POST /stages/:stageId/reopen). ${productionWriteDesc} ` +
          'status admite PENDING, IN_PROGRESS, BLOCKED, COMPLETED, SKIPPED. BLOCKED y SKIPPED exigen reason (motivo obligatorio; el backend rechaza sin el). ' +
          'COMPLETED exige tareas DONE y avance 100; la reapertura (action=reopen) exige reason y reinicia avance a 0. ' +
          'Errores: forbidden, invalid_params (motivo ausente), conflict por transicion no permitida o proyecto no activo.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
        inputSchema: {
          stageId: z.string().uuid().describe('UUID de la etapa.'),
          status: z.enum(['PENDING', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED', 'SKIPPED']).optional().describe('Nuevo estado de la etapa. Requerido salvo action=reopen.'),
          reason: z.string().max(500).optional().describe('Motivo (obligatorio para BLOCKED y SKIPPED, y para reapertura).'),
          action: z.enum(['reopen']).optional().describe('Use reopen para reabrir una etapa COMPLETED/BLOCKED/SKIPPED con motivo; reinicia avance a 0.'),
          role: roleParam,
        },
      },
      async ({ stageId, status, reason, action, role }) => {
        const selected = requireProductionWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          if (action === 'reopen') {
            if (!reason || reason.length === 0) {
              return errorResult(
                new ApiCallError({
                  kind: 'invalid_params',
                  message: 'Reapertura de etapa exige reason (motivo obligatorio).',
                }),
              );
            }
            const stage = await api.postJson(selected, `/stages/${stageId}/reopen`, { reason });
            return textResult(stage);
          }
          if (status === undefined) {
            return errorResult(
              new ApiCallError({
                kind: 'invalid_params',
                message: 'Indique status o action=reopen.',
              }),
            );
          }
          const stage = await api.postJson(selected, `/stages/${stageId}/status`, { status, reason });
          return textResult(stage);
        } catch (error) {
          return errorResult(error);
        }
      },
    );

    server.registerTool(
      'create_stage_task',
      {
        title: 'Crear tarea de etapa',
        description:
          `Crea una tarea en una etapa mediante REST (POST /stages/:stageId/tasks). ${productionWriteDesc} ` +
          'El backend rechaza tareas en etapas COMPLETED o SKIPPED. ' +
          'Errores: forbidden, conflict si etapa completada/omitida o proyecto no activo, not_found, timeout indeterminado.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
        inputSchema: {
          stageId: z.string().uuid().describe('UUID de la etapa.'),
          title: z.string().min(1).max(200).describe('Titulo de la tarea (1-200).'),
          description: z.string().optional().describe('Descripcion (opcional).'),
          dueDate: z.string().optional().describe('Fecha limite ISO (opcional).'),
          role: roleParam,
        },
      },
      async ({ stageId, title, description, dueDate, role }) => {
        const selected = requireProductionWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          const task = await api.postJson(selected, `/stages/${stageId}/tasks`, { title, description, dueDate });
          return textResult(task);
        } catch (error) {
          return errorResult(error);
        }
      },
    );

    server.registerTool(
      'update_stage_task',
      {
        title: 'Actualizar tarea',
        description:
          `Actualiza campos o estado de una tarea mediante REST (PATCH /tasks/:taskId o POST /tasks/:taskId/status). ${productionWriteDesc} ` +
          'status admite PENDING, IN_PROGRESS, DONE; DONE fija completed_at y es requisito para completar etapas con tareas requeridas. ' +
          'Errores: forbidden, conflict por proyecto no activo, not_found, invalid_params.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
        inputSchema: {
          taskId: z.string().uuid().describe('UUID de la tarea.'),
          title: z.string().min(1).max(200).optional().describe('Nuevo titulo (opcional).'),
          description: z.string().optional().describe('Nueva descripcion (opcional).'),
          dueDate: z.string().optional().describe('Nueva fecha limite ISO (opcional).'),
          status: z.enum(['PENDING', 'IN_PROGRESS', 'DONE']).optional().describe('Nuevo estado de la tarea (opcional).'),
          role: roleParam,
        },
      },
      async ({ taskId, title, description, dueDate, status, role }) => {
        const selected = requireProductionWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          if (status !== undefined) {
            const task = await api.postJson(selected, `/tasks/${taskId}/status`, { status });
            return textResult(task);
          }
          const task = await api.patchJson(selected, `/tasks/${taskId}`, { title, description, dueDate });
          return textResult(task);
        } catch (error) {
          return errorResult(error);
        }
      },
    );
  }

  server.registerTool(
    'list_stage_tasks',
    {
      title: 'Listar tareas de etapa',
      description:
        'Lista las tareas de una etapa mediante REST (GET /stages/:stageId/tasks). Solo lectura; ' +
        'incluye estado (PENDING/IN_PROGRESS/DONE) y completed_at. Rol requerido: ProductionRead. ' +
        'Errores: forbidden, not_found si la etapa no existe.',
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        stageId: z.string().uuid().describe('UUID de la etapa.'),
        role: roleParam,
      },
    },
    async ({ stageId, role }) => {
      try {
        const tasks = await api.getJson(resolveRole(role), `/stages/${stageId}/tasks`);
        return textResult(tasks);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  if (opts.writeEnabled) {
    server.registerTool(
      'transition_project',
      {
        title: 'Transicionar proyecto',
        description:
          `Cambia el estado de un proyecto mediante REST (POST /projects/:projectId/transition). ${productionWriteDesc} ` +
          'status admite DRAFT, ACTIVE, ON_HOLD, DELIVERED, CLOSED, CANCELLED. La entrega (DELIVERED) exige produccion completa ' +
          '(todas las etapas aplicables COMPLETED o SKIPPED); el backend valida y registra el evento de estado con actor. ' +
          'ON_HOLD, CANCELLED y CLOSURE exigen reason; el backend rechaza lo demas conforme al ADR-07. ' +
          'Errores: forbidden, conflict por transicion invalida (p.ej. entrega anticipada), invalid_params, timeout indeterminado.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
        inputSchema: {
          projectId: z.string().uuid().describe('UUID del proyecto.'),
          status: z.enum(['DRAFT', 'ACTIVE', 'ON_HOLD', 'DELIVERED', 'CLOSED', 'CANCELLED']).describe('Estado destino del proyecto.'),
          reason: z.string().max(500).optional().describe('Motivo (recomendado; exigido por el backend para ON_HOLD y CANCELLED).'),
          role: roleParam,
        },
      },
      async ({ projectId, status, reason, role }) => {
        const selected = requireProductionWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          const project = await api.postJson(selected, `/projects/${projectId}/transition`, { status, reason });
          return textResult(project);
        } catch (error) {
          return errorResult(error);
        }
      },
    );
  }

  // Lectura financiera: solo se habilita si el proceso tiene configurada una
  // identidad financiera autorizada (ADMIN o FINANCE). No hay fallback de
  // privilegios: un rol explicito sin permiso recibe el 403 real del backend.
  const financialIdentity = config.roleCredentials['ADMIN']
    ? 'ADMIN'
    : config.roleCredentials['FINANCE']
      ? 'FINANCE'
      : undefined;
  if (financialIdentity !== undefined) {
    server.registerTool(
      'get_financial_summary',
      {
        title: 'Resumen financiero',
        description:
          'Obtiene el resumen financiero consolidado de un proyecto mediante REST (GET /projects/:id/financial-summary, U07). ' +
          'Lectura con datos financieros: exige identidad con permiso ProjectsFinancial (ADMIN o FINANCE, ADR-03); ' +
          'se rechaza bajo SUPERVISOR o VIEWER con el 403 real del backend. Sin fallback a otra identidad. ' +
          'Errores: forbidden, identity_mismatch, not_found, invalid_params.',
        annotations: { readOnlyHint: true, openWorldHint: false },
        inputSchema: {
          projectId: z.string().uuid().describe('UUID del proyecto.'),
          role: z.enum(QA_ROLES).optional().describe(
            'Identidad QA para la lectura financiera. Por defecto, la identidad financiera configurada en el proceso. ' +
              'SUPERVISOR y VIEWER reciben el 403 real del backend (sin fallback).',
          ),
        },
      },
      async ({ projectId, role }) => {
        const selected = role ?? financialIdentity;
        try {
          const summary = await api.getJson(selected, `/projects/${projectId}/financial-summary`);
          return textResult(summary);
        } catch (error) {
          return errorResult(error);
        }
      },
    );
  }

  // ---------- M03.2: herramientas de cobranza, gastos y finanzas ----------
  // Catálogo derivado exclusivamente de los contratos REST vigentes (U04,
  // U05, U07: payments / expenses / suppliers / expense-categories /
  // projects.updateFinancial). El MCP no recalcula ni duplica importes:
  // el backend es la unica fuente de verdad (ADR-04/07).
  // Idempotencia: clientRequestId es un UUID obligatorio provisto por el
  // cliente; el MCP nunca genera una clave nueva en reintentos.

  const financeWriteDesc =
    'MODIFICA DATOS. Solo disponible con escritura habilitada en la configuracion del proceso. ' +
    'Sin fallback de privilegios: cada rol especificado recibe el 403 real del backend (ADR-03).';

  const money = z.string().regex(/^\d+(\.\d{1,2})?$/).describe('String decimal no negativo con maximo dos decimales.');
  const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Fecha operativa YYYY-MM-DD (no futura).');

  /** Guard compartido de mutaciones financieras: Write Guard + rol autorizado. */
  function requireFinanceWrite(role: QaRole | undefined): QaRole | { error: ReturnType<typeof errorResult> } {
    if (!config.writeEnabled) {
      return {
        error: errorResult(
          new ApiCallError({
            kind: 'forbidden',
            message: 'Escritura deshabilitada: las herramientas de mutacion no estan habilitadas en este proceso.',
          }),
        ),
      };
    }
    return resolveRole(role, 'ADMIN');
  }

  function optionalFields<T extends object>(body: T, fields: Array<[string, unknown]>): T {
    for (const [key, value] of fields) {
      if (value !== undefined) {
        (body as Record<string, unknown>)[key] = value;
      }
    }
    return body;
  }

  // ---------- Catálogos (lectura) ----------
  server.registerTool(
    'list_expense_categories',
    {
      title: 'Listar categorias de gastos',
      description:
        'Lista el catalogo de categorias de gastos mediante REST (GET /expense-categories). Solo lectura. ' +
        'Rol requerido: ExpenseCategoriesRead (ADMIN, FINANCE y SUPERVISOR). Errores: forbidden, backend_unreachable.',
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: { role: roleParam },
    },
    async ({ role }) => {
      try {
        const categories = await api.getJson(resolveRole(role, 'ADMIN'), '/expense-categories');
        return textResult(categories);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'list_suppliers',
    {
      title: 'Listar proveedores',
      description:
        'Lista el catalogo de proveedores mediante REST (GET /suppliers, con filtro q opcional). Solo lectura. ' +
        'Rol requerido: SuppliersRead (ADMIN, FINANCE y SUPERVISOR). Errores: forbidden, backend_unreachable.',
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        q: z.string().max(320).optional().describe('Filtro por nombre de proveedor.'),
        role: roleParam,
      },
    },
    async ({ q, role }) => {
      try {
        const params: Record<string, string> = {};
        if (q !== undefined && q.length > 0) params['q'] = q;
        const suppliers = await api.getJson(resolveRole(role, 'ADMIN'), '/suppliers', params);
        return textResult(suppliers);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  // ---------- Cobranza ----------
  if (opts.writeEnabled) {
    server.registerTool(
      'register_payment',
      {
        title: 'Registrar cobro',
        description:
          `Registra un cobro de proyecto mediante REST (POST /projects/:projectId/payments, U04). ${financeWriteDesc} ` +
          'Rol requerido: PaymentsWrite (ADMIN o FINANCE). Idempotente por clientRequestId: al repetir la misma clave ' +
          'con el mismo contenido el backend devuelve el movimiento existente con replay=true (sin duplicacion); ' +
          'con contenido diferente devuelve conflicto. Proporcione SIEMPRE la misma clientRequestId en reintentos; ' +
          'ante timeout indeterminado la operacion NO se reintenta automaticamente. ' +
          'El backend rechaza cobros superiores al saldo pendiente. ' +
          'Errores: forbidden, invalid_params, conflict (sobrepago o clave reutilizada con otro payload), timeout.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: {
          projectId: z.string().uuid().describe('UUID del proyecto al que se aplica el cobro.'),
          clientRequestId: z.string().uuid().describe('Clave de idempotencia (UUID); reutilice la misma en reintentos.'),
          amount: money.describe('Importe bruto recibido.'),
          paidOn: date.describe('Fecha operativa del cobro.'),
          method: z.enum(['TRANSFER', 'CASH', 'CARD', 'OTHER']).describe('Metodo de pago.'),
          reference: z.string().max(200).optional().describe('Referencia (opcional).'),
          notes: z.string().optional().describe('Notas (opcional).'),
          role: roleParam,
        },
      },
      async ({ projectId, clientRequestId, amount, paidOn, method, reference, notes, role }) => {
        const selected = requireFinanceWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          const { data, httpStatus } = await api.postJsonWithStatus(selected, `/projects/${projectId}/payments`, {
            clientRequestId, amount, paidOn, method, reference, notes,
          });
          const result = data as { replayed?: boolean };
          return textResult({ ...result, replay: httpStatus === 200 });
        } catch (error) {
          return errorResult(error);
        }
      },
    );
  }

  server.registerTool(
    'list_payments',
    {
      title: 'Listar cobros',
      description:
        'Lista los cobros de un proyecto mediante REST (GET /projects/:projectId/payments) con filtros from/to ' +
        'y voided ("true"|"false"). Solo lectura; incluye anulados con su motivo cuando voided no filtra. ' +
        'Rol requerido: PaymentsRead (ADMIN o FINANCE); SUPERVISOR y VIEWER reciben el 403 real. ' +
        'Errores: forbidden, not_found, invalid_params.',
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        projectId: z.string().uuid().describe('UUID del proyecto.'),
        from: date.optional().describe('Desde paid_on, inclusive (opcional).'),
        to: date.optional().describe('Hasta paid_on, inclusive (opcional).'),
        voided: z.enum(['true', 'false']).optional().describe('Filtra por vigencia; ausente incluye todos.'),
        role: roleParam,
      },
    },
    async ({ projectId, from, to, voided, role }) => {
      try {
        const params: Record<string, string> = {};
        if (from !== undefined) params['from'] = from;
        if (to !== undefined) params['to'] = to;
        if (voided !== undefined) params['voided'] = voided;
        const payments = await api.getJson(resolveRole(role, 'ADMIN'), `/projects/${projectId}/payments`, params);
        return textResult(payments);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  if (opts.writeEnabled) {
    server.registerTool(
      'void_payment',
      {
        title: 'Anular cobro',
        description:
          `Anula un cobro mediante REST (POST /payments/:id/void, U04). ${financeWriteDesc} ` +
          'Rol requerido: PaymentsVoid (ADMIN o FINANCE). Motivo obligatorio (1-500); el backend conserva el ' +
          'movimiento original con trazabilidad (anulacion, nunca eliminacion fisica). Sin idempotencia: ' +
          'anular dos veces el mismo cobro genera conflicto. ' +
          'Errores: forbidden, invalid_params (motivo ausente), conflict (cobro ya anulado), timeout.',
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
        inputSchema: {
          paymentId: z.string().uuid().describe('UUID del cobro a anular.'),
          reason: z.string().min(1).max(500).describe('Motivo de la anulacion (obligatorio).'),
          role: roleParam,
        },
      },
      async ({ paymentId, reason, role }) => {
        const selected = requireFinanceWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          const payment = await api.postJson(selected, `/payments/${paymentId}/void`, { reason });
          return textResult(payment);
        } catch (error) {
          return errorResult(error);
        }
      },
    );
  }

  // ---------- Gastos ----------
  if (opts.writeEnabled) {
    server.registerTool(
      'create_expense_category',
      {
        title: 'Crear categoria de gasto',
        description:
          `Crea una categoria de gastos mediante REST (POST /expense-categories, U05). ${financeWriteDesc} ` +
          'Rol requerido: ExpenseCategoriesWrite (solo ADMIN). Sin idempotencia: nombres duplicados pueden ' +
          'generar conflicto segun backend. Errores: forbidden, invalid_params, conflict.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
        inputSchema: {
          name: z.string().min(1).max(200).describe('Nombre de la categoria (1-200).'),
          role: roleParam,
        },
      },
      async ({ name, role }) => {
        const selected = requireFinanceWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          const category = await api.postJson(selected, '/expense-categories', { name });
          return textResult(category);
        } catch (error) {
          return errorResult(error);
        }
      },
    );

    server.registerTool(
      'create_supplier',
      {
        title: 'Crear proveedor',
        description:
          `Crea un proveedor mediante REST (POST /suppliers, U05). ${financeWriteDesc} ` +
          'Rol requerido: SuppliersWrite (ADMIN o FINANCE). Sin idempotencia declarada en el contrato. ' +
          'Errores: forbidden, invalid_params, timeout.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
        inputSchema: {
          name: z.string().min(1).max(200).describe('Nombre del proveedor (1-200).'),
          contactName: z.string().max(200).optional().describe('Contacto (opcional).'),
          email: z.string().max(320).optional().describe('Correo de contacto (opcional).'),
          phone: z.string().max(50).optional().describe('Telefono (opcional).'),
          role: roleParam,
        },
      },
      async ({ name, contactName, email, phone, role }) => {
        const selected = requireFinanceWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          const supplier = await api.postJson(selected, '/suppliers', { name, contactName, email, phone });
          return textResult(supplier);
        } catch (error) {
          return errorResult(error);
        }
      },
    );

    server.registerTool(
      'register_expense',
      {
        title: 'Registrar gasto',
        description:
          `Registra un gasto de proyecto mediante REST (POST /projects/:projectId/expenses, U05). ${financeWriteDesc} ` +
          'Rol requerido: ExpensesWrite (ADMIN, FINANCE o SUPERVISOR). Idempotente por clientRequestId: misma clave y ' +
          'mismo contenido devuelve el registro existente con replay=true; misma clave con contenido diferente, conflicto. ' +
          'Proporcione SIEMPRE la misma clientRequestId en reintentos; ante timeout indeterminado no se reintenta. ' +
          'Importes como strings decimales. El costo directo reconoce netAmount + nonRecoverableTax (ADR-07); ' +
          'la parte recuperable del impuesto (taxAmount - nonRecoverableTax) no entra al costo directo. ' +
          'No calcule derivados: el backend es la fuente de verdad. ' +
          'Errores: forbidden, invalid_params, conflict (clave reutilizada con otro payload o partida de otro proyecto), timeout.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        inputSchema: {
          projectId: z.string().uuid().describe('UUID del proyecto al que pertenece el gasto.'),
          clientRequestId: z.string().uuid().describe('Clave de idempotencia (UUID); reutilice la misma en reintentos.'),
          categoryId: z.string().uuid().describe('UUID de la categoria de gasto.'),
          description: z.string().min(1).max(500).describe('Descripcion del gasto (1-500).'),
          netAmount: money.describe('Importe neto sin impuesto.'),
          taxAmount: money.describe('Impuesto registrado (total).'),
          nonRecoverableTax: money.optional().describe('Impuesto no recuperable, entre 0 y taxAmount; solo esta parte entra al costo directo (opcional).'),
          incurredOn: date.describe('Fecha operativa del gasto incurrido.'),
          paidOn: date.optional().describe('Fecha de pago total (opcional; marca el gasto como pagado al crearse).'),
          supplierId: z.string().uuid().optional().describe('UUID del proveedor (opcional).'),
          itemId: z.string().uuid().optional().describe('UUID de la partida del mismo proyecto (opcional).'),
          reference: z.string().max(200).optional().describe('Referencia (opcional).'),
          role: roleParam,
        },
      },
      async ({ projectId, clientRequestId, categoryId, description, netAmount, taxAmount, nonRecoverableTax, incurredOn, paidOn, supplierId, itemId, reference, role }) => {
        const selected = requireFinanceWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          const body = optionalFields(
            { clientRequestId, categoryId, description, netAmount, taxAmount, incurredOn } as Record<string, unknown>,
            [['nonRecoverableTax', nonRecoverableTax], ['paidOn', paidOn], ['supplierId', supplierId], ['itemId', itemId], ['reference', reference]],
          );
          const { data, httpStatus } = await api.postJsonWithStatus(selected, `/projects/${projectId}/expenses`, body);
          const result = data as { replayed?: boolean };
          return textResult({ ...result, replay: httpStatus === 200 });
        } catch (error) {
          return errorResult(error);
        }
      },
    );
  }

  server.registerTool(
    'list_expenses',
    {
      title: 'Listar gastos',
      description:
        'Lista los gastos de un proyecto mediante REST (GET /projects/:projectId/expenses) con totales de gastos ' +
        'vigentes (totalNet, totalTax, totalRecoverableTax, totalNonRecoverableTax, directCost, totalPaid, totalPending). ' +
        'Filtros from/to, paid, voided y paginacion. Solo lectura. ' +
        'Rol requerido: ExpensesRead (ADMIN o FINANCE); SUPERVISOR y VIEWER reciben el 403 real. ' +
        'Errores: forbidden, not_found, invalid_params.',
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        projectId: z.string().uuid().describe('UUID del proyecto.'),
        from: date.optional().describe('Desde incurred_on, inclusive (opcional).'),
        to: date.optional().describe('Hasta incurred_on, inclusive (opcional).'),
        paid: z.enum(['true', 'false']).optional().describe('Filtra por pagado (opcional).'),
        voided: z.enum(['true', 'false']).optional().describe('Filtra por anulado (opcional).'),
        role: roleParam,
      },
    },
    async ({ projectId, from, to, paid, voided, role }) => {
      try {
        const params: Record<string, string> = {};
        if (from !== undefined) params['from'] = from;
        if (to !== undefined) params['to'] = to;
        if (paid !== undefined) params['paid'] = paid;
        if (voided !== undefined) params['voided'] = voided;
        const expenses = await api.getJson(resolveRole(role, 'ADMIN'), `/projects/${projectId}/expenses`, params);
        return textResult(expenses);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    'get_expense',
    {
      title: 'Detalle de gasto',
      description:
        'Obtiene el detalle de un gasto mediante REST (GET /expenses/:id). Solo lectura. ' +
        'Rol requerido: ADMIN o FINANCE; SUPERVISOR solo puede consultar su propio registro (ExpensesReadOwn, ADR-03); ' +
        'VIEWER recibe el 403 real. Errores: forbidden, not_found.',
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        expenseId: z.string().uuid().describe('UUID del gasto.'),
        role: roleParam,
      },
    },
    async ({ expenseId, role }) => {
      try {
        const expense = await api.getJson(resolveRole(role, 'ADMIN'), `/expenses/${expenseId}`);
        return textResult(expense);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  if (opts.writeEnabled) {
    server.registerTool(
      'mark_expense_paid',
      {
        title: 'Marcar gasto pagado',
        description:
          `Marca el pago total de un gasto mediante REST (POST /expenses/:id/mark-paid, U05). ${financeWriteDesc} ` +
          'Rol requerido: ExpensesPay (ADMIN o FINANCE). No modifica importes ni duplica costo: solo fija paidOn. ' +
          'El gasto debe estar vigente y pendiente de pago; el backend rechaza lo demas. Sin idempotencia declarada. ' +
          'Errores: forbidden, invalid_params, conflict (ya pagado, anulado o fecha invalida), timeout.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
        inputSchema: {
          expenseId: z.string().uuid().describe('UUID del gasto.'),
          paidOn: date.describe('Fecha de pago total; no futura ni anterior al gasto.'),
          role: roleParam,
        },
      },
      async ({ expenseId, paidOn, role }) => {
        const selected = requireFinanceWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          const expense = await api.postJson(selected, `/expenses/${expenseId}/mark-paid`, { paidOn });
          return textResult(expense);
        } catch (error) {
          return errorResult(error);
        }
      },
    );

    server.registerTool(
      'void_expense',
      {
        title: 'Anular gasto',
        description:
          `Anula un gasto mediante REST (POST /expenses/:id/void, U05). ${financeWriteDesc} ` +
          'Rol requerido: ExpensesVoid (ADMIN o FINANCE). Motivo obligatorio (1-500); el backend conserva el registro ' +
          'original con trazabilidad (anulacion, nunca eliminacion fisica). Anular dos veces genera conflicto. ' +
          'Errores: forbidden, invalid_params (motivo ausente), conflict (ya anulado), timeout.',
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
        inputSchema: {
          expenseId: z.string().uuid().describe('UUID del gasto a anular.'),
          reason: z.string().min(1).max(500).describe('Motivo de la anulacion (obligatorio).'),
          role: roleParam,
        },
      },
      async ({ expenseId, reason, role }) => {
        const selected = requireFinanceWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          const expense = await api.postJson(selected, `/expenses/${expenseId}/void`, { reason });
          return textResult(expense);
        } catch (error) {
          return errorResult(error);
        }
      },
    );
  }

  // ---------- Finanzas del proyecto ----------
  if (opts.writeEnabled) {
    server.registerTool(
      'update_project_financial',
      {
        title: 'Actualizar finanzas del proyecto',
        description:
          `Actualiza precio, IVA, presupuesto o estimacion de costo restante mediante REST (PATCH /projects/:id/financial, U07). ` +
          `${financeWriteDesc} Rol requerido: ProjectsFinancial (ADMIN o FINANCE). Importes como strings decimales; ` +
          'null en budgetAmount o remainingCostEstimate significa "desconocido" (nunca cero). Audita cambios con actor. ' +
          'Errores: forbidden, invalid_params, conflict (proyecto cerrado/cancelado), timeout.',
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
        inputSchema: {
          projectId: z.string().uuid().describe('UUID del proyecto.'),
          saleAmount: money.optional().describe('Nueva venta neta (opcional).'),
          saleTax: money.optional().describe('Nuevo IVA de venta (opcional).'),
          budgetAmount: money.nullable().optional().describe('Nuevo presupuesto; null lo desconoce (opcional).'),
          remainingCostEstimate: money.nullable().optional().describe('Nueva estimacion de costo restante; null la desconoce (opcional).'),
          role: roleParam,
        },
      },
      async ({ projectId, saleAmount, saleTax, budgetAmount, remainingCostEstimate, role }) => {
        const selected = requireFinanceWrite(role);
        if (typeof selected !== 'string') return selected.error;
        try {
          const body = optionalFields(
            {} as Record<string, unknown>,
            [['saleAmount', saleAmount], ['saleTax', saleTax], ['budgetAmount', budgetAmount], ['remainingCostEstimate', remainingCostEstimate]],
          );
          const project = await api.patchJson(selected, `/projects/${projectId}/financial`, body);
          return textResult(project);
        } catch (error) {
          return errorResult(error);
        }
      },
    );
  }
}
