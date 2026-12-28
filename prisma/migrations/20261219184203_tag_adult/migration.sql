-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_tags" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "title_key" TEXT,
    "primary_parent_id" INTEGER,
    "category_id" INTEGER,
    "icon_path" TEXT,
    "adult" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "tags_primary_parent_id_fkey" FOREIGN KEY ("primary_parent_id") REFERENCES "tags" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "tags_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "tag_categories" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_tags" ("category_id", "icon_path", "id", "primary_parent_id", "title", "title_key") SELECT "category_id", "icon_path", "id", "primary_parent_id", "title", "title_key" FROM "tags";
DROP TABLE "tags";
ALTER TABLE "new_tags" RENAME TO "tags";
CREATE UNIQUE INDEX "tags_title_primary_parent_id_key" ON "tags"("title", "primary_parent_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

