-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_collected_plans" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "creator_external_id" TEXT NOT NULL,
    "creator_name" TEXT NOT NULL,
    "plan_external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fee" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL,
    "description" TEXT,
    "adult" BOOLEAN,
    "supporting" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL,
    "image_path" TEXT,
    "image_hash" TEXT,
    "banner_source_hash" TEXT,
    "last_seen_at" DATETIME NOT NULL,
    "gone_at" DATETIME,
    "plan_id" INTEGER,
    "received_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "collected_plans_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collected_plans_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_collected_plans" ("adult", "banner_source_hash", "creator_external_id", "creator_name", "currency", "description", "fee", "gone_at", "id", "image_hash", "image_path", "last_seen_at", "name", "plan_external_id", "plan_id", "platform_id", "position", "received_at", "supporting", "updated_at") SELECT "adult", "banner_source_hash", "creator_external_id", "creator_name", "currency", "description", "fee", "gone_at", "id", "image_hash", "image_path", "last_seen_at", "name", "plan_external_id", "plan_id", "platform_id", "position", "received_at", "supporting", "updated_at" FROM "collected_plans";
DROP TABLE "collected_plans";
ALTER TABLE "new_collected_plans" RENAME TO "collected_plans";
CREATE UNIQUE INDEX "collected_plans_plan_id_key" ON "collected_plans"("plan_id");
CREATE INDEX "collected_plans_platform_id_creator_external_id_idx" ON "collected_plans"("platform_id", "creator_external_id");
CREATE UNIQUE INDEX "collected_plans_platform_id_creator_external_id_plan_external_id_key" ON "collected_plans"("platform_id", "creator_external_id", "plan_external_id");
CREATE TABLE "new_subscription_plans" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "tier" INTEGER NOT NULL,
    "author_id" INTEGER NOT NULL,
    "archived_at" DATETIME,
    "description" TEXT,
    "banner_path" TEXT,
    "fee" DECIMAL,
    "currency" TEXT,
    CONSTRAINT "subscription_plans_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "creators" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_subscription_plans" ("archived_at", "author_id", "banner_path", "currency", "description", "fee", "id", "name", "tier") SELECT "archived_at", "author_id", "banner_path", "currency", "description", "fee", "id", "name", "tier" FROM "subscription_plans";
DROP TABLE "subscription_plans";
ALTER TABLE "new_subscription_plans" RENAME TO "subscription_plans";
CREATE UNIQUE INDEX "subscription_plans_author_id_name_key" ON "subscription_plans"("author_id", "name");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

