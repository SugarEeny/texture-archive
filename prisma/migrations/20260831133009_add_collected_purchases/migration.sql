-- CreateTable
CREATE TABLE "collected_purchases" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "external_id" TEXT NOT NULL,
    "purchased_at" DATETIME NOT NULL,
    "price" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL,
    "module_version" INTEGER NOT NULL,
    "received_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "price_record_id" TEXT,
    CONSTRAINT "collected_purchases_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collected_purchases_price_record_id_fkey" FOREIGN KEY ("price_record_id") REFERENCES "price_records" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "collected_purchases_price_record_id_key" ON "collected_purchases"("price_record_id");

-- CreateIndex
CREATE UNIQUE INDEX "collected_purchases_platform_id_external_id_purchased_at_key" ON "collected_purchases"("platform_id", "external_id", "purchased_at");

