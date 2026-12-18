-- U02: clientes y proyectos (ADR-04). Folio por secuencia PostgreSQL, no MAX(folio)+1.

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ON_HOLD', 'DELIVERED', 'CLOSED', 'CANCELLED');

-- Folio: secuencia dedicada para unicidad segura bajo concurrencia.
CREATE SEQUENCE "projects_folio_seq" AS BIGINT START WITH 1 INCREMENT BY 1;

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(200) NOT NULL,
    "email" VARCHAR(320),
    "phone" VARCHAR(50),
    "address" VARCHAR(500),
    "notes" TEXT,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "folio" BIGINT NOT NULL DEFAULT nextval('projects_folio_seq'),
    "customer_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "status" "ProjectStatus" NOT NULL DEFAULT 'DRAFT',
    "sale_amount" DECIMAL(14,2) NOT NULL,
    "sale_tax" DECIMAL(14,2) NOT NULL,
    "budget_amount" DECIMAL(14,2),
    "remaining_cost_estimate" DECIMAL(14,2),
    "start_date" DATE,
    "due_date" DATE,
    "delivered_at" TIMESTAMPTZ(6),
    "closed_at" TIMESTAMPTZ(6),
    "cancellation_reason" VARCHAR(500),
    "responsible_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_status_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "from_status" "ProjectStatus",
    "to_status" "ProjectStatus" NOT NULL,
    "reason" VARCHAR(500),
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_status_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_financial_changes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "before_json" JSONB NOT NULL,
    "after_json" JSONB NOT NULL,

    CONSTRAINT "project_financial_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_folio_key" ON "projects"("folio");

-- CreateIndex
CREATE INDEX "customers_name_idx" ON "customers"("name");

-- CreateIndex
CREATE INDEX "projects_status_due_date_idx" ON "projects"("status", "due_date");

-- CreateIndex
CREATE INDEX "projects_customer_id_idx" ON "projects"("customer_id");

-- CreateIndex
CREATE INDEX "project_status_events_project_id_created_at_idx" ON "project_status_events"("project_id", "created_at");

-- CreateIndex
CREATE INDEX "project_financial_changes_project_id_changed_at_idx" ON "project_financial_changes"("project_id", "changed_at");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "projects" ADD CONSTRAINT "projects_responsible_user_id_fkey" FOREIGN KEY ("responsible_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "project_status_events" ADD CONSTRAINT "project_status_events_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "project_status_events" ADD CONSTRAINT "project_status_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "project_financial_changes" ADD CONSTRAINT "project_financial_changes_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "project_financial_changes" ADD CONSTRAINT "project_financial_changes_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECKs que Prisma no expresa (ADR-04/07).
ALTER TABLE "projects" ADD CONSTRAINT "projects_sale_amount_check" CHECK ("sale_amount" >= 0);
ALTER TABLE "projects" ADD CONSTRAINT "projects_sale_tax_check" CHECK ("sale_tax" >= 0);
ALTER TABLE "projects" ADD CONSTRAINT "projects_budget_amount_check" CHECK ("budget_amount" >= 0);
ALTER TABLE "projects" ADD CONSTRAINT "projects_remaining_cost_estimate_check" CHECK ("remaining_cost_estimate" >= 0);
ALTER TABLE "projects" ADD CONSTRAINT "projects_dates_check" CHECK ("due_date" IS NULL OR "start_date" IS NULL OR "due_date" >= "start_date");
