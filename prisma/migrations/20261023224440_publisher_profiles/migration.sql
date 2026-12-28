-- AlterTable
ALTER TABLE "publishers" ADD COLUMN "name_reading" TEXT;

-- CreateTable
CREATE TABLE "collected_site_publishers" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "publisher_external_id" TEXT NOT NULL,
    "publisher_id" INTEGER NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "collected_site_publishers_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collected_site_publishers_publisher_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "publishers" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "collected_publisher_profiles" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "platform_id" INTEGER NOT NULL,
    "publisher_external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_reading" TEXT,
    "icon_path" TEXT,
    "reflected_publisher_id" INTEGER,
    "reflected_icon_hash" TEXT,
    "reflected_name_reading" TEXT,
    "last_seen_at" DATETIME NOT NULL,
    "received_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "collected_publisher_profiles_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "collected_publisher_profiles_reflected_publisher_id_fkey" FOREIGN KEY ("reflected_publisher_id") REFERENCES "publishers" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "collected_site_publishers_publisher_id_idx" ON "collected_site_publishers"("publisher_id");

-- CreateIndex
CREATE UNIQUE INDEX "collected_site_publishers_platform_id_publisher_external_id_key" ON "collected_site_publishers"("platform_id", "publisher_external_id");

-- CreateIndex
CREATE INDEX "collected_publisher_profiles_reflected_publisher_id_idx" ON "collected_publisher_profiles"("reflected_publisher_id");

-- CreateIndex
CREATE UNIQUE INDEX "collected_publisher_profiles_platform_id_publisher_external_id_key" ON "collected_publisher_profiles"("platform_id", "publisher_external_id");

