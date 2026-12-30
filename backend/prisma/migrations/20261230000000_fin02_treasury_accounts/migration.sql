-- CreateEnum
CREATE TYPE "TreasuryAccountType" AS ENUM ('BANK', 'CASH', 'CARD', 'CREDIT_LINE');

-- CreateEnum
CREATE TYPE "TreasuryAccountAction" AS ENUM ('CREATE', 'UPDATE', 'ARCHIVE');

-- CreateTable
CREATE TABLE "treasury_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "type" "TreasuryAccountType" NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'MXN',
    "credit_limit" DECIMAL(14,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "treasury_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "treasury_account_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "action" "TreasuryAccountAction" NOT NULL,
    "before_json" JSONB,
    "after_json" JSONB NOT NULL,
    "reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "treasury_account_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "treasury_accounts_code_key" ON "treasury_accounts"("code");

-- CreateIndex
CREATE INDEX "treasury_account_events_account_id_created_at_idx" ON "treasury_account_events"("account_id", "created_at");

-- AddForeignKey
ALTER TABLE "treasury_account_events" ADD CONSTRAINT "treasury_account_events_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "treasury_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_account_events" ADD CONSTRAINT "treasury_account_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE treasury_accounts
  ADD CONSTRAINT treasury_account_code_check CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]{0,31}$'),
  ADD CONSTRAINT treasury_account_name_check CHECK (name ~ '[^[:space:]]'),
  ADD CONSTRAINT treasury_currency_check CHECK (currency = 'MXN'),
  ADD CONSTRAINT treasury_limit_check CHECK (
    (type IN ('BANK', 'CASH') AND credit_limit IS NULL) OR
    (type IN ('CARD', 'CREDIT_LINE') AND credit_limit IS NOT NULL AND credit_limit > 0 AND credit_limit <> 'NaN'::numeric)
  );

ALTER TABLE treasury_account_events
  ADD CONSTRAINT treasury_archive_reason_check CHECK (
    action <> 'ARCHIVE' OR (reason IS NOT NULL AND reason ~ '[^[:space:]]')
  );
