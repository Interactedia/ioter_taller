-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "treasury_operation_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "payments_treasury_operation_id_key" ON "payments"("treasury_operation_id");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_treasury_operation_id_fkey" FOREIGN KEY ("treasury_operation_id") REFERENCES "treasury_operations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

