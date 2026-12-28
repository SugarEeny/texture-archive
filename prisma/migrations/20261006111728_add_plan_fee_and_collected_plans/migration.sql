-- AlterTable
ALTER TABLE "subscription_plans" ADD COLUMN "currency" TEXT;
ALTER TABLE "subscription_plans" ADD COLUMN "fee" INTEGER;

-- CreateTable
CREATE TABLE "collected_plans" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "creator_external_id" TEXT NOT NULL,
    "creator_name" TEXT NOT NULL,
    "plan_external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fee" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "description" TEXT,
    "adult" BOOLEAN,
    "supporting" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL,
    "banner_source_hash" TEXT,
    "last_seen_at" DATETIME NOT NULL,
    "gone_at" DATETIME,
    "plan_id" INTEGER,
    "received_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "collected_plans_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collected_plans_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "collected_plans_plan_id_key" ON "collected_plans"("plan_id");

-- CreateIndex
CREATE INDEX "collected_plans_platform_id_creator_external_id_idx" ON "collected_plans"("platform_id", "creator_external_id");

-- CreateIndex
CREATE UNIQUE INDEX "collected_plans_platform_id_creator_external_id_plan_external_id_key" ON "collected_plans"("platform_id", "creator_external_id", "plan_external_id");

