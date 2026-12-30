BEGIN;
-- AlterTable
ALTER TABLE "payables" ADD COLUMN     "general_expense_id" UUID,
ALTER COLUMN "expense_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "general_expenses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "category_id" UUID NOT NULL,
    "supplier_id" UUID,
    "description" VARCHAR(500) NOT NULL,
    "reference" VARCHAR(200),
    "net_amount" DECIMAL(14,2) NOT NULL,
    "tax_amount" DECIMAL(14,2) NOT NULL,
    "non_recoverable_tax" DECIMAL(14,2) NOT NULL,
    "incurred_on" DATE NOT NULL,
    "client_request_id" UUID NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "voided_at" TIMESTAMPTZ(6),
    "voided_by" UUID,
    "void_reason" VARCHAR(500),

    CONSTRAINT "general_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "general_receipts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "general_expense_id" UUID NOT NULL,
    "object_key" VARCHAR(255) NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "content_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "status" VARCHAR(10) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "general_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "general_expenses_client_request_id_key" ON "general_expenses"("client_request_id");

-- CreateIndex
CREATE INDEX "general_expenses_incurred_on_id_idx" ON "general_expenses"("incurred_on", "id");

-- CreateIndex
CREATE UNIQUE INDEX "general_receipts_object_key_key" ON "general_receipts"("object_key");

-- CreateIndex
CREATE INDEX "general_receipts_general_expense_id_idx" ON "general_receipts"("general_expense_id");

-- CreateIndex
CREATE UNIQUE INDEX "payables_general_expense_id_key" ON "payables"("general_expense_id");

-- AddForeignKey
ALTER TABLE "payables" ADD CONSTRAINT "payables_general_expense_id_fkey" FOREIGN KEY ("general_expense_id") REFERENCES "general_expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "general_expenses" ADD CONSTRAINT "general_expenses_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "general_expenses" ADD CONSTRAINT "general_expenses_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "general_expenses" ADD CONSTRAINT "general_expenses_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "general_expenses" ADD CONSTRAINT "general_expenses_voided_by_fkey" FOREIGN KEY ("voided_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "general_receipts" ADD CONSTRAINT "general_receipts_general_expense_id_fkey" FOREIGN KEY ("general_expense_id") REFERENCES "general_expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "general_receipts" ADD CONSTRAINT "general_receipts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE payables ADD CONSTRAINT payable_single_origin CHECK (num_nonnulls(expense_id,general_expense_id) = 1);
ALTER TABLE general_expenses
  ADD CONSTRAINT general_amount CHECK (net_amount > 0 AND tax_amount >= 0 AND non_recoverable_tax BETWEEN 0 AND tax_amount),
  ADD CONSTRAINT general_audit CHECK (num_nonnulls(voided_at,voided_by,void_reason) IN (0,3) AND length(trim(void_reason)) > 0);
ALTER TABLE general_receipts ADD CONSTRAINT receipt_status CHECK (status IN ('PENDING','READY','FAILED'));
COMMIT;
