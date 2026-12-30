BEGIN;
-- CreateTable
CREATE TABLE "recurring_expenses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_request_id" UUID NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "category_id" UUID NOT NULL,
    "supplier_id" UUID,
    "description" VARCHAR(500) NOT NULL,
    "starts_on" DATE NOT NULL,
    "next_on" DATE NOT NULL,
    "interval_months" INTEGER NOT NULL,
    "due_days" INTEGER NOT NULL,
    "net_amount" DECIMAL(14,2),
    "tax_amount" DECIMAL(14,2),
    "non_recoverable_tax" DECIMAL(14,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "stopped_at" TIMESTAMPTZ(6),
    "stopped_by" UUID,
    "stop_reason" VARCHAR(500),

    CONSTRAINT "recurring_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_occurrences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "recurring_expense_id" UUID NOT NULL,
    "scheduled_on" DATE NOT NULL,
    "general_expense_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmed_at" TIMESTAMPTZ(6),
    "confirmed_by" UUID,

    CONSTRAINT "expense_occurrences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "recurring_expenses_client_request_id_key" ON "recurring_expenses"("client_request_id");

-- CreateIndex
CREATE INDEX "recurring_expenses_stopped_at_next_on_idx" ON "recurring_expenses"("stopped_at", "next_on");

-- CreateIndex
CREATE UNIQUE INDEX "expense_occurrences_general_expense_id_key" ON "expense_occurrences"("general_expense_id");

-- CreateIndex
CREATE INDEX "expense_occurrences_scheduled_on_id_idx" ON "expense_occurrences"("scheduled_on", "id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_occurrences_recurring_expense_id_scheduled_on_key" ON "expense_occurrences"("recurring_expense_id", "scheduled_on");

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_expenses" ADD CONSTRAINT "recurring_expenses_stopped_by_fkey" FOREIGN KEY ("stopped_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_occurrences" ADD CONSTRAINT "expense_occurrences_recurring_expense_id_fkey" FOREIGN KEY ("recurring_expense_id") REFERENCES "recurring_expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_occurrences" ADD CONSTRAINT "expense_occurrences_general_expense_id_fkey" FOREIGN KEY ("general_expense_id") REFERENCES "general_expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_occurrences" ADD CONSTRAINT "expense_occurrences_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE recurring_expenses
  ADD CONSTRAINT recurrence_calendar CHECK (interval_months IN (1,2,3,12) AND due_days BETWEEN 0 AND 365 AND next_on >= starts_on),
  ADD CONSTRAINT recurrence_amounts CHECK (num_nonnulls(net_amount,tax_amount,non_recoverable_tax) IN (0,3)
    AND net_amount > 0 AND tax_amount >= 0 AND non_recoverable_tax BETWEEN 0 AND tax_amount AND net_amount+tax_amount < 1000000000000),
  ADD CONSTRAINT recurrence_stop CHECK (num_nonnulls(stopped_at,stopped_by,stop_reason) IN (0,3) AND length(trim(stop_reason))>0);
ALTER TABLE expense_occurrences ADD CONSTRAINT occurrence_confirmation CHECK (
  (confirmed_at IS NULL AND confirmed_by IS NULL) OR
  (confirmed_at IS NOT NULL AND confirmed_by IS NOT NULL AND general_expense_id IS NOT NULL));
COMMIT;
