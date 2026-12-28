-- CreateTable
CREATE TABLE "collected_metadata" (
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
    CONSTRAINT "collected_metadata_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "collected_metadata_platform_id_external_id_key" ON "collected_metadata"("platform_id", "external_id");

