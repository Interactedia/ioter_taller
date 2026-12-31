BEGIN;
-- CreateTable
CREATE TABLE "maintenance_contracts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_request_id" UUID NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "customer_id" UUID NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "description" TEXT,
    "sale_amount" DECIMAL(14,2) NOT NULL,
    "sale_tax" DECIMAL(14,2) NOT NULL,
    "starts_on" DATE NOT NULL,
    "next_on" DATE NOT NULL,
    "interval_months" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "stopped_at" TIMESTAMPTZ(6),
    "stopped_by" UUID,
    "stop_reason" VARCHAR(500),

    CONSTRAINT "maintenance_contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_periods" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "contract_id" UUID NOT NULL,
    "scheduled_on" DATE NOT NULL,
    "project_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_periods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_contracts_client_request_id_key" ON "maintenance_contracts"("client_request_id");

-- CreateIndex
CREATE INDEX "maintenance_contracts_stopped_at_next_on_idx" ON "maintenance_contracts"("stopped_at", "next_on");

-- CreateIndex
CREATE INDEX "maintenance_contracts_customer_id_idx" ON "maintenance_contracts"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_periods_project_id_key" ON "maintenance_periods"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_periods_contract_id_scheduled_on_key" ON "maintenance_periods"("contract_id", "scheduled_on");

-- AddForeignKey
ALTER TABLE "maintenance_contracts" ADD CONSTRAINT "maintenance_contracts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_contracts" ADD CONSTRAINT "maintenance_contracts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_contracts" ADD CONSTRAINT "maintenance_contracts_stopped_by_fkey" FOREIGN KEY ("stopped_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_periods" ADD CONSTRAINT "maintenance_periods_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "maintenance_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_periods" ADD CONSTRAINT "maintenance_periods_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE maintenance_contracts
  ADD CONSTRAINT maintenance_calendar CHECK (interval_months IN (1,2,3,12) AND next_on >= starts_on),
  ADD CONSTRAINT maintenance_amounts CHECK (sale_amount >= 0 AND sale_tax >= 0 AND sale_amount + sale_tax < 1000000000000),
  ADD CONSTRAINT maintenance_stop CHECK (num_nonnulls(stopped_at,stopped_by,stop_reason) IN (0,3) AND length(trim(stop_reason)) > 0),
  ADD CONSTRAINT maintenance_name CHECK (length(trim(name)) > 0);
COMMIT;
