import "server-only";
import { z } from "zod";

/** Espejo estricto de los DTOs del backend; se eliminan propiedades desconocidas. */

const MONEY_RE = /^\d+(\.\d{1,2})?$/;
const money = z.string().regex(MONEY_RE, "Importe inválido (decimal no negativo)");
const optionalText = (max: number) => z.string().max(max).optional();

export const createCustomerSchema = z.strictObject({
  name: z.string().min(1).max(200),
  email: optionalText(320),
  phone: optionalText(50),
  address: optionalText(500),
  notes: z.string().optional(),
});

export const updateCustomerSchema = z.strictObject({
  name: z.string().min(1).max(200).optional(),
  email: optionalText(320),
  phone: optionalText(50),
  address: optionalText(500),
  notes: z.string().optional(),
});

export const createProjectSchema = z.strictObject({
  customerId: z.string().uuid(),
  name: z.string().min(1).max(200),
  description: z.string().optional(),
  saleAmount: money,
  saleTax: money,
  budgetAmount: money.optional(),
  remainingCostEstimate: money.optional(),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
});

export const updateProjectOperationalSchema = z.strictObject({
  name: z.string().min(1).max(200).optional(),
  description: z.string().optional(),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
});

export const updateProjectFinancialSchema = z.strictObject({
  saleAmount: money.optional(),
  saleTax: money.optional(),
  budgetAmount: money.optional(),
  remainingCostEstimate: money.optional(),
});

export const transitionProjectSchema = z.strictObject({
  status: z.enum(["DRAFT", "ACTIVE", "ON_HOLD", "DELIVERED", "CLOSED", "CANCELLED"]),
  reason: z.string().max(500).optional(),
});

// ---------- Producción (espejo de backend/src/production/dto/production.dto.ts) ----------

const positiveInt = z.number().int().min(1);
const reason = z.string().min(1).max(500);
const isoDate = z.string().min(8).max(10);

export const createItemSchema = z.strictObject({
  name: z.string().min(1).max(200),
  description: optionalText(500),
  weight: positiveInt.optional(),
  templateId: z.string().uuid().optional(),
});

export const updateItemSchema = z.strictObject({
  name: z.string().min(1).max(200).optional(),
  description: optionalText(500),
  weight: positiveInt.optional(),
});

export const cancelItemSchema = z.strictObject({ reason });

export const createStageSchema = z.strictObject({
  name: z.string().min(1).max(200),
  weight: positiveInt,
  plannedStart: isoDate.optional(),
  plannedEnd: isoDate.optional(),
  responsibleUserId: z.string().uuid().optional(),
});

export const updateStageSchema = z.strictObject({
  name: z.string().min(1).max(200).optional(),
  weight: positiveInt.optional(),
  plannedStart: isoDate.optional(),
  plannedEnd: isoDate.optional(),
  responsibleUserId: z.string().uuid().optional(),
  notes: optionalText(500),
});

export const setStageProgressSchema = z.strictObject({
  progress: z.number().int().min(0).max(100),
  notes: optionalText(500),
});

export const setStageStatusSchema = z.strictObject({
  status: z.enum(["PENDING", "IN_PROGRESS", "BLOCKED", "COMPLETED", "SKIPPED"]),
  reason: optionalText(500),
});

export const reopenStageSchema = z.strictObject({ reason });

export const createTaskSchema = z.strictObject({
  title: z.string().min(1).max(200),
  description: optionalText(500),
  responsibleUserId: z.string().uuid().optional(),
  dueDate: isoDate.optional(),
});

export const updateTaskSchema = z.strictObject({
  title: z.string().min(1).max(200).optional(),
  description: optionalText(500),
  responsibleUserId: z.string().uuid().optional(),
  dueDate: isoDate.optional(),
});

export const setTaskStatusSchema = z.strictObject({
  status: z.enum(["PENDING", "IN_PROGRESS", "DONE"]),
});

// ---------- Cobros (espejo de backend/src/payments/dto/payment.dto.ts) ----------
export const createPaymentSchema = z.strictObject({
  treasuryAccountId: z.string().uuid().optional(),
  clientRequestId: z.string().uuid(),
  amount: money,
  paidOn: isoDate,
  method: z.enum(["TRANSFER", "CASH", "CARD", "OTHER"]),
  reference: optionalText(200),
  notes: optionalText(500),
});
export const voidPaymentSchema = z.strictObject({ reason });

