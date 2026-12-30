BEGIN;
-- CreateEnum
CREATE TYPE "FinancingKind" AS ENUM ('CARD', 'CREDIT_LINE', 'BANK_LOAN', 'PERSONAL_LOAN');

-- CreateEnum
CREATE TYPE "FinancingEntryKind" AS ENUM ('STATEMENT', 'MSI', 'PRINCIPAL', 'INTEREST', 'FEE');

-- CreateTable
CREATE TABLE "financings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "kind" "FinancingKind" NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financing_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "financing_id" UUID NOT NULL,
    "kind" "FinancingEntryKind" NOT NULL,
    "client_request_id" UUID NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_date" DATE NOT NULL,
    "cutoff" DATE,
    "minimum" DECIMAL(14,2),
    "amount" DECIMAL(14,2) NOT NULL,
    "months" INTEGER NOT NULL DEFAULT 1,
    "payable_id" UUID,
    "application_id" UUID,

    CONSTRAINT "financing_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "financings_account_id_key" ON "financings"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "financing_entries_client_request_id_key" ON "financing_entries"("client_request_id");

-- CreateIndex
CREATE UNIQUE INDEX "financing_entries_payable_id_key" ON "financing_entries"("payable_id");

-- CreateIndex
CREATE UNIQUE INDEX "financing_entries_application_id_key" ON "financing_entries"("application_id");

-- CreateIndex
CREATE INDEX "financing_entries_financing_id_due_date_idx" ON "financing_entries"("financing_id", "due_date");

-- CreateIndex
CREATE UNIQUE INDEX "financing_entries_financing_id_cutoff_key" ON "financing_entries"("financing_id", "cutoff");

-- AddForeignKey
ALTER TABLE "financings" ADD CONSTRAINT "financings_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "treasury_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financings" ADD CONSTRAINT "financings_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financing_entries" ADD CONSTRAINT "financing_entries_financing_id_fkey" FOREIGN KEY ("financing_id") REFERENCES "financings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financing_entries" ADD CONSTRAINT "financing_entries_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financing_entries" ADD CONSTRAINT "financing_entries_payable_id_fkey" FOREIGN KEY ("payable_id") REFERENCES "payables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financing_entries" ADD CONSTRAINT "financing_entries_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "payment_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
