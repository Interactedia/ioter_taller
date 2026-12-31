BEGIN;
-- CreateTable
CREATE TABLE "vat_sale_allocations" (
    "payment_id" UUID NOT NULL,
    "vat_amount" DECIMAL(14,2) NOT NULL,
    "actor_id" UUID NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vat_sale_allocations_pkey" PRIMARY KEY ("payment_id")
);

-- CreateTable
CREATE TABLE "vat_purchase_classifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "expense_id" UUID,
    "general_expense_id" UUID,
    "revision" INTEGER NOT NULL,
    "vat_amount" DECIMAL(14,2) NOT NULL,
    "non_recoverable_vat" DECIMAL(14,2) NOT NULL,
    "validated" BOOLEAN NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "reference" VARCHAR(200) NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vat_purchase_classifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vat_purchase_allocations" (
    "classification_id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "vat_amount" DECIMAL(14,2) NOT NULL,
    "non_recoverable_vat" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "vat_purchase_allocations_pkey" PRIMARY KEY ("classification_id","application_id")
);

-- CreateTable
CREATE TABLE "vat_adjustments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "client_request_id" UUID NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "period" DATE NOT NULL,
    "kind" VARCHAR(30) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "reference" VARCHAR(200) NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vat_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vat_settlements" (
    "operation_id" UUID NOT NULL,
    "period" DATE NOT NULL,
    "reference" VARCHAR(200) NOT NULL,
    "linked_by" UUID,
    "link_reason" VARCHAR(500),
    "linked_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vat_settlements_pkey" PRIMARY KEY ("operation_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vat_purchase_classifications_expense_id_revision_key" ON "vat_purchase_classifications"("expense_id", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "vat_purchase_classifications_general_expense_id_revision_key" ON "vat_purchase_classifications"("general_expense_id", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "vat_adjustments_client_request_id_key" ON "vat_adjustments"("client_request_id");

-- CreateIndex
CREATE INDEX "vat_adjustments_period_idx" ON "vat_adjustments"("period");

-- CreateIndex
CREATE INDEX "vat_settlements_period_idx" ON "vat_settlements"("period");

-- CreateIndex
CREATE UNIQUE INDEX "vat_settlements_period_reference_key" ON "vat_settlements"("period", "reference");

-- AddForeignKey
ALTER TABLE "vat_sale_allocations" ADD CONSTRAINT "vat_sale_allocations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vat_sale_allocations" ADD CONSTRAINT "vat_sale_allocations_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vat_purchase_classifications" ADD CONSTRAINT "vat_purchase_classifications_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vat_purchase_classifications" ADD CONSTRAINT "vat_purchase_classifications_general_expense_id_fkey" FOREIGN KEY ("general_expense_id") REFERENCES "general_expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vat_purchase_classifications" ADD CONSTRAINT "vat_purchase_classifications_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vat_purchase_allocations" ADD CONSTRAINT "vat_purchase_allocations_classification_id_fkey" FOREIGN KEY ("classification_id") REFERENCES "vat_purchase_classifications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vat_purchase_allocations" ADD CONSTRAINT "vat_purchase_allocations_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "payment_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vat_adjustments" ADD CONSTRAINT "vat_adjustments_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vat_settlements" ADD CONSTRAINT "vat_settlements_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "treasury_operations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vat_settlements" ADD CONSTRAINT "vat_settlements_linked_by_fkey" FOREIGN KEY ("linked_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE vat_sale_allocations ADD CONSTRAINT vat_sale_amount CHECK (vat_amount>=0 AND length(trim(reason))>0);
ALTER TABLE vat_purchase_classifications ADD CONSTRAINT vat_class_source CHECK (num_nonnulls(expense_id,general_expense_id)=1),
 ADD CONSTRAINT vat_class_values CHECK (revision>0 AND vat_amount>=0 AND non_recoverable_vat BETWEEN 0 AND vat_amount
 AND length(trim(reason))>0 AND length(trim(reference))>0);
ALTER TABLE vat_purchase_allocations ADD CONSTRAINT vat_application_values CHECK (vat_amount>=0 AND non_recoverable_vat BETWEEN 0 AND vat_amount);
ALTER TABLE vat_adjustments ADD CONSTRAINT vat_adjustment_values CHECK (amount<>0 AND extract(day FROM period)=1 AND kind IN ('IVA_WITHHELD','PRIOR_BALANCE','OTHER') AND length(trim(reason))>0 AND length(trim(reference))>0);
ALTER TABLE vat_settlements ADD CONSTRAINT vat_settlement_values CHECK (extract(day FROM period)=1 AND length(trim(reference))>0 AND num_nonnulls(linked_by,link_reason) IN (0,2));
COMMIT;
