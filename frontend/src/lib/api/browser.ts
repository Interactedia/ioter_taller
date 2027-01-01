"use client";

/** Cliente del navegador hacia el BFF (mismo origen). Adjunta el header CSRF en mutaciones. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    /** Detalles seguros del backend (validación por campo). */
    public details?: unknown,
  ) {
    super(message);
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.method && init.method !== "GET") {
    const csrf = await loadCsrfToken();
    if (csrf) headers.set("x-ioter-csrf", csrf);
  }
  if (init.body && !(init.body instanceof FormData)) headers.set("content-type", "application/json");

  const response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  if (!response.ok) throw await errorFrom(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Lee el cuerpo de error del BFF conservando código, mensaje y detalles. */
async function errorFrom(response: Response): Promise<ApiError> {
  let code = "UNEXPECTED";
  let message = "Error inesperado";
  let details: unknown;
  try {
    const body = (await response.json()) as { code?: string; message?: string; details?: unknown };
    if (body.code) code = body.code;
    if (body.message) message = body.message;
    details = body.details;
  } catch {
    /* respuesta sin JSON */
  }
  return new ApiError(response.status, code, message, details);
}

let csrfToken: string | null = null;

async function loadCsrfToken(): Promise<string | null> {
  if (csrfToken) return csrfToken;
  try {
    const response = await fetch("/api/auth/csrf", { credentials: "same-origin" });
    if (!response.ok) return null;
    const body = (await response.json()) as { token?: string };
    csrfToken = body.token ?? null;
    return csrfToken;
  } catch {
    return null;
  }
}

export function clearCsrfToken(): void {
  csrfToken = null;
}

export interface MeUser {
  id: string;
  email: string;
  name: string;
  role: "ADMIN" | "SUPERVISOR" | "FINANCE" | "VIEWER";
  active: boolean;
}

export const browserApi = {
  login: (email: string, password: string) =>
    request<{ ok: true }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  logout: () => request<{ ok: true; logoutConfirmed: boolean }>("/api/auth/logout", { method: "POST" }),
  me: () => request<{ authenticated: boolean; user?: MeUser }>("/api/auth/me"),
  customers: {
    list: (query = "") => request<unknown>(`/api/customers${query}`),
    projectCounts: () => request<unknown>(`/api/customers/project-counts`),
    get: (id: string) => request<unknown>(`/api/customers/${id}`),
    create: (input: unknown) =>
      request<unknown>("/api/customers", { method: "POST", body: JSON.stringify(input) }),
    update: (id: string, input: unknown) =>
      request<unknown>(`/api/customers/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  },
  projects: {
    list: (query = "") => request<unknown>(`/api/projects${query}`),
    get: (id: string) => request<unknown>(`/api/projects/${id}`),
    create: (input: unknown) =>
      request<unknown>("/api/projects", { method: "POST", body: JSON.stringify(input) }),
    // Edición general: solo campos operativos (name/description/fechas).
    update: (id: string, input: unknown) =>
      request<unknown>(`/api/projects/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
    // Edición financiera: endpoint dedicado; el backend aplica ProjectsFinancial.
    updateFinancial: (id: string, input: unknown) =>
      request<unknown>(`/api/projects/${id}`, { method: "PUT", body: JSON.stringify(input) }),
    financialSummary: (id: string) => request<unknown>(`/api/projects/${id}/financial-summary`),
    transition: (id: string, input: { status: string; reason?: string }) =>
      request<unknown>(`/api/projects/${id}/transition`, { method: "POST", body: JSON.stringify(input) }),
    statusEvents: (id: string) => request<unknown>(`/api/projects/${id}/status-events`),
  },
  expenseCatalogs: {
    list: (catalog: "suppliers" | "categories") => request<unknown>(`/api/expense-catalogs/${catalog}`),
  },
  finance: {
    listPayments: (projectId: string) => request<unknown>(`/api/projects/${projectId}/payments`),
    createPayment: (projectId: string, input: unknown) =>
      request<unknown>(`/api/projects/${projectId}/payments`, { method: "POST", body: JSON.stringify(input) }),
    voidPayment: (id: string, input: { reason: string }) =>
      request<unknown>(`/api/payments/${id}/void`, { method: "POST", body: JSON.stringify(input) }),
    listExpenses: (projectId: string) => request<unknown>(`/api/projects/${projectId}/expenses`),
    createExpense: (projectId: string, input: unknown) =>
      request<{id:string}>(`/api/projects/${projectId}/expenses`, { method: "POST", body: JSON.stringify(input) }),
    markExpensePaid: (id: string, input: { paidOn: string; clientRequestId?:string; treasuryAccountId?: string }) =>
      request<unknown>(`/api/expenses/${id}`, { method: "POST", body: JSON.stringify(input) }),
    voidExpense: (id: string, input: { reason: string }) =>
      request<unknown>(`/api/expenses/${id}`, { method: "POST", body: JSON.stringify(input) }),
  },
  workers: {
    list: (query = "") => request<unknown>(`/api/workers${query}`),
    get: (id: string) => request<unknown>(`/api/workers/${id}`),
    create: (input: unknown) =>
      request<unknown>("/api/workers", { method: "POST", body: JSON.stringify(input) }),
    update: (id: string, input: unknown) =>
      request<unknown>(`/api/workers/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
    deactivate: (id: string) =>
      request<unknown>(`/api/workers/${id}/deactivate`, { method: "POST" }),
    listRates: (id: string) => request<unknown>(`/api/workers/${id}/rates`),
    createRate: (id: string, input: { effectiveFrom: string; hourlyRate: string }) =>
      request<unknown>(`/api/workers/${id}/rates`, { method: "POST", body: JSON.stringify(input) }),
    listTimeEntries: (id: string, query = "") => request<unknown>(`/api/workers/${id}/time-entries${query}`),
  },
  timeEntries: {
    listByProject: (projectId: string, query = "") =>
      request<unknown>(`/api/projects/${projectId}/time-entries${query}`),
    create: (projectId: string, input: unknown) =>
      request<unknown>(`/api/projects/${projectId}/time-entries`, { method: "POST", body: JSON.stringify(input) }),
    void: (id: string, input: { reason: string }) =>
      request<unknown>(`/api/time-entries/${id}/void`, { method: "POST", body: JSON.stringify(input) }),
  },
  templates: {
    list: () => request<unknown>("/api/templates?active=true"),
    listAll: () => request<unknown>("/api/templates"),
    create: (input: unknown) =>
      request<unknown>("/api/templates/create", { method: "POST", body: JSON.stringify(input) }),
    update: (id: string, input: unknown) =>
      request<unknown>(`/api/templates/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
    replaceStages: (id: string, input: unknown) =>
      request<unknown>(`/api/templates/${id}/stages`, { method: "PUT", body: JSON.stringify(input) }),
    archive: (id: string) => request<unknown>(`/api/templates/${id}/archive`, { method: "POST" }),
  },
  users: {
    list: (query = "") => request<unknown>(`/api/users${query}`),
    get: (id: string) => request<unknown>(`/api/users/${id}`),
    create: (input: unknown) =>
      request<unknown>("/api/users", { method: "POST", body: JSON.stringify(input) }),
    update: (id: string, input: unknown) =>
      request<unknown>(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
    deactivate: (id: string) => request<unknown>(`/api/users/${id}/deactivate`, { method: "POST" }),
    resetPassword: (id: string, newPassword: string) =>
      request<{ revokedSessions: number }>(`/api/users/${id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ newPassword }),
      }),
  },
  suppliers: {
    list: (query = "") => request<unknown>(`/api/suppliers${query}`),
    create: (input: unknown) =>
      request<unknown>("/api/suppliers", { method: "POST", body: JSON.stringify(input) }),
    update: (id: string, input: unknown) =>
      request<unknown>(`/api/suppliers/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
    archive: (id: string) => request<unknown>(`/api/suppliers/${id}/archive`, { method: "POST" }),
  },
  expenseCategories: {
    list: (query = "") => request<unknown>(`/api/expense-categories${query}`),
    create: (input: unknown) =>
      request<unknown>("/api/expense-categories", { method: "POST", body: JSON.stringify(input) }),
    update: (id: string, input: unknown) =>
      request<unknown>(`/api/expense-categories/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
    archive: (id: string) => request<unknown>(`/api/expense-categories/${id}/archive`, { method: "POST" }),
  },
  account: {
    changePassword: (currentPassword: string, newPassword: string) =>
      request<{ ok: boolean }>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
  },
  dashboard: {
    executive: (period: string) => request<unknown>("/api/dashboard/executive" + (period ? "?period=" + encodeURIComponent(period) : "")),
    operations: () => request<unknown>("/api/dashboard/operations"),
    finance: (query = "") => request<unknown>(`/api/dashboard/finance${query}`),
    workforce: (query = "") => request<unknown>(`/api/dashboard/workforce${query}`),
    projectSeries: (query = "") => request<unknown>(`/api/dashboard/project-series${query}`),
  },
  documents: {
    list: (projectId: string, query = "") =>
      request<unknown>(`/api/projects/${projectId}/documents${query}`),
    // Subida multipart: sin content-type JSON; FormData fija su propio boundary.
    upload: async (projectId: string, form: FormData): Promise<unknown> => {
      const headers = new Headers();
      const csrf = await loadCsrfToken();
      if (csrf) headers.set("x-ioter-csrf", csrf);
      const response = await fetch(`/api/projects/${projectId}/documents`, {
        method: "POST",
        body: form,
        headers,
        credentials: "same-origin",
      });
      if (!response.ok) throw await errorFrom(response);
      return (await response.json()) as unknown;
    },
    delete: (id: string, reason: string) =>
      request<unknown>(`/api/documents/${id}`, { method: "DELETE", body: JSON.stringify({ reason }) }),
  },
  production: {
    listItems: (projectId: string) => request<unknown>(`/api/projects/${projectId}/items`),
    createItem: (projectId: string, input: unknown) =>
      request<unknown>(`/api/projects/${projectId}/items`, { method: "POST", body: JSON.stringify(input) }),
    updateItem: (id: string, input: unknown) =>
      request<unknown>(`/api/items/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
    cancelItem: (id: string, input: { reason: string }) =>
      request<unknown>(`/api/items/${id}`, { method: "POST", body: JSON.stringify(input) }),
    listStages: (itemId: string) => request<unknown>(`/api/items/${itemId}/stages`),
    createStage: (itemId: string, input: unknown) =>
      request<unknown>(`/api/items/${itemId}/stages`, { method: "POST", body: JSON.stringify(input) }),
    updateStage: (id: string, input: unknown) =>
      request<unknown>(`/api/stages/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
    setStageProgress: (id: string, input: { progress: number }) =>
      request<unknown>(`/api/stages/${id}?action=progress`, { method: "POST", body: JSON.stringify(input) }),
    setStageStatus: (id: string, input: { status: string; reason?: string }) =>
      request<unknown>(`/api/stages/${id}?action=status`, { method: "POST", body: JSON.stringify(input) }),
    reopenStage: (id: string, input: { reason: string }) =>
      request<unknown>(`/api/stages/${id}?action=reopen`, { method: "POST", body: JSON.stringify(input) }),
    listTasks: (stageId: string) => request<unknown>(`/api/stages/${stageId}/tasks`),
    createTask: (stageId: string, input: unknown) =>
      request<unknown>(`/api/stages/${stageId}/tasks`, { method: "POST", body: JSON.stringify(input) }),
    updateTask: (id: string, input: unknown) =>
      request<unknown>(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
    setTaskStatus: (id: string, input: { status: string }) =>
      request<unknown>(`/api/tasks/${id}`, { method: "PUT", body: JSON.stringify(input) }),
  },
};
