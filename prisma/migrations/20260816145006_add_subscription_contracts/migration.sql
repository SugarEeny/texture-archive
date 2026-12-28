-- CreateTable
CREATE TABLE "subscription_contracts" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "plan_id" INTEGER,
    "platform_id" INTEGER,
    "amount" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'JPY',
    "base_amount" DECIMAL,
    "base_currency" TEXT NOT NULL DEFAULT 'JPY',
    "cycle" TEXT NOT NULL,
    "started_at" DATETIME NOT NULL,
    "ended_at" DATETIME,
    "note" TEXT,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "external_ref" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "subscription_contracts_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "subscription_contracts_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "subscription_contracts_plan_id_started_at_idx" ON "subscription_contracts"("plan_id", "started_at");

-- CreateIndex
CREATE INDEX "subscription_contracts_platform_id_started_at_idx" ON "subscription_contracts"("platform_id", "started_at");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_contracts_source_external_ref_key" ON "subscription_contracts"("source", "external_ref");

-- CreateIndex
CREATE INDEX "price_records_content_id_idx" ON "price_records"("content_id");

-- CreateIndex
CREATE INDEX "price_records_acquired_at_idx" ON "price_records"("acquired_at");

