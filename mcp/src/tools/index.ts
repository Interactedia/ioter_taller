import { z } from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ApiClient } from '../api-client.js';
import { ApiCallError } from '../api-client.js';
import type { McpConfig } from '../config.js';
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
      },
    },
    async ({ page, limit, q }) => {
      try {
        const params: Record<string, string> = {};
        if (page !== undefined) params['page'] = String(page);
        if (limit !== undefined) params['limit'] = String(limit);
        if (q !== undefined && q.length > 0) params['q'] = q;
        const body = (await api.getJson('/projects', params)) as {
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
      },
    },
    async ({ projectId }) => {
      try {
        const project = await api.getJson(`/projects/${projectId}`);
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
      },
    },
    async ({ page, limit, q }) => {
      try {
        const params: Record<string, string> = {};
        if (page !== undefined) params['page'] = String(page);
        if (limit !== undefined) params['limit'] = String(limit);
        if (q !== undefined && q.length > 0) params['q'] = q;
        const body = await api.getJson('/customers', params);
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
      },
    },
    async ({ customerId }) => {
      try {
        const customer = await api.getJson(`/customers/${customerId}`);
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
      },
    },
    async ({ name, email, phone, address, notes }) => {
      if (!config.writeEnabled) {
        return errorResult(
          new ApiCallError({
            kind: 'forbidden',
            message: 'Escritura deshabilitada: las herramientas de mutacion no estan habilitadas en este proceso.',
          }),
        );
      }
      try {
        const customer = await api.postJson('/customers', { name, email, phone, address, notes });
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
      },
    },
    async ({ customerId, name, saleAmount, saleTax, budgetAmount, remainingCostEstimate, startDate, dueDate, description }) => {
      if (!config.writeEnabled) {
        return errorResult(
          new ApiCallError({
            kind: 'forbidden',
            message: 'Escritura deshabilitada: las herramientas de mutacion no estan habilitadas en este proceso.',
          }),
        );
      }
      try {
        const project = await api.postJson('/projects', {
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

  if (opts.writeEnabled) {
  server.registerTool(
    'get_financial_summary',
    {
      title: 'Resumen financiero',
      description:
        'Obtiene el resumen financiero consolidado de un proyecto mediante REST (GET /projects/:id/financial-summary, U07). Solo lectura pero con datos financieros: exige identidad con permiso ProjectsFinancial (ADMIN/FINANCE); se rechaza bajo identidad VIEWER. ' +
        'Errores: forbidden bajo VIEWER o sin permiso, not_found, invalid_params.',
      annotations: { readOnlyHint: true, openWorldHint: false },
      inputSchema: {
        projectId: z.string().uuid().describe('UUID del proyecto.'),
      },
    },
    async ({ projectId }) => {
      if (!config.writeEnabled) {
        return errorResult(
          new ApiCallError({
            kind: 'forbidden',
            message:
              'Indisponible: esta herramienta expone importes y exige identidad con permiso projects:financial; habilitela con escritura en el proceso.',
          }),
        );
      }
      try {
        const summary = await api.getJsonPrivileged(`/projects/${projectId}/financial-summary`);
        return textResult(summary);
      } catch (error) {
        return errorResult(error);
      }
    },
  );
  }
}
