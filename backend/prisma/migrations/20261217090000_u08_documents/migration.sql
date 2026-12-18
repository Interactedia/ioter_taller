-- U08 — gestion documental: metadatos en PostgreSQL, archivos en MinIO (ADR-04/05/08).
-- Maximo un destino especifico (item, stage, payment, expense); todos pertenecen al proyecto.
-- Prisma referencia los enums por su nombre PascalCase del schema.
CREATE TYPE "DocumentClassification" AS ENUM ('OPERATIONAL', 'FINANCIAL');
CREATE TYPE "DocumentStatus" AS ENUM ('READY', 'PENDING_DELETE');

CREATE TABLE "documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "item_id" UUID,
    "stage_id" UUID,
    "payment_id" UUID,
    "expense_id" UUID,
    "classification" "DocumentClassification" NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "object_key" VARCHAR(255) NOT NULL,
    "content_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'READY',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),
    "deleted_by" UUID,
    "delete_reason" VARCHAR(500),
    CONSTRAINT "documents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "documents_project_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "documents_item_fkey" FOREIGN KEY ("item_id") REFERENCES "project_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "documents_stage_fkey" FOREIGN KEY ("stage_id") REFERENCES "project_stages"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "documents_payment_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "documents_expense_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "documents_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "documents_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "documents_object_key_key" UNIQUE ("object_key"),
    CONSTRAINT "documents_size_positive_check" CHECK ("size_bytes" > 0)
);
CREATE INDEX "documents_project_id_status_idx" ON "documents"("project_id", "status");
