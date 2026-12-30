BEGIN;
-- CreateEnum
CREATE TYPE "ShareholderKind" AS ENUM ('CONTRIBUTION', 'WITHDRAWAL', 'BORROW_FROM_PARTNER', 'REPAY_PARTNER', 'LEND_TO_PARTNER', 'COLLECT_PRINCIPAL', 'INTEREST_PAID', 'INTEREST_RECEIVED');

-- CreateTable
CREATE TABLE "shareholders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "percentage" DECIMAL(5,2) NOT NULL,

    CONSTRAINT "shareholders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "share_changes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "shareholder_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "previous" DECIMAL(5,2),
    "percentage" DECIMAL(5,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "share_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shareholder_entries" (
    "operation_id" UUID NOT NULL,
    "shareholder_id" UUID NOT NULL,
    "kind" "ShareholderKind" NOT NULL,

    CONSTRAINT "shareholder_entries_pkey" PRIMARY KEY ("operation_id")
);

-- CreateTable
CREATE TABLE "shareholder_receipts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "operation_id" UUID NOT NULL,
    "object_key" VARCHAR(255) NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "content_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "status" VARCHAR(10) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,

    CONSTRAINT "shareholder_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "share_changes_shareholder_id_created_at_idx" ON "share_changes"("shareholder_id", "created_at");

-- CreateIndex
CREATE INDEX "shareholder_entries_shareholder_id_kind_idx" ON "shareholder_entries"("shareholder_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "shareholder_receipts_object_key_key" ON "shareholder_receipts"("object_key");

-- CreateIndex
CREATE INDEX "shareholder_receipts_operation_id_idx" ON "shareholder_receipts"("operation_id");

-- AddForeignKey
ALTER TABLE "share_changes" ADD CONSTRAINT "share_changes_shareholder_id_fkey" FOREIGN KEY ("shareholder_id") REFERENCES "shareholders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "share_changes" ADD CONSTRAINT "share_changes_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shareholder_entries" ADD CONSTRAINT "shareholder_entries_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "treasury_operations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shareholder_entries" ADD CONSTRAINT "shareholder_entries_shareholder_id_fkey" FOREIGN KEY ("shareholder_id") REFERENCES "shareholders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shareholder_receipts" ADD CONSTRAINT "shareholder_receipts_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "shareholder_entries"("operation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shareholder_receipts" ADD CONSTRAINT "shareholder_receipts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE shareholders ADD CONSTRAINT percentage_range CHECK (percentage BETWEEN 0 AND 100);
COMMIT;
