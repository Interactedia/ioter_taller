-- U03 — Produccion: plantillas, partidas, etapas y tareas.
-- Enums ItemStatus, StageStatus y TaskStatus segun ADR-04; pesos enteros positivos
-- y avance 0..100 mediante CHECK; posiciones unicas por padre (reordenamiento con
-- posiciones temporales en transaccion, ADR-07). Sin totales derivados persistidos.

-- CreateEnum
CREATE TYPE "ItemStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'CANCELLED');
CREATE TYPE "StageStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED', 'SKIPPED');
CREATE TYPE "TaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE');

-- CreateTable
CREATE TABLE "production_templates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "production_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "template_stages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "template_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "weight" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "template_stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "weight" INTEGER NOT NULL DEFAULT 1,
    "position" INTEGER NOT NULL,
    "status" "ItemStatus" NOT NULL DEFAULT 'ACTIVE',
    "cancelled_at" TIMESTAMPTZ(6),
    "cancellation_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "project_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_stages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "item_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "weight" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "status" "StageStatus" NOT NULL DEFAULT 'PENDING',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "planned_start" DATE,
    "planned_end" DATE,
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "responsible_user_id" UUID,
    "notes" TEXT,
    "skip_reason" VARCHAR(500),
    "block_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "project_stages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stage_tasks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "stage_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "status" "TaskStatus" NOT NULL DEFAULT 'PENDING',
    "responsible_user_id" UUID,
    "due_date" DATE,
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "stage_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "template_stages_template_id_position_key" ON "template_stages"("template_id", "position");
CREATE INDEX "production_templates_active_name_idx" ON "production_templates"("active", "name");
CREATE UNIQUE INDEX "project_items_project_id_position_key" ON "project_items"("project_id", "position");
CREATE INDEX "project_items_project_id_status_idx" ON "project_items"("project_id", "status");
CREATE UNIQUE INDEX "project_stages_item_id_position_key" ON "project_stages"("item_id", "position");
CREATE INDEX "project_stages_item_id_status_idx" ON "project_stages"("item_id", "status");
CREATE INDEX "stage_tasks_stage_id_status_idx" ON "stage_tasks"("stage_id", "status");

-- AddForeignKey
ALTER TABLE "template_stages" ADD CONSTRAINT "template_stages_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "production_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "project_items" ADD CONSTRAINT "project_items_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "project_stages" ADD CONSTRAINT "project_stages_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "project_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "project_stages" ADD CONSTRAINT "project_stages_responsible_user_id_fkey" FOREIGN KEY ("responsible_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stage_tasks" ADD CONSTRAINT "stage_tasks_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "project_stages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stage_tasks" ADD CONSTRAINT "stage_tasks_responsible_user_id_fkey" FOREIGN KEY ("responsible_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraints (ADR-04: pesos enteros positivos, avance 0..100)
ALTER TABLE "template_stages" ADD CONSTRAINT "template_stages_weight_positive" CHECK ("weight" > 0);
ALTER TABLE "template_stages" ADD CONSTRAINT "template_stages_position_positive" CHECK ("position" > 0);
ALTER TABLE "project_items" ADD CONSTRAINT "project_items_weight_positive" CHECK ("weight" > 0);
ALTER TABLE "project_items" ADD CONSTRAINT "project_items_position_positive" CHECK ("position" > 0);
ALTER TABLE "project_stages" ADD CONSTRAINT "project_stages_weight_positive" CHECK ("weight" > 0);
ALTER TABLE "project_stages" ADD CONSTRAINT "project_stages_position_positive" CHECK ("position" > 0);
ALTER TABLE "project_stages" ADD CONSTRAINT "project_stages_progress_range" CHECK ("progress" BETWEEN 0 AND 100);
ALTER TABLE "project_items" ADD CONSTRAINT "project_items_cancellation_requires_reason" CHECK (("status" <> 'CANCELLED') OR ("cancelled_at" IS NOT NULL AND "cancellation_reason" IS NOT NULL));
