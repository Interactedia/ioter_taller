BEGIN;
-- AlterTable
ALTER TABLE "treasury_operations" ADD COLUMN     "payroll_id" UUID;

-- CreateTable
CREATE TABLE "payroll" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "worker_id" UUID NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "client_request_id" UUID NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_by" UUID,
    "voided_at" TIMESTAMPTZ(6),
    "void_reason" VARCHAR(500),

    CONSTRAINT "payroll_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payroll_client_request_id_key" ON "payroll"("client_request_id");

-- CreateIndex
CREATE INDEX "payroll_worker_id_starts_on_ends_on_idx" ON "payroll"("worker_id", "starts_on", "ends_on");

-- CreateIndex
CREATE INDEX "treasury_operations_payroll_id_idx" ON "treasury_operations"("payroll_id");

-- AddForeignKey
ALTER TABLE "treasury_operations" ADD CONSTRAINT "treasury_operations_payroll_id_fkey" FOREIGN KEY ("payroll_id") REFERENCES "payroll"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll" ADD CONSTRAINT "payroll_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll" ADD CONSTRAINT "payroll_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll" ADD CONSTRAINT "payroll_voided_by_fkey" FOREIGN KEY ("voided_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE payroll ADD CONSTRAINT valid_payroll CHECK (amount > 0 AND starts_on <= ends_on AND ends_on <= due_date);
COMMIT;
