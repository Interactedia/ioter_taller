-- CreateTable
CREATE TABLE "treasury_cutover" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "starts_on" DATE NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "treasury_cutover_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "treasury_operations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "opening_account_id" UUID,
    "client_request_id" UUID NOT NULL,
    "request_hash" VARCHAR(67) NOT NULL,
    "occurred_on" DATE NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "treasury_operations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "treasury_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "operation_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "treasury_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "treasury_operations_opening_account_id_key" ON "treasury_operations"("opening_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "treasury_operations_client_request_id_key" ON "treasury_operations"("client_request_id");

-- CreateIndex
CREATE INDEX "treasury_operations_occurred_on_created_at_idx" ON "treasury_operations"("occurred_on", "created_at");

-- CreateIndex
CREATE INDEX "treasury_movements_account_id_idx" ON "treasury_movements"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "treasury_movements_operation_id_account_id_key" ON "treasury_movements"("operation_id", "account_id");

-- AddForeignKey
ALTER TABLE "treasury_cutover" ADD CONSTRAINT "treasury_cutover_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_operations" ADD CONSTRAINT "treasury_operations_opening_account_id_fkey" FOREIGN KEY ("opening_account_id") REFERENCES "treasury_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_operations" ADD CONSTRAINT "treasury_operations_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_movements" ADD CONSTRAINT "treasury_movements_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "treasury_operations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_movements" ADD CONSTRAINT "treasury_movements_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "treasury_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE treasury_cutover ADD CHECK (id = 1);
ALTER TABLE treasury_operations ADD CHECK (reason ~ '[^[:space:]]');
ALTER TABLE treasury_movements ADD CHECK (amount <> 0 AND amount <> 'NaN'::numeric);
