-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_platforms" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "name_key" TEXT,
    "type" TEXT NOT NULL DEFAULT 'purchase',
    "icon_path" TEXT,
    "billing_period" TEXT NOT NULL DEFAULT 'rolling',
    "provisional" BOOLEAN NOT NULL DEFAULT false,
    "source_name" TEXT
);
INSERT INTO "new_platforms" ("billing_period", "icon_path", "id", "name", "name_key", "type") SELECT "billing_period", "icon_path", "id", "name", "name_key", "type" FROM "platforms";
DROP TABLE "platforms";
ALTER TABLE "new_platforms" RENAME TO "platforms";
CREATE UNIQUE INDEX "platforms_name_key" ON "platforms"("name");
CREATE UNIQUE INDEX "platforms_source_name_key" ON "platforms"("source_name");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

