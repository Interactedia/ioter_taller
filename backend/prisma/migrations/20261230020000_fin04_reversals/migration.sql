-- AlterTable
ALTER TABLE "treasury_operations" ADD COLUMN     "reversal_of_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "treasury_operations_reversal_of_id_key" ON "treasury_operations"("reversal_of_id");

-- AddForeignKey
ALTER TABLE "treasury_operations" ADD CONSTRAINT "treasury_operations_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "treasury_operations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

