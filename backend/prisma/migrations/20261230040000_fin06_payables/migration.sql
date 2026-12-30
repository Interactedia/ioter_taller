-- CreateTable
CREATE TABLE "payables" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "expense_id" UUID NOT NULL,
    "due_date" DATE NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_applications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "payable_id" UUID NOT NULL,
    "operation_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "payment_applications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payables_expense_id_key" ON "payables"("expense_id");

-- CreateIndex
CREATE INDEX "payables_due_date_id_idx" ON "payables"("due_date", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_applications_operation_id_key" ON "payment_applications"("operation_id");

-- CreateIndex
CREATE INDEX "payment_applications_payable_id_idx" ON "payment_applications"("payable_id");

-- AddForeignKey
ALTER TABLE "payables" ADD CONSTRAINT "payables_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payables" ADD CONSTRAINT "payables_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_applications" ADD CONSTRAINT "payment_applications_payable_id_fkey" FOREIGN KEY ("payable_id") REFERENCES "payables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_applications" ADD CONSTRAINT "payment_applications_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "treasury_operations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE payment_applications ADD CHECK (amount > 0 AND amount <> 'NaN'::numeric);
