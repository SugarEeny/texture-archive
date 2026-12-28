-- DropIndex
DROP INDEX "collected_purchases_platform_id_external_id_purchased_at_key";

-- DropIndex
DROP INDEX "collected_purchases_price_record_id_key";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "collected_purchases";
PRAGMA foreign_keys=on;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_collected_metadata" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "external_id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "thumbnail_path" TEXT,
    "module_version" INTEGER NOT NULL,
    "missing" TEXT NOT NULL DEFAULT '[]',
    "collected_at" DATETIME NOT NULL,
    "received_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "purchased_at" DATETIME,
    "price" DECIMAL,
    "currency" TEXT,
    "price_record_id" TEXT,
    CONSTRAINT "collected_metadata_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collected_metadata_price_record_id_fkey" FOREIGN KEY ("price_record_id") REFERENCES "price_records" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_collected_metadata" ("collected_at", "external_id", "id", "missing", "module_version", "payload", "platform_id", "received_at", "thumbnail_path", "url") SELECT "collected_at", "external_id", "id", "missing", "module_version", "payload", "platform_id", "received_at", "thumbnail_path", "url" FROM "collected_metadata";
DROP TABLE "collected_metadata";
ALTER TABLE "new_collected_metadata" RENAME TO "collected_metadata";
CREATE UNIQUE INDEX "collected_metadata_price_record_id_key" ON "collected_metadata"("price_record_id");
CREATE UNIQUE INDEX "collected_metadata_platform_id_external_id_key" ON "collected_metadata"("platform_id", "external_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

