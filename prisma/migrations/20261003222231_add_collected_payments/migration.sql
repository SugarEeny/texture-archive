-- CreateTable
CREATE TABLE "collected_payments" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "payment_id" TEXT NOT NULL,
    "paid_at" DATETIME NOT NULL,
    "paid_day" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL,
    "payee_external_id" TEXT NOT NULL,
    "payee_name" TEXT NOT NULL,
    "extra" TEXT,
    "received_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contract_id" INTEGER,
    "skipped_at" DATETIME,
    CONSTRAINT "collected_payments_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collected_payments_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "subscription_contracts" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "collected_payee_creators" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "payee_external_id" TEXT NOT NULL,
    "creator_id" INTEGER NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "collected_payee_creators_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collected_payee_creators_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "creators" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "collected_payments_platform_id_payee_external_id_idx" ON "collected_payments"("platform_id", "payee_external_id");

-- CreateIndex
CREATE INDEX "collected_payments_contract_id_idx" ON "collected_payments"("contract_id");

-- CreateIndex
CREATE UNIQUE INDEX "collected_payments_platform_id_payment_id_key" ON "collected_payments"("platform_id", "payment_id");

-- CreateIndex
CREATE INDEX "collected_payee_creators_creator_id_idx" ON "collected_payee_creators"("creator_id");

-- CreateIndex
CREATE UNIQUE INDEX "collected_payee_creators_platform_id_payee_external_id_key" ON "collected_payee_creators"("platform_id", "payee_external_id");

