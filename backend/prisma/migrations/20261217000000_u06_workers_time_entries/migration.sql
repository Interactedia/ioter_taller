-- U06 — trabajadores, tarifas historicas y horas trabajadas (ADR-04, ADR-07).
-- Tarifa vigente en fecha trabajada; snapshot y costo calculado por el servidor al crear.
-- Sin totales persistidos; costo laboral por movimiento es la excepcion aprobada (ADR-07).
CREATE TABLE "workers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(200) NOT NULL,
    "specialty" VARCHAR(200),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "workers_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "worker_rates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "worker_id" UUID NOT NULL,
    "effective_from" DATE NOT NULL,
    "hourly_rate" DECIMAL(14,4) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "worker_rates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "worker_rates_rate_check" CHECK ("hourly_rate" >= 0),
    CONSTRAINT "worker_rates_worker_fk" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE RESTRICT
);
CREATE TABLE "time_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "item_id" UUID,
    "stage_id" UUID,
    "worker_id" UUID NOT NULL,
    "rate_id" UUID NOT NULL,
    "worked_on" DATE NOT NULL,
    "minutes" INTEGER NOT NULL,
    "hourly_rate_snapshot" DECIMAL(14,4) NOT NULL,
    "labor_cost" DECIMAL(14,2) NOT NULL,
    "notes" VARCHAR(500),
    "client_request_id" UUID NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMPTZ(6),
    "voided_by" UUID,
    "void_reason" VARCHAR(500),
    CONSTRAINT "time_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "time_entries_minutes_check" CHECK ("minutes" >= 1 AND "minutes" <= 1440),
    CONSTRAINT "time_entries_cost_check" CHECK ("labor_cost" >= 0),
    CONSTRAINT "time_entries_project_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT,
    CONSTRAINT "time_entries_item_fk" FOREIGN KEY ("item_id") REFERENCES "project_items"("id") ON DELETE RESTRICT,
    CONSTRAINT "time_entries_stage_fk" FOREIGN KEY ("stage_id") REFERENCES "project_stages"("id") ON DELETE RESTRICT,
    CONSTRAINT "time_entries_worker_fk" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE RESTRICT,
    CONSTRAINT "time_entries_rate_fk" FOREIGN KEY ("rate_id") REFERENCES "worker_rates"("id") ON DELETE RESTRICT,
    CONSTRAINT "time_entries_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id"),
    CONSTRAINT "time_entries_voided_by_fk" FOREIGN KEY ("voided_by") REFERENCES "users"("id")
);
CREATE UNIQUE INDEX "workers_name_active_key" ON "workers"("name") WHERE "active";
CREATE UNIQUE INDEX "worker_rates_worker_id_effective_from_key" ON "worker_rates"("worker_id", "effective_from");
CREATE INDEX "workers_active_name_idx" ON "workers"("active", "name");
CREATE UNIQUE INDEX "time_entries_client_request_id_key" ON "time_entries"("client_request_id");
CREATE INDEX "time_entries_project_id_worked_on_idx" ON "time_entries"("project_id", "worked_on");
CREATE INDEX "time_entries_worker_id_worked_on_idx" ON "time_entries"("worker_id", "worked_on");
CREATE INDEX "time_entries_item_id_idx" ON "time_entries"("item_id");
CREATE INDEX "time_entries_stage_id_idx" ON "time_entries"("stage_id");
