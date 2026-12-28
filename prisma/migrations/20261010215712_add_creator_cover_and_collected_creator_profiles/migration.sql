-- AlterTable
ALTER TABLE "creators" ADD COLUMN "cover_path" TEXT;

-- CreateTable
CREATE TABLE "collected_creator_profiles" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "creator_external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "user_id" TEXT,
    "description" TEXT,
    "links" TEXT,
    "adult" BOOLEAN,
    "category" TEXT,
    "icon_path" TEXT,
    "cover_path" TEXT,
    "reflected_creator_id" INTEGER,
    "reflected_links" TEXT,
    "reflected_icon_hash" TEXT,
    "reflected_cover_hash" TEXT,
    "last_seen_at" DATETIME NOT NULL,
    "received_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "collected_creator_profiles_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collected_creator_profiles_reflected_creator_id_fkey" FOREIGN KEY ("reflected_creator_id") REFERENCES "creators" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "collected_creator_profiles_reflected_creator_id_idx" ON "collected_creator_profiles"("reflected_creator_id");

-- CreateIndex
CREATE UNIQUE INDEX "collected_creator_profiles_platform_id_creator_external_id_key" ON "collected_creator_profiles"("platform_id", "creator_external_id");

