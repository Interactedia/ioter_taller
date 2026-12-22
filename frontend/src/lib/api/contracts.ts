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

/** Campos de búsqueda permitidos por endpoint (ADR-13 §BFF: sin proxy abierto). */
export const CUSTOMER_QUERY_KEYS = ["q", "active", "page", "limit"] as const;
export const PROJECT_QUERY_KEYS = ["q", "customerId", "status", "page", "limit"] as const;
