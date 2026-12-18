-- U05 — proveedores, categorias de gastos y gastos incurridos (ADR-04, DECISIONES-CIERRE INT-03/04).
-- Costo directo = net_amount + non_recoverable_tax (ADR-07:54). Sin totales persistidos.

CREATE TABLE "expense_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(200) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "suppliers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(200) NOT NULL,
    "contact_name" VARCHAR(200),
    "email" VARCHAR(320),
    "phone" VARCHAR(50),
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "expenses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "item_id" UUID,
    "category_id" UUID NOT NULL,
    "supplier_id" UUID,
    "description" VARCHAR(500) NOT NULL,
    "net_amount" DECIMAL(14,2) NOT NULL,
    "tax_amount" DECIMAL(14,2) NOT NULL,
    "non_recoverable_tax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "incurred_on" DATE NOT NULL,
    "paid_on" DATE,
    "paid_recorded_by" UUID,
    "paid_recorded_at" TIMESTAMPTZ(6),
    "reference" VARCHAR(200),
    "client_request_id" UUID NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMPTZ(6),
    "voided_by" UUID,
    "void_reason" VARCHAR(500),
    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "expenses_amount_check" CHECK (
        "net_amount" > 0
        AND "tax_amount" >= 0
        AND "non_recoverable_tax" >= 0
        AND "non_recoverable_tax" <= "tax_amount"
        AND "net_amount" + "tax_amount" > 0
    ),
    CONSTRAINT "expenses_paid_check" CHECK (
        ("paid_on" IS NULL AND "paid_recorded_by" IS NULL AND "paid_recorded_at" IS NULL)
        OR ("paid_on" IS NOT NULL AND "paid_recorded_by" IS NOT NULL AND "paid_recorded_at" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "expense_categories_name_key" ON "expense_categories"("name");
CREATE INDEX "suppliers_name_idx" ON "suppliers"("name");
CREATE UNIQUE INDEX "expenses_client_request_id_key" ON "expenses"("client_request_id");
CREATE INDEX "expenses_project_id_incurred_on_idx" ON "expenses"("project_id", "incurred_on");
CREATE INDEX "expenses_category_id_idx" ON "expenses"("category_id");
CREATE INDEX "expenses_supplier_id_idx" ON "expenses"("supplier_id");

ALTER TABLE "expenses" ADD CONSTRAINT "expenses_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "project_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_voided_by_fkey" FOREIGN KEY ("voided_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_paid_recorded_by_fkey" FOREIGN KEY ("paid_recorded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Catalogo inicial editable (ADR-05: CreateExpenseCategory). Inicializacion idempotente.
INSERT INTO "expense_categories" ("name") VALUES
    ('Materiales'),
    ('Servicios externos'),
    ('Transporte y flete'),
    ('Herramientas y equipo'),
    ('Otros costos')
ON CONFLICT ("name") DO NOTHING;
