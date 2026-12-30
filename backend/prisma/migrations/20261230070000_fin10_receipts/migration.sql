BEGIN;
-- AlterTable
ALTER TABLE "general_receipts" ADD COLUMN     "payment_application_id" UUID;

-- CreateIndex
CREATE INDEX "general_receipts_payment_application_id_idx" ON "general_receipts"("payment_application_id");

-- AddForeignKey
ALTER TABLE "general_receipts" ADD CONSTRAINT "general_receipts_payment_application_id_fkey" FOREIGN KEY ("payment_application_id") REFERENCES "payment_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