// ---------- Gastos (espejo de backend/src/expenses/dto/expense.dto.ts) ----------
export const createExpenseSchema = z.strictObject({
  receiptType:z.enum(["INVOICE","TICKET","NONE"]).optional(),
  treasuryAccountId: z.string().uuid().optional(), dueDate: isoDate.optional(),
  clientRequestId: z.string().uuid(),
  categoryId: z.string().uuid(),
  description: z.string().min(1).max(500),
  netAmount: money,
  taxAmount: money,
  nonRecoverableTax: money.optional(),
  incurredOn: isoDate,
  paidOn: isoDate.optional(),
  supplierId: z.string().uuid().optional(),
  itemId: z.string().uuid().optional(),
  reference: optionalText(200),
});
export const markExpensePaidSchema = z.strictObject({ clientRequestId:z.string().uuid().optional(), paidOn: isoDate, treasuryAccountId:z.string().uuid().optional() });
export const voidExpenseSchema = z.strictObject({ reason });

// ---------- Trabajadores (espejo de backend/src/workers/dto/*.ts) ----------
export const createWorkerSchema = z.strictObject({
  name: z.string().min(1).max(200),
  specialty: optionalText(200),
});

export const updateWorkerSchema = z.strictObject({
  name: z.string().min(1).max(200).optional(),
  specialty: optionalText(200),
});

export const createWorkerRateSchema = z.strictObject({
  effectiveFrom: isoDate,
  hourlyRate: money,
});

export const createTimeEntrySchema = z.strictObject({
  clientRequestId: z.string().uuid(),
  workerId: z.string().uuid(),
  workedOn: isoDate,
  minutes: z.number().int().min(1).max(1440),
  itemId: z.string().uuid().optional(),
  stageId: z.string().uuid().optional(),
  notes: optionalText(500),
});

export const voidTimeEntrySchema = z.strictObject({ reason });

// ---------- Administración: usuarios (espejo de backend/src/users/dto/user.dto.ts) ----------
export const createUserSchema = z.strictObject({
  email: z.string().email().max(320),
  name: z.string().min(1).max(200),
  password: z.string().min(8).max(128),
  role: z.enum(["ADMIN", "SUPERVISOR", "FINANCE", "VIEWER"]),
});

export const updateUserSchema = z.strictObject({
  name: z.string().min(1).max(200).optional(),
  email: z.string().email().max(320).optional(),
  role: z.enum(["ADMIN", "SUPERVISOR", "FINANCE", "VIEWER"]).optional(),
  active: z.boolean().optional(),
});

export const resetPasswordSchema = z.strictObject({
  newPassword: z.string().min(8).max(128),
});

export const changePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

// ---------- Catálogos (espejo de suppliers y expense-categories) ----------
export const createSupplierSchema = z.strictObject({
  name: z.string().min(1).max(200),
  contactName: optionalText(200),
  email: optionalText(320),
  phone: optionalText(50),
});

export const updateSupplierSchema = createSupplierSchema.partial();

export const createExpenseCategorySchema = z.strictObject({
  name: z.string().min(1).max(200),
});

export const updateExpenseCategorySchema = createExpenseCategorySchema;

// ---------- Plantillas (espejo de production.dto.ts, sección Plantillas) ----------
const templateStageInput = z.strictObject({
  name: z.string().min(1).max(200),
  weight: positiveInt,
  position: positiveInt,
});

export const createTemplateSchema = z.strictObject({
  name: z.string().min(1).max(200),
  description: z.string().optional(),
  stages: z.array(templateStageInput).min(1),
});

export const updateTemplateSchema = z.strictObject({
  name: z.string().min(1).max(200).optional(),
  description: z.string().optional(),
});

export const replaceTemplateStagesSchema = z.strictObject({
  stages: z.array(templateStageInput).min(1),
});

/** Campos de búsqueda permitidos por endpoint (ADR-13 §BFF: sin proxy abierto). */
export const WORKER_QUERY_KEYS = ["q", "active", "page", "limit"] as const;
export const TIME_ENTRY_QUERY_KEYS = ["page", "limit", "workerId", "itemId", "stageId", "from", "to", "voided"] as const;
export const CUSTOMER_QUERY_KEYS = ["q", "active", "page", "limit"] as const;
export const PROJECT_QUERY_KEYS = ["q", "customerId", "status", "page", "limit"] as const;
export const TEMPLATE_QUERY_KEYS = ["q", "active"] as const;
export const USER_QUERY_KEYS = ["q", "role", "active", "page", "limit"] as const;
export const SUPPLIER_QUERY_KEYS = ["q", "active", "page", "limit"] as const;
export const EXPENSE_CATEGORY_QUERY_KEYS = ["q", "active", "page", "limit"] as const;
export const DASHBOARD_FINANCE_QUERY_KEYS = ["customerId", "status"] as const;
export const DASHBOARD_WORKFORCE_QUERY_KEYS = ["from", "to", "status", "customerId", "includeLaborCost"] as const;
