import { NextRequest } from "next/server";
import { z } from "zod";
import {
  assertUuid,
  buildSearchQuery,
  readValidatedBody,
  relayUpstream,
  relayUpstreamError,
  requireAuthedBackend,
  requireMutationGuards,
} from "@/lib/api/bff";
import { backendFetch, upstreamErrorFromResponse, makeUpstreamError } from "@/lib/api/backend";
import { createExpenseSchema } from "@/lib/api/contracts";

const uuid = z.string().uuid(),
  date = z.string().date(),
  month = z.string().regex(/^\d{4}-(0[1-9]|1[012])$/),
  text = z.string().trim().min(1).max(500),
  money = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/);
const keyed = { clientRequestId: uuid },
  movement = { ...keyed, occurredOn: date, reason: text },
  payment = { ...movement, accountId: uuid, amount: money };
const amounts = z.strictObject({ netAmount: money, taxAmount: money, nonRecoverableTax: money.optional() });
const classification = z.strictObject({
  revision: z.number().int().nonnegative(),
  vatAmount: money,
  nonRecoverableVat: money,
  validated: z.boolean(),
  reason: text,
  reference: text,
});
const list = ["page", "limit"],
  monthly = [...list, "period"];
type Route = { path: string; read?: string[]; write?: z.ZodTypeAny };
const routes: Record<string, Route> = {
  partners: {
    path: "shareholders",
    read: list,
    write: z.strictObject({ name: text, percentage: money, reason: text }),
  },
  participation: {
    path: "shareholders/:id/participation",
    write: z.strictObject({ percentage: money, reason: text }),
  },
  capital: {
    path: "shareholders/:id/movements",
    read: list,
    write: z.strictObject({
      ...payment,
      kind: z.enum([
        "CONTRIBUTION",
        "WITHDRAWAL",
        "BORROW_FROM_PARTNER",
        "REPAY_PARTNER",
        "LEND_TO_PARTNER",
        "COLLECT_PRINCIPAL",
        "INTEREST_PAID",
        "INTEREST_RECEIVED",
      ]),
    }),
  },
  undoPartner: { path: "shareholders/:id/movements/:op/reverse", write: z.strictObject(movement) },
  adjust: {
    path: "administrative-vat/adjustments",
    write: z.strictObject({
      ...keyed,
      kind: z.enum(["IVA_WITHHELD", "PRIOR_BALANCE", "OTHER"]),
      period: month,
      amount: z.string().regex(/^-?\d{1,12}(\.\d{1,2})?$/),
      reference: text,
      reason: text,
    }),
  },
  undoVat: { path: "administrative-vat/settlements/:id/reverse", write: z.strictObject(movement) },
  accounts: {
    path: "treasury/accounts",
    read: [...list, "archived"],
    write: z.strictObject({
      name: text,
      code: text,
      type: z.enum(["BANK", "CASH", "CARD", "CREDIT_LINE"]),
      creditLimit: money.optional(),
    }),
  },
  opening: {
    path: "treasury/accounts/:id/opening",
    write: z.strictObject({ ...movement, amount: z.string().regex(/^-?\d{1,12}(\.\d{1,2})?$/) }),
  },
  movements: {
    path: "treasury/accounts/:id/movements",
    read: list,
    write: z.strictObject({ ...movement, amount: z.string().regex(/^-?\d{1,12}(\.\d{1,2})?$/) }),
  },
  transfer: {
    path: "treasury/transfers",
    write: z.strictObject({ ...movement, amount: money, sourceId: uuid, destinationId: uuid }),
  },
  reverse: { path: "treasury/operations/:id/reverse", write: z.strictObject(movement) },
  receivables: { path: "receivables", read: list },
  terms: {
    path: "receivables/:id/terms",
    write: z.strictObject({ revision: z.number().int().nonnegative(), dueDate: date, reason: text }),
  },
  payables: { path: "payables", read: list, write: z.strictObject({ expenseId: uuid, dueDate: date }) },
  pay: { path: "payables/:id/payments", write: z.strictObject(payment) },
  unpay: { path: "payables/:id/payments/:op/reverse", write: z.strictObject(movement) },
  general: {
    path: "general-expenses",
    read: [...list, "from", "to"],
    write: createExpenseSchema.omit({ itemId: true }),
  },
  cancelExpense: { path: "general-expenses/:id/void", write: z.strictObject({ reason: text }) },
  recurring: {
    path: "recurring-expenses",
    read: list,
    write: z.strictObject({
      ...keyed,
      description: text,
      categoryId: uuid,
      startsOn: date,
      intervalMonths: z.number().int(),
      dueDays: z.number().int(),
      fixed: amounts.optional(),
    }),
  },
  occurrences: { path: "recurring-expenses/occurrences", read: list },
  confirm: { path: "recurring-expenses/occurrences/:id/confirm", write: amounts },
  stop: { path: "recurring-expenses/:id/stop", write: z.strictObject({ reason: text }) },
  payroll: {
    path: "payroll",
    read: list,
    write: z.strictObject({
      ...keyed,
      workerId: uuid,
      amount: money,
      reason: text,
      startsOn: date,
      endsOn: date,
      dueDate: date,
    }),
  },
  salaryDetail: { path: "payroll/:id", read: [] },
  cancelSalary: { path: "payroll/:id/void", write: z.strictObject({ reason: text }) },
  reverseSalary: { path: "payroll/:id/payments/:op/reverse", write: z.strictObject(movement) },
  salary: { path: "payroll/:id/payments", write: z.strictObject(payment) },
  productivity: { path: "payroll/productivity", read: [...list, "from", "to"] },
  loans: {
    path: "financings",
    read: list,
    write: z.strictObject({
      accountId: uuid,
      kind: z.enum(["CARD", "CREDIT_LINE", "BANK_LOAN", "PERSONAL_LOAN"]),
    }),
  },
  installments: {
    path: "financings/:id/installments",
    write: z.strictObject({
      ...keyed,
      applicationId: uuid,
      months: z.number().int().min(2).max(120),
      dueDate: date,
    }),
  },
  entries: { path: "financings/:id/entries", read: list },
  principal: {
    path: "financings/:id/principal",
    write: z.strictObject({ ...keyed, amount: money, dueDate: date }),
  },
  statements: {
    path: "financings/:id/statements",
    write: z.strictObject({
      ...keyed,
      minimum: money,
      noInterestPayment: money,
      dueDate: date,
      cutoff: date,
    }),
  },
  charges: {
    path: "financings/:id/charges",
    write: z.strictObject({ ...keyed, kind: z.enum(["INTEREST", "FEE"]), payableId: uuid }),
  },
  vat: { path: "administrative-vat", read: monthly },
  settle: {
    path: "administrative-vat/settlements",
    write: z.strictObject({ ...payment, period: month, reference: text }),
  },
  PROJECT: { path: "administrative-vat/purchases/PROJECT/:id/classifications", write: classification },
  GENERAL: { path: "administrative-vat/purchases/GENERAL/:id/classifications", write: classification },
  results: { path: "management-results", read: monthly },
  equilibrium: { path: "break-even", read: [...monthly, "target"] },
  rules: {
    path: "break-even/rules",
    read: list,
    write: z.strictObject({
      scope: z.enum(["workerId", "categoryId", "generalId", "expenseId", "payrollId"]),
      id: uuid,
      kind: z.enum(["FIXED", "VARIABLE", "EXCEPTIONAL"]),
      period: month,
      revision: z.number().int().nonnegative(),
      reason: text,
      evidence: text,
    }),
  },
  forecast: { path: "cash-forecast", read: ["days"] },
  workers: { path: "workers", read: list },
  categories: { path: "expense-categories", read: list },
  suppliers: { path: "suppliers", read: list },
};
async function handle(req: NextRequest, ctx: { params: Promise<{ operation: string }> }) {
  try {
    const { operation } = await ctx.params;
    const route = Object.hasOwn(routes, operation) ? routes[operation] : undefined;
    const post = req.method === "POST";
    if (!route || !(post ? route.write : route.read))
      throw makeUpstreamError(404, "NOT_FOUND", "Operación no disponible");
    if (post) {
      const guard = await requireMutationGuards(req.headers.get("origin"), req.headers.get("x-ioter-csrf"));
      if (!guard.ok) return guard.response;
    }
    const auth = await requireAuthedBackend();
    if (!auth.ok) return auth.response;
    const params = req.nextUrl.searchParams;
    const path = route.path.replace(/:(id|op)/g, (_, key) => assertUuid(params.get(key) ?? ""));
    const body = post ? JSON.stringify(await readValidatedBody(req, route.write!)) : undefined;
    const response = await backendFetch(
      "/api/v1/" + path + (post ? "" : buildSearchQuery(params, route.read!)),
      { method: req.method, headers: { authorization: "Bearer " + auth.token }, body },
    );
    if (!response.ok) throw await upstreamErrorFromResponse(response);
    return relayUpstream(response);
  } catch (e) {
    return relayUpstreamError(e);
  }
}
export { handle as GET, handle as POST };
